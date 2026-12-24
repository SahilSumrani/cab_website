import test from 'node:test';
import assert from 'node:assert/strict';
import express from '../node_modules/express/index.js';
import cookieParser from '../node_modules/cookie-parser/index.js';
import { z } from '../node_modules/zod/index.js';

// This suite supplies an in-memory store. It never contacts a real database,
// OTP provider, Maps API, or production ride service.
process.env.DOTENV_CONFIG_PATH = '__mileway_test_no_env_file__';
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://unused:unused@127.0.0.1:1/unused';
process.env.REDIS_URL = 'redis://127.0.0.1:1';
process.env.OTP_SECRET = 'test-only-secret-longer-than-thirty-two-characters';

const core = await import('../src/core.js');
const { active, trackable, transition, rideSelect } = await import('../src/services/rides.js');
const { registerDriverRoutes } = await import('../src/routes/driver.js');
const { registerAccountRoutes } = await import('../src/routes/account.js');
const { mutationSourceAllowed } = await import('../src/security.js');

const driverId = '00000000-0000-4000-8000-000000000001';
const customerId = '00000000-0000-4000-8000-000000000002';
const rideId = '00000000-0000-4000-8000-000000000003';
const sessionId = '00000000-0000-4000-8000-000000000004';
const challengeId = '00000000-0000-4000-8000-000000000005';
const customerToken = 'b'.repeat(64);
const rows = (values) => ({ rows: values, rowCount: values.length });

