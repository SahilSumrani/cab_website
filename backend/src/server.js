import {
  active,
  trackable,
  expire,
  rideSelect,
  visibleRide,
  transition,
  tracking,
} from './services/rides.js';
import { registerAccountRoutes } from './routes/account.js';
import { registerQuotesRoutes } from './routes/quotes.js';
import { registerRidesRoutes } from './routes/rides.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerDriverRoutes } from './routes/driver.js';
import { registerOperationsRoutes } from './routes/operations.js';

import { registerPlaceRoutes } from './routes/places.js';
import { mutationSourceAllowed } from './security.js';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { Server } from 'socket.io';
import { z } from 'zod';
import {
  db,
  redis,
  q,
  parse,
  uuid,
  fail,
  auth,
  safeEqual,
  sessionCookie,
  getUser,
  limit,
  rate,
  origin,
  allowedOrigins,
  port,
} from './core.js';

const app = express(),
  server = createServer(app);
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.use(
  helmet(),
  cors({
    origin: (o, cb) => cb(null, !o || allowedOrigins.has(o)),
    credentials: true,
    allowedHeaders: ['Content-Type', 'X-Cab-Request'],
  }),
  cookieParser(),
);
app.get('/health/live', (_, res) => res.json({ ok: true }));
app.get('/health/ready', async (_, res) => {
  await q('SELECT 1');
  await redis.ping();
  res.json({ ok: true });
});
const api = express.Router();
app.use('/api/v1', api);
api.use(rate('global', 240, 60));
api.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    if (!mutationSourceAllowed(req.get('origin'), req.get('sec-fetch-site'), allowedOrigins))
      fail(403, 'Origin rejected');
    if (req.get('x-cab-request') !== '1') fail(403, 'Required request header missing');
  }
  next();
});
api.use(express.json({ limit: '32kb' }));
const customer = auth('customer'),
  admin = auth('admin'),
  driver = auth('driver');
const text = (max) => z.string().trim().min(1).max(max);
const idParam = (req) => parse(uuid, req.params.id);
const pagination = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
});
const sent = (res, data, status = 200) => res.status(status).json(data);
api.get('/categories', async (_, res) =>
  sent(
    res,
    (
      await q(
        'SELECT c.id,c.code,c.name,c.seats FROM categories c JOIN tariffs t ON c.id=t.category_id WHERE c.enabled AND t.enabled ORDER BY c.seats,c.code',
      )
    ).rows,
  ),
);
api.get('/rides/:id/location', auth(), async (req, res) =>
  sent(res, await tracking(idParam(req), req.user)),
);
registerPlaceRoutes(api);
registerAccountRoutes(api, { customer, text, idParam, pagination, sent });
registerQuotesRoutes(api, { sent });
registerRidesRoutes(api, {
  customer,
  text,
  idParam,
  pagination,
  sent,
  active,
  expire,
  visibleRide,
  transition,
  rideSelect,
});
registerAdminRoutes(api, {
  customer,
  admin,
  driver,
  text,
  idParam,
  pagination,
  sent,
  active,
  trackable,
  expire,
  transition,
  rideSelect,
});
registerDriverRoutes(api, {
  driver,
  idParam,
  pagination,
  sent,
  active,
  trackable,
  transition,
  rideSelect,
});
registerOperationsRoutes(api, { admin, sent, q, redis, auth, parse, rate });
app.get('/webhooks/meta', (req, res) => {
  if (
    req.query['hub.mode'] === 'subscribe' &&
    process.env.META_WEBHOOK_VERIFY_TOKEN &&
    safeEqual(req.query['hub.verify_token'], process.env.META_WEBHOOK_VERIFY_TOKEN)
  )
    return res.type('text').send(String(req.query['hub.challenge'] || ''));
  res.sendStatus(403);
});
app.post(
  '/webhooks/meta',
  express.raw({ type: 'application/json', limit: '128kb' }),
  (req, res) => {
    const secret = process.env.META_APP_SECRET;
    if (!secret || !Buffer.isBuffer(req.body)) return res.sendStatus(403);
    const sig = 'sha256=' + createHmac('sha256', secret).update(req.body).digest('hex');
    if (!safeEqual(sig, req.get('x-hub-signature-256'))) return res.sendStatus(403);
    res.sendStatus(200);
  },
);
app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof z.ZodError)
    return res
      .status(400)
      .json({ error: 'Invalid input', fields: err.issues.map((i) => i.path.join('.')) });
  if (err.code === '23505')
    return res.status(409).json({ error: 'Conflicting record or active booking' });
  if (err.code === '23503') return res.status(400).json({ error: 'Referenced record not found' });
  const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) console.error('Request failed:', err.code || err.name);
  res.status(status).json({ error: status === 500 ? 'Internal server error' : err.message });
});
const io = new Server(server, {
  cors: { origin: [...allowedOrigins], credentials: true },
  maxHttpBufferSize: 4096,
  allowRequest: (req, cb) => cb(null, allowedOrigins.has(req.headers.origin)),
});
function socketToken(socket) {
  return (socket.handshake.headers.cookie || '')
    .split(';')
    .map((p) => p.trim())
    .find((p) => p.startsWith(sessionCookie + '='))
    ?.split('=')[1];
}
io.use(async (socket, next) => {
  try {
    const raw = socketToken(socket),
      u = await getUser(raw);
    if (!u) return next(Error('Unauthorized'));
    await limit('socket-user:' + u.id, 15, 60);
    socket.data.raw = raw;
    next();
  } catch {
    next(Error('Unauthorized'));
  }
});
io.on('connection', (socket) => {
  let watch = null,
    busy = false;
  socket.on('watch_ride', async (payload, ack) => {
    try {
      if (typeof ack !== 'function') return;
      const u = await getUser(socket.data.raw);
      if (!u) throw Error();
      await limit('watch:' + u.id, 20, 60);
      const id = parse(uuid, payload?.rideId);
      const data = await tracking(id, u);
      watch = id;
      ack({ ok: true, ...data });
    } catch {
      if (typeof ack === 'function') ack({ ok: false, error: 'Unable to watch ride' });
    }
  });
  socket.on('unwatch_ride', () => {
    watch = null;
  });
  const timer = setInterval(async () => {
    if (!watch || busy) return;
    busy = true;
    const id = watch;
    try {
      const u = await getUser(socket.data.raw);
      if (!u) return socket.disconnect(true);
      const data = await tracking(id, u);
      if (watch === id) socket.emit('ride_update', { rideId: id, ...data });
      if (watch === id && !active.includes(data.status)) watch = null;
    } catch {
      watch = null;
      socket.emit('watch_error', { error: 'Access or connection lost' });
    } finally {
      busy = false;
    }
  }, 2500);
  timer.unref();
  socket.on('disconnect', () => clearInterval(timer));
});
await redis.connect();
await q('SELECT 1');
await expire();
const maintenance = setInterval(async () => {
  try {
    await expire();
    await q('DELETE FROM sessions WHERE expires_at<now()');
    await q("DELETE FROM otp_challenges WHERE expires_at<now()-interval '1 day'");
    await q(
      "DELETE FROM quotes s WHERE s.expires_at<now()-interval '1 day' AND NOT EXISTS(SELECT 1 FROM rides r WHERE r.quote_id=s.id)",
    );
  } catch {
    console.error('Maintenance failed');
  }
}, 30000);
maintenance.unref();
server.listen(port, '0.0.0.0', () => console.log('Cab backend listening on', port));
async function shutdown() {
  clearInterval(maintenance);
  io.close();
  server.close();
  await Promise.allSettled([redis.quit(), db.end()]);
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
