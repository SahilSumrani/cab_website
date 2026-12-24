import { q, tx, one, parse, uuid, fail, auth, hash, guestCookie, limit, event } from '../core.js';
import { z } from 'zod';
export function registerRidesRoutes(
  api,
  {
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
  },
) {
  api.post('/rides', customer, async (req, res) => {
    await limit('bookings-user:' + req.user.id, 5, 60);
    const { quoteId } = parse(z.strictObject({ quoteId: uuid }), req.body);
    const g = req.cookies[guestCookie];
    if (!/^[a-f0-9]{64}$/.test(g || '')) fail(409, 'Quote session missing; get a new quote');
    const r = await tx(async (query) => {
      await expire(query);
      const quote = one(
        await query(
          'SELECT *,expires_at>now() AS valid FROM quotes WHERE id=$1 AND guest_hash=$2 FOR UPDATE',
          [quoteId, hash(g)],
        ),
      );
      if (!quote) fail(404, 'Quote not found');
      const old = one(
        await query('SELECT id,customer_id,status,deadline FROM rides WHERE quote_id=$1', [
          quoteId,
        ]),
      );
      if (old) {
        if (old.customer_id !== req.user.id) fail(409, 'Quote already used');
        return old;
      }
      if (!quote.valid) fail(409, 'Quote expired; obtain a fresh estimate');
      const target = one(
        await query(
          'SELECT id,status,deadline FROM rides WHERE customer_id=$1 AND status=ANY($2)',
          [req.user.id, active],
        ),
      );
      if (target) fail(409, 'You already have an active booking');
      const ride = one(
        await query(
          'INSERT INTO rides(customer_id,quote_id) VALUES($1,$2) RETURNING id,status,deadline',
          [req.user.id, quoteId],
        ),
      );
      await event(query, ride.id, req.user.id, 'pending');
      return ride;
    });
    sent(res, r, 201);
  });
  api.get('/rides', customer, async (req, res) => {
    await expire();
    const p = parse(pagination, req.query);
    sent(
      res,
      (
        await q(
          rideSelect + ' WHERE r.customer_id=$1 ORDER BY r.created_at DESC LIMIT $2 OFFSET $3',
          [req.user.id, p.limit, p.offset],
        )
      ).rows,
    );
  });
  api.get('/rides/:id', auth(), async (req, res) => {
    await expire();
    sent(res, await visibleRide(idParam(req), req.user));
  });
  api.get('/rides/:id/events', auth(), async (req, res) => {
    await visibleRide(idParam(req), req.user);
    sent(
      res,
      (
        await q('SELECT action,created_at FROM ride_events WHERE ride_id=$1 ORDER BY id', [
          idParam(req),
        ])
      ).rows,
    );
  });
  api.post('/rides/:id/cancel', customer, async (req, res) => {
    const b = parse(z.strictObject({ reason: text(250) }), req.body);
    sent(
      res,
      await transition(
        idParam(req),
        req.user,
        ['pending', 'accepted', 'assigned', 'driver_accepted', 'arrived'],
        'cancelled',
        b.reason,
      ),
    );
  });
  api.post('/rides/:id/rating', customer, async (req, res) => {
    const b = parse(
      z.strictObject({
        stars: z.number().int().min(1).max(5),
        feedback: z.string().max(500).default(''),
      }),
      req.body,
    );
    const r = one(
      await q(
        "INSERT INTO ratings(ride_id,stars,feedback) SELECT id,$3,$4 FROM rides WHERE id=$1 AND customer_id=$2 AND status='completed' ON CONFLICT(ride_id) DO NOTHING RETURNING *",
        [idParam(req), req.user.id, b.stars, b.feedback],
      ),
    );
    if (!r) fail(409, 'Only completed unrated rides can be rated');
    sent(res, r, 201);
  });
}
