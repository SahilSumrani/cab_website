import { q, tx, one, parse, uuid, phone, fail, limit, event, audit } from '../core.js';
import { z } from 'zod';
import { sendRidePush } from '../push.js';
export function registerAdminRoutes(
  api,
  {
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
  },
) {
  api.get('/admin/rides', admin, async (req, res) => {
    await expire();
    const p = parse(
      pagination.extend({
        status: z.enum([...active, 'completed', 'cancelled', 'expired', 'rejected']).optional(),
      }),
      req.query,
    );
    sent(
      res,
      (
        await q(
          rideSelect +
            ' WHERE ($1::text IS NULL OR r.status=$1) ORDER BY r.created_at DESC LIMIT $2 OFFSET $3',
          [p.status || null, p.limit, p.offset],
        )
      ).rows,
    );
  });
  api.post('/admin/rides/:id/accept', admin, async (req, res) =>
    sent(res, await transition(idParam(req), req.user, ['pending'], 'accepted')),
  );
  api.post('/admin/rides/:id/reject', admin, async (req, res) => {
    const b = parse(z.strictObject({ reason: text(250) }), req.body);
    sent(
      res,
      await transition(idParam(req), req.user, ['pending', 'accepted'], 'rejected', b.reason),
    );
  });
  api.post('/admin/rides/:id/cancel', admin, async (req, res) => {
    const b = parse(z.strictObject({ reason: text(250) }), req.body);
    sent(
      res,
      await transition(
        idParam(req),
        req.user,
        active.filter((s) => s !== 'in_progress'),
        'cancelled',
        b.reason,
      ),
    );
  });
  api.post('/admin/rides/:id/assign', admin, async (req, res) => {
    const { driverId } = parse(z.strictObject({ driverId: uuid }), req.body),
      id = idParam(req);
    const result = await tx(async (query) => {
      await expire(query);
      const r = one(
        await query(
          'SELECT r.*,q.category_id FROM rides r JOIN quotes q ON q.id=r.quote_id WHERE r.id=$1 FOR UPDATE OF r',
          [id],
        ),
      );
      if (!r || r.status !== 'accepted') fail(409, 'Ride must be accepted and unexpired');
      const d = one(
        await query(
          'SELECT d.*,v.category_id,v.active,u.disabled FROM drivers d JOIN vehicles v ON v.id=d.vehicle_id JOIN users u ON u.id=d.user_id WHERE d.user_id=$1 FOR UPDATE OF d,v',
          [driverId],
        ),
      );
      if (
        !d ||
        !d.available ||
        !d.verified ||
        !d.active ||
        d.disabled ||
        d.category_id !== r.category_id
      )
        fail(409, 'Driver or compatible vehicle unavailable');
      const result = one(
        await query(
          "UPDATE rides SET driver_id=$2,vehicle_id=$3,status='assigned',updated_at=now() WHERE id=$1 RETURNING id,status,driver_id,vehicle_id",
          [id, driverId, d.vehicle_id],
        ),
      );
      await event(query, id, req.user.id, 'assigned');
      await audit(query, req.user.id, 'ride.assign', id);
      return result;
    });
    void sendRidePush(q, id, 'assigned').catch((error) =>
      console.error('Ride push failed:', error.code || error.name),
    );
    sent(res, result);
  });
  const amounts = z.number().int().min(0).max(1000000);
  api.put('/admin/tariffs/:id', admin, async (req, res) => {
    const b = parse(
        z.strictObject({
          basePaise: amounts,
          perKmPaise: amounts,
          perMinutePaise: amounts,
          minimumPaise: amounts,
          bookingFeePaise: amounts,
          enabled: z.boolean(),
        }),
        req.body,
      ),
      id = idParam(req);
    const t = await tx(async (query) => {
      const r = one(
        await query(
          'INSERT INTO tariffs(category_id,base_paise,per_km_paise,per_minute_paise,minimum_paise,booking_fee_paise,enabled) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(category_id) DO UPDATE SET base_paise=EXCLUDED.base_paise,per_km_paise=EXCLUDED.per_km_paise,per_minute_paise=EXCLUDED.per_minute_paise,minimum_paise=EXCLUDED.minimum_paise,booking_fee_paise=EXCLUDED.booking_fee_paise,enabled=EXCLUDED.enabled,version=tariffs.version+1 RETURNING *',
          [
            id,
            b.basePaise,
            b.perKmPaise,
            b.perMinutePaise,
            b.minimumPaise,
            b.bookingFeePaise,
            b.enabled,
          ],
        ),
      );
      await audit(query, req.user.id, 'tariff.update', id);
      return r;
    });
    sent(res, t);
  });
  api.get('/admin/categories', admin, async (_, res) =>
    sent(
      res,
      (
        await q(
          'SELECT c.*,t.base_paise,t.per_km_paise,t.per_minute_paise,t.minimum_paise,t.booking_fee_paise,t.enabled AS tariff_enabled FROM categories c LEFT JOIN tariffs t ON c.id=t.category_id',
        )
      ).rows,
    ),
  );
  api.post('/admin/vehicles', admin, async (req, res) => {
    const b = parse(
      z.strictObject({
        categoryId: uuid,
        registration: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z0-9 -]{4,20}$/),
        model: text(80),
      }),
      req.body,
    );
    const v = await tx(async (query) => {
      const r = one(
        await query(
          'INSERT INTO vehicles(category_id,registration,model) VALUES($1,$2,$3) RETURNING *',
          [b.categoryId, b.registration, b.model],
        ),
      );
      await audit(query, req.user.id, 'vehicle.create', r.id);
      return r;
    });
    sent(res, v, 201);
  });
  api.get('/admin/vehicles', admin, async (req, res) => {
    const p = parse(pagination, req.query);
    sent(
      res,
      (
        await q('SELECT * FROM vehicles ORDER BY registration LIMIT $1 OFFSET $2', [
          p.limit,
          p.offset,
        ])
      ).rows,
    );
  });
  api.post('/admin/drivers', admin, async (req, res) => {
    const b = parse(
      z.strictObject({ phone, name: text(100), vehicleId: uuid, verified: z.boolean() }),
      req.body,
    );
    const d = await tx(async (query) => {
      const u = one(
        await query(
          "INSERT INTO users(phone,name,role) VALUES($1,$2,'driver') ON CONFLICT(phone) DO NOTHING RETURNING id",
          [b.phone, b.name],
        ),
      );
      if (!u) fail(409, 'Phone already registered; contact operator');
      const d = one(
        await query(
          'INSERT INTO drivers(user_id,vehicle_id,verified) VALUES($1,$2,$3) RETURNING *',
          [u.id, b.vehicleId, b.verified],
        ),
      );
      await audit(query, req.user.id, 'driver.create', u.id);
      return d;
    });
    sent(res, d, 201);
  });
  api.get('/admin/drivers', admin, async (req, res) => {
    const p = parse(pagination, req.query);
    sent(
      res,
      (
        await q(
          'SELECT d.*,u.name,u.phone,v.registration FROM drivers d JOIN users u ON u.id=d.user_id LEFT JOIN vehicles v ON v.id=d.vehicle_id ORDER BY u.name LIMIT $1 OFFSET $2',
          [p.limit, p.offset],
        )
      ).rows,
    );
  });
  api.patch('/admin/drivers/:id', admin, async (req, res) => {
    const id = idParam(req),
      b = parse(z.strictObject({ verified: z.boolean(), vehicleId: uuid }), req.body);
    const d = await tx(async (query) => {
      const existing = one(
        await query('SELECT user_id FROM drivers WHERE user_id=$1 FOR UPDATE', [id]),
      );
      if (!existing) fail(404, 'Driver not found');
      if (
        (await query('SELECT 1 FROM rides WHERE driver_id=$1 AND status=ANY($2)', [id, trackable]))
          .rowCount
      )
        fail(409, 'Driver has active ride');
      const r = one(
        await query(
          'UPDATE drivers SET verified=$2,vehicle_id=$3,available=false WHERE user_id=$1 RETURNING *',
          [id, b.verified, b.vehicleId],
        ),
      );
      await audit(query, req.user.id, 'driver.update', id);
      return r;
    });
    sent(res, d);
  });
  api.patch('/admin/vehicles/:id', admin, async (req, res) => {
    const id = idParam(req),
      b = parse(z.strictObject({ active: z.boolean() }), req.body);
    const v = await tx(async (query) => {
      if (!(await query('SELECT id FROM vehicles WHERE id=$1 FOR UPDATE', [id])).rowCount)
        fail(404, 'Vehicle not found');
      if (
        (
          await query('SELECT 1 FROM rides WHERE vehicle_id=$1 AND status=ANY($2)', [
            id,
            trackable,
          ])
        ).rowCount
      )
        fail(409, 'Vehicle has active ride');
      const r = one(
        await query('UPDATE vehicles SET active=$2 WHERE id=$1 RETURNING *', [id, b.active]),
      );
      await audit(query, req.user.id, 'vehicle.update', id);
      return r;
    });
    sent(res, v);
  });
  api.get('/admin/customers', admin, async (req, res) => {
    const p = parse(pagination, req.query);
    sent(
      res,
      (
        await q(
          "SELECT id,name,phone,email,created_at FROM users WHERE role='customer' ORDER BY created_at DESC LIMIT $1 OFFSET $2",
          [p.limit, p.offset],
        )
      ).rows,
    );
  });
  api.get('/admin/analytics', admin, async (_, res) => {
    await expire();
    sent(res, {
      counts: (await q('SELECT status,count(*)::int AS count FROM rides GROUP BY status')).rows,
      completedEstimatedFarePaise: one(
        await q(
          "SELECT COALESCE(sum(q.fare_paise),0)::text AS total FROM rides r JOIN quotes q ON q.id=r.quote_id WHERE r.status='completed'",
        ),
      ).total,
    });
  });
  api.get('/admin/audit', admin, async (req, res) => {
    const p = parse(pagination, req.query);
    sent(
      res,
      (
        await q('SELECT * FROM audit_logs ORDER BY id DESC LIMIT $1 OFFSET $2', [
          p.limit,
          p.offset,
        ])
      ).rows,
    );
  });
  api.get('/admin/support', admin, async (req, res) => {
    const p = parse(pagination, req.query);
    sent(
      res,
      (
        await q('SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT $1 OFFSET $2', [
          p.limit,
          p.offset,
        ])
      ).rows,
    );
  });
  api.post('/admin/support/:id/resolve', admin, async (req, res) => {
    const r = await tx(async (query) => {
      const x = one(
        await query(
          "UPDATE support_tickets SET status='resolved' WHERE id=$1 RETURNING id,status",
          [idParam(req)],
        ),
      );
      if (!x) fail(404, 'Ticket not found');
      await audit(query, req.user.id, 'ticket.resolve', x.id);
      return x;
    });
    sent(res, r);
  });
}
