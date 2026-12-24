import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { createPlacesClient, mountPlacePicker } from '../frontend/src/place-picker.js';
const flush = () => new Promise((r) => setTimeout(r, 10));
function setup(request) {
  const w = new Window();
  const d = w.document;
  d.body.innerHTML =
    '<label><input id="pickup"><div id="results"></div></label><input id="other">';
  const input = d.querySelector('input'),
    box = d.querySelector('#results');
  let selected = null,
    invalidations = 0,
    n = 0;
  const picker = mountPlacePicker({
    input,
    box,
    request,
    debounceMs: 0,
    uuid: () => `token-${++n}`,
    onSelect: (p) => (selected = p),
    onInvalidate: () => invalidations++,
  });
  input.focus();
  return {
    w,
    d,
    input,
    box,
    picker,
    get selected() {
      return selected;
    },
    get invalidations() {
      return invalidations;
    },
    type: (value) => {
      input.value = value;
      input.dispatchEvent(new w.Event('input'));
    },
    key: (key) =>
      input.dispatchEvent(
        new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      ),
    status: () => d.querySelector('[role=status]').textContent,
  };
}
const fixture = [{ placeId: 'test-airport', text: 'IGI Airport — Terminal fixture' }];
test('IGI suggestions use existing endpoints, cookies/header and same token through keyboard details selection', async () => {
  const calls = [];
  const client = createPlacesClient({
    fetcher: async (url, opts) => {
      calls.push({ url, ...opts, body: JSON.parse(opts.body) });
      return new Response(
        JSON.stringify(
          url.endsWith('autocomplete')
            ? fixture
            : { lat: 28.5, lng: 77.1, address: 'Selected fixture', serviceable: true },
        ),
      );
    },
  });
  const f = setup(client);
  f.type('IGI Airport');
  assert.match(f.status(), /Searching/);
  await flush();
  assert.equal(f.box.children.length, 1);
  assert.equal(f.input.getAttribute('aria-expanded'), 'true');
  f.key('ArrowDown');
  f.key('Enter');
  await flush();
  assert.equal(f.selected.address, 'Selected fixture');
  assert.equal(f.input.value, 'Selected fixture');
  assert.equal(calls[0].url, '/api/v1/places/autocomplete');
  assert.equal(calls[1].url, '/api/v1/places/details');
  assert.equal(calls[0].body.sessionToken, calls[1].body.sessionToken);
  assert.equal(calls[0].credentials, 'include');
  assert.equal(calls[0].headers['X-Cab-Request'], '1');
});
test('empty/error/rate-limited/provider-unconfigured responses are visible and never fake results', async () => {
  for (const response of [
    () => new Response('[]'),
    () => new Response('{}', { status: 429 }),
    () => new Response('{}', { status: 503 }),
    () => new Response('{}', { status: 502 }),
    () => new Response('{"code":"BACKEND_UNAVAILABLE"}', { status: 503 }),
  ]) {
    const f = setup(createPlacesClient({ fetcher: async () => response() }));
    f.type('IGI Airport');
    await flush();
    assert.equal(f.box.children.length, 0);
    assert.match(f.status(), /No addresses|Too many|not configured|unavailable/);
  }
});
test('offline and malformed successful responses are explained without leaking upstream content', async () => {
  for (const fetcher of [
    async () => {
      throw Error('sensitive-details');
    },
    async () => new Response('{}'),
    async () => new Response('[{"text":"x"}]'),
  ]) {
    const f = setup(createPlacesClient({ fetcher }));
    f.type('Noida');
    await flush();
    assert.match(f.status(), /cannot connect|invalid response/);
    assert.equal(f.status().includes('sensitive'), false);
  }
});
test('stale autocomplete responses cannot replace newer input; debounce skips short input', async () => {
  const pending = [];
  const f = setup((path, body) => new Promise((resolve) => pending.push({ body, resolve })));
  f.type('I');
  await flush();
  assert.equal(pending.length, 0);
  f.type('IGI');
  await flush();
  f.type('Noida');
  await flush();
  pending[1].resolve([{ placeId: 'noida', text: 'Noida fixture' }]);
  await flush();
  pending[0].resolve(fixture);
  await flush();
  assert.match(f.box.textContent, /Noida/);
  assert.doesNotMatch(f.box.textContent, /IGI/);
});
test('editing pickup invalidates selection and in-flight place details', async () => {
  let details;
  const f = setup(async (path) =>
    path.endsWith('autocomplete') ? fixture : await new Promise((r) => (details = r)),
  );
  f.type('IGI Airport');
  await flush();
  f.key('ArrowDown');
  f.key('Enter');
  f.type('New address');
  details({ lat: 28, lng: 77, address: 'Old fixture', serviceable: true });
  await flush();
  assert.equal(f.selected, null);
  assert.equal(f.input.value, 'New address');
  assert.equal(f.invalidations, 2);
});
test('unserviceable details are rejected, touch-style selection works and Escape closes list', async () => {
  const f = setup(async (path) =>
    path.endsWith('autocomplete')
      ? fixture
      : { lat: 28, lng: 77, address: 'Outside fixture', serviceable: false },
  );
  f.type('Airport');
  await flush();
  f.box.children[0].click();
  await flush();
  assert.equal(f.selected, null);
  assert.match(f.status(), /outside/);
  f.type('Airport');
  await flush();
  f.key('Escape');
  assert.equal(f.input.getAttribute('aria-expanded'), 'false');
});
test('location-choice replacement cancels a pending address lookup', async () => {
  let resolve;
  const f = setup(() => new Promise((r) => (resolve = r)));
  f.type('IGI');
  await flush();
  f.picker.invalidate();
  f.input.value = 'Current location';
  resolve(fixture);
  await flush();
  assert.equal(f.box.children.length, 0);
  assert.equal(f.input.value, 'Current location');
});
test('missing zone configuration is explained separately from a genuinely outside address', async () => {
  const f = setup(
    createPlacesClient({
      fetcher: async () =>
        new Response(
          JSON.stringify({
            error: 'Service area is not configured. Please contact the operator.',
          }),
          { status: 503 },
        ),
    }),
  );
  f.type('Laxmi Nagar');
  await flush();
  assert.match(f.status(), /coverage is not configured/);
  assert.doesNotMatch(f.status(), /outside/);
});
