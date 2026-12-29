import { backup, DatabaseSync } from 'node:sqlite';
import { mkdirSync, cpSync, existsSync, writeFileSync, lstatSync, realpathSync } from 'node:fs';
import { dirname, resolve, join, basename, relative, isAbsolute, sep } from 'node:path';
const source = resolve(process.env.DATABASE_PATH || 'runtime/cartfletch.sqlite');
if (!existsSync(source)) throw Error('Database file does not exist. Set DATABASE_PATH.');
const root = dirname(realpathSync(source));
const parent = resolve(process.env.BACKUP_ROOT || 'runtime/backups');
const requested = process.argv[2] ?? new Date().toISOString().replaceAll(':', '-');
const name = basename(requested);
if (!/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,119}$/.test(name) || name.endsWith('.') ||
    (requested !== name && resolve(requested) !== join(parent, name)) ||
    requested.split(/[\\/]/).includes('..'))
  throw Error('Choose a backup name directly inside BACKUP_ROOT without parent references.');
mkdirSync(parent, { recursive: true, mode: 0o700 });
const dest = join(realpathSync(parent), name);
if (existsSync(dest)) throw Error('Choose a new backup destination.');
const media = resolve(process.env.MEDIA_PATH || join(root, 'media'));
if (existsSync(media)) {
  const child = relative(realpathSync(media), dest);
  if (!isAbsolute(child) && child !== '..' && !child.startsWith('..' + sep))
    throw Error('Backups cannot be stored inside the media directory.');
}
// Claim the destination atomically, including when two backup jobs race.
mkdirSync(dest, { mode: 0o700 });
const db = new DatabaseSync(source, { readOnly: true });
try {
  await backup(db, join(dest, 'cartfletch.sqlite'));
} finally {
  db.close();
}
for (const name of ['audit-chain.key', 'mfa-encryption.key', 'email-code.key', 'media']) {
  const from = name === 'media' ? media : join(root, name);
  if (!existsSync(from)) continue;
  cpSync(from, join(dest, name), {
    recursive: true,
    errorOnExist: true,
    force: false,
    filter(path) {
      if (lstatSync(path).isSymbolicLink()) throw Error('Refusing to copy symbolic links.');
      return true;
    },
  });
}
const snapshot = join(dest, 'cartfletch.sqlite');
const canonical = realpathSync(snapshot);
if (canonical !== snapshot || !lstatSync(canonical).isFile())
  throw Error('Unexpected backup file location.');
const check = new DatabaseSync(canonical, { readOnly: true });
try {
  if (check.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok')
    throw Error('Backup failed integrity check.');
} finally {
  check.close();
}
writeFileSync(
  join(dest, 'manifest.json'),
  JSON.stringify({ created: new Date().toISOString(), integrity: 'ok' }, null, 2),
  { mode: 0o600, flag: 'wx' },
);
console.log('Backup verified:', dest);
