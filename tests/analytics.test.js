import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.js';
import { salesReport } from '../src/analytics.js';

test('sales periods count orders once, include refunds and exclude canceled purchases', (t) => {
  const db = openStore(':memory:');
  t.after(() => db.db.close());
  const now = Date.parse('2026-04-15T12:00:00Z');
  const report = () => salesReport(db, '7', now);
  assert.equal(report().series.length, 7);
  assert.deepEqual(report().orders, []);
  const products = db.all('SELECT id FROM products ORDER BY id LIMIT 2');
  function order(id, created, status = 'delivered') {
    db.run(
      `INSERT INTO orders(id,owner,email,name,address,subtotal,shipping,discount,total,status,payment,idem,created)
      VALUES(?, 'test','example@example.test','Buyer','Example address',400,0,0,400,?,'sandbox',?,?)`,
      id,
      status,
      id,
      created,
    );
    for (let i = 0; i < products.length; i++)
      db.run(
        `INSERT INTO order_lines(order_id,product,name,seller,qty,price) VALUES(?,?,'Item','Shop',?,?)`,
        id,
        products[i].id,
        i + 1,
        i ? 100 : 200,
      );
  }
  order('previous', '2026-04-08 23:59:59');
  order('first', '2026-04-09 00:00:00');
  order('second', '2026-04-09 00:00:02');
  order('void', '2026-04-10 00:00:00', 'canceled');
  order('future', '2026-04-16 00:00:00');
  db.run(
    "INSERT INTO refunds(id,order_id,amount,reason) VALUES('refund','first',125,'Partial refund')",
  );
  const burst = report();
  assert.equal(burst.previous.sales, 400);
  assert.equal(burst.step, 1000);
  assert.deepEqual(
    burst.series.map((p) => p.sales),
    [275, 0, 400],
  );
  assert.equal(
    burst.categories.reduce((n, c) => n + c.units, 0),
    6,
  );
  assert.equal(burst.products[0].units, 4);
  assert.equal(burst.orders.length, 3);
  assert.ok(burst.orders.every((row) => !('email' in row || 'address' in row)));
  order('today', '2026-04-15 09:00:00');
  assert.deepEqual(
    report().series.map((p) => p.orders),
    [2, 0, 0, 0, 0, 0, 1],
  );
});
