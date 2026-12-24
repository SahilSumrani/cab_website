const KEY = 'mileway:booking-draft:v1',
  TTL = 10 * 60 * 1000;
const validPoint = (p) =>
  p &&
  typeof p.address === 'string' &&
  p.address.length > 0 &&
  p.address.length <= 250 &&
  Number.isFinite(p.lat) &&
  Math.abs(p.lat) <= 90 &&
  Number.isFinite(p.lng) &&
  Math.abs(p.lng) <= 180;
export function readDraft(storage, now = Date.now()) {
  try {
    const draft = JSON.parse(storage.getItem(KEY));
    if (
      draft?.version !== 1 ||
      !Number.isFinite(draft.createdAt) ||
      now < draft.createdAt ||
      now - draft.createdAt > TTL ||
      !validPoint(draft.pickup) ||
      !validPoint(draft.dropoff)
    ) {
      storage.removeItem(KEY);
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}
export function writeDraft(storage, places, now = Date.now()) {
  if (!validPoint(places.pickup) || !validPoint(places.dropoff)) return false;
  const clean = (p) => ({
    address: p.address,
    lat: p.lat,
    lng: p.lng,
    ...(typeof p.placeId === 'string' ? { placeId: p.placeId } : {}),
  });
  try {
    storage.setItem(
      KEY,
      JSON.stringify({
        version: 1,
        createdAt: now,
        pickup: clean(places.pickup),
        dropoff: clean(places.dropoff),
      }),
    );
    return true;
  } catch {
    return false;
  }
}
export function clearDraft(storage) {
  try {
    storage.removeItem(KEY);
  } catch {}
}
