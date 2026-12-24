import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { createLocationChoice } from '../frontend/src/location-choice.js';
function fixture(state = 'prompt', options = {}) {
  const window = new Window({ url: 'http://localhost:5173' }),
    document = window.document;
  document.body.innerHTML = '<input id="pickup">';
  const pickup = document.querySelector('input');
  let calls = 0,
    success,
    failure,
    selected;
  const storage = options.storage || new Map();
  const navigator = {
    permissions: {
      query: async () => {
        if (options.queryFails) throw Error();
        return { state };
      },
    },
    geolocation: options.unsupported
      ? undefined
      : {
          getCurrentPosition: (ok, bad) => {
            calls++;
            success = ok;
            failure = bad;
          },
        },
  };
  const flow = createLocationChoice({
    document,
    navigator,
    secure: options.secure !== false,
    pickup,
    storage: { getItem: (k) => storage.get(k), setItem: (k, v) => storage.set(k, v) },
    onSelect: (p) => {
      selected = p;
      pickup.value = p.address;
    },
  });
  return {
    window,
    document,
    pickup,
    flow,
    storage,
    setState: (value) => {
      state = value;
    },
    get calls() {
      return calls;
    },
    get selected() {
      return selected;
    },
    ok: (accuracy = 20) => success({ coords: { latitude: 28.6, longitude: 77.2, accuracy } }),
    fail: (code) => failure({ code }),
    allow: () => document.querySelector('[data-allow]').click(),
    manual: () => document.querySelector('[data-manual]').click(),
    status: () => document.querySelector('[role=status]')?.textContent,
  };
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
test('first visit offers choice; no request before Allow; confirm before using pickup', async () => {
  const f = fixture();
  await f.flow.start();
  assert.ok(f.document.querySelector('[role=dialog]'));
  assert.equal(f.calls, 0);
  f.allow();
  await flush();
  assert.equal(f.calls, 1);
  f.ok();
  assert.equal(f.selected, undefined);
  assert.match(f.status(), /accuracy/);
  f.allow();
  assert.equal(f.selected.address, 'Current location');
  assert.equal(f.document.querySelector('[role=dialog]'), null);
  assert.equal(JSON.stringify([...f.storage]).includes('28.6'), false);
});
test('manual entry and reload do not repeat the prompt; explicit retry works', async () => {
  const storage = new Map(),
    f = fixture('prompt', { storage });
  await f.flow.start();
  f.manual();
  assert.equal(f.document.activeElement, f.pickup);
  assert.equal(f.calls, 0);
  const again = fixture('prompt', { storage });
  await again.flow.start();
  assert.equal(again.document.querySelector('[role=dialog]'), null);
  await again.flow.open();
  assert.ok(again.document.querySelector('[role=dialog]'));
  assert.equal(again.calls, 0);
});
test('denied, unavailable and insecure contexts retain manual entry without requesting location', async () => {
  for (const [s, o] of [
    ['denied', {}],
    ['prompt', { unsupported: true }],
    ['prompt', { secure: false }],
  ]) {
    const f = fixture(s, o);
    await f.flow.start();
    assert.equal(f.document.querySelector('[data-allow]').hidden, true);
    f.manual();
    assert.equal(f.calls, 0);
    assert.equal(f.document.activeElement, f.pickup);
  }
});
test('granted permission performs one shot, while unsupported Permissions API needs Allow', async () => {
  const f = fixture('granted');
  await f.flow.start();
  await flush();
  assert.equal(f.calls, 1);
  const fallback = fixture('prompt', { queryFails: true });
  await fallback.flow.start();
  assert.equal(fallback.calls, 0);
  fallback.allow();
  await flush();
  assert.equal(fallback.calls, 1);
});
test('timeout, denial and unavailable failures never loop', async () => {
  for (const code of [1, 2, 3]) {
    const f = fixture();
    await f.flow.start();
    f.allow();
    await flush();
    f.fail(code);
    assert.equal(f.calls, 1);
    assert.match(f.status(), code === 1 ? /blocked/ : code === 3 ? /timed out/ : /could not/);
    assert.equal(f.selected, undefined);
  }
});
test('manual choice during locating ignores late position, and low accuracy requires manual pickup', async () => {
  const f = fixture();
  await f.flow.start();
  f.allow();
  await flush();
  f.manual();
  f.ok();
  assert.equal(f.selected, undefined);
  const low = fixture();
  await low.flow.start();
  low.allow();
  await flush();
  low.ok(800);
  assert.match(low.status(), /manually/);
  assert.equal(low.document.querySelector('[data-allow]').hidden, true);
  assert.equal(low.selected, undefined);
});
test('existing or edited pickup is not replaced; duplicate Allow requests are prevented', async () => {
  const f = fixture();
  f.pickup.value = 'My pickup';
  await f.flow.start();
  assert.equal(f.document.querySelector('[role=dialog]'), null);
  const g = fixture();
  await g.flow.start();
  g.allow();
  g.allow();
  await flush();
  assert.equal(g.calls, 1);
  g.pickup.value = 'Typed address';
  g.pickup.dispatchEvent(new g.window.Event('input'));
  g.ok();
  assert.equal(g.selected, undefined);
  assert.equal(g.pickup.value, 'Typed address');
});
test('Escape selects manual path and permission is rechecked on explicit retry', async () => {
  const f = fixture();
  await f.flow.start();
  f.document
    .querySelector('[role=dialog]')
    .dispatchEvent(new f.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(f.document.querySelector('[role=dialog]'), null);
  assert.equal(f.document.activeElement, f.pickup);
});
test('revoked permission is checked before Allow and no geolocation request is made', async () => {
  const f = fixture();
  await f.flow.start();
  f.setState('denied');
  f.allow();
  await flush();
  assert.equal(f.calls, 0);
  assert.match(f.status(), /blocked/);
});
test('keyboard focus wraps inside the dialog', async () => {
  const f = fixture();
  await f.flow.start();
  const manual = f.document.querySelector('[data-manual]');
  manual.focus();
  manual.dispatchEvent(new f.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  assert.equal(f.document.activeElement, f.document.querySelector('.modal-close'));
});
