import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, requestOtp } from '../frontend/src/otp.js';
test('blank and invalid numbers never reach the provider or API', async () => {
  for (const value of ['', '   ', '+91', '1234', '+15551234567']) {
    let calls = 0;
    await assert.rejects(
      requestOtp(value, {
        fetcher: async () => {
          calls++;
        },
      }),
      /valid Indian/,
    );
    assert.equal(calls, 0);
  }
});
test('strict input accepts ten digits only and normalizes storage format', () => {
  assert.equal(normalizePhone('9876543210'), '+919876543210');
  for (const value of [
    '98765 43210',
    '+919876543210',
    '+91 (98765) 43210',
    '98765432101',
    '98765abc10',
  ])
    assert.throws(() => normalizePhone(value), /exactly 10/);
});

test('successful mocked WhatsApp request preserves cookies and challenge', async () => {
  let calls = 0;
  const result = await requestOtp('9876543210', {
    fetcher: async (url, opts) => {
      calls++;
      assert.equal(url, '/api/v1/auth/otp/request');
      assert.equal(opts.credentials, 'include');
      assert.equal(opts.headers['X-Cab-Request'], '1');
      assert.deepEqual(JSON.parse(opts.body), { phone: '9876543210', channel: 'whatsapp' });
      return new Response(JSON.stringify({ challengeId: 'fixture-challenge' }), { status: 201 });
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.challengeId, 'fixture-challenge');
});
test('proxy and configuration errors are actionable without exposing response secrets', async () => {
  for (const status of [500, 502, 503, 429]) {
    await assert.rejects(
      requestOtp('9876543210', {
        fetcher: async () => new Response('upstream-sensitive-detail', { status }),
      }),
      (err) => !err.message.includes('sensitive') && !err.message.includes('Request failed'),
    );
  }
});
test('network failures and malformed successes do not advance to code input', async () => {
  await assert.rejects(
    requestOtp('9876543210', {
      fetcher: async () => {
        throw Error('private upstream');
      },
    }),
    /Cannot reach/,
  );
  await assert.rejects(
    requestOtp('9876543210', { fetcher: async () => new Response('{}') }),
    /invalid verification response/,
  );
});
