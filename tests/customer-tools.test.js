import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { mountCustomerTools, mountRating } from '../frontend/src/screens/customer-tools.js';
import { createApiClient } from '../frontend/src/api/client.js';
test('API DELETE retains mutation header without JSON body; 204 is accepted', async () => {
  const request = createApiClient({
    fetcher: async (url, options) => {
      assert.equal(options.headers['X-Cab-Request'], '1');
      assert.equal(options.method, 'DELETE');
      assert.equal(options.body, undefined);
      return { status: 204 };
    },
  });
  assert.equal(await request('/me/addresses/test', undefined, 'DELETE'), null);
});
test('API distinguishes authentication from outage and hides upstream response details', async () => {
  for (const status of [401, 503]) {
    const request = createApiClient({
      fetcher: async () => ({
        status,
        ok: false,
        json: async () => ({ error: 'sensitive provider details' }),
      }),
    });
    await assert.rejects(
      request('/me'),
      (error) =>
        error.status === status && (status !== 503 || !error.message.includes('sensitive')),
    );
  }
});
test('support displays server content as text; saved places can be removed via existing endpoint', async () => {
  const window = new Window(),
    root = window.document.createElement('div');
  window.document.body.append(root);
  const calls = [];
  await mountCustomerTools({
    root,
    view: 'support',
    request: async () => [{ subject: '<img src=x>', message: 'Test message', status: 'open' }],
    onSignIn() {},
  });
  assert.equal(root.querySelectorAll('img').length, 0);
  assert.match(root.textContent, /Test message/);
  await mountCustomerTools({
    root,
    view: 'addresses',
    request: async (path, body, method) => {
      calls.push({ path, method });
      return method === 'DELETE' ? null : [{ id: 'test', label: 'Home', address: 'Test address' }];
    },
    onSignIn() {},
  });
  root.querySelector('.portal-inline-action').click();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls[1].method, 'DELETE');
  assert.match(root.textContent, /No saved places/);
});
test('tools show sign-in only for 401 and show retry for service failure', async () => {
  const window = new Window(),
    root = window.document.createElement('div');
  window.document.body.append(root);
  let login = 0;
  for (const status of [401, 503])
    await mountCustomerTools({
      root,
      view: 'support',
      request: async () => {
        const e = new Error('Unavailable');
        e.status = status;
        throw e;
      },
      onSignIn: () => login++,
    });
  assert.equal(login, 1);
  assert.match(root.textContent, /Retry/);
});
test('rating uses actual ride endpoint and handles an already rated response', async () => {
  const window = new Window(),
    root = window.document.createElement('div');
  window.document.body.append(root);
  mountRating({
    root,
    rideId: 'test',
    request: async (path, body) => {
      assert.equal(path, '/rides/test/rating');
      assert.equal(body.stars, 5);
      const e = new Error();
      e.status = 409;
      throw e;
    },
  });
  root.querySelector('form').dispatchEvent(new window.Event('submit', { cancelable: true }));
  await new Promise((r) => setTimeout(r, 0));
  assert.match(root.textContent, /already been rated/);
  assert.equal(root.querySelector('button').disabled, true);
});
test('support form submits trimmed content and refreshes the ticket list without external requests', async () => {
  const window = new Window(),
    root = window.document.createElement('div');
  window.document.body.append(root);
  const records = [];
  await mountCustomerTools({
    root,
    view: 'support',
    request: async (path, body) => {
      assert.equal(path, '/support');
      if (body) {
        records.push({ ...body, status: 'open' });
        return { id: 'mock' };
      }
      return records;
    },
    onSignIn() {},
  });
  root.querySelector('[name=subject]').value = '  Fare question  ';
  root.querySelector('[name=message]').value = '  Please review my estimate.  ';
  root.querySelector('form').dispatchEvent(new window.Event('submit', { cancelable: true }));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(records[0].subject, 'Fare question');
  assert.match(root.querySelector('.customer-tools-list').textContent, /Fare question/);
  assert.match(root.textContent, /Support request sent/);
});
