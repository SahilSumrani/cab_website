import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from 'redis';
import { storeTelemetryLua } from '../src/telemetry.js';
const client = createClient({ url: process.env.REDIS_URL });
const key = 'test:mileway:telemetry:' + randomUUID();
try {
  await client.connect();
  const store = (point) =>
    client.eval(storeTelemetryLua, { keys: [key], arguments: [JSON.stringify(point)] });
  const point = {
    driverId: 'synthetic-test',
    sessionId: 'synthetic-session',
    seq: 2,
    clientTs: 2000,
  };
  assert.equal(await store(point), 1);
  assert.equal(await store({ ...point, seq: 1, clientTs: 1000 }), 0);
  assert.equal(await store({ ...point, seq: 2, clientTs: 3000 }), 0);
  assert.equal(await store({ ...point, seq: 3, clientTs: 3000 }), 1);
  assert.equal(JSON.parse(await client.get(key)).seq, 3);
  assert.ok((await client.ttl(key)) > 0);
  console.log('Synthetic Redis telemetry ordering and expiry passed.');
} finally {
  if (client.isOpen) {
    await client.del(key);
    await client.quit();
  }
}
