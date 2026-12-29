import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.js';
import { sampleReview } from '../scripts/demo-reviews.js';

test('sample reviews cover every catalog variant without duplicate text', () => {
  const store = openStore(':memory:');
  try {
    const used = new Set();
    const products = store.all('SELECT * FROM products WHERE active=1');
    for (const product of products) {
      for (let i = 0; i < 4; i++) {
        const review = sampleReview(product,used);
        assert.equal(review.product,product.id);
        assert.ok(review.rating >= 1 && review.rating <= 5);
        assert.ok(review.body.length >= 5 && review.body.length <= 1000);
        assert.doesNotMatch(review.body, /undefined/);
      }
    }
    assert.equal(used.size, products.length * 4);
    assert.throws(() => store.submitReview({user_id:'no-order'},sampleReview(products[0],used),true), /delivered/);
  } finally {
    store.db.close();
  }
});
