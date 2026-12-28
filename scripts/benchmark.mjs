import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { backup, DatabaseSync } from 'node:sqlite';

const work = mkdtempSync(join(tmpdir(), 'cartfletch-benchmark-'));
const database = join(work, 'market.sqlite');
const listener = createServer();
await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['src/server.js'], {
  env: {
    ...process.env,
    PORT: String(port),
    HOST: '127.0.0.1',
    PUBLIC_ORIGIN: origin,
    DATABASE_PATH: database,
    NODE_ENV: 'test',
    ADMIN_EMAIL: '',
    ADMIN_PASSWORD: '',
  },
  stdio: 'ignore',
});
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function start() {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(origin + '/api/health')).ok) return;
    } catch {}
    await wait(100);
  }
  throw Error('Server not ready');
}
async function load(clients, requests) {
  const durations = [];
  let failures = 0;
  const started = performance.now();
  await Promise.all(
    Array.from({ length: clients }, async () => {
      for (let i = 0; i < requests; i++) {
        const begin = performance.now();
        const res = await fetch(
          origin + (i % 3 === 0 ? '/api/catalog?category=Living' : '/api/catalog'),
        );
        await res.arrayBuffer();
        durations.push(performance.now() - begin);
        if (!res.ok) failures++;
      }
    }),
  );
  durations.sort((a, b) => a - b);
  const percentile = (p) =>
    Number(
      durations[Math.min(durations.length - 1, Math.ceil(durations.length * p) - 1)].toFixed(2),
    );
  return {
    clients,
    requests: durations.length,
    failures,
    p50_ms: percentile(0.5),
    p95_ms: percentile(0.95),
    p99_ms: percentile(0.99),
    requests_per_second: Number(
      (durations.length / ((performance.now() - started) / 1000)).toFixed(1),
    ),
  };
}
try {
  await start();
  const results = [await load(5, 10), await load(10, 15)];
  const db = new DatabaseSync(database, { readOnly: true });
  const original = db.prepare('SELECT count(*) AS count FROM products').get().count;
  const destination = join(work, 'backup.sqlite');
  await backup(db, destination);
  db.close();
  const restored = new DatabaseSync(destination, { readOnly: true });
  const integrity = restored.prepare('PRAGMA integrity_check').get().integrity_check;
  const copied = restored.prepare('SELECT count(*) AS count FROM products').get().count;
  restored.close();
  console.log(
    JSON.stringify(
      {
        environment: { node: process.version, platform: process.platform },
        workloads: results,
        backupRestore: { integrity, originalProducts: original, restoredProducts: copied },
      },
      null,
      2,
    ),
  );
  if (results.some((x) => x.failures) || integrity !== 'ok' || original !== copied)
    process.exitCode = 1;
} finally {
  server.kill();
  if (server.exitCode === null) await new Promise((resolve) => server.once('exit', resolve));
  rmSync(work, { recursive: true, force: true });
}
