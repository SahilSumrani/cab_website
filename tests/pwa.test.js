import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { notificationStatus } from '../frontend/src/pwa.js';
test('notification permission states never claim active push delivery without a sender', () => {
  const base = { navigator: { serviceWorker: {} }, secure: true, pushSupported: true };
  assert.match(notificationStatus({ ...base, Notification: { permission: 'denied' } }), /blocked/);
  assert.match(
    notificationStatus({ ...base, Notification: { permission: 'granted' } }),
    /requires server setup/,
  );
  assert.match(
    notificationStatus({ ...base, Notification: { permission: 'default' } }),
    /No notification permission is requested/,
  );
  assert.match(
    notificationStatus({ ...base, secure: false, Notification: { permission: 'default' } }),
    /does not support/,
  );
});
test('service worker bypasses API/mutations and never caches signed-in navigation', async () => {
  const events = {};
  const calls = [];
  const response = { private: true };
  vm.runInNewContext(readFileSync('frontend/public/sw.js', 'utf8'), {
    self: {
      location: { origin: 'https://mileway.test' },
      addEventListener: (name, fn) => (events[name] = fn),
    },
    URL,
    fetch: async (request) => {
      calls.push(request.url);
      return response;
    },
    caches: { match: async (path) => ({ offline: path }) },
  });
  for (const request of [
    { url: 'https://mileway.test/api/v1/me', method: 'GET' },
    { url: 'https://mileway.test/api/v1/rides', method: 'POST' },
    { url: 'https://mileway.test/socket.io/', method: 'GET' },
  ]) {
    events.fetch({
      request,
      respondWith() {
        throw new Error('Sensitive request must bypass worker');
      },
    });
  }
  let result;
  events.fetch({
    request: { url: 'https://mileway.test/profile/', method: 'GET', mode: 'navigate' },
    respondWith: (promise) => (result = promise),
  });
  assert.equal(await result, response);
  assert.equal(calls.length, 1);
});
