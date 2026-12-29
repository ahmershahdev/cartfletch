import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { randomUUID, createHmac } from 'node:crypto';
import sharp from 'sharp';
import { staffService } from '../src/staff.js';
import { openStore, passwordHash, verifyPassword } from '../src/store.js';

const folder = mkdtempSync(join(tmpdir(), 'cartfletch-enterprise-'));
let origin, child, port;
const secret = 'test-webhook-secret-that-is-long-enough';
const adminPassword = 'Test-admin-password-unique';
async function startServer() {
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
  const signal = AbortSignal.timeout(60000);
  const [ready] = await Promise.race([
    once(child.stdout, 'data', { signal }),
    once(child, 'exit', { signal }),
  ]);
  if (!String(ready).includes('Cartfletch listening')) {
    throw new Error('Server did not start: ' + output);
  }
  const health = await fetch(origin + '/api/health', { signal });
  assert.equal(health.status, 200);
}

async function stopServer() {
  if (child && child.exitCode === null) {
    child.send('shutdown');
    await new Promise((resolve) => child.once('exit', resolve));
  }
}

before(startServer);
after(async () => {
  await stopServer();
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
  assert.equal((await admin.request('/api/team',{action:'vendor',seller:'Warehouse Test',previous:'pending',status:'approved'})).status,200);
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
  const returned = await buyer.request('/api/returns', {
    order: order.id,
    product: id,
    qty: 1,
    reason: 'Synthetic partial return',
  });
  assert.equal(returned.status, 201);
  const beforeReturn = (await buyer.request('/api/products/' + id)).value.stock;
  const approve = () =>
    admin.request('/api/operations/return', { id: returned.value.id, status: 'approved' });
  const approvals = await Promise.all([approve(), approve()]);
  assert.deepEqual(approvals.map((response) => response.status).sort(), [200, 409]);
  assert.equal((await approve()).status, 409);
  assert.equal((await buyer.request('/api/orders/' + order.id)).value.refunded, 1785);
  assert.equal((await buyer.request('/api/products/' + id)).value.stock, beforeReturn + 1);
  const afterReturn = (await seller.request('/api/operations')).value;
  assert.equal(afterReturn.controls.balance.available, 2400);
  assert.deepEqual(afterReturn.inventory.reconciliation, []);
  assert.deepEqual(afterReturn.inventory.ledgerReconciliation, []);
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

test('profile changes, contact ownership, wallet and vendor publication permissions', async () => {
  // Each permission change requires a new login. Isolate this flow's IP rate limit.
  await stopServer();
  await startServer();
  const buyer=await new Client().init();
  const seller=await new Client().init();
  const admin=await new Client().init();
  await buyer.register('Profile');
  await seller.register('Maker');
  assert.equal((await admin.request('/api/login',{email:'admin@example.test',password:adminPassword})).status,200);
  const change=(action,data)=>buyer.request('/api/account/manage/'+action,data);
  const profile=async()=> (await buyer.request('/api/account/profile')).value;
  const password='A-long-demo-password-1';
  assert.equal((await change('profile',{username:'ceramics',phone:'+1 777 555 5555',name:'Ava'})).status,200);
  assert.equal((await profile()).phone,'+17775555555');
  const address={label:'Studio',address:'123 Example Lane',lat:35,lng:10};
  assert.equal((await change('address',{...address,lat:100})).status,400);
  assert.equal((await change('address',address)).status,200);
  const [{id,preferred}]=(await profile()).addresses;
  assert.equal(preferred,1);
  assert.equal((await seller.request('/api/account/manage/address-delete',{id})).status,404);
  await change('address',{label:'Home',address:'345 Other Street'});
  await change('address-delete',{id});
  assert.equal((await profile()).addresses[0].preferred,1);
  const code='FLETCH10';
  assert.equal((await change('wallet',{code})).status,200);
  await change('wallet',{code});
  assert.equal((await profile()).wallet.length,1);
  const email='contact-'+randomUUID()+'@example.test';
  const challenge=await change('contact-start',{email,password});
  assert.equal(challenge.status,200,challenge.value.error);
  const confirmation={challengeId:challenge.value.challengeId,code:challenge.value.testCode};
  assert.equal((await change('contact-confirm',confirmation)).status,200);
  assert.notEqual((await change('contact-confirm',confirmation)).status,200);
  assert.equal((await profile()).contacts[0].email,email);
  assert.equal((await change('promote',{email,password})).status,200);
  assert.equal((await buyer.request('/api/session')).value.user.email,email);
  assert.equal((await change('password',{password,newPassword:'Updated-test-password-2026'})).status,200);
  assert.equal((await change('remove-contact',{email:buyer.email,password})).status,403);

  const shop='Ceramic casting';
  await seller.request('/api/seller/apply',{name:shop});
  const product=await seller.request('/api/operations/product',{
    name:'New ceramic vase',category:'Living',image:'chair',barcode:'Ceramics-001',description:'Rust glazed vessel.',stock:3,price:4210,active:true
  });
  assert.equal(product.status,201);
  const visibility=async()=> (await fetch(origin+'/product/'+product.value.id)).status;
  assert.equal(await visibility(),404);
  const grant={action:'grant',permission:'vendors',email,password:adminPassword};
  assert.equal((await admin.request('/api/team',{...grant,password:''})).status,403);
  assert.equal((await admin.request('/api/team',{...grant,password:'wrong'})).status,403);
  assert.equal((await admin.request('/api/team?section=overview&days=999')).status,400);
  assert.equal((await buyer.request('/api/team')).status,403);
  assert.equal((await new Client().request('/api/team/access?section=overview')).status,401);
  assert.equal((await new Client().request('/admin')).status,401);
  assert.equal((await buyer.request('/api/team/access?section=overview')).status,403);
  assert.equal((await buyer.request('/admin')).status,403);
  assert.equal((await admin.request('/api/team/access?section=team')).status,200);
  assert.equal((await admin.request('/admin/team')).status,200);
  const summary=await admin.request('/api/team?section=overview');
  assert.ok(summary.value.metrics.listings>0);
  assert.equal(summary.value.report.days,30);
  assert.equal(summary.value.team,undefined);
  assert.equal(summary.value.products,undefined);
  assert.equal(summary.headers.get('cache-control'),'no-store');
  async function delegate(permission) {
    assert.equal((await admin.request('/api/team',{...grant,permission})).status,200);
    assert.equal((await buyer.request('/api/team')).status,401);
    await buyer.init();
    const login=await buyer.request('/api/login',{email,password:'Updated-test-password-2026'});
    assert.equal(login.status,200);
    assert.match(login.headers.get('set-cookie'),/Max-Age=3[56]\d\d/);
  }
  await delegate('vendors');
  assert.equal((await buyer.request('/api/team/access?section=vendors')).status,200);
  assert.equal((await buyer.request('/admin/vendors')).status,200);
  assert.equal((await buyer.request('/api/team/access?section=team')).status,403);
  assert.equal((await buyer.request('/admin/team')).status,403);
  assert.equal((await buyer.request('/api/team/access?section=catalog')).status,403);
  assert.equal((await buyer.request('/admin/catalog')).status,403);
  assert.equal((await buyer.request('/api/team?section=catalog')).status,403);
  const dashboard=(await buyer.request('/api/team')).value;
  assert.ok(dashboard.vendors.some(v=>v.seller===shop&&v.status==='pending'));
  assert.equal(dashboard.team,undefined);
  assert.equal(dashboard.metrics,undefined);
  assert.equal((await buyer.request('/api/team?section=overview')).value.report,undefined);
  assert.equal(dashboard.products,undefined);
  assert.equal((await buyer.request('/api/team',grant)).status,403);
  assert.equal((await buyer.request('/api/operations/payout/resolve',{})).status,403);
  const review={action:'vendor',seller:shop,previous:'pending',status:'approved'};
  assert.equal((await buyer.request('/api/team',review)).status,200);
  assert.equal((await buyer.request('/api/team',review)).status,409);
  assert.equal(await visibility(),200);
  await buyer.request('/api/team',{...review,previous:'approved',status:'suspended'});
  assert.equal(await visibility(),404);
  await admin.request('/api/team',{...grant,revoke:true});
  assert.equal((await buyer.request('/api/team/access?section=vendors')).status,403);
  assert.equal((await buyer.request('/admin/vendors')).status,403);
  assert.equal((await buyer.request('/api/team')).status,403);

  const shopper=await new Client().init();
  const sku='halo-dome-lamp-jade';
  await shopper.add(sku);
  const paid=await shopper.checkout();
  assert.equal(paid.status,201);
  const order=paid.value.id;
  const advance=status=>buyer.request('/api/operations/fulfillment',{order,product:sku,status});
  assert.equal((await advance('packed')).status,403);
  await delegate('fulfillment');
  assert.ok((await buyer.request('/api/team')).value.lines.some(line=>line.order_id===order));
  for(const status of ['packed','shipped','delivered'])assert.equal((await advance(status)).status,200);
  const receipt=await shopper.request('/api/orders/'+order);
  assert.equal(receipt.value.shipments[0].status,'delivered');
  assert.equal((await buyer.request('/api/orders/'+order)).status,404);
  const request=await shopper.request('/api/returns',{order,product:sku,qty:1,reason:'Choose a different finish'});
  assert.equal(request.status,201);
  await delegate('support');
  const queue=(await buyer.request('/api/team')).value;
  const ticket=queue.returns.find(r=>r.reason==='Choose a different finish');
  assert.ok(ticket);
  const resolve={id:ticket.id,status:'approved'};
  assert.equal((await buyer.request('/api/operations/return',resolve)).status,200);
  assert.equal((await buyer.request('/api/operations/return',resolve)).status,409);
  assert.ok((await shopper.request('/api/orders/'+order)).value.refunded>0);
  await delegate('catalog');
  const item=(await buyer.request('/api/team')).value.products.find(p=>p.id===sku);
  const hide={action:'catalog',id:sku,active:false,version:item.version};
  assert.equal((await buyer.request('/api/team',hide)).status,200);
  assert.equal((await buyer.request('/api/team',hide)).status,409);
  const listing = { id:sku, version:item.version+1 };
  const attempts = await Promise.all([buyer,admin].map(c=>c.request('/api/team',{...listing,action:'lock'})));
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
  const index=attempts.findIndex(r=>r.status===200);
  const holder=[buyer,admin][index], other=[admin,buyer][index];
  const trash={...listing,action:'trash',token:attempts[index].value.leaseId};
  assert.equal((await other.request('/api/team',trash)).status,409);
  assert.equal((await seller.request('/api/team',trash)).status,403);
  assert.equal((await other.request('/api/team',{...hide,version:listing.version,active:true})).status,409);
  const races=await Promise.all([holder.request('/api/team',trash),holder.request('/api/team',trash)]);
  assert.deepEqual(races.map(r=>r.status).sort(),[200,409]);
  assert.equal((await admin.request('/api/team?section=catalog')).value.products.some(p=>p.id===sku),false);
  assert.equal((await admin.request('/api/operations')).value.items.some(p=>p.id===sku),false);
  const archived=(await other.request('/api/team?section=trash')).value.products.find(p=>p.id===sku);
  assert.equal(archived.version,listing.version+1);
  assert.equal((await other.request('/api/team',{...hide,version:archived.version,active:true})).status,409);
  const lock={action:'lock',id:sku,version:archived.version};
  const lease=(await other.request('/api/team',lock)).value;
  await other.request('/api/team',{action:'unlock',id:sku,token:lease.leaseId});
  const fresh=(await holder.request('/api/team',lock)).value;
  assert.equal((await other.request('/api/team',{...lock,action:'restore',token:lease.leaseId})).status,409);
  assert.equal((await holder.request('/api/team',{...lock,action:'restore',token:fresh.leaseId})).status,200);
  const restored=(await buyer.request('/api/team?section=catalog')).value.products.find(p=>p.id===sku);
  assert.equal(restored.active,0);
  assert.equal(restored.version,archived.version+1);
  assert.equal((await shopper.request('/api/orders/'+order)).status,200);
});

test('staff sessions expire at one hour while shoppers retain their sessions', (t) => {
  const store = openStore(':memory:');
  t.after(() => store.db.close());
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  for (const id of ['owner', 'delegate', 'buyer']) {
    store.run('INSERT INTO users(id,email,name,password,role,email_verified) VALUES(?,?,?,?,?,?)',
      id, id+'@example.test', id, 'unused', id==='owner'?'admin':'shopper', Date.now());
  }
  store.run("INSERT INTO grants VALUES('delegate','vendors')");
  const [owner, delegate, buyer] = ['owner', 'delegate', 'buyer'].map(id => store.newSession(null,id));
  t.mock.timers.tick(3599999);
  assert.equal(store.session(owner.raw).role, 'admin');
  assert.equal(store.session(delegate.raw).user_id, 'delegate');
  t.mock.timers.tick(1);
  assert.equal(store.session(owner.raw), null);
  assert.equal(store.session(delegate.raw), null);
  assert.equal(store.session(buyer.raw).user_id, 'buyer');
});

test('catalog leases expire, reject stale stock versions and release on session deletion', t => {
  const store = openStore(':memory:');
  t.after(() => store.db.close());
  t.mock.timers.enable({ apis:['Date'], now:Date.now() });
  const staff=staffService(store);
  store.run("INSERT INTO users(id,email,name,password,role,email_verified) VALUES('owner','owner@example.test','Owner','unused','admin',?)",Date.now());
  const first=store.newSession(null,'owner');
  const second=store.newSession(null,'owner');
  const item=store.get('SELECT id,version FROM products WHERE active=1 LIMIT 1');
  const hold=()=>staff.update(first,{action:'lock',...item});
  const lease=hold();
  assert.throws(()=>hold(),{status:409});
  t.mock.timers.tick(90000);
  assert.throws(()=>staff.update(first,{...item,action:'trash',token:lease.leaseId}),{status:409});
  const next=hold();
  store.run('UPDATE products SET version=version+1 WHERE id=?',item.id);
  assert.throws(()=>staff.update(first,{...item,action:'trash',token:next.leaseId}),{status:409});
  assert.equal(store.get('SELECT active FROM products WHERE id=?',item.id).active,1);
  store.run('DELETE FROM sessions WHERE id=?',first.id);
  const revision={id:item.id,version:item.version+1};
  const lock=staff.update(second,{action:'lock',...revision});
  staff.update(second,{action:'trash',token:lock.leaseId,...revision});
  assert.throws(()=>store.run('UPDATE products SET active=1 WHERE id=?',item.id),/Restore this listing/);
  assert.equal(store.get('SELECT count(*) AS n FROM listing_trash').n,1);
});
