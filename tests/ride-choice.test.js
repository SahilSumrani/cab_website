import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { mountRideChoices, money } from '../frontend/src/ride-choice.js';
test('loading skeleton uses no invented price, ETA or bookable unsupported category', () => {
  const window = new Window();
  const root = window.document.createElement('div');
  mountRideChoices({ root, loading: true });
  assert.equal(root.querySelectorAll('.fare-skeleton').length, 3);
  assert.equal(root.querySelectorAll('button:disabled').length, 5);
  assert.equal(root.getAttribute('aria-busy'), 'true');
  assert.ok(!root.textContent.includes('₹'));
});
test('only server quoted supported categories can advance; missing tariffs stay unavailable', () => {
  const window = new Window();
  const root = window.document.createElement('div');
  let selected;
  const quote = {
    quoteId: 'test-only',
    category: 'sedan',
    name: 'Sedan',
    seats: 4,
    farePaise: 12345,
  };
  mountRideChoices({
    root,
    quotes: [quote, { category: 'bike', farePaise: 5000 }],
    onSelect: (q) => (selected = q),
  });
  assert.equal(root.querySelectorAll('button:not(:disabled)').length, 1);
  root.querySelector('button:not(:disabled)').click();
  assert.equal(selected, quote);
  assert.ok(root.textContent.includes('₹123.45'));
  mountRideChoices({ root, quotes: [] });
  assert.equal(root.querySelectorAll('button:disabled').length, 5);
  assert.equal(root.querySelectorAll('.fare-skeleton').length, 0);
});
test('money retains paise rather than rounding a fare down', () =>
  assert.equal(money(10201), '₹102.01'));
