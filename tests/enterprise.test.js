import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { randomUUID, createHmac } from 'node:crypto';
import sharp from 'sharp';
import { openStore, passwordHash, verifyPassword } from '../src/store.js';

const folder = mkdtempSync(join(tmpdir(), 'cartfletch-enterprise-'));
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

test('warehouse scan, reservations, promotion limits, declined checkout, shipments and payout', async () => {
  const admin = await new Client().init();
  assert.equal(
    (await admin.request('/api/login', { email: 'admin@example.test', password: adminPassword }))
      .status,
    200,
  );
  const seller = await new Client(true).init();
  await seller.register('WarehouseSeller');
  await seller.request('/api/seller/apply', { name: 'Warehouse Test' });
  const imageBytes = await sharp({
    create: { width: 64, height: 64, channels: 3, background: '#a4d8ff' },
  })
    .jpeg()
    .toBuffer();
  const uploadResponse = await fetch(origin + '/api/operations/media?filename=warehouse.jpg', {
    method: 'POST',
    headers: {
      'X-Cartfletch-Client': 'native',
      Authorization: 'Bearer ' + seller.token,
      'X-CSRF-Token': seller.csrf,
      'Content-Type': 'image/jpeg',
    },
    body: imageBytes,
  });
  assert.equal(uploadResponse.status, 202);
  const imageUpload = await uploadResponse.json();
  let approved = false;
  for (let i = 0; i < 25; i++) {
    const media = (await seller.request('/api/operations')).value.media.find(
      (m) => m.id === imageUpload.id,
    );
    if (media?.status === 'approved') {
      approved = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.equal(approved, true);
  assert.equal((await fetch(origin + '/images/' + imageUpload.id + '.jpg')).status, 404);
  assert.equal(
    (
      await fetch(origin + '/api/operations/media/' + imageUpload.id, {
        headers: { 'X-Cartfletch-Client': 'native', Authorization: 'Bearer ' + seller.token },
      })
    ).status,
    200,
  );
  const created = await seller.request('/api/operations/product', {
    name: 'Glacier warehouse item',
    category: 'Living',
    price: 2000,
    stock: 2,
    image: imageUpload.id,
    description: 'Warehouse workflow synthetic product',
    barcode: 'WH-123',
    variantGroup: 'warehouse',
    color: 'Blue',
  });
  assert.equal(created.status, 201);
  assert.equal((await fetch(origin + '/images/' + imageUpload.id + '.jpg')).status, 200);
  const id = created.value.id;
  const other = await seller.request('/api/operations/product', {
    name: 'Glacier other variant',
    category: 'Living',
    price: 2500,
    stock: 1,
    image: 'mug',
    description: 'Another warehouse workflow product',
    barcode: 'WH-124',
    variantGroup: 'warehouse',
    color: 'White',
  });
  assert.equal(other.status, 201);
  assert.equal((await seller.request('/api/products/' + id)).value.variants.length, 2);
  assert.equal(
    (await seller.request('/api/compare?ids=' + id + ',' + other.value.id)).value.length,
    2,
  );
  assert.equal((await seller.request('/api/compare?ids=' + id + ',' + id)).status, 400);
  const ops = (await seller.request('/api/operations')).value;
  const main = ops.inventory.locations[0].id;
  const loc = await seller.request('/api/operations/location', {
    code: 'NORTH',
    name: 'North stockroom',
  });
  assert.equal(loc.status, 201);
  const transfer = { product: id, version: 0, qty: 1, from: main, to: loc.value.id };
  assert.equal((await seller.request('/api/operations/transfer', transfer)).status, 200);
  assert.equal((await seller.request('/api/operations/transfer', transfer)).status, 409);
  const scan = {
    eventId: randomUUID(),
    action: 'receive',
    barcode: 'WH-123',
    qty: 1,
    location: loc.value.id,
  };
  assert.equal((await seller.request('/api/operations/scan', scan)).value.stock, 3);
  assert.equal((await seller.request('/api/operations/scan', scan)).value.stock, 3);
  assert.equal((await seller.request('/api/operations/scan', { ...scan, qty: 2 })).status, 409);
  const buyer = await new Client().init(),
    rival = await new Client().init();
  await buyer.register('WarehouseBuyer');
  await buyer.add(id, 3);
  await rival.add(id, 1);
  const quote = (await buyer.request('/api/cart')).value;
  const hold = await buyer.request('/api/cart/reserve', { revision: quote.revision });
  assert.equal(hold.status, 200);
  const rq = (await rival.request('/api/cart')).value;
  assert.equal((await rival.request('/api/cart/reserve', { revision: rq.revision })).status, 409);
  assert.equal(
    (
      await seller.request('/api/operations/stock', {
        product: id,
        delta: -1,
        version: 2,
        location: loc.value.id,
      })
    ).status,
    409,
  );
  assert.equal((await rival.request('/api/operations/scan', scan)).status, 401);
  const key = randomUUID(),
    details = {
      name: 'Test Buyer',
      email: 'buyer@example.test',
      address: '100 Synthetic Street',
      total: quote.total,
      revision: quote.revision,
      reservationId: hold.value.id,
      paymentMethod: 'sandbox-decline',
    };
  assert.equal(
    (await buyer.request('/api/checkout', details, { 'Idempotency-Key': key })).status,
    402,
  );
  assert.equal(
    (await buyer.request('/api/checkout', details, { 'Idempotency-Key': key })).status,
    402,
  );
  assert.equal((await rival.request('/api/cart/reserve', { revision: rq.revision })).status, 200);
  await rival.request('/api/cart/release', {});
  assert.equal(
    (
      await admin.request('/api/operations/promotion', {
        code: 'WH15',
        percent: 15,
        minimum: 100,
        maxUses: 1,
        perOwner: 1,
        days: 1,
      })
    ).status,
    201,
  );
  const discounted = (await buyer.request('/api/cart?coupon=WH15')).value;
  assert.equal(discounted.discount, 900);
  assert.equal(discounted.tax, 255);
  const paid = await buyer.request(
    '/api/checkout',
    {
      ...details,
      coupon: 'WH15',
      total: discounted.total,
      revision: discounted.revision,
      reservationId: undefined,
      paymentMethod: 'sandbox-card',
    },
    { 'Idempotency-Key': randomUUID() },
  );
  assert.equal(paid.status, 201);
  const order = paid.value;
  assert.equal(order.shipments.length, 1);
  assert.equal(
    (await rival.request('/api/cart?coupon=WH15')).value.couponError.includes('usage limit'),
    true,
  );
  assert.equal(
    (
      await seller.request('/api/operations/scan', {
        eventId: randomUUID(),
        action: 'pick',
        barcode: 'WH-123',
        order: order.id,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await seller.request('/api/operations/scan', {
        eventId: randomUUID(),
        action: 'pack',
        barcode: 'WH-123',
        order: order.id,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await seller.request('/api/operations/fulfillment', {
        order: order.id,
        product: id,
        status: 'shipped',
      })
    ).status,
    200,
  );
  assert.equal(
    (await seller.request('/api/operations/tracking', { id: order.shipments[0].id })).value.status,
    'out-for-delivery',
  );
  assert.equal(
    (await seller.request('/api/operations/tracking', { id: order.shipments[0].id })).value.status,
    'delivered',
  );
  const settled = (await seller.request('/api/operations')).value;
  assert.equal(settled.inventory.reconciliation.length, 0);
  assert.equal(settled.inventory.ledgerReconciliation.length, 0);
  assert.equal(settled.controls.balance.available, 5100);
  const payout = await seller.request('/api/operations/payout', { amount: 1000 });
  assert.equal(payout.status, 201);
  assert.equal(
    (await admin.request('/api/operations/payout/resolve', { id: payout.value.id, status: 'paid' }))
      .status,
    200,
  );
  assert.equal((await seller.request('/api/operations/payout', { amount: 99999 })).status, 409);
  const returned=await buyer.request('/api/returns',{order:order.id,product:id,qty:1,reason:'Synthetic partial return'});assert.equal(returned.status,201);
  assert.equal((await admin.request('/api/operations/return',{id:returned.value.id,status:'approved'})).status,200);
  assert.equal((await buyer.request('/api/orders/'+order.id)).value.refunded,1785);
  assert.equal((await seller.request('/api/operations')).value.controls.balance.available,2400);
  assert.equal((await buyer.request('/api/reviews',{product:id,rating:5,body:'Verified synthetic review'})).status,200);
  assert.equal((await buyer.request('/api/products/'+id)).value.reviews.length,1);
  const profile=(await buyer.request('/api/session')).value.user;
  assert.equal((await admin.request('/api/operations/review',{product:id,user:profile.id,published:false})).status,200);
  assert.equal((await buyer.request('/api/products/'+id)).value.reviews.length,0);
  for(const path of ['promotion','promotion/status','account-status','appeal','payout/resolve','dispute','campaign'])assert.equal((await buyer.request('/api/operations/'+path,{})).status,403);
  const dispute = await buyer.request('/api/disputes', {
    order: order.id,
    reason: 'Synthetic delivery dispute',
  });
  assert.equal(dispute.status, 201);
  assert.equal(
    (
      await rival.request('/api/disputes', {
        order: order.id,
        reason: 'Synthetic delivery dispute',
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await admin.request('/api/operations/dispute', {
        id: dispute.value.id,
        status: 'upheld',
        resolution: 'Resolved in sandbox',
      })
    ).status,
    200,
  );
  assert.equal((await buyer.request('/api/orders/' + order.id)).value.disputes[0].status, 'upheld');
  const ticket=await buyer.request('/api/tickets',{subject:'Synthetic support request',message:'Please review this synthetic order.'});assert.equal(ticket.status,201);
  const tickets=(await admin.request('/api/operations')).value.tickets;const target=tickets.find(t=>t.subject==='Synthetic support request');assert.ok(target);
  assert.equal((await admin.request('/api/operations/ticket',{id:target.id,response:'Synthetic support resolution.'})).status,200);
  assert.equal((await buyer.request('/api/tickets')).value.find(t=>t.id===target.id).status,'closed');
  assert.equal((await admin.request('/api/operations')).value.auditIntegrity.valid, true);
});

test('preferences, campaigns, disposable emails, account restrictions and appeals', async () => {
  const admin = await new Client().init();
  assert.equal(
    (await admin.request('/api/login', { email: 'admin@example.test', password: adminPassword }))
      .status,
    200,
  );
  const user = await new Client().init();
  const profile = await user.register('OptInShopper');
  assert.equal(
    (await user.request('/api/preferences', { personalized: true, campaigns: true, push: false }))
      .status,
    200,
  );
  assert.equal(
    (await user.request('/api/preferences', { personalized: 1, campaigns: true, push: false }))
      .status,
    400,
  );
  await user.request('/api/wishlist', { product: 'studio-headphones', saved: true });
  assert.equal((await user.request('/api/recommendations')).value.personalized, true);
  const campaign = await admin.request('/api/operations/campaign', {
    title: 'Glacier campaign',
    body: 'Synthetic opted-in announcement',
    category: 'Technology',
  });
  assert.equal(campaign.status, 202);
  let notice;
  for (let i = 0; i < 30; i++) {
    notice = (await user.request('/api/notifications')).value.find(
      (n) => n.title === 'Glacier campaign',
    );
    if (notice) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.ok(notice);
  assert.equal((await user.request('/api/notifications/read', { id: notice.id })).status, 200);
  assert.equal(
    (await user.request('/api/account/export')).value.profile.email,
    user.email.toLowerCase(),
  );
  assert.equal((await user.request('/api/account/sessions')).value[0].current, true);
  const disposable = await new Client().init();
  assert.equal(
    (
      await disposable.request('/api/register', {
        name: 'Temporary',
        email: 'temp@mailinator.com',
        password: 'Strong-test-password-123',
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await admin.request('/api/operations/account-status', {
        user: profile.user.id,
        active: true,
        reason: 'Synthetic restriction test',
      })
    ).status,
    200,
  );
  assert.equal((await user.request('/api/cart')).status, 401);
  await user.init();
  const login = await user.request('/api/login', {
    email: user.email,
    password: 'A-long-demo-password-1',
  });
  assert.equal(login.status, 200);
  assert.equal(login.value.user.restricted, true);
  assert.equal((await user.request('/api/cart')).status, 403);
  const appeal = await user.request('/api/appeals', {
    message: 'Please review the synthetic restriction.',
  });
  assert.equal(appeal.status, 201);
  assert.equal(
    (await user.request('/api/appeals', { message: 'Duplicate synthetic appeal' })).status,
    409,
  );
  assert.equal(
    (
      await admin.request('/api/operations/appeal', {
        id: appeal.value.id,
        status: 'approved',
        resolution: 'Restriction removed after review',
      })
    ).status,
    200,
  );
  await user.init();
  assert.equal(
    (await user.request('/api/login', { email: user.email, password: 'A-long-demo-password-1' }))
      .value.user.restricted,
    false,
  );
  assert.equal((await user.request('/api/appeals')).value[0].status, 'approved');
});

test('only one shopper can redeem the final public coupon and retry that order', async () => {
  const admin = await new Client().init();
  await admin.request('/api/login', { email: 'admin@example.test', password: adminPassword });
  const promotion = { code: 'LAST25', percent: 25, minimum: 100, maxUses: 1, perOwner: 1, days: 1 };
  const create = (data) => admin.request('/api/operations/promotion', data);
  assert.equal((await create({ ...promotion, code: 'UNLISTED25' })).status, 201);
  assert.equal((await create({ ...promotion, listed: true })).status, 201);
  const offers = () => fetch(origin + '/offers').then((r) => r.text());
  const before = await offers();
  assert.match(before, /LAST25/);
  assert.doesNotMatch(before, /UNLISTED25/);
  const attempts = await Promise.all(Array.from({ length: 5 }, async () => {
    const buyer = await new Client().init();
    await buyer.add('halo-dome-lamp-cobalt');
    const quote = (await buyer.request('/api/cart?coupon=last25')).value;
    assert.equal(quote.discount, 2975);
    const key = randomUUID();
    return () => buyer.request('/api/checkout', {
      name: 'Sample Buyer', email: 'buyer@example.test', address: '100 Example Street, Test City',
      total: quote.total, revision: quote.revision, coupon: 'last25',
    }, { 'Idempotency-Key': key });
  }));
  const results = await Promise.all(attempts.map((submit) => submit()));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 400, 400, 400, 400]);
  const winner = results.findIndex((r) => r.status === 201);
  const retry = await attempts[winner]();
  assert.ok(results[winner].value.id);
  assert.equal(retry.value.id, results[winner].value.id);
  assert.doesNotMatch(await offers(), /LAST25/);
});
