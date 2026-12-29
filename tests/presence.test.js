import { test } from 'node:test';
import assert from 'node:assert/strict';
import { productPresence } from '../src/presence.js';

test('viewers are distinct per product and expire after 30 seconds', () => {
  const rooms = productPresence();
  assert.equal(rooms.visit('a', 'one', 0), 1);
  assert.equal(rooms.visit('a', 'one', 100), 1);
  assert.equal(rooms.visit('a', 'two', 200), 2);
  assert.equal(rooms.visit('b', 'two', 200), 1);
  assert.equal(rooms.visit('a', 'two', 30100), 1);
  rooms.expire(61000);
  assert.equal(rooms.visit('a', 'three', 62000), 1);
});
