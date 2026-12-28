import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { DatabaseSync, backup } from 'node:sqlite';
import sharp from 'sharp';
import { openStore, Problem } from '../src/store.js';
import { mediaService, sanitizeImage, scanClamAV } from '../src/media.js';
import { lineAmount } from '../src/marketplace.js';

const actor = { user_id: 'test-seller', role: 'seller', seller: 'Studio North' };
test('quarantine verifies file type, safely re-encodes, denies private access, fails closed and retries', async () => {
  const root = mkdtempSync(join(tmpdir(), 'cf-media-'));
  const store = openStore(':memory:');
  let fail = true;
  const media = mediaService(store, {
    root,
    scanner: async () => {
      if (fail) throw Error('offline scanner');
    },
  });
  try {
    const bytes = await sharp({
      create: { width: 40, height: 40, channels: 3, background: '#285b84' },
    })
      .png()
      .toBuffer();
    const upload = media.receive(actor, bytes, 'image/png', 'sample.png');
    assert.equal(media.readPublic(upload.id), null);
    assert.equal(await media.processNext(), false);
    assert.equal(media.list(actor)[0].status, 'failed');
    assert.equal(media.list({ ...actor, seller: 'Other' }).length, 0);
    assert.throws(() => media.retry({ ...actor, seller: 'Other' }, upload.id), { status: 404 });
    fail = false;
    media.retry(actor, upload.id);
    assert.equal(await media.processNext(), true);
    assert.equal(media.isApproved(actor.seller, upload.id), true);
    assert.equal((await sharp(media.readPrivate(actor, upload.id)).metadata()).format, 'jpeg');
    assert.throws(() => media.readPrivate({ ...actor, seller: 'Other' }, upload.id), {
      status: 404,
    });
    const product = store.product('studio-headphones');
    store.run('UPDATE products SET image=? WHERE id=?', upload.id, product.id);
    assert.ok(media.readPublic(upload.id));
    const path = join(root, 'approved', upload.id + '.jpg');
    const original = readFileSync(path);
    writeFileSync(path, Buffer.from('corrupted media'));
    assert.equal(media.readPublic(upload.id), null);
    assert.throws(() => media.readPrivate(actor, upload.id), { status: 404 });
    writeFileSync(path, original);
    store.run('UPDATE products SET active=0 WHERE id=?', product.id);
    assert.equal(media.readPublic(upload.id), null);
    const bad = media.receive(actor, Buffer.from('bad'), 'image/png', 'bad.png');
    await media.processNext();
    assert.equal(media.list(actor).find((m) => m.id === bad.id).status, 'rejected');
    const fake = media.receive(
      actor,
      Buffer.concat([bytes, Buffer.from('EICAR-STANDARD-ANTIVIRUS-TEST-FILE')]),
      'image/png',
      'eicar.png',
    );
    await media.processNext();
    assert.equal(media.list(actor).find((m) => m.id === fake.id).status, 'rejected');
    assert.throws(() => media.receive(actor, Buffer.from('x'), 'image/svg+xml', 'bad.svg'), {
      status: 400,
    });
    const damaged = media.receive(actor, bytes.subarray(0, 16), 'image/png', 'damaged.png');
    await media.processNext();
    assert.equal(media.list(actor).find((m) => m.id === damaged.id).status, 'rejected');
    await assert.rejects(sanitizeImage(bytes, 'image/jpeg'), /signature/);
    assert.equal(await media.processNext(), false);
    media.cleanup(Date.now() + 8 * 86400000);
    assert.equal(media.list(actor).length, 1);
  } finally {
    store.db.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('ClamAV wire protocol accepts clean verdict, rejects malware and invalid replies', async () => {
  const responses = ['stream: OK\0', 'stream: Test FOUND\0', 'ERROR\0'];
  const server = createServer((socket) => socket.once('data', () => socket.end(responses.shift())));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    assert.equal(await scanClamAV(Buffer.from('safe'), '127.0.0.1', port), true);
    await assert.rejects(scanClamAV(Buffer.from('unsafe'), '127.0.0.1', port), /Malware/);
    await assert.rejects(scanClamAV(Buffer.from('bad'), '127.0.0.1', port), /rejected/);
  } finally {
    await new Promise((r) => server.close(r));
  }
  await assert.rejects(scanClamAV(Buffer.from('offline'), '127.0.0.1', port), /unavailable/);
});

test('stock holds expire, audit chain detects tampering and backup reopens with keys', async () => {
  const root = mkdtempSync(join(tmpdir(), 'cf-restore-'));
  const path = join(root, 'db.sqlite');
  const snapshot = join(root, 'backup.sqlite');
  let store = openStore(path);
  try {
    const visitor = store.newSession(null, null);
    const product = store.product('studio-headphones');
    store.setCart(visitor.owner, product.id, 1);
    const quote = store.cart(visitor.owner);
    const hold = store.reserveCart(visitor.owner, { revision: quote.revision });
    assert.equal(store.reserveCart(visitor.owner, { revision: quote.revision }).id, hold.id);
    assert.equal(store.inventory.expire(hold.expiresAt), 1);
    assert.equal(store.inventory.expire(hold.expiresAt), 0);
    const newer = store.reserveCart(visitor.owner, { revision: quote.revision });
    assert.notEqual(newer.id, hold.id);
    store.audit('tester', 'backup', 'fixture');
    assert.equal(store.auditIntegrity().valid, true);
    const sealed = store.sealFactor('TESTSECRET');
    assert.equal(store.openFactor(sealed), 'TESTSECRET');
    await backup(store.db, snapshot);
    store.db.close();
    store = openStore(snapshot);
    assert.equal(store.cart(visitor.owner).count, 1);
    assert.equal(store.openFactor(sealed), 'TESTSECRET');
    assert.equal(store.auditIntegrity().valid, true);
    store.run("UPDATE audit SET action='tampered' WHERE action='backup'");
    assert.equal(store.auditIntegrity().valid, false);
    assert.deepEqual(lineAmount(0, 0, 0, 0, 0), { discount: 0, tax: 0, net: 0 });
  } finally {
    store.db.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('durable background jobs retry failed actions and preserve successful notices', () => {
  const store = openStore(':memory:');
  try {
    const owner = 'synthetic-user';
    const job = store.market.enqueue('notice', {
      owner,
      kind: 'fixture',
      title: 'Fixture',
      body: 'Synthetic background notification',
      link: '/shop',
    });
    assert.equal(store.market.jobTick(), true);
    assert.equal(store.market.notices(owner).length, 1);
    assert.equal(store.get('SELECT state FROM jobs WHERE id=?', job).state, 'done');
    const bad = store.market.enqueue('unrecognized', {});
    for (let i = 0; i < 3; i++) {
      assert.equal(store.market.jobTick(), false);
      store.run('UPDATE jobs SET available=0 WHERE id=?', bad);
    }
    assert.equal(store.get('SELECT state FROM jobs WHERE id=?', bad).state, 'failed');
    assert.equal(store.market.jobTick(), false);
  } finally {
    store.db.close();
  }
});
