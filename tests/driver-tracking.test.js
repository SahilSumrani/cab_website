import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { createDriverTracking } from '../frontend/src/driver-tracking.js';
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
test('one GPS watch, throttled updates, latest timestamp/sequence and stop cleanup', async () => {
  const window = new Window();
  let success,
    watchCount = 0,
    clears = 0,
    clock = 1800000000000;
  const sent = [];
  const tracker = createDriverTracking({
    document: window.document,
    navigator: {
      geolocation: {
        watchPosition(fn) {
          success = fn;
          return ++watchCount;
        },
        clearWatch() {
          clears++;
        },
      },
    },
    send: async (data) => sent.push(data),
    onStatus() {},
    now: () => clock,
    sessionId: () => 'mock-session',
  });
  tracker.start();
  tracker.start();
  assert.equal(watchCount, 1);
  const sample = () => ({
    timestamp: clock,
    coords: { latitude: 28.6, longitude: 77.2, accuracy: 10, heading: null },
  });
  await success(sample());
  await success(sample());
  assert.equal(sent.length, 1);
  assert.equal(sent[0].seq, 1);
  clock += 3000;
  await success({ ...sample(), coords: { ...sample().coords, accuracy: 500 } });
  assert.equal(sent.length, 1);
  await success(sample());
  assert.equal(sent.length, 2);
  assert.equal(sent[1].seq, 2);
  tracker.stop();
  clock += 3000;
  await success(sample());
  assert.equal(sent.length, 2);
  assert.equal(clears, 1);
  tracker.dispose();
});
test('denial stops sharing and assignment/auth loss stops rather than retrying', async () => {
  const window = new Window();
  let success,
    failure,
    clears = 0,
    status;
  const tracker = createDriverTracking({
    document: window.document,
    navigator: {
      geolocation: {
        watchPosition(a, b) {
          success = a;
          failure = b;
          return 1;
        },
        clearWatch() {
          clears++;
        },
      },
    },
    send: async () => {
      const e = new Error();
      e.status = 403;
      throw e;
    },
    onStatus: (text, active) => (status = active),
    now: () => 1800000000000,
    sessionId: () => 'mock-session',
  });
  tracker.start();
  failure({ code: 1 });
  assert.equal(status, false);
  assert.equal(clears, 1);
  tracker.start();
  await success({
    timestamp: 1800000000000,
    coords: { latitude: 28.6, longitude: 77.2, accuracy: 10, heading: null },
  });
  await flush();
  assert.equal(status, false);
  assert.equal(clears, 2);
  tracker.dispose();
});
test('hidden tab clears watch and returning visible resumes without duplicate watchers', () => {
  const window = new Window();
  let visible = 'visible',
    watches = 0,
    clears = 0;
  Object.defineProperty(window.document, 'visibilityState', { get: () => visible });
  const tracker = createDriverTracking({
    document: window.document,
    navigator: {
      geolocation: {
        watchPosition() {
          return ++watches;
        },
        clearWatch() {
          clears++;
        },
      },
    },
    send: async () => {},
    onStatus() {},
    sessionId: () => 'mock-session',
  });
  tracker.start();
  visible = 'hidden';
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  assert.equal(clears, 1);
  visible = 'visible';
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  assert.equal(watches, 2);
  tracker.dispose();
  assert.equal(clears, 2);
});
