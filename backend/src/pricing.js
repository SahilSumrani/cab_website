// Integer paise only. Quote snapshots, not browser values, are authoritative.
export function calculateFare(tariff, distanceM, durationS) {
  for (const key of [
    'base_paise',
    'per_km_paise',
    'per_minute_paise',
    'minimum_paise',
    'booking_fee_paise',
  ]) {
    if (!Number.isSafeInteger(tariff[key]) || tariff[key] < 0)
      throw new RangeError('Invalid tariff');
  }
  if (
    !Number.isSafeInteger(distanceM) ||
    distanceM <= 0 ||
    !Number.isSafeInteger(durationS) ||
    durationS <= 0
  )
    throw new RangeError('Invalid road route');
  const components = {
    basePaise: tariff.base_paise,
    distancePaise: Math.ceil((distanceM * tariff.per_km_paise) / 1000),
    timePaise: Math.ceil((durationS * tariff.per_minute_paise) / 60),
    bookingFeePaise: tariff.booking_fee_paise,
  };
  const subtotal = Object.values(components).reduce((a, b) => a + b, 0);
  components.minimumAdjustmentPaise = Math.max(0, tariff.minimum_paise - subtotal);
  const totalPaise = subtotal + components.minimumAdjustmentPaise;
  if (!Number.isSafeInteger(totalPaise) || totalPaise > 2147483647)
    throw new RangeError('Fare exceeds limit');
  return {
    totalPaise,
    components,
    tariffVersion: tariff.version,
    currency: 'INR',
    excluded: ['tolls', 'parking', 'taxes'],
  };
}
