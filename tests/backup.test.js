import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';

test('backup preserves data and media and refuses unsafe or existing destinations', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'cartfletch-backup-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = join(root, 'source.sqlite');
  const db = new DatabaseSync(source);
  db.exec('CREATE TABLE inventory(qty INTEGER); INSERT INTO inventory VALUES(7)');
  db.close();
  const media = join(root, 'uploads');
  mkdirSync(media);
  writeFileSync(join(media, 'sample.jpg'), 'synthetic');
  writeFileSync(join(root, 'audit-chain.key'), 'fixture');
  const run = (target, parent = root) => spawnSync(process.execPath, ['scripts/backup.mjs', target], {
    env: { ...process.env, DATABASE_PATH: source, MEDIA_PATH: media, BACKUP_ROOT: parent },
    encoding: 'utf8',
  });
  const target = join(root, 'snapshot');
  const result = run(target);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(readFileSync(join(target, 'manifest.json'))).integrity, 'ok');
  assert.equal(readFileSync(join(target, 'media', 'sample.jpg'), 'utf8'), 'synthetic');
  assert.equal(readFileSync(join(target, 'audit-chain.key'), 'utf8'), 'fixture');
  const copy = new DatabaseSync(join(target, 'cartfletch.sqlite'), { readOnly: true });
  assert.equal(copy.prepare('SELECT qty FROM inventory').get().qty, 7);
  copy.close();
  assert.match(run(target).stderr, /new backup destination/);
  assert.match(run('nested', media).stderr, /inside the media/);
  assert.match(run(join(tmpdir(), 'outside')).stderr, /BACKUP_ROOT/);
  assert.match(run('file:backup').stderr, /BACKUP_ROOT/);
  assert.match(run(root + '/nested/../blocked').stderr, /parent references/);
});
