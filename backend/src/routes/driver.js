import { redis, q, tx, one, parse, uuid, fail, limit, rate, event } from '../core.js';
import { validateTelemetry, storeTelemetryLua } from '../telemetry.js';
import { z } from 'zod';
const locationSchema = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(1000),
  heading: z.number().min(0).max(360).optional(),
  seq: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  clientTs: z.number().int().positive(),
  sessionId: uuid,
});
export function registerDriverRoutes(
  api,
  { driver, idParam, pagination, sent, active, trackable, transition, rideSelect },
) {
  api.get('/driver/profile', driver, async (req, res) =>
    sent(
      res,
      one(
        await q('SELECT available,verified,vehicle_id FROM drivers WHERE user_id=$1', [
          req.user.id,
        ]),
      ),
    ),
  );
  api.patch('/driver/availability', driver, async (req, res) => {
    const b = parse(z.strictObject({ available: z.boolean() }), req.body);
    const r = one(
      await q(
        'UPDATE drivers SET available=$2 WHERE user_id=$1 AND verified RETURNING available',
        [req.user.id, b.available],
      ),
    );
    if (!r) fail(403, 'Driver not verified');
    if (!b.available) await redis.del('gps:driver:' + req.user.id);
    sent(res, r);
  });
  api.get('/driver/rides', driver, async (req, res) => {
    const p = parse(pagination, req.query);
    sent(
      res,
      (
        await q(
          rideSelect + ' WHERE r.driver_id=$1 ORDER BY r.created_at DESC LIMIT $2 OFFSET $3',
          [req.user.id, p.limit, p.offset],
        )
      ).rows,
    );
  });
  api.post('/driver/location', driver, rate('gps-idle', 40, 60), async (req, res) => {
    const point = parse(locationSchema, req.body);
    const profile = one(
      await q('SELECT available,verified FROM drivers WHERE user_id=$1', [req.user.id]),
    );
    if (!profile?.verified || !profile.available)
      fail(403, 'Driver must be verified and available');
    await limit('gps-driver:' + req.user.id, 40, 60);
    const key = 'gps:driver:' + req.user.id;
    const raw = await redis.get(key),
      previous = raw ? JSON.parse(raw) : null;
    const error = validateTelemetry(point, previous?.driverId === req.user.id ? previous : null);
    if (error) fail(422, error);
    const location = { ...point, driverId: req.user.id, recordedAt: new Date().toISOString() };
    const stored = await redis.eval(storeTelemetryLua, {
      keys: [key],
      arguments: [JSON.stringify(location)],
    });
    if (!stored) fail(409, 'Older location ignored');
    res.sendStatus(204);
  });
  for (const [action, from, to] of [
    ['accept', ['assigned'], 'driver_accepted'],
    ['arrive', ['driver_accepted'], 'arrived'],
    ['start', ['arrived'], 'in_progress'],
    ['complete', ['in_progress'], 'completed'],
  ]) {
    api.post('/driver/rides/:id/' + action, driver, async (req, res) =>
      sent(res, await transition(idParam(req), req.user, from, to)),
    );
  }
  api.post('/driver/rides/:id/reject', driver, async (req, res) => {
    const id = idParam(req);
    const r = await tx(async (query) => {
      const old = one(
        await query(
          "SELECT * FROM rides WHERE id=$1 AND driver_id=$2 AND status='assigned' FOR UPDATE",
          [id, req.user.id],
        ),
      );
      if (!old) fail(409, 'No assigned request');
      const updated = one(
        await query(
          "UPDATE rides SET driver_id=NULL,vehicle_id=NULL,status=CASE WHEN deadline>now() THEN 'accepted' ELSE 'expired' END,updated_at=now() WHERE id=$1 RETURNING id,status",
          [id],
        ),
      );
      await event(query, id, req.user.id, 'driver_rejected');
      return updated;
    });
    await redis.del('gps:' + id);
    sent(res, r);
  });
  api.post('/driver/rides/:id/location', driver, rate('gps', 40, 60), async (req, res) => {
    const id = idParam(req),
      b = parse(locationSchema, req.body);
    const r = one(
      await q('SELECT id FROM rides WHERE id=$1 AND driver_id=$2 AND status=ANY($3)', [
        id,
        req.user.id,
        trackable,
      ]),
    );
    if (!r) fail(403, 'No active assignment');
    await limit('gps-driver:' + req.user.id, 40, 60);
    const raw = await redis.get('gps:' + id),
      previous = raw ? JSON.parse(raw) : null;
    const error = validateTelemetry(b, previous?.driverId === req.user.id ? previous : null);
    if (error) fail(422, error);
    const location = { ...b, driverId: req.user.id, recordedAt: new Date().toISOString() };
    const stored = await redis.eval(storeTelemetryLua, {
      keys: ['gps:' + id],
      arguments: [JSON.stringify(location)],
    });
    if (!stored) fail(409, 'Older location ignored');
    res.sendStatus(204);
  });
}
