import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

test('release gate rejects missing modules, empty reports and uncovered branches', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'cartfletch-gate-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'coverage'));
  mkdirSync(join(cwd, 'src'));
  const file = join(cwd, 'src', 'example.js');
  writeFileSync(file, 'export const pick = value => value ? 1 : 0;');
  const complete = { branches: { covered: 2, total: 2, pct: 100 } };
  const run = (summary) => {
    writeFileSync(join(cwd, 'coverage', 'coverage-summary.json'), JSON.stringify(summary));
    return spawnSync(process.execPath, [resolve('scripts/release-gate.mjs'), 'backend'], {
      cwd,
      encoding: 'utf8',
    });
  };
  assert.equal(run({ total: complete, [file]: complete }).status, 0);
  assert.match(run({}).stderr, /empty branch totals/);
  assert.match(run({ total: complete }).stderr, /missing coverage for/);
  const partial = { branches: { covered: 1, total: 2, pct: 50 } };
  assert.match(run({ total: complete, [file]: partial }).stderr, /1 uncovered/);
  assert.match(run({ total: partial, [file]: complete }).stderr, /total has 1 uncovered/);
  assert.match(run({ total: complete, [file]: {} }).stderr, /invalid branch counters/);
});
