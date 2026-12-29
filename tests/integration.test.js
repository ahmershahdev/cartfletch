import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { randomUUID, createHmac } from 'node:crypto';
import { openStore, passwordHash, verifyPassword } from '../src/store.js';

const folder = mkdtempSync(join(tmpdir(), 'cartfletch-test-'));
let origin, child, port;
const secret = 'test-webhook-secret-that-is-long-enough';
const adminPassword = 'Test-admin-password-unique';
before(async () => {
  const listener = createServer();
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
  port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  origin = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['src/server.js'], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      PUBLIC_ORIGIN: origin,
      DATABASE_PATH: join(folder, 'test.sqlite'),
      NODE_ENV: 'test',
      ADMIN_EMAIL: 'admin@example.test',
      ADMIN_PASSWORD: adminPassword,
      PAYMENT_WEBHOOK_SECRET: secret,
      MAIL_OUTBOX_PATH: join(folder, 'mail'),
      RESEND_API_KEY: '',
      RECAPTCHA_MODE: 'off',
    },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  let output = '';
  child.stderr.on('data', (chunk) => (output += chunk));
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(origin + '/api/health')).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Server did not start: ' + output);
});
after(async () => {
  if (child && child.exitCode === null) {
    child.send('shutdown');
    await new Promise((resolve) => child.once('exit', resolve));
  }
  rmSync(folder, { recursive: true, force: true });
});
class Client {
  cookie = '';
  csrf = '';
  token = '';
  constructor(native = false) {
    this.native = native;
  }
  async request(path, data, extra = {}) {
    const headers = {
      ...(this.cookie ? { Cookie: this.cookie } : {}),
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      ...(this.native ? { 'X-Cartfletch-Client': 'native' } : {}),
      ...(data !== undefined
        ? {
            'Content-Type': 'application/json',
            'X-CSRF-Token': this.csrf,
            ...(this.native ? {} : { Origin: origin }),
          }
        : {}),
      ...extra,
    };
    const response = await fetch(origin + path, {
      method: data !== undefined ? 'POST' : 'GET',
      headers,
      body: data !== undefined ? JSON.stringify(data) : undefined,
    });
    const cookie = response.headers.get('set-cookie');
    if (cookie) this.cookie = cookie.split(';')[0];
    let value;
    try {
      value = await response.json();
    } catch {
      value = null;
    }
    if (path === '/api/login' && response.status === 202) {
      assert.equal(value.purpose,'login');
      return this.request('/api/email/verify',{challengeId:value.challengeId,code:value.testCode});
    }
    if (value?.csrf) this.csrf = value.csrf;
    if (value?.token) this.token = value.token;
    return { status: response.status, value, headers: response.headers };
  }
  async init() {
    assert.equal((await this.request('/api/session')).status, 200);
    return this;
  }
  async register(name) {
    const email = `${name}-${randomUUID()}@example.test`;
    this.email = email;
    const response = await this.request('/api/register', {
      name,
      email,
      password: 'A-long-demo-password-1',
    });
    assert.equal(response.status, 202);
    const verified = await this.request('/api/email/verify', {
      challengeId: response.value.challengeId,
      code: response.value.testCode,
    });
    assert.equal(verified.status, 200);
    return verified.value;
  }
  async add(product, qty = 1) {
    return this.request('/api/cart', { product, qty, delta: true });
  }
  async checkout(key = randomUUID(), total, revision) {
    const quote = (await this.request('/api/cart')).value;
    return this.request(
      '/api/checkout',
      {
        name: 'Synthetic User',
        email: 'buyer@example.test',
        address: '100 Example Street, Test City',
        total: total ?? quote.total,
        revision: revision ?? quote.revision,
      },
      { 'Idempotency-Key': key },
    );
  }
}
test('SSR metadata, storefront, nonce CSP and cache validation', async () => {
  const home = await fetch(origin);
  assert.equal(home.status, 200);
  const body = await home.text();
  assert.match(body, /Find your/);
  assert.match(body, /application\/ld\+json/);
  assert.match(body, /https:\/\/cartfletch\.ahmershah\.dev/);
  const csp = home.headers.get('content-security-policy');
  assert.match(csp, /nonce-/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
  assert.notEqual(csp, (await fetch(origin)).headers.get('content-security-policy'));
  assert.equal(home.headers.get('cache-control'), 'no-store');
  for (const [path, type] of [
    ['favicon.ico', 'image/x-icon'],
    ['favicon.svg', 'image/svg+xml'],
    ['images/apple-touch-icon.png', 'image/png'],
  ]) {
    const url = body.match(new RegExp(`href="(/${path.replace('.', '\\.')}\\?v=[a-f0-9]{16})"`))?.[1];
    assert.ok(url, `Versioned icon URL for ${path}`);
    const asset = await fetch(origin + url);
    assert.equal(asset.status, 200);
    assert.ok(asset.headers.get('content-type').startsWith(type));
    assert.match(asset.headers.get('cache-control'), /immutable/);
    if (path === 'favicon.ico') {
      const icon = Buffer.from(await asset.arrayBuffer());
      assert.equal(icon.readUInt16LE(2), 1);
      assert.equal(icon.readUInt16LE(4), 3);
      assert.deepEqual([icon[6], icon[22], icon[38]], [16, 32, 48]);
    }
  }
  const catalog = await fetch(origin + '/api/catalog');
  assert.equal((await catalog.json()).length, 200);
  const last = await fetch(origin + '/api/catalog?page=3');
  assert.equal((await last.json()).length, 7);
  const etag = catalog.headers.get('etag');
  assert.equal(
    (await fetch(origin + '/api/catalog', { headers: { 'If-None-Match': etag } })).status,
    304,
  );
  const seo = await fetch(origin + '/sitemap.xml');
  assert.match(await seo.text(), /product\/studio-headphones/);
  assert.match(await (await fetch(origin + '/robots.txt')).text(), /Disallow: \/operations/);
  assert.equal((await fetch(origin + '/missing-page')).status, 404);
  assert.match(await (await fetch(origin + '/account')).text(), /noindex, nofollow/);
  assert.match(await (await fetch(origin + '/product/studio-headphones')).text(), /BreadcrumbList/);
});
test('guest session, CSRF, changed origin, validation, injection and ownership', async () => {
  const a = await new Client().init(),
    b = await new Client().init();
  assert.match(a.cookie, /cartfletch=/);
  assert.equal(
    (
      await a.request(
        '/api/cart',
        { product: 'studio-headphones', qty: 1 },
        { 'X-CSRF-Token': 'bad' },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await a.request(
        '/api/cart',
        { product: 'studio-headphones', qty: 1 },
        { Origin: 'https://attacker.example' },
      )
    ).status,
    403,
  );
  assert.equal(
    (await a.request('/api/cart', { product: 'studio-headphones', qty: -1 })).status,
    400,
  );
  assert.equal((await a.request('/api/catalog?q=%27%20OR%201%3D1')).value.length, 0);
  assert.equal((await a.add('studio-headphones')).status, 200);
  assert.equal((await b.request('/api/cart')).value.count, 0);
  assert.equal(
    (await a.request('/api/wishlist', { product: 'studio-headphones', saved: true })).status,
    200,
  );
  assert.equal((await a.request('/api/wishlist')).value.length, 1);
  assert.equal((await b.request('/api/wishlist')).value.length, 0);
  const before = a.cookie;
  await a.register('Shopper');
  assert.notEqual(a.cookie, before);
  assert.equal((await a.request('/api/cart')).value.count, 1);
  assert.equal((await a.request('/api/operations')).status, 403);
  const receipt = await a.checkout();
  assert.equal(receipt.status, 201);
  assert.equal((await b.request('/api/orders/' + receipt.value.id)).status, 404);
  assert.equal((await b.request('/api/orders/cancel', { order: receipt.value.id })).status, 409);
  assert.equal((await a.request('/api/orders/cancel', { order: receipt.value.id })).status, 200);
  assert.equal((await a.request('/api/orders/cancel', { order: receipt.value.id })).status, 409);
});
test('ten competing buyers, conditional stock and duplicate checkout', async () => {
  const admin = await new Client().init();
  assert.equal(
    (await admin.request('/api/login', { email: 'admin@example.test', password: adminPassword }))
      .status,
    200,
  );
  const product = 'focus-camera';
  const p = (await admin.request('/api/products/' + product)).value;
  assert.equal(
    (
      await admin.request('/api/operations/stock', {
        product,
        delta: 1 - p.stock,
        version: p.version,
      })
    ).status,
    200,
  );
  const users = await Promise.all(Array.from({ length: 10 }, () => new Client().init()));
  await Promise.all(users.map(async (u) => assert.equal((await u.add(product)).status, 200)));
  const keys = users.map(() => randomUUID());
  const total = (await users[0].request('/api/cart')).value.total;
  const results = await Promise.all(users.map((u, i) => u.checkout(keys[i], total)));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(results.filter((r) => r.status === 409).length, 9);
  const winner = results.findIndex((r) => r.status === 201);
  const order = results[winner].value;
  const retries = await Promise.all(
    Array.from({ length: 5 }, () => users[winner].checkout(keys[winner], total)),
  );
  assert.ok(retries.every((r) => r.value.id === order.id));
  assert.equal((await admin.request('/api/products/' + product)).value.stock, 0);
  const timestamp = Date.now(),
    event = { id: randomUUID(), order: order.id, status: 'paid', timestamp };
  const sig = createHmac('sha256', secret)
    .update(JSON.stringify([event.id, event.order, event.status, event.timestamp]))
    .digest('hex');
  assert.equal(
    (await admin.request('/api/webhooks/payment', event, { 'X-Payment-Signature': 'bad' })).status,
    403,
  );
  assert.equal(
    (await admin.request('/api/webhooks/payment', event, { 'X-Payment-Signature': sig })).value
      .accepted,
    true,
  );
  assert.equal(
    (await admin.request('/api/webhooks/payment', event, { 'X-Payment-Signature': sig })).value
      .duplicate,
    true,
  );
  assert.equal(
    (
      await admin.request('/api/operations/fulfillment', {
        order: order.id,
        product,
        status: 'delivered',
      })
    ).status,
    409,
  );
  for (const status of ['packed', 'shipped', 'delivered'])
    assert.equal(
      (await admin.request('/api/operations/fulfillment', { order: order.id, product, status }))
        .status,
      200,
    );
  const ret = await users[winner].request('/api/returns', {
    order: order.id,
    product,
    qty: 1,
    reason: 'Synthetic return test',
  });
  assert.equal(ret.status, 201);
  assert.equal(
    (await admin.request('/api/operations/return', { id: ret.value.id, status: 'approved' }))
      .status,
    200,
  );
  assert.equal(
    (await admin.request('/api/operations/return', { id: ret.value.id, status: 'approved' }))
      .status,
    409,
  );
  assert.equal((await admin.request('/api/products/' + product)).value.stock, 1);
});
test('seller isolation, optimistic versions, native token rotation and support', async () => {
  const seller = await new Client(true).init();
  assert.ok(seller.token);
  const old = seller.token;
  await seller.register('NativeSeller');
  assert.notEqual(seller.token, old);
  assert.equal((await seller.request('/api/seller/apply', { name: 'Test atelier' })).status, 200);
  const creation = await seller.request('/api/operations/product', {
    name: 'Test mug',
    category: 'Living',
    price: 2400,
    stock: 3,
    image: 'mug',
    description: 'Synthetic test product for the tenant',
    barcode: 'TEST-001',
  });
  assert.equal(creation.status, 201);
  const id = creation.value.id;
  const other = await new Client().init();
  await other.register('OtherSeller');
  await other.request('/api/seller/apply', { name: 'Other atelier' });
  assert.equal((await other.request('/api/operations')).value.items.length, 0);
  assert.equal(
    (await other.request('/api/operations/stock', { product: id, delta: 1, version: 0 })).status,
    404,
  );
  assert.equal(
    (await seller.request('/api/operations/stock', { product: id, delta: 1, version: 0 })).status,
    200,
  );
  assert.equal(
    (await seller.request('/api/operations/stock', { product: id, delta: 1, version: 0 })).status,
    409,
  );
  assert.equal(
    (
      await seller.request('/api/tickets', {
        subject: 'Order question',
        message: 'Synthetic support request',
      })
    ).status,
    201,
  );
  assert.equal((await other.request('/api/tickets')).value.length, 0);
  const token = seller.token;
  assert.equal((await seller.request('/api/logout', {})).status, 200);
  assert.notEqual(seller.token, token);
  assert.equal((await seller.request('/api/operations')).status, 401);
});
test('password hashing, transaction rollback and invalid sort values', async () => {
  const a = await passwordHash('Strong-demo-password-1');
  assert.equal(await verifyPassword('Strong-demo-password-1', a), true);
  assert.equal(await verifyPassword('wrong', a), false);
  const db = openStore(':memory:');
  const p = db.product('studio-headphones');
  assert.throws(() =>
    db.tx(() => {
      db.run('UPDATE products SET stock=0 WHERE id=?', p.id);
      throw new Error('rollback');
    }),
  );
  assert.equal(db.product(p.id).stock, p.stock);
  assert.ok(db.catalog({ sort: 'constructor' }).length);
  db.db.close();
});

test('MFA enrollment and one-time recovery, invitations, and rate limiting', async () => {
  const { codeAt } = await import('../src/mfa.js');
  const client = await new Client().init();
  await client.register('SecureAccount');
  const begin = await client.request('/api/mfa/start', { password: 'A-long-demo-password-1' });
  assert.equal(begin.status, 200);
  const secret = begin.value.secret;
  const code = codeAt(secret, Math.floor(Date.now() / 30000));
  const confirm = await client.request('/api/mfa/confirm', { code });
  assert.equal(confirm.status, 200);
  assert.equal(confirm.value.recovery.length, 8);
  await client.request('/api/logout', {});
  const first = await client.request('/api/login', {
    email: client.email,
    password: 'A-long-demo-password-1',
  });
  assert.equal(first.status, 401);
  const recovery = confirm.value.recovery[0];
  assert.equal(
    (
      await client.request('/api/login', {
        email: client.email,
        password: 'A-long-demo-password-1',
        code: recovery,
      })
    ).status,
    200,
  );
  await client.request('/api/logout', {});
  assert.equal(
    (
      await client.request('/api/login', {
        email: client.email,
        password: 'A-long-demo-password-1',
        code: recovery,
      })
    ).status,
    401,
  );
  const seller = await new Client().init();
  await seller.register('InviteSeller');
  await seller.request('/api/seller/apply', { name: 'Invite test shop' });
  const recipient = await new Client().init();
  await recipient.register('InviteRecipient');
  assert.equal(
    (await seller.request('/api/operations/staff', { email: recipient.email, role: 'stock' }))
      .status,
    200,
  );
  assert.equal((await recipient.request('/api/operations')).status, 403);
  const invite = (await recipient.request('/api/session')).value.invitations[0];
  assert.equal((await seller.request('/api/invitations/accept', { id: invite.id })).status, 403);
  assert.equal((await recipient.request('/api/invitations/accept', { id: invite.id })).status, 200);
  assert.equal((await recipient.request('/api/operations')).status, 200);
  const limiter = await new Client().init();
  let result;
  for (let i = 0; i < 81; i++)
    result = await limiter.request('/api/wishlist', { product: 'studio-headphones', saved: true });
  assert.equal(result.status, 429);
  assert.equal(result.headers.get('retry-after'), '60');
});

test('cart optimistic edits and checkout quote revisions reject stale browser state', async () => {
  const client = await new Client().init();
  assert.equal((await client.add('everyday-ceramic-mug')).status, 200);
  const quote = (await client.request('/api/cart')).value;
  assert.equal(
    (await client.request('/api/cart', { product: 'everyday-ceramic-mug', qty: 2, expected: 1 }))
      .status,
    200,
  );
  assert.equal(
    (await client.request('/api/cart', { product: 'everyday-ceramic-mug', qty: 0, expected: 1 }))
      .status,
    409,
  );
  const latest = (await client.request('/api/cart')).value;
  assert.equal((await client.checkout(randomUUID(), latest.total, quote.revision)).status, 409);
  assert.equal((await client.checkout(randomUUID(), latest.total, latest.revision)).status, 201);
});
