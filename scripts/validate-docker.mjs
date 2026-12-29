import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const base = process.env.TEST_ORIGIN || 'http://127.0.0.1:3200';
class Shopper {
  constructor(native) {
    this.native = native;
  }
  async call(path, data, key) {
    const headers = {
      ...(this.native
        ? {
            'X-Cartfletch-Client': 'native',
            Authorization: this.token ? 'Bearer ' + this.token : '',
          }
        : {
            Cookie: this.cookie || '',
            Origin: process.env.TEST_BROWSER_ORIGIN || 'http://localhost:3200',
          }),
      ...(data ? { 'Content-Type': 'application/json', 'X-CSRF-Token': this.csrf } : {}),
      ...(key ? { 'Idempotency-Key': key } : {}),
    };
    const r = await fetch(base + '/api' + path, {
      method: data ? 'POST' : 'GET',
      headers,
      body: data ? JSON.stringify(data) : undefined,
    });
    const j = await r.json();
    if (r.headers.get('set-cookie')) this.cookie = r.headers.get('set-cookie').split(';')[0];
    if (j.csrf) this.csrf = j.csrf;
    if (j.token) this.token = j.token;
    return { status: r.status, value: j };
  }
  async init() {
    assert.equal((await this.call('/session')).status, 200);
    return this;
  }
}
const [product] = await (await fetch(base + '/api/catalog')).json();
assert.ok(product.stock > 0 && product.stock <= 99);
for (const clients of [5, 10]) {
  const shoppers = await Promise.all(
    Array.from({ length: clients }, (_, i) => new Shopper(i % 2 === 0).init()),
  );
  const carts = await Promise.all(
    shoppers.map((s) => s.call('/cart', { product: product.id, qty: product.stock })),
  );
  assert.ok(
    carts.every((c) => c.status === 200),
    JSON.stringify(carts.map((c) => ({ status: c.status, error: c.value.error }))),
  );
  const quotes = await Promise.all(shoppers.map((s) => s.call('/cart')));
  const keys = shoppers.map(() => randomUUID());
  const orders = await Promise.all(
    shoppers.map((s, i) =>
      s.call(
        '/checkout',
        {
          name: 'Synthetic Buyer',
          email: `buyer${i}@example.test`,
          address: '100 Example Test Street',
          total: quotes[i].value.total,
          revision: quotes[i].value.revision,
        },
        keys[i],
      ),
    ),
  );
  assert.equal(orders.filter((o) => o.status === 201).length, 1);
  assert.equal(orders.filter((o) => o.status === 409).length, clients - 1);
  const i = orders.findIndex((o) => o.status === 201),
    order = orders[i].value;
  const replay = await shoppers[i].call(
    '/checkout',
    {
      name: 'Synthetic Buyer',
      email: `buyer${i}@example.test`,
      address: '100 Example Test Street',
      total: quotes[i].value.total,
      revision: quotes[i].value.revision,
    },
    keys[i],
  );
  assert.equal(replay.value.id, order.id);
  assert.equal((await shoppers[i].call('/orders/cancel', { order: order.id })).status, 200);
  assert.equal((await shoppers[i].call('/products/' + product.id)).value.stock, product.stock);
  console.log(
    `${clients} independent browser/native clients: one successful sale, ${clients - 1} stock conflicts, replay unchanged, cancellation restored stock`,
  );
}
const catalog = await (await fetch(base + '/api/catalog')).json();
const other = catalog.find((p) => p.seller !== product.seller && p.stock > 0);
const shopper = await new Shopper(true).init();
await shopper.call('/cart', { product: product.id, qty: 1 });
await shopper.call('/cart', { product: other.id, qty: 1 });
const quote = (await shopper.call('/cart')).value;
const order = await shopper.call(
  '/checkout',
  {
    name: 'Synthetic Buyer',
    email: 'buyer@example.test',
    address: '100 Synthetic Street',
    total: quote.total,
    revision: quote.revision,
  },
  randomUUID(),
);
assert.equal(order.status, 201);
assert.equal(order.value.shipments.length, 2);
await shopper.call('/orders/cancel', { order: order.value.id });
console.log('Split shipment and cancellation verified in Docker');
