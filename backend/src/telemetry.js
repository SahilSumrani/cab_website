export function metresBetween(a, b) {
  const r = Math.PI / 180;
  const x =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(Math.max(0, 1 - x)));
}
export function validateTelemetry(next, previous, now = Date.now()) {
  if (
    !Number.isSafeInteger(next.clientTs) ||
    next.clientTs > now + 10000 ||
    now - next.clientTs > 30000
  )
    return 'Location timestamp is stale or invalid';
  if (next.accuracy > 100) return 'Location accuracy is too low; wait for a better GPS signal';
  if (previous && next.clientTs <= previous.clientTs) return 'Older location ignored';
  if (previous && next.sessionId === previous.sessionId && next.seq <= previous.seq)
    return 'Older location ignored';
  if (previous && now - Date.parse(previous.recordedAt) < 30000) {
    const seconds = (next.clientTs - previous.clientTs) / 1000;
    const travel = metresBetween(previous, next) - previous.accuracy - next.accuracy;
    if (seconds > 0 && travel / seconds > 70)
      return 'Location jump rejected; wait for a stable GPS signal';
  }
  return null;
}
// Compare and write atomically: a delayed request cannot overwrite a newer point.
export const storeTelemetryLua = `
local old = redis.call('GET', KEYS[1])
if old then
  local p = cjson.decode(old)
  local n = cjson.decode(ARGV[1])
  if p.driverId == n.driverId and p.clientTs and p.clientTs >= n.clientTs then return 0 end
  if p.driverId == n.driverId and p.sessionId == n.sessionId and p.seq and p.seq >= n.seq then return 0 end
end
redis.call('SET', KEYS[1], ARGV[1], 'EX', 30)
return 1`;
