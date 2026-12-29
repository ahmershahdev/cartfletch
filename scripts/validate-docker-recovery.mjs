import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
const target = new URL(process.env.TEST_ORIGIN || 'http://127.0.0.1:3202');
assert.ok(['127.0.0.1', 'localhost'].includes(target.hostname) && target.protocol === 'http:' &&
  target.port && !target.username && !target.password && target.pathname === '/' &&
  !target.search && !target.hash, 'Recovery tests require a loopback HTTP origin with an explicit port.');
const origin = new URL('http://127.0.0.1');
origin.port = target.port;
const container = process.env.TEST_CONTAINER || 'cartfletch-persistence-validation';
assert.match(container, /^cartfletch-[a-z0-9_-]*validation(?:-[a-z0-9_-]+)?$/i);
let session;

async function call(path, data, key) {
  assert.match(path, /^\/(?:session|catalog|cart|checkout|orders\/cancel|orders\/[a-f0-9-]{36}|products\/[a-z0-9-]+)$/);
  const headers = {
    // A restart invalidates pooled sockets even after the health probe succeeds.
    Connection: 'close',
    'X-Cartfletch-Client': 'native',
    ...(session ? { Authorization: 'Bearer ' + session.token } : {}),
    ...(data ? { 'Content-Type': 'application/json', 'X-CSRF-Token': session.csrf } : {}),
    ...(key ? { 'Idempotency-Key': key } : {}),
  };
  const endpoint = new URL('/api/', origin);
  endpoint.pathname += path.slice(1).split('/').map(encodeURIComponent).join('/');
  assert.equal(endpoint.origin, origin.origin);
  assert.equal(endpoint.pathname, '/api' + path);
  const response = await fetch(endpoint, {
    method: data ? 'POST' : 'GET',
    headers,
    body: data ? JSON.stringify(data) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  assert.ok(response.ok, path + ': ' + response.status);
  return response.json();
}

async function ready() {
  for (let i = 0; i < 30; i++) {
    try {
      const response = await fetch(new URL('/api/health', origin), {
        headers: { Connection: 'close' },
        redirect: 'error', signal: AbortSignal.timeout(1500),
      });
      if (response.ok && (await response.json()).status === 'ok') return;
    } catch {
      // The container may still be restarting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw Error('Local validation server unavailable');
}

await ready();
session = await call('/session');
const [product] = await call('/catalog');
const quote = await call('/cart', { product: product.id, qty: 1 });
const order = await call('/checkout', {
  name: 'Recovery Buyer',
  email: 'recovery@example.test',
  address: '100 Synthetic Street',
  total: quote.total,
  revision: quote.revision,
}, randomUUID());

execFileSync('docker', ['restart', container], { stdio: 'ignore', timeout: 60000 });
await ready();
const recovered = await call('/orders/' + order.id);
assert.equal(recovered.id, order.id);
assert.equal((await call('/products/' + product.id)).stock, product.stock - 1);

const snapshot = `
  import { DatabaseSync, backup } from 'node:sqlite';
  const db = new DatabaseSync('/data/cartfletch.sqlite', { readOnly: true });
  await backup(db, '/data/recovery-snapshot.sqlite');
  db.close();
  const copy = new DatabaseSync('/data/recovery-snapshot.sqlite', { readOnly: true });
  const check = copy.prepare('PRAGMA integrity_check').get();
  const order = copy.prepare('SELECT count(*) AS count FROM orders').get();
  copy.close();
  console.log(JSON.stringify({ check: check.integrity_check, orders: order.count }));
`;
const output = execFileSync('docker', [
  'exec', container, '/nodejs/bin/node', '--input-type=module', '-e', snapshot,
], { encoding: 'utf8', timeout: 30000 });
const evidence = JSON.parse(output.trim());
assert.equal(evidence.check, 'ok');
assert.ok(evidence.orders > 0);
await call('/orders/cancel', { order: order.id });
assert.equal((await call('/products/' + product.id)).stock, product.stock);
console.log('Docker restart preserved the order and session. Snapshot and stock checks passed.');
