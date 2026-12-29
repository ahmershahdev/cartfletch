import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Problem, requireThat } from './store.js';

export const CODE_TTL = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const RESEND_DELAY = 60_000;
const production = process.env.NODE_ENV === 'production';
function emailCodeKey() {
  const configured = process.env.EMAIL_CODE_SECRET;
  if (configured) {
    if (configured.length < 32)
      throw new Error('EMAIL_CODE_SECRET must contain at least 32 characters.');
    return configured;
  }
  const database = process.env.DATABASE_PATH || 'runtime/cartfletch.sqlite';
  const explicitFile = process.env.EMAIL_CODE_SECRET_FILE;
  if (!explicitFile && (process.env.NODE_ENV === 'test' || database === ':memory:'))
    return randomBytes(32).toString('hex');
  const file = resolve(explicitFile || join(dirname(database), 'email-code.key'));
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  try {
    writeFileSync(file, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const key = readFileSync(file, 'utf8').trim();
  if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Invalid persisted email-code key.');
  return key;
}
const pepper = emailCodeKey();
const mailKey = process.env.RESEND_API_KEY;
const mailFrom = process.env.RESEND_FROM;
const localMail = !production && !mailKey;
const testMail = process.env.NODE_ENV === 'test' && localMail;
const mailbox = resolve(process.env.MAIL_OUTBOX_PATH || 'runtime/mail');
export function clearExpiredLocalMail(now = Date.now()) {
  if (!localMail) return;
  let filenames;
  try {
    filenames = readdirSync(mailbox);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  for (const filename of filenames) {
    const match = filename.match(/^(\d+)-[a-f0-9-]{36}-(register|login|reset|contact)\.txt$/);
    if (match && Number(match[1]) < now - 86400000) {
      try {
        unlinkSync(join(mailbox, filename));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
  }
}
const digest = (id, code) => createHmac('sha256', pepper).update(`${id}:${code}`).digest('hex');
const randomCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
const purposeText = {
  contact: 'verify your additional contact address',
  register: 'verify your new account',
  login: 'finish signing in',
  reset: 'reset your password',
};

async function deliver(challenge, code) {
  const subject =
    challenge.purpose === 'reset'
      ? 'Reset your Cartfletch password'
      : challenge.purpose === 'login' ? 'Your Cartfletch sign-in code' : 'Your Cartfletch verification code';
  const text = `Your Cartfletch code is ${code}. Use it to ${purposeText[challenge.purpose]}. It expires in 10 minutes and can only be used once. If you did not request this code, you can ignore this message.`;
  if (localMail) {
    mkdirSync(mailbox, { recursive: true, mode: 0o700 });
    const file = join(mailbox, `${challenge.created}-${challenge.id}-${challenge.purpose}.txt`);
    writeFileSync(file, `To: ${challenge.email}\nSubject: ${subject}\n\n${text}\n`, {
      mode: 0o600,
    });
    return { delivery: 'sandbox', ...(testMail ? { testCode: code } : {}) };
  }
  requireThat(
    mailKey && mailFrom,
    503,
    'Email delivery is not configured. Please try again later.',
  );
  let response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${mailKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `cartfletch-email-${challenge.id}-${challenge.created}`,
      },
      body: JSON.stringify({
        from: mailFrom,
        to: [challenge.email],
        subject,
        text,
        html: `<!doctype html><html lang="en"><body style="margin:0;background:#f6f3ed;font-family:Arial,sans-serif;color:#131820">
          <div style="max-width:480px;margin:32px auto;padding:36px;background:#fffefa;border-top:4px solid #294ddc">
            <strong style="font-size:22px">Cartfletch</strong>
            <h1 style="font:36px Georgia,serif;margin:36px 0 12px">${subject}</h1>
            <p>Enter this code to ${purposeText[challenge.purpose]}.</p>
            <p style="font-size:34px;letter-spacing:7px;padding:18px;background:#f2f4fc;text-align:center">${code}</p>
            <p>Use it once within 10 minutes. Never share it with anyone.</p>
            <p style="color:#54575f">If you didn’t request this code, ignore this message.</p>
          </div></body></html>`,
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new Problem(503, 'Unable to deliver the email code. Please try again shortly.');
  }
  requireThat(response.ok, 503, 'Unable to deliver the email code. Please try again shortly.');
  return { delivery: 'email' };
}

export function emailChallenges(store) {
  function create(session, fields) {
    const code = randomCode(),
      id = randomUUID(),
      created = Date.now();
    const challenge = {
      id,
      session_id: session.id,
      ...fields,
      created,
      expires: created + CODE_TTL,
    };
    store.tx(() => {
      requireThat(
        store.get('SELECT id FROM sessions WHERE id=? AND expires>?', session.id, created),
        409,
        'Your session has changed. Refresh and try again.',
      );
      store.run('DELETE FROM email_challenges WHERE expires<=?', created);
      store.run(
        'DELETE FROM email_challenges WHERE session_id=? AND purpose=?',
        session.id,
        fields.purpose,
      );
      store.run(
        'INSERT INTO email_challenges(id,session_id,email,purpose,digest,name,password,user_id,created,expires) VALUES(?,?,?,?,?,?,?,?,?,?)',
        id,
        session.id,
        fields.email,
        fields.purpose,
        digest(id, code),
        fields.name ?? null,
        fields.password ?? null,
        fields.user_id ?? null,
        created,
        challenge.expires,
      );
    });
    return send(challenge, code);
  }
  async function send(challenge, code) {
    try {
      const delivery =
        challenge.purpose === 'reset' && !challenge.user_id
          ? { delivery: localMail ? 'sandbox' : 'email', ...(testMail ? { testCode: code } : {}) }
          : await deliver(challenge, code);
      return {
        challengeId: challenge.id,
        purpose: challenge.purpose,
        expiresAt: challenge.expires,
        resendAt: challenge.created + RESEND_DELAY,
        ...delivery,
      };
    } catch (error) {
      store.run(
        'DELETE FROM email_challenges WHERE id=? AND created=?',
        challenge.id,
        challenge.created,
      );
      throw error;
    }
  }
  function get(session, id) {
    requireThat(
      typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id),
      400,
      'Invalid verification request.',
    );
    const challenge = store.get(
      'SELECT * FROM email_challenges WHERE id=? AND session_id=?',
      id,
      session.id,
    );
    requireThat(challenge, 400, 'Code is invalid or expired. Request a new one.');
    return challenge;
  }
  async function resend(session, id) {
    const challenge = get(session, id),
      created = Date.now();
    requireThat(
      created >= challenge.created + RESEND_DELAY,
      429,
      'Wait one minute before requesting another code.',
    );
    let code = randomCode();
    while (digest(id, code) === challenge.digest) code = randomCode();
    const next = { ...challenge, created, expires: created + CODE_TTL };
    requireThat(
      store.run(
        'UPDATE email_challenges SET digest=?,created=?,expires=?,attempts=0 WHERE id=? AND session_id=? AND created=?',
        digest(id, code),
        created,
        next.expires,
        id,
        session.id,
        challenge.created,
      ).changes === 1,
      409,
      'A new code has already been requested.',
    );
    return send(next, code);
  }
  function consume(session, id, code, action) {
    const challenge = get(session, id);
    requireThat(
      challenge.expires > Date.now() && challenge.attempts < MAX_ATTEMPTS,
      400,
      'Code expired or too many attempts. Request a new one.',
    );
    const input =
      typeof code === 'string' && /^\d{6}$/.test(code) ? digest(challenge.id, code) : '';
    if (
      !input ||
      !timingSafeEqual(Buffer.from(input, 'hex'), Buffer.from(challenge.digest, 'hex'))
    ) {
      store.run(
        'UPDATE email_challenges SET attempts=attempts+1 WHERE id=? AND session_id=? AND created=?',
        id,
        session.id,
        challenge.created,
      );
      throw new Problem(400, 'Incorrect verification code.');
    }
    return store.tx(() => {
      requireThat(
        store.run(
          'DELETE FROM email_challenges WHERE id=? AND session_id=? AND digest=? AND expires>? AND attempts<?',
          id,
          session.id,
          challenge.digest,
          Date.now(),
          MAX_ATTEMPTS,
        ).changes === 1,
        400,
        'Code is invalid or has already been used.',
      );
      return action(challenge);
    });
  }
  function verifyAccount(s, challengeId, code) {
    const userId = consume(s, challengeId, code, (challenge) => {
      if (challenge.purpose === 'register') {
        const id = randomUUID();
        if (store.get('SELECT 1 FROM contacts WHERE email=?', challenge.email)) return null;
        const inserted = store.run(
          'INSERT OR IGNORE INTO users(id,email,name,password,role,email_verified) VALUES(?,?,?,?,?,?)',
          id,
          challenge.email,
          challenge.name,
          challenge.password,
          'shopper',
          Date.now(),
        );
        if (inserted.changes !== 1) return null;
        store.audit(id, 'register-verified', id);
        return id;
      }
      requireThat(challenge.purpose === 'login', 400, 'Verification request does not match this action.');
      requireThat(
        store.run(
          'UPDATE users SET email_verified=? WHERE id=? AND email=? AND password=?',
          Date.now(),
          challenge.user_id,
          challenge.email,
          challenge.password,
        ).changes === 1,
        409,
        'Account credentials changed. Sign in again.',
      );
      store.audit(challenge.user_id, 'email-verified', challenge.user_id);
      return challenge.user_id;
    });
    requireThat(userId, 409, 'An account already exists. Please sign in or reset your password.');
    return userId;
  }
  return {create,get,resend,consume,verifyAccount};
}

const mode = process.env.RECAPTCHA_MODE || 'off';
const v2 = {
  siteKey: process.env.RECAPTCHA_V2_SITE_KEY,
  secret: process.env.RECAPTCHA_V2_SECRET_KEY,
};
const v3 = {
  siteKey: process.env.RECAPTCHA_V3_SITE_KEY,
  secret: process.env.RECAPTCHA_V3_SECRET_KEY,
};
const score = Number(process.env.RECAPTCHA_MIN_SCORE || '0.5');
if (!['off', 'v2', 'v3', 'adaptive'].includes(mode)) throw new Error('Invalid RECAPTCHA_MODE.');
if (['v2', 'adaptive'].includes(mode) && (!v2.siteKey || !v2.secret))
  throw new Error('reCAPTCHA v2 requires both configured keys.');
if (['v3', 'adaptive'].includes(mode) && (!v3.siteKey || !v3.secret))
  throw new Error('reCAPTCHA v3 requires both configured keys.');
if (!Number.isFinite(score) || score < 0 || score > 1)
  throw new Error('Invalid reCAPTCHA score threshold.');
export const captchaConfig = {
  mode,
  ...(['v2', 'adaptive'].includes(mode) ? { v2SiteKey: v2.siteKey } : {}),
  ...(['v3', 'adaptive'].includes(mode) ? { v3SiteKey: v3.siteKey } : {}),
};
export async function protectForm(data, action, allowedHostnames) {
  requireThat(
    data.website === undefined || data.website === '',
    400,
    'Unable to process this request.',
  );
  if (mode === 'off') return;
  const version = data.captchaVersion;
  const validVersion =
    (version === 'v2' && ['v2', 'adaptive'].includes(mode)) ||
    (version === 'v3' && ['v3', 'adaptive'].includes(mode));
  requireThat(
    validVersion &&
      typeof data.captchaToken === 'string' &&
      data.captchaToken.length <= 4096 &&
      data.captchaToken.length > 0,
    403,
    'Complete the human verification to continue.',
  );
  let result;
  try {
    const response = await fetch('https://www.google.com/recaptcha/api/siteverify', {
      method: 'POST',
      body: new URLSearchParams({
        secret: version === 'v2' ? v2.secret : v3.secret,
        response: data.captchaToken,
      }),
      signal: AbortSignal.timeout(7000),
    });
    requireThat(response.ok, 503, 'Human verification is temporarily unavailable.');
    result = await response.json();
  } catch {
    throw new Problem(503, 'Human verification is temporarily unavailable.');
  }
  requireThat(
    result.success === true &&
      !result['error-codes']?.length &&
      allowedHostnames.has(result.hostname),
    403,
    'Human verification was unsuccessful. Please try again.',
  );
  if (version === 'v3') {
    requireThat(result.action === action, 403, 'Human verification did not match the request.');
    if (!Number.isFinite(result.score) || result.score < score) {
      const error = new Problem(403, 'Please complete the additional human verification.');
      if (mode === 'adaptive') error.code = 'CAPTCHA_CHALLENGE';
      throw error;
    }
  }
}
