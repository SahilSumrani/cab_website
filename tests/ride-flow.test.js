import { normalizePhone } from '../frontend/src/otp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { mountRideChoices, vehicles, money } from '../frontend/src/ride-choice.js';
const flush = () => new Promise((resolve) => setTimeout(resolve, 10));
test('route → skeleton → quoted vehicle → review → phone; no OTP or booking is sent', async () => {
  const window = new Window({ url: 'http://localhost:5173/booking/' });
  const doc = window.document;
  doc.write(readFileSync('frontend/index.html', 'utf8'));
  const selections = {};
  const calls = [];
  let resolveQuote;
  const source = readFileSync('frontend/src/main.js', 'utf8')
    .replace(/^import .*;\r?\n/gm, '')
    .replaceAll('import.meta.env.VITE_API_URL', "''")
    .replaceAll('import.meta.env.VITE_DEMO_MODE', "'false'")
    .replaceAll('import.meta.env.VITE_GOOGLE_MAPS_BROWSER_KEY', "''");
  const start = new Function(
    'document',
    'window',
    'navigator',
    'sessionStorage',
    'localStorage',
    'fetch',
    'mountRideChoices',
    'vehicles',
    'money',
    'createPlacesClient',
    'mountPlacePicker',
    'createLocationChoice',
    'mountRouteMap',
    'normalizePhone',
    'addNotificationSettings',
    'readDraft',
    'writeDraft',
    'clearDraft',
    'bindPhoneInput',
    source,
  );
  start(
    doc,
    window,
    window.navigator,
    window.sessionStorage,
    window.localStorage,
    async (path, options) => {
      calls.push({ path, body: options.body ? JSON.parse(options.body) : null });
      if (path.endsWith('/me'))
        return { ok: false, status: 401, json: async () => ({ error: 'Login required' }) };
      assert.ok(path.endsWith('/quotes'), 'test must never send OTP or booking');
      return new Promise((resolve) => (resolveQuote = resolve));
    },
    mountRideChoices,
    vehicles,
    money,
    () => {},
    ({ input, onSelect }) => {
      selections[input.id] = onSelect;
      return { invalidate() {} };
    },
    () => ({ start() {}, open() {} }),
    () => ({ dispose() {}, ready: Promise.resolve() }),
    normalizePhone,
    () => {},
    () => null,
    () => true,
    () => {},
    () => {},
  );
  for (const [id, address] of [
    ['pickupInput', 'Test pickup'],
    ['dropoffInput', 'Test destination'],
  ]) {
    doc.getElementById(id).value = address;
    selections[id]({ address, lat: 28.6, lng: 77.2 });
  }
  doc.getElementById('findRide').click();
  assert.equal(doc.querySelectorAll('.fare-skeleton').length, 3);
  resolveQuote({
    ok: true,
    status: 200,
    json: async () => ({
      options: [
        {
          category: 'sedan',
          name: 'Sedan',
          seats: 4,
          farePaise: 12345,
          components: {
            basePaise: 6000,
            distancePaise: 4000,
            timePaise: 2345,
            bookingFeePaise: 0,
            minimumAdjustmentPaise: 0,
          },
          quoteId: 'mock-only',
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        },
      ],
    }),
  });
  await flush();
  doc.querySelector('.vehicle-row:not(:disabled)').click();
  assert.equal(doc.getElementById('modalTitle').textContent, 'Review your ride');
  assert.equal(doc.getElementById('reviewPickup').value, 'Test pickup');
  assert.ok(doc.querySelector('.ride-review').textContent.includes('₹123.45'));
  assert.ok(doc.querySelector('.fare-breakdown').textContent.includes('Travel time'));
  assert.ok(doc.querySelector('.fare-breakdown').textContent.includes('₹23.45'));
  assert.ok(
    doc.querySelector('.ride-review').textContent.includes('Online payment is not available'),
  );
  doc.querySelector('.ride-review .modal-action').click();
  await flush();
  assert.ok(doc.getElementById('phoneInput'));
  assert.equal(calls.length, 2);
  doc.getElementById('modalClose').click();
  assert.equal(doc.body.style.overflow, '');
  assert.equal(doc.querySelectorAll('.ride-date').length, 0);
});

