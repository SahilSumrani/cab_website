import test from 'node:test';
import assert from 'node:assert/strict';
import { probePlaces } from '../backend/scripts/test-places-key.mjs';
test('probe does not send without an operator-supplied value', async () => {
  assert.equal(
    (
      await probePlaces(undefined, () => {
        throw new Error('must not call');
      })
    ).tested,
    false,
  );
});
test('mocked probe sends only fixed Places request and never returns credentials/provider body', async () => {
  const result = await probePlaces('SYNTHETIC-NOT-A-KEY', async (url, options) => {
    assert.equal(url, 'https://places.googleapis.com/v1/places:autocomplete');
    assert.equal(options.headers['X-Goog-Api-Key'], 'SYNTHETIC-NOT-A-KEY');
    return {
      ok: false,
      status: 403,
      json: async () => ({ error: { message: 'SYNTHETIC-NOT-A-KEY' } }),
    };
  });
  assert.deepEqual(result, { tested: true, httpStatus: 403, placesWorks: false });
  assert.ok(!JSON.stringify(result).includes('SYNTHETIC'));
});
