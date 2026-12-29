import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.NODE_ENV === 'production') throw new Error('The demo runs locally only.');
const folder = resolve('runtime/showcase');
const database = resolve(folder, 'market.sqlite');
if (!existsSync(folder)) {
  execFileSync(process.execPath, [fileURLToPath(new URL('./seed-demo.mjs', import.meta.url))], {
    stdio: 'inherit',
  });
}
if (!existsSync(database))
  throw Error('The demo folder is missing its database. No files were overwritten.');
console.log(readFileSync(resolve(folder, 'summary.json'), 'utf8'));
console.log(
  'Local sign-in details are in runtime/showcase/accounts.json. Check runtime/mail for new sign-in codes.',
);
if (!process.argv.includes('--seed-only')) {
  const port = process.env.PORT || '3196';
  Object.assign(process.env, {
    NODE_ENV: 'development',
    DATABASE_PATH: database,
    MEDIA_PATH: resolve(folder, 'media'),
    HOST: '127.0.0.1',
    PORT: port,
    PUBLIC_ORIGIN: 'http://127.0.0.1:' + port,
    MAIL_OUTBOX_PATH: resolve('runtime/mail'),
    RESEND_API_KEY: '',
    RECAPTCHA_MODE: 'off',
    ADMIN_EMAIL: '',
    ADMIN_PASSWORD: '',
    CLAMAV_HOST: '',
  });
  await import('../src/server.js');
}