for (const expiresDuringLogin of [false, true])
  test(
    expiresDuringLogin
      ? 'expiry during mocked OTP login requires a fresh quote without booking'
      : 'mocked OTP verification requires a separate Request ride action and uses server deadline',
    async () => {
      const window = new Window({ url: 'http://localhost:5173/booking/' }),
        doc = window.document;
      doc.write(readFileSync('frontend/index.html', 'utf8'));
      const quote = {
        category: 'sedan',
        name: 'Sedan',
        seats: 4,
        farePaise: 12345,
        quoteId: 'mock-only',
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      };
      const selections = {},
        calls = [];
      const source = readFileSync('frontend/src/main.js', 'utf8')
        .replace(/^import .*;\r?\n/gm, '')
        .replaceAll('import.meta.env.VITE_API_URL', "''")
        .replaceAll('import.meta.env.VITE_GOOGLE_MAPS_BROWSER_KEY', "''");
      const start = new Function(
        'document',
        'window',
        'navigator',
        'sessionStorage',
        'localStorage',
        'fetch',
        'mountRideChoices',
        'vehicles',
        'money',
        'createPlacesClient',
        'mountPlacePicker',
        'createLocationChoice',
        'mountRouteMap',
        'normalizePhone',
        'addNotificationSettings',
        'readDraft',
        'writeDraft',
        'clearDraft',
        'bindPhoneInput',
        source,
      );
      start(
        doc,
        window,
        window.navigator,
        window.sessionStorage,
        window.localStorage,
        async (path, options) => {
          calls.push(path);
          let data,
            status = 200;
          if (path.endsWith('/quotes')) data = { options: [quote] };
          else if (path.endsWith('/me')) {
            status = 401;
            data = { error: 'Login required' };
          } else if (path.endsWith('/auth/otp/request')) data = { challengeId: 'mock-challenge' };
          else if (path.endsWith('/auth/otp/verify')) data = { user: { role: 'customer' } };
          else if (path.endsWith('/rides'))
            data = { id: 'mock-ride', deadline: new Date(Date.now() + 120000).toISOString() };
          else throw new Error('Unexpected mocked endpoint');
          return { ok: status < 400, status, json: async () => data };
        },
        mountRideChoices,
        vehicles,
        money,
        () => {},
        ({ input, onSelect }) => {
          selections[input.id] = onSelect;
          return { invalidate() {} };
        },
        () => ({ start() {}, open() {} }),
        () => ({ dispose() {}, ready: Promise.resolve() }),
        normalizePhone,
        () => {},
        () => null,
        () => true,
        () => {},
        () => {},
      );
      for (const [id, address] of [
        ['pickupInput', '<img src=x> test pickup'],
        ['dropoffInput', 'Test drop'],
      ]) {
        doc.getElementById(id).value = address;
        selections[id]({ address, lat: 28.6, lng: 77.2 });
      }
      doc.getElementById('findRide').click();
      await flush();
      doc.querySelector('.vehicle-row:not(:disabled)').click();
      doc.querySelector('.ride-review .modal-action').click();
      await flush();
      doc.getElementById('phoneInput').value = '9876543210';
      doc.getElementById('sendCode').click();
      await flush();
      if (expiresDuringLogin) quote.expiresAt = new Date(Date.now() - 1000).toISOString();
      doc.getElementById('otpInput').value = '111111';
      doc.getElementById('verifyCode').click();
      await flush();
      assert.equal(
        calls.filter((path) => path.endsWith('/rides')).length,
        0,
        'verification must not book',
      );
      if (expiresDuringLogin) {
        assert.match(doc.getElementById('rideStage').textContent, /expired/);
      } else {
        const button = doc.querySelector('#modalContent .modal-action');
        assert.equal(button.textContent, 'Request ride');
        button.click();
        await flush();
        assert.equal(calls.filter((path) => path.endsWith('/rides')).length, 1);
        assert.equal(doc.getElementById('modalTitle').textContent, 'Request received');
        assert.equal(
          doc.querySelectorAll('#modalContent img').length,
          0,
          'addresses must remain text',
        );
        assert.match(doc.querySelector('.confirmation-countdown').textContent, /^[12]:/);
      }
      doc.getElementById('modalClose').click();
    },
  );
