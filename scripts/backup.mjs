import { backup, DatabaseSync } from 'node:sqlite';
import { mkdirSync, cpSync, existsSync, writeFileSync, lstatSync, realpathSync } from 'node:fs';
import { dirname, resolve, join, basename, relative, isAbsolute, sep } from 'node:path';
const source = resolve(process.env.DATABASE_PATH || 'runtime/cartfletch.sqlite');
if (!existsSync(source)) throw Error('Database file does not exist. Set DATABASE_PATH.');
const root = dirname(realpathSync(source));
const requested = process.argv[2] ?? 'runtime/backups/' + new Date().toISOString().replaceAll(':', '-');
if (!requested || requested.split(/[\\/]/).includes('..') || /[\0\r\n]/.test(requested))
  throw Error('Choose a new backup directory without parent references.');
const target = resolve(requested);
if (existsSync(target)) throw Error('Choose a new backup destination.');
const parent = dirname(target);
mkdirSync(parent, { recursive: true, mode: 0o700 });
const dest = join(realpathSync(parent), basename(target));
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
const check = new DatabaseSync(join(dest, 'cartfletch.sqlite'), { readOnly: true });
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
