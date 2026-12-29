import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';

const folder = mkdtempSync(join(tmpdir(), 'cartfletch-email-'));
const dbPath = join(folder, 'auth.sqlite');
let server, base;
before(async () => {
  const listener = createServer();
  await new Promise((r) => listener.listen(0, '127.0.0.1', r));
  const port = listener.address().port;
  await new Promise((r) => listener.close(r));
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['src/server.js'], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      PUBLIC_ORIGIN: base,
      DATA_PATH: dbPath,
      DATABASE_PATH: dbPath,
      NODE_ENV: 'test',
      MAIL_OUTBOX_PATH: join(folder, 'mail'),
      RESEND_API_KEY: '',
      RECAPTCHA_MODE: 'off',
      ADMIN_EMAIL: '',
      ADMIN_PASSWORD: '',
    },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  let errors = '';
  server.stderr.on('data', (b) => (errors += b));
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base + '/api/health')).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw Error(errors || 'Test server failed to start');
});
after(async () => {
  if (server?.exitCode === null) {
    server.send('shutdown');
    await new Promise((r) => server.once('exit', r));
  }
  rmSync(folder, { recursive: true, force: true });
});
class Guest {
  cookie = '';
  csrf = '';
  async request(path, data, headers = {}) {
    const res = await fetch(base + path, {
      method: data === undefined ? 'GET' : 'POST',
      headers: {
        ...(this.cookie ? { Cookie: this.cookie } : {}),
        ...(data !== undefined
          ? { 'Content-Type': 'application/json', Origin: base, 'X-CSRF-Token': this.csrf }
          : {}),
        ...headers,
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    const cookie = res.headers.get('set-cookie');
    if (cookie) this.cookie = cookie.split(';')[0];
    const value = await res.json();
    if (value.csrf) this.csrf = value.csrf;
    return { status: res.status, value };
  }
  async init() {
    await this.request('/api/session');
    return this;
  }
}
const account = {
  name: 'Email Test',
  email: 'email-test@example.test',
  password: 'Original-password-2026!',
};
function mutateChallenge(id, field, value) {
  const db = new DatabaseSync(dbPath);
  try {
    const statement =
      field === 'expires'
        ? 'UPDATE email_challenges SET expires=? WHERE id=?'
        : 'UPDATE email_challenges SET created=? WHERE id=?';
    db.prepare(statement).run(value, id);
  } finally {
    db.close();
  }
}
test('registration code is session-bound, random, ten-minute, single-use, and rate-limited', async () => {
  const guest = await new Guest().init(),
    intruder = await new Guest().init();
  assert.equal((await guest.request('/api/register', { ...account, website: 'bot' })).status, 400);
  assert.equal(
    (await guest.request('/api/register', account, { 'X-CSRF-Token': 'invalid' })).status,
    403,
  );
  const issued = await guest.request('/api/register', account);
  assert.equal(issued.status, 202);
  const challenge = issued.value;
  assert.match(challenge.testCode, /^\d{6}$/);
  assert.equal(challenge.expiresAt - challenge.resendAt, 540000);
  assert.equal((await guest.request('/api/session')).value.user, null);
  assert.equal(
    (
      await intruder.request('/api/email/verify', {
        challengeId: challenge.challengeId,
        code: challenge.testCode,
      })
    ).status,
    400,
  );
  const wrong = challenge.testCode === '000000' ? '111111' : '000000';
  assert.equal(
    (await guest.request('/api/email/verify', { challengeId: challenge.challengeId, code: wrong }))
      .status,
    400,
  );
  assert.equal(
    (await guest.request('/api/email/resend', { challengeId: challenge.challengeId })).status,
    429,
  );
  mutateChallenge(challenge.challengeId, 'expires', Date.now() - 1);
  assert.equal(
    (
      await guest.request('/api/email/verify', {
        challengeId: challenge.challengeId,
        code: challenge.testCode,
      })
    ).status,
    400,
  );
  mutateChallenge(challenge.challengeId, 'created', Date.now() - 61000);
  const fresh = await guest.request('/api/email/resend', { challengeId: challenge.challengeId });
  assert.equal(fresh.status, 202);
  assert.match(fresh.value.testCode, /^\d{6}$/);
  assert.notEqual(fresh.value.testCode, challenge.testCode);
  assert.equal(
    (
      await guest.request('/api/email/verify', {
        challengeId: challenge.challengeId,
        code: challenge.testCode,
      })
    ).status,
    400,
  );
  const prior = guest.cookie;
  const verified = await guest.request('/api/email/verify', {
    challengeId: challenge.challengeId,
    code: fresh.value.testCode,
  });
  assert.equal(verified.status, 200);
  assert.equal(verified.value.user.emailVerified, true);
  assert.notEqual(prior, guest.cookie);
  assert.equal(
    (
      await guest.request('/api/email/verify', {
        challengeId: challenge.challengeId,
        code: fresh.value.testCode,
      })
    ).status,
    409,
  );
});
test('password reset revokes existing sessions, cannot be replayed, and preserves login requirements', async () => {
  const signedIn = await new Guest().init();
  const login=await signedIn.request('/api/login',account);
  assert.equal(login.status,202);
  assert.equal(login.value.purpose,'login');
  assert.equal((await signedIn.request('/api/session')).value.user,null);
  const proof={challengeId:login.value.challengeId,code:login.value.testCode};
  assert.equal((await signedIn.request('/api/email/verify',proof)).status,200);
  const guest = await new Guest().init();
  assert.notEqual((await guest.request('/api/email/verify',proof)).status,200);
  const issued = await guest.request('/api/password/reset', { email: account.email });
  assert.equal(issued.status, 202);
  const newPassword = 'Changed-password-2026!';
  assert.equal(
    (
      await guest.request('/api/password/confirm', {
        challengeId: issued.value.challengeId,
        code: 'invalid',
        password: newPassword,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await guest.request('/api/password/confirm', {
        challengeId: issued.value.challengeId,
        code: issued.value.testCode,
        password: newPassword,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await guest.request('/api/password/confirm', {
        challengeId: issued.value.challengeId,
        code: issued.value.testCode,
        password: newPassword,
      })
    ).status,
    400,
  );
  assert.equal((await signedIn.request('/api/operations')).status, 401);
  assert.equal((await guest.request('/api/login', account)).status, 401);
  assert.equal(
    (await guest.request('/api/login', { ...account, password: newPassword })).status,
    202,
  );
});
test('Google v2/v3 validation checks score, action, hostname and honeypot', async () => {
  const saved = { ...process.env };
  const originalFetch = globalThis.fetch;
  try {
    Object.assign(process.env, {
      NODE_ENV: 'test',
      RECAPTCHA_MODE: 'adaptive',
      RECAPTCHA_V2_SITE_KEY: 'test-public-v2',
      RECAPTCHA_V2_SECRET_KEY: 'test-private-v2',
      RECAPTCHA_V3_SITE_KEY: 'test-public-v3',
      RECAPTCHA_V3_SECRET_KEY: 'test-private-v3',
      RECAPTCHA_MIN_SCORE: '0.6',
    });
    const { protectForm } = await import('../src/auth-security.js?captcha-test');
    let answer = { success: true, hostname: 'example.test', score: 0.9, action: 'register' };
    globalThis.fetch = async (url, options) => {
      assert.equal(String(url), 'https://www.google.com/recaptcha/api/siteverify');
      assert.equal(options.body.get('response'), 'synthetic-token');
      return new Response(JSON.stringify(answer), { status: 200 });
    };
    const domains = new Set(['example.test']);
    const v3 = { captchaVersion: 'v3', captchaToken: 'synthetic-token' };
    await protectForm(v3, 'register', domains);
    answer = { ...answer, score: 0.2 };
    await assert.rejects(
      protectForm(v3, 'register', domains),
      (e) => e.code === 'CAPTCHA_CHALLENGE',
    );
    answer = { ...answer, score: 0.9, action: 'login' };
    await assert.rejects(protectForm(v3, 'register', domains), /did not match/);
    answer = { success: true, hostname: 'attacker.test' };
    const v2 = { captchaVersion: 'v2', captchaToken: 'synthetic-token' };
    await assert.rejects(protectForm(v2, 'register', domains), /unsuccessful/);
    answer = { success: true, hostname: 'example.test' };
    await protectForm(v2, 'register', domains);
    await assert.rejects(
      protectForm({ ...v2, website: 'bot' }, 'register', domains),
      /Unable to process/,
    );
    await assert.rejects(protectForm({}, 'register', domains), /human verification/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
});

test('Resend delivery uses server-held credentials, idempotency and no response code leakage', async () => {
  const saved = { ...process.env };
  const originalFetch = globalThis.fetch;
  const { openStore } = await import('../src/store.js');
  const store = openStore(':memory:');
  try {
    Object.assign(process.env, {
      NODE_ENV: 'test',
      RESEND_API_KEY: 'synthetic-test-secret',
      RESEND_FROM: 'Cartfletch <test@example.test>',
      RECAPTCHA_MODE: 'off',
    });
    const { emailChallenges } = await import('../src/auth-security.js?resend-test');
    let sentCode;
    globalThis.fetch = async (url, options) => {
      assert.equal(String(url), 'https://api.resend.com/emails');
      assert.equal(options.headers.Authorization, 'Bearer synthetic-test-secret');
      assert.match(options.headers['Idempotency-Key'], /^cartfletch-email-/);
      const body = JSON.parse(options.body);
      assert.equal(body.from, 'Cartfletch <test@example.test>');
      assert.equal(body.to[0], 'receiver@example.test');
      sentCode = body.text.match(/code is (\d{6})/)[1];
      assert.match(body.text, /10 minutes/);
      return new Response(JSON.stringify({ id: 'synthetic-delivery' }), { status: 200 });
    };
    const session = store.newSession(),
      service = emailChallenges(store);
    const result = await service.create(session, {
      email: 'receiver@example.test',
      purpose: 'register',
      name: 'Test',
      password: 'hashed-fixture',
    });
    assert.equal(result.delivery, 'email');
    assert.equal(result.testCode, undefined);
    assert.match(sentCode, /^\d{6}$/);
    assert.equal(
      service.consume(session, result.challengeId, sentCode, () => true),
      true,
    );
    assert.throws(
      () => service.consume(session, result.challengeId, sentCode, () => true),
      /invalid or expired/,
    );
    globalThis.fetch = async () => new Response('{}', { status: 503 });
    await assert.rejects(
      service.create(session, {
        email: 'receiver@example.test',
        purpose: 'register',
        name: 'Test',
        password: 'hashed-fixture',
      }),
      /Unable to deliver/,
    );
    assert.equal(store.get('SELECT count(*) AS count FROM email_challenges').count, 0);
  } finally {
    store.db.close();
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
});

test('existing email registration does not disclose account existence before mailbox proof', async () => {
  const guest = await new Guest().init();
  const issued = await guest.request('/api/register', {
    ...account,
    password: 'Attempted-duplicate-password-2026!',
  });
  assert.equal(issued.status, 202);
  const proof = { challengeId: issued.value.challengeId, code: issued.value.testCode };
  assert.equal((await guest.request('/api/email/verify', proof)).status, 409);
  assert.equal((await guest.request('/api/email/verify', proof)).status, 400);
  assert.equal((await guest.request('/api/session')).value.user, null);
});

test('persisted email-code key preserves unexpired challenges across server restarts', async () => {
  const saved = { ...process.env };
  const { openStore } = await import('../src/store.js');
  const store = openStore(':memory:');
  try {
    Object.assign(process.env, {
      NODE_ENV: 'test',
      EMAIL_CODE_SECRET: '',
      EMAIL_CODE_SECRET_FILE: join(folder, 'email-restart.key'),
      MAIL_OUTBOX_PATH: join(folder, 'restart-mail'),
      RESEND_API_KEY: '',
      RECAPTCHA_MODE: 'off',
    });
    const first = await import('../src/auth-security.js?restart-first');
    const session = store.newSession();
    const issued = await first.emailChallenges(store).create(session, {
      email: 'restart@example.test',
      purpose: 'register',
      name: 'Restart Test',
      password: 'fixture-hash',
    });
    const second = await import('../src/auth-security.js?restart-second');
    assert.equal(
      second
        .emailChallenges(store)
        .consume(session, issued.challengeId, issued.testCode, () => true),
      true,
    );
  } finally {
    store.db.close();
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
});

test('sandbox mail retention removes only expired challenge artifacts', async () => {
  const { writeFileSync, existsSync } = await import('node:fs');
  const { randomUUID } = await import('node:crypto');
  const directory = mkdtempSync(join(tmpdir(), 'cf-mail-retention-'));
  const prior = { ...process.env };
  try {
    process.env.NODE_ENV = 'test';
    process.env.RESEND_API_KEY = '';
    process.env.MAIL_OUTBOX_PATH = directory;
    const { clearExpiredLocalMail } = await import('../src/auth-security.js?retention');
    const now = Date.now(),
      old = join(directory, `${now - 2 * 86400000}-${randomUUID()}-register.txt`),
      fresh = join(directory, `${now}-${randomUUID()}-login.txt`),
      other = join(directory, 'unrelated.txt');
    for (const target of [old, fresh, other])
      writeFileSync(target, 'Synthetic local mailbox fixture');
    clearExpiredLocalMail(now);
    assert.equal(existsSync(old), false);
    assert.equal(existsSync(fresh), true);
    assert.equal(existsSync(other), true);
    rmSync(directory, { recursive: true, force: true });
    assert.doesNotThrow(() => clearExpiredLocalMail(now));
  } finally {
    for (const key of ['NODE_ENV', 'RESEND_API_KEY', 'MAIL_OUTBOX_PATH']) {
      if (prior[key] === undefined) delete process.env[key];
      else process.env[key] = prior[key];
    }
    rmSync(directory, { recursive: true, force: true });
  }
});
