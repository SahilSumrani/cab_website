import test from 'node:test';
import assert from 'node:assert/strict';
import { providerFailure } from '../backend/src/provider-errors.js';
test('Google key restriction and disabled API failures identify the service without exposing provider data', () => {
  for (const [reason, pattern] of [
    ['API_KEY_SERVICE_BLOCKED', /key API restrictions/],
    ['SERVICE_DISABLED', /not enabled/],
    ['BILLING_DISABLED', /billing/],
  ]) {
    const result = providerFailure(
      'https://routes.googleapis.com/directions/v2:computeRoutes',
      403,
      { error: { message: 'SECRET', details: [{ reason, metadata: { key: 'SECRET' } }] } },
    );
    assert.equal(result.status, 503);
    assert.match(result.message, pattern);
    assert.ok(!JSON.stringify(result).includes('SECRET'));
  }
});
test('provider URLs and raw messages never reach the fallback', () => {
  const result = providerFailure('https://control.msg91.com/api/v5/otp?otp=SECRET', 401, {
    error: 'SECRET',
  });
  assert.ok(!JSON.stringify(result).includes('SECRET'));
  assert.match(result.message, /Verification provider/);
});
