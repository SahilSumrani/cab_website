import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { readDraft, writeDraft, clearDraft } from '../frontend/src/booking-draft.js';
test('booking draft is tab-scoped, expires, and contains no quote/session/phone data', () => {
  const storage = new Window().sessionStorage,
    point = { address: 'Test pickup', lat: 28.6, lng: 77.2 };
  assert.equal(
    writeDraft(storage, { pickup: point, dropoff: { ...point, address: 'Test drop' } }, 1000),
    true,
  );
  assert.equal(readDraft(storage, 1001).pickup.address, 'Test pickup');
  assert.deepEqual(Object.keys(readDraft(storage, 1001)).sort(), [
    'createdAt',
    'dropoff',
    'pickup',
    'version',
  ]);
  assert.equal(readDraft(storage, 601001), null);
  assert.equal(
    writeDraft(storage, { pickup: { ...point, lat: Infinity }, dropoff: point }),
    false,
  );
  writeDraft(storage, { pickup: point, dropoff: point });
  clearDraft(storage);
  assert.equal(readDraft(storage), null);
});
