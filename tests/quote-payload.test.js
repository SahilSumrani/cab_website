import assert from 'node:assert/strict';
import test from 'node:test';
import { createQuotePayload } from '../packages/ui/src/quote-payload.mjs';

test('quote payload excludes client-only serviceability while preserving route coordinates', () => {
  const route = {
    pickup: {
      address: 'Laxmi Nagar, Delhi, India',
      lat: 28.63,
      lng: 77.28,
      placeId: 'pickup-id',
      serviceable: true,
    },
    dropoff: { address: 'Punjabi Bagh, Delhi, India', lat: 28.67, lng: 77.13, serviceable: true },
  };
  assert.deepEqual(createQuotePayload(route), {
    pickup: { address: 'Laxmi Nagar, Delhi, India', lat: 28.63, lng: 77.28, placeId: 'pickup-id' },
    dropoff: { address: 'Punjabi Bagh, Delhi, India', lat: 28.67, lng: 77.13 },
  });
});
