import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { showAdminForm } from '../frontend/src/screens/admin-form.js';
test('admin edit retains verification/vehicle values and keeps failed edits open', async () => {
  const window = new Window(),
    previous = globalThis.document;
  globalThis.document = window.document;
  try {
    let success = false;
    showAdminForm(
      'Edit driver',
      [
        [
          'vehicleId',
          'Vehicle',
          'select',
          [
            ['v1', 'One'],
            ['v2', 'Two'],
          ],
        ],
        ['verified', 'Verified', 'check'],
      ],
      async (values) => {
        assert.equal(values.vehicleId, 'v2');
        assert.equal(values.verified, true);
        return success;
      },
      { vehicleId: 'v2', verified: true },
    );
    const form = window.document.querySelector('form');
    assert.equal(form.querySelector('[name=vehicleId]').value, 'v2');
    assert.equal(form.querySelector('[name=verified]').checked, true);
    form.dispatchEvent(new window.Event('submit', { cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(form.isConnected, true);
    assert.match(form.textContent, /Could not save/);
    success = true;
    form.dispatchEvent(new window.Event('submit', { cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(form.isConnected, false);
  } finally {
    globalThis.document = previous;
  }
});
