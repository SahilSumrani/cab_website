import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requireServiceArea, pointWithinServiceArea } from '../backend/src/service-area.js';
test('empty or disabled coverage is configuration failure, not outside coverage', async () => {
  for (const fn of [
    (q) => requireServiceArea(q),
    (q) => pointWithinServiceArea(q, { lat: 28, lng: 77 }),
  ])
    await assert.rejects(
      fn(async () => ({ rows: [{ configured: false, ok: false }] })),
      (e) => e.status === 503 && e.message.includes('not configured'),
    );
});
test('configured inside and outside results remain enforced with longitude first', async () => {
  for (const ok of [true, false]) {
    const result = await pointWithinServiceArea(
      async (sql, args) => {
        assert.deepEqual(args, [77.2, 28.6]);
        assert.match(sql, /ST_Covers/);
        return { rows: [{ configured: true, ok }] };
      },
      { lat: 28.6, lng: 77.2 },
    );
    assert.equal(result, ok);
  }
});
test('configured zones allow details lookup to proceed', async () => {
  await requireServiceArea(async () => ({ rows: [{ configured: true }] }));
});
