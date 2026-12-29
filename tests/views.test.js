import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.js';
import { renderPage } from '../src/views.js';
const origin = 'https://cartfletch.ahmershah.dev';
test('catalog lookahead keeps the page boundary and seller finish groups intact', () => {
  const store = openStore(':memory:');
  try {
    const query = { grouped: true, sort: 'price', limit: 24 };
    const page = store.catalog(query);
    const preview = store.catalog(query, { lookAhead: true });
    const next = store.catalog({ ...query, page: 2 });
    assert.equal(page.length, 24);
    assert.equal(preview.length, 25);
    assert.deepEqual(preview.slice(0, 24), page);
    assert.deepEqual(preview[24], next[0]);
    assert.ok(!page.some((item) => item.id === next[0].id));
    for (const item of [...page, ...next]) {
      for (const option of item.options) {
        assert.equal(option.seller, item.seller);
        assert.equal(option.variant_group, item.variant_group);
      }
    }
  } finally {
    store.db.close();
  }
});

test('all public and private HTML routes, query canonicalization, variants, reviews and pagination', () => {
  const store = openStore(':memory:');
  const render = (path) =>
    renderPage({
      store,
      url: new URL(path, origin),
      nonce: 'test-nonce',
      canonical: origin,
      assetVersion: () => 'test',
    });
  try {
    assert.equal(render('/').status, 200);
    for (const path of [
      '/cart',
      '/checkout',
      '/saved',
      '/orders',
      '/account',
      '/operations',
      '/support',
      '/compare',
      '/notifications',
      '/orders/12345678-1234-1234-1234-123456789abc',
    ]) {
      const p = render(path);
      assert.equal(p.status, 200);
      assert.match(p.html, /noindex, nofollow/);
    }
    assert.equal(render('/orders/invalid').status, 404);
    assert.equal(render('/product/invalid').status, 404);
    for (const path of [
      '/shop',
      '/shop?category=Living',
      '/shop?category=bad',
      '/shop?sort=price',
      '/shop?sort=expensive',
      '/shop?sort=name',
      '/shop?q=not-existing',
      '/shop?page=999999',
    ])
      assert.equal(render(path).status, 200);
    assert.match(render('/shop?q=%3Cscript%3E').html, /&lt;script&gt;/);
    assert.match(render('/shop?q=studio').html, /noindex, nofollow/);
    const p = store.product('studio-headphones');
    store.run(
      'UPDATE products SET variant_group=?,attributes_json=? WHERE id=?',
      'audio',
      '{"color":"Blue"}',
      p.id,
    );
    for (let i = 0; i < 30; i++)
      store.run(
        'INSERT INTO products(id,name,category,seller,price,stock,image,description,barcode,variant_group,attributes_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
        'fixture-' + i,
        'Fixture ' + i,
        p.category,
        p.seller,
        1000,
        i === 0 ? 0 : 2,
        p.image,
        'Synthetic pagination fixture',
        'FIX-' + i,
        'audio',
        '{"color":"White"}',
      );
    assert.match(render('/shop?page=1').html, /Next page/);
    assert.match(render('/shop?page=2').html, /Previous page/);
    assert.match(render('/product/fixture-0').html, /Sold out/);
    assert.match(render('/product/studio-headphones').html, /Choose a variant/);
    store.run(
      'INSERT INTO users(id,email,name,password,role,email_verified) VALUES(?,?,?,?,?,?)',
      'test-reviewer',
      'review@example.test',
      'Reviewer',
      'synthetic',
      'shopper',
      Date.now(),
    );
    store.run(
      'INSERT INTO reviews(product,user_id,rating,body) VALUES(?,?,?,?)',
      p.id,
      'test-reviewer',
      5,
      'Synthetic review',
    );
    const detail = render('/product/studio-headphones');
    assert.match(detail.html, /Synthetic review/);
    assert.match(detail.html, /aggregateRating/);
    store.run('UPDATE reviews SET is_demo=1 WHERE user_id=?','test-reviewer');
    const demo=render('/product/studio-headphones');
    assert.match(demo.html,/Sample review/);
    assert.doesNotMatch(demo.html,/aggregateRating/);
  } finally {
    store.db.close();
  }
});
