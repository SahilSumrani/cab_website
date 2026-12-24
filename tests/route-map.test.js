import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { decodePolyline, mountRouteMap } from '../frontend/src/route-map.js';
test('encoded route decodes known provider geometry and rejects malformed points', () => {
  assert.deepEqual(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), [
    { lat: 38.5, lng: -120.2 },
    { lat: 40.7, lng: -120.95 },
    { lat: 43.252, lng: -126.453 },
  ]);
  assert.throws(() => decodePolyline('~~~~'));
  assert.throws(() => decodePolyline('!'));
});
test('no browser key produces an honest fallback and no external request', async () => {
  const window = new Window();
  const root = window.document.createElement('div');
  window.document.body.append(root);
  const map = mountRouteMap({
    root,
    pickup: { lat: 28.6, lng: 77.2 },
    dropoff: { lat: 28.7, lng: 77.3 },
    key: '',
    mapsLoader: async (key) => {
      assert.equal(key, '');
      throw new Error('Map display is not configured. Use Edit route.');
    },
  });
  await map.ready;
  assert.ok(root.textContent.includes('not configured'));
  map.dispose();
});
test('configured renderer draws supplied geometry and clears driver on stale update without routing requests', async () => {
  const window = new Window();
  const root = window.document.createElement('div');
  window.document.body.append(root);
  const circles = [];
  let lines = 0;
  const maps = {
    Map: class {
      fitBounds() {}
    },
    LatLngBounds: class {
      extend() {}
    },
    Circle: class {
      constructor(options) {
        this.options = options;
        circles.push(this);
      }
      setMap(value) {
        this.map = value;
      }
      setCenter(value) {
        this.center = value;
      }
    },
    Polyline: class {
      constructor() {
        lines++;
      }
      setMap() {}
    },
  };
  const map = mountRouteMap({
    root,
    pickup: { lat: 38.5, lng: -120.2 },
    dropoff: { lat: 40.7, lng: -120.95 },
    encodedPolyline: '_p~iF~ps|U_ulLnnqC',
    key: 'mock-public-key',
    mapsLoader: async () => maps,
  });
  await map.ready;
  assert.equal(lines, 1);
  assert.equal(circles.length, 2);
  map.updateDriver({ lat: 38.6, lng: -120.3 });
  assert.equal(circles.length, 3);
  map.updateDriver(null);
  assert.equal(circles[2].map, null);
  map.dispose();
});
