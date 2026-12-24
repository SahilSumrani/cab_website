import test from 'node:test';
import assert from 'node:assert/strict';
import { allowedOriginSet, mutationSourceAllowed } from '../backend/src/security.js';

test('production origins are exact HTTPS origins, including the configured preview', () => {
  const allowed = allowedOriginSet(
    'https://rider.example',
    ' https://driver.example/,https://admin.example ',
    true,
  );
  assert.equal(allowed.has('https://rider.example'), true);
  assert.equal(allowed.has('https://driver.example'), true);
  assert.equal(allowed.has('http://localhost:3000'), false);
  assert.equal(mutationSourceAllowed('https://admin.example', 'cross-site', allowed), true);
  assert.equal(
    mutationSourceAllowed('https://admin.example.attacker.test', 'cross-site', allowed),
    false,
  );
  assert.equal(mutationSourceAllowed(undefined, 'cross-site', allowed), false);
  assert.equal(mutationSourceAllowed(undefined, 'same-origin', allowed), true);
});

test('wildcards, credentials, paths and plaintext production origins fail closed', () => {
  for (const origin of [
    '*',
    'http://rider.example',
    'https://user:pass@rider.example',
    'https://rider.example/path',
    'https://rider.example?x=1',
  ]) {
    assert.throws(() => allowedOriginSet(origin, '', true));
  }
  assert.throws(() =>
    allowedOriginSet('https://rider.example', 'https://other.example/path', true),
  );
  assert.equal(
    allowedOriginSet('http://localhost:3000', '', false).has('http://localhost:3001'),
    true,
  );
});
