import { q, tx, one, fail, event, audit } from '../core.js';
import { sendRidePush } from '../push.js';
export const active = [
  'pending',
  'accepted',
  'assigned',
  'driver_accepted',
  'arrived',
  'in_progress',
];
export const trackable = ['assigned', 'driver_accepted', 'arrived', 'in_progress'];
export async function expire(query = q) {
  await query(
    "WITH x AS (UPDATE rides SET status='expired',updated_at=now() WHERE status IN ('pending','accepted') AND deadline<=now() RETURNING id) INSERT INTO ride_events(ride_id,action) SELECT id,'expired' FROM x",
  );
}
export const rideSelect =
  'SELECT r.id,r.customer_id,r.driver_id,r.vehicle_id,r.status,r.deadline,r.created_at,r.updated_at,r.completed_at,r.cancel_reason,q.pickup,q.dropoff,q.distance_m,q.duration_s,q.fare_paise,q.encoded_polyline,c.name AS category,d.name AS driver_name,v.model AS vehicle_model,v.registration FROM rides r JOIN quotes q ON q.id=r.quote_id JOIN categories c ON c.id=q.category_id LEFT JOIN users d ON d.id=r.driver_id LEFT JOIN vehicles v ON v.id=r.vehicle_id';
export async function visibleRide(id, u) {
  const r = one(await q(rideSelect + ' WHERE r.id=$1', [id]));
  if (!r || !(u.role === 'admin' || u.id === r.customer_id || u.id === r.driver_id))
    fail(404, 'Ride not found');
  return r;
}
export async function transition(id, u, allowed, to, reason = null) {
  const updated = await tx(async (query) => {
    await expire(query);
    const r = one(await query('SELECT * FROM rides WHERE id=$1 FOR UPDATE', [id]));
    if (!r || !(u.role === 'admin' || u.id === r.customer_id || u.id === r.driver_id))
      fail(404, 'Ride not found');
    if (!allowed.includes(r.status)) fail(409, 'Invalid ride status transition');
    const updated = one(
      await query(
        "UPDATE rides SET status=$2,updated_at=now(),cancel_reason=$3,completed_at=CASE WHEN $2='completed' THEN now() ELSE completed_at END WHERE id=$1 RETURNING id,status,deadline",
        [id, to, reason],
      ),
    );
    await event(query, id, u.id, to);
    if (u.role === 'admin') await audit(query, u.id, 'ride.' + to, id);
    return updated;
  });
  void sendRidePush(q, id, to).catch((error) =>
    console.error('Ride push failed:', error.code || error.name),
  );
  return updated;
}
export async function tracking(id, u) {
  const r = one(await q('SELECT id,customer_id,driver_id,status FROM rides WHERE id=$1', [id]));
  if (!r || !(u.role === 'admin' || u.id === r.customer_id || u.id === r.driver_id))
    fail(404, 'Ride not found');
  if (!trackable.includes(r.status)) return { status: r.status, location: null };
  const raw = await redis.get('gps:' + id);
  const loc = raw ? JSON.parse(raw) : null;
  return { status: r.status, location: loc?.driverId === r.driver_id ? loc : null };
}
