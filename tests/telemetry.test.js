import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTelemetry } from '../backend/src/telemetry.js';
const now = 1800000000000;
const sample = {
  lat: 28.6,
  lng: 77.2,
  accuracy: 10,
  sessionId: 'mock-session',
  seq: 3,
  clientTs: now,
};
test('ordered accurate sample accepted; stale, future, duplicate and inaccurate points rejected', () => {
  const previous = {
    ...sample,
    seq: 2,
    clientTs: now - 3000,
    recordedAt: new Date(now - 3000).toISOString(),
  };
  assert.equal(validateTelemetry(sample, previous, now), null);
  for (const next of [
    { ...sample, clientTs: now - 31000 },
    { ...sample, clientTs: now + 11000 },
    { ...sample, seq: 1 },
    { ...sample, clientTs: now - 3000 },
    { ...sample, accuracy: 500 },
  ])
    assert.ok(validateTelemetry(next, previous, now));
});
test('new browser session still cannot overwrite newer timestamp or jump across city', () => {
  const previous = {
    ...sample,
    sessionId: 'previous-session',
    clientTs: now - 3000,
    recordedAt: new Date(now - 3000).toISOString(),
  };
  assert.ok(validateTelemetry({ ...sample, lng: 78.2 }, previous, now));
  assert.ok(validateTelemetry({ ...sample, clientTs: now - 4000 }, previous, now));
  assert.equal(validateTelemetry({ ...sample, seq: 0 }, previous, now), null);
});
