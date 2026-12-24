import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFare } from '../backend/src/pricing.js';
const tariff = {
  base_paise: 6000,
  per_km_paise: 1000,
  per_minute_paise: 125,
  minimum_paise: 9000,
  booking_fee_paise: 0,
  version: 2,
};
test('road distance/time components sum exactly to total in paise, snapshot version and excluded extras exposed', () => {
  const fare = calculateFare(tariff, 10000, 1800);
  assert.equal(fare.totalPaise, 19750);
  assert.equal(
    Object.values(fare.components).reduce((a, b) => a + b, 0),
    fare.totalPaise,
  );
  assert.equal(fare.tariffVersion, 2);
  assert.deepEqual(fare.excluded, ['tolls', 'parking', 'taxes']);
});
test('minimum adjustment and fractional units preserve existing integer rounding', () => {
  const fare = calculateFare(tariff, 1, 1);
  assert.equal(fare.totalPaise, 9000);
  assert.equal(fare.components.distancePaise, 1);
  assert.equal(fare.components.timePaise, 3);
  assert.equal(fare.components.minimumAdjustmentPaise, 2996);
});
test('invalid tariff, route and overflowing total cannot generate a quote', () => {
  for (const [t, d, s] of [
    [{ ...tariff, base_paise: -1 }, 10, 10],
    [tariff, 0, 1],
    [tariff, 1, Infinity],
    [tariff, 1.2, 1],
    [{ ...tariff, per_km_paise: 1000000 }, 2147483647, 1],
  ])
    assert.throws(() => calculateFare(t, d, s), RangeError);
});
