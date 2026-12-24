import { pointWithinServiceArea } from './service-area.js';
import 'dotenv/config';
import { Pool } from 'pg';
import { createClient } from 'redis';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { allowedOriginSet } from './security.js';
export const production = process.env.NODE_ENV === 'production';
export const origin = process.env.APP_ORIGIN || 'http://localhost:3000';
export const allowedOrigins = allowedOriginSet(origin, process.env.APP_ORIGINS || '', production);
export const port = Number(process.env.PORT || 8080);
const secret = process.env.OTP_SECRET;
if (!process.env.DATABASE_URL || !process.env.REDIS_URL || !secret || secret.length < 32)
  throw Error('DATABASE_URL, REDIS_URL and OTP_SECRET (32+ chars) required');
if (
  production &&
  (!origin.startsWith('https://') ||
    process.env.OTP_DEMO === 'true' ||
    secret.startsWith('replace_'))
)
  throw Error('Production requires HTTPS and disables demo OTP');
export const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 15,
  statement_timeout: 10000,
});
export const redis = createClient({ url: process.env.REDIS_URL });
redis.on('error', () => console.error('Redis connection error'));
export const q = (sql, params = []) => db.query(sql, params);
export async function tx(fn) {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const v = await fn((s, p = []) => c.query(s, p));
    await c.query('COMMIT');
    return v;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function fail(status, msg) {
  throw new HttpError(status, msg);
}
export const one = (r) => r.rows[0];
export const parse = (schema, input) => schema.parse(input);
export const uuid = z.uuid();
export const phone = z
  .string()
  .regex(/^[6-9]\d{9}$/)
  .transform((digits) => '+91' + digits);
export const point = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  address: z.string().trim().min(1).max(250),
  placeId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,250}$/)
    .optional(),
});
export const hash = (s) => createHash('sha256').update(s).digest('hex');
export const token = () => randomBytes(32).toString('hex');
export const otpDigest = (challenge, code) =>
  createHmac('sha256', secret)
    .update(challenge + ':' + code)
    .digest('hex');
export const safeEqual = (a, b) =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const cookieOptions = { httpOnly: true, secure: production, sameSite: 'strict', path: '/' };
export const sessionCookie = production ? '__Host-cab_session' : 'cab_session';
export const guestCookie = production ? '__Host-cab_guest' : 'cab_guest';
export async function getUser(raw) {
  if (!/^[a-f0-9]{64}$/.test(raw || '')) return null;
  return one(
    await q(
      'SELECT u.id,u.phone,u.role,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND NOT u.disabled',
      [hash(raw)],
    ),
  );
}
export const auth =
  (...roles) =>
  async (req, res, next) => {
    req.user = await getUser(req.cookies[sessionCookie]);
    if (!req.user) fail(401, 'Login required');
    if (roles.length && !roles.includes(req.user.role)) fail(403, 'Forbidden');
    await limit('api-user:' + req.user.id, 100, 60);
    next();
  };
export function guest(req, res) {
  let raw = req.cookies[guestCookie];
  if (!/^[a-f0-9]{64}$/.test(raw || '')) {
    raw = token();
    res.cookie(guestCookie, raw, { ...cookieOptions, maxAge: 86400000 });
  }
  return hash(raw);
}
export async function limit(key, max, seconds) {
  const count = await redis.eval(
    "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
    { keys: ['rate:' + key], arguments: [String(seconds)] },
  );
  if (count > max) fail(429, 'Too many requests; retry later');
}
export const rate = (label, max, seconds) => async (req, res, next) => {
  await limit(label + ':' + hash(req.ip), max, seconds);
  next();
};
export async function within(p) {
  return pointWithinServiceArea(q, p);
}
export { calculateFare } from './pricing.js';
export async function event(query, id, actor, action) {
  await query('INSERT INTO ride_events(ride_id,actor_id,action) VALUES($1,$2,$3)', [
    id,
    actor,
    action,
  ]);
}
export async function audit(query, actor, action, id) {
  await query('INSERT INTO audit_logs(actor_id,action,target_id) VALUES($1,$2,$3)', [
    actor,
    action,
    id,
  ]);
}