test('authenticated driver journey enforces role, state and location boundaries', async () => {
  let available = false;
  let status = 'assigned';
  let latestLocation = null;
  let driverSessionHash = '';
  let otpConsumed = false;
  let otpAttempts = 0;
  const events = [];
  const ride = () => ({
    id: rideId,
    driver_id: driverId,
    customer_id: customerId,
    status,
    pickup: { address: 'Pickup', lat: 28.6, lng: 77.2 },
    dropoff: { address: 'Drop', lat: 28.7, lng: 77.3 },
    category: 'Sedan',
    fare_paise: 25000,
    created_at: new Date().toISOString(),
    deadline: new Date(Date.now() + 600000).toISOString(),
  });
  const originalQuery = core.db.query;
  const originalConnect = core.db.connect;
  const originalEval = core.redis.eval;
  const originalGet = core.redis.get;
  const originalDel = core.redis.del;

  const query = async (sql, params = []) => {
    if (sql.includes('FROM sessions s JOIN users u')) {
      if (params[0] === driverSessionHash)
        return rows([{ id: driverId, role: 'driver', name: 'Test Driver' }]);
      if (params[0] === core.hash(customerToken))
        return rows([{ id: customerId, role: 'customer', name: 'Test Rider' }]);
      return rows([]);
    }
    if (sql.includes('FROM otp_challenges WHERE id=$1 FOR UPDATE'))
      return params[0] === challengeId
        ? rows([
            {
              id: challengeId,
              phone: '+919876543210',
              digest: core.otpDigest(challengeId, '123456'),
              valid: true,
              consumed_at: otpConsumed ? new Date() : null,
              attempts: otpAttempts,
            },
          ])
        : rows([]);
    if (sql.startsWith('UPDATE otp_challenges SET attempts=')) {
      otpAttempts++;
      return rows([]);
    }
    if (sql.startsWith('UPDATE otp_challenges SET consumed_at=')) {
      otpConsumed = true;
      return rows([]);
    }
    if (sql.startsWith('INSERT INTO users(phone)'))
      return rows([
        {
          id: driverId,
          role: 'driver',
          name: 'Test Driver',
          phone: '+919876543210',
          email: null,
          disabled: false,
        },
      ]);
    if (sql.startsWith('INSERT INTO sessions(')) {
      driverSessionHash = params[0];
      return rows([]);
    }
    if (sql.includes('SELECT available,verified,vehicle_id FROM drivers'))
      return rows([{ available, verified: true, vehicle_id: sessionId }]);
    if (sql.startsWith('UPDATE drivers SET available=')) {
      available = params[1];
      return rows([{ available }]);
    }
    if (sql.includes('WHERE r.driver_id=$1 ORDER BY')) return rows([ride()]);
    if (sql.includes('SELECT available,verified FROM drivers'))
      return rows([{ available, verified: true }]);
    if (sql.includes('SELECT id FROM rides WHERE id=$1 AND driver_id=$2'))
      return params[0] === rideId && params[1] === driverId && trackable.includes(status)
        ? rows([{ id: rideId }])
        : rows([]);
    if (sql.includes('SELECT * FROM rides WHERE id=$1 FOR UPDATE'))
      return params[0] === rideId ? rows([ride()]) : rows([]);
    if (sql.startsWith('UPDATE rides SET status=$2')) {
      status = params[1];
      return rows([{ id: rideId, status, deadline: ride().deadline }]);
    }
    if (sql.startsWith('INSERT INTO ride_events')) {
      events.push(params[3] ?? params[2]);
      return rows([]);
    }
    if (sql.startsWith('WITH x AS') || ['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql))
      return rows([]);
    throw Error('Unexpected SQL in test: ' + sql.slice(0, 80));
  };
  core.db.query = query;
  core.db.connect = async () => ({ query, release() {} });
  core.redis.eval = async (_script, options) => {
    if (options.keys[0].startsWith('rate:')) return 1;
    latestLocation = JSON.parse(options.arguments[0]);
    return 1;
  };
  core.redis.get = async () => null;
  core.redis.del = async () => 1;

  const app = express();
  app.use(cookieParser());
  app.use((req, res, next) => {
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      (!mutationSourceAllowed(req.get('origin'), req.get('sec-fetch-site'), core.allowedOrigins) ||
        req.get('x-cab-request') !== '1')
    )
      return res.sendStatus(403);
    next();
  });
  app.use(express.json({ limit: '32kb' }));
  registerAccountRoutes(app, {
    customer: core.auth('customer'),
    text: (max) => z.string().trim().min(1).max(max),
    idParam: (req) => core.parse(core.uuid, req.params.id),
    pagination: z.object({
      limit: z.coerce.number().int().min(1).max(100).default(30),
      offset: z.coerce.number().int().min(0).max(10000).default(0),
    }),
    sent: (res, data, code = 200) => res.status(code).json(data),
  });
  registerDriverRoutes(app, {
    driver: core.auth('driver'),
    idParam: (req) => core.parse(core.uuid, req.params.id),
    pagination: z.object({
      limit: z.coerce.number().int().min(1).max(100).default(30),
      offset: z.coerce.number().int().min(0).max(10000).default(0),
    }),
    sent: (res, data, code = 200) => res.status(code).json(data),
    active,
    trackable,
    transition,
    rideSelect,
  });
  app.use((error, _req, res, _next) =>
    res
      .status(error.status ?? (error instanceof z.ZodError ? 400 : 500))
      .json({ error: 'Rejected' }),
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (path, token, method = 'GET', body, headers = {}) =>
    fetch(base + path, {
      method,
      headers: {
        ...(token ? { cookie: core.sessionCookie + '=' + token } : {}),
        ...(method !== 'GET' ? { 'content-type': 'application/json', 'x-cab-request': '1' } : {}),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  try {
    assert.equal((await call('/driver/profile', null)).status, 401);
    assert.equal((await call('/driver/profile', customerToken)).status, 403);
    const verify = await call('/auth/otp/verify', null, 'POST', { challengeId, code: '123456' });
    assert.equal(verify.status, 200);
    const driverToken = verify.headers.get('set-cookie')?.match(/cab_session=([a-f0-9]{64})/)?.[1];
    assert.ok(driverToken);
    assert.equal((await call('/me', driverToken)).status, 200);
    assert.equal(
      (await call('/auth/otp/verify', null, 'POST', { challengeId, code: '123456' })).status,
      401,
    );
    assert.equal((await call('/driver/profile', driverToken)).status, 200);
    assert.equal(
      (
        await call('/driver/availability', driverToken, 'PATCH', {
          available: true,
          role: 'admin',
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call(
          '/driver/availability',
          driverToken,
          'PATCH',
          { available: true },
          { origin: 'https://attacker.test' },
        )
      ).status,
      403,
    );
    assert.equal(
      (await call('/driver/availability', driverToken, 'PATCH', { available: true })).status,
      200,
    );
    assert.equal(available, true);
    assert.equal((await call('/driver/rides', driverToken)).status, 200);
    assert.equal(
      (await call('/driver/rides/' + rideId + '/accept', customerToken, 'POST', {})).status,
      403,
    );
    for (const [action, next] of [
      ['accept', 'driver_accepted'],
      ['arrive', 'arrived'],
      ['start', 'in_progress'],
    ]) {
      assert.equal(
        (await call('/driver/rides/' + rideId + '/' + action, driverToken, 'POST', {})).status,
        200,
      );
      assert.equal(status, next);
    }
    const location = {
      lat: 28.6,
      lng: 77.2,
      accuracy: 12,
      clientTs: Date.now(),
      seq: 1,
      sessionId,
    };
    assert.equal(
      (await call('/driver/rides/' + rideId + '/location', driverToken, 'POST', location)).status,
      204,
    );
    assert.equal(latestLocation.driverId, driverId);
    assert.equal(
      (await call('/driver/rides/' + rideId + '/complete', driverToken, 'POST', {})).status,
      200,
    );
    assert.equal(status, 'completed');
    assert.equal(
      (
        await call('/driver/rides/' + rideId + '/location', driverToken, 'POST', {
          ...location,
          seq: 2,
          clientTs: Date.now(),
        })
      ).status,
      403,
    );
    assert.deepEqual(events.filter(Boolean), [
      'driver_accepted',
      'arrived',
      'in_progress',
      'completed',
    ]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    core.db.query = originalQuery;
    core.db.connect = originalConnect;
    core.redis.eval = originalEval;
    core.redis.get = originalGet;
    core.redis.del = originalDel;
  }
});
