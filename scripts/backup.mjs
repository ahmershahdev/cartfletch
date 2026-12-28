import { backup, DatabaseSync } from 'node:sqlite';
import { mkdirSync, cpSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
const source = resolve(process.env.DATABASE_PATH || 'runtime/cartfletch.sqlite');
if (!existsSync(source)) throw Error('Database file does not exist. Set DATABASE_PATH.');
const root = dirname(source);
const dest = resolve(
  process.argv[2] || 'runtime/backups/' + new Date().toISOString().replaceAll(':', '-'),
);
if (existsSync(dest)) throw Error('Choose a new backup destination.');
mkdirSync(dest, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(source, { readOnly: true });
try {
  await backup(db, join(dest, 'cartfletch.sqlite'));
} finally {
  db.close();
}
for (const name of ['audit-chain.key', 'mfa-encryption.key', 'email-code.key', 'media'])
  if (existsSync(join(root, name)))
    cpSync(join(root, name), join(dest, name), {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
const check = new DatabaseSync(join(dest, 'cartfletch.sqlite'), { readOnly: true });
const result = check.prepare('PRAGMA integrity_check').get();
check.close();
if (result.integrity_check !== 'ok') throw Error('Backup failed integrity check.');
writeFileSync(
  join(dest, 'manifest.json'),
  JSON.stringify({ created: new Date().toISOString(), integrity: result.integrity_check }, null, 2),
  { mode: 0o600 },
);
console.log('Backup verified:', dest);
