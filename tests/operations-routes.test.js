import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerOperationsRoutes } from '../backend/src/routes/operations.js';

test('operations endpoints report only observed data and unavailable delivery', async () => {
  const handlers = new Map();
  const api = {
    get(path, ...chain) {
      handlers.set(path, chain.at(-1));
    },
  };
  const sent = (res, data) => {
    res.body = data;
  };
  const q = async (sql) => {
    if (sql.startsWith('SELECT status')) return { rows: [{ status: 'completed', count: 2 }] };
    if (sql.startsWith('SELECT c.name')) return { rows: [{ name: 'Sedan', count: 2 }] };
    if (sql.includes('sum(q.fare_paise)')) return { rows: [{ amount: '46000' }] };
    if (sql === 'SELECT 1') return { rowCount: 1 };
    if (sql.includes('service_zones')) return { rows: [{ count: 1 }] };
    if (sql.includes('tariffs')) return { rows: [{ count: 0 }] };
    throw new Error('Unexpected query');
  };
  registerOperationsRoutes(api, { admin() {}, sent, q, redis: { ping: async () => 'PONG' } });

  const response = {};
  await handlers.get('/admin/reports')({}, response);
  assert.deepEqual(response.body.bookingsByStatus, [{ status: 'completed', count: 2 }]);
  assert.equal(response.body.completedEstimatedFarePaise, '46000');
  assert.equal(response.body.revenueAvailable, false);

  await handlers.get('/admin/health')({}, response);
  assert.equal(response.body.database, 'available');
  assert.equal(response.body.cache, 'available');
  assert.equal(response.body.enabledTariffs, 0);

  await handlers.get('/notifications/config')({}, response);
  assert.equal(response.body.enabled, false);
  assert.equal('publicKey' in response.body, false);
  await handlers.get('/admin/notifications')({}, response);
  assert.equal(response.body.webPushEnabled, false);
  assert.equal(response.body.whatsappEnabled, false);
});
