import { accountService } from './accounts.js';
import { staffService } from './staff.js';
import { productPresence } from './presence.js';
import { createServer } from 'node:http';
import { randomBytes, randomUUID, createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { gzipSync, brotliCompressSync, constants as zlibConstants } from 'node:zlib';
import {
  openStore,
  Problem,
  requireThat,
  str,
  integer,
  email,
  passwordHash,
  verifyPassword,
  hash,
} from './store.js';
import { categories } from './catalog.js';
import { createSecret, matchCode } from './mfa.js';
import { renderPage, xml, escape } from './views.js';
import { emailChallenges, captchaConfig, protectForm } from './auth-security.js';
import { mediaService, MAX_MEDIA_BYTES } from './media.js';
import { clearExpiredLocalMail } from './auth-security.js';
let activeUploads = 0;
import { lineAmount } from './marketplace.js';
import { isDisposable } from 'disposable-email-domain';

const production = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT || 3000);
const canonical = new URL(process.env.CANONICAL_ORIGIN || 'https://cartfletch.ahmershah.dev')
  .origin;
const origin = new URL(process.env.PUBLIC_ORIGIN || `http://localhost:${port}`).origin;
if (production && !origin.startsWith('https://'))
  throw new Error('Production requires an HTTPS PUBLIC_ORIGIN.');
const cookieName = production ? '__Host-cartfletch' : 'cartfletch';
const allowedOrigins = new Set([
  origin,
  ...(!production ? [`http://127.0.0.1:${port}`, `http://localhost:${port}`] : []),
]);
const store = openStore(process.env.DATABASE_PATH || 'runtime/cartfletch.sqlite');
const challenges = emailChallenges(store);
const media = mediaService(store);
const accounts=accountService(store,challenges,limit,consumeMfa);
const staff=staffService(store);
const avatarScope=s=>({role:'shopper',user_id:s.user_id,seller:'@avatar/'+s.user_id});
let jobBusy = false;
const worker = setInterval(async () => {
  if (jobBusy) return;
  jobBusy = true;
  try {
    store.market.jobTick();
    await media.processNext();
  } catch (error) {
    console.error('Local worker failed', error.message);
  } finally {
    jobBusy = false;
  }
}, 1000);
worker.unref();
const captchaHosts = new Set([...allowedOrigins].map((value) => new URL(value).hostname));
const root = resolve('public');
const assetVersions = new Map();
function assetVersion(name) {
  const file = resolve(root, name);
  const { size, mtimeMs, ctimeMs } = statSync(file);
  const stamp = `${size}:${mtimeMs}:${ctimeMs}`;
  const cached = assetVersions.get(name);
  if (cached?.stamp === stamp) return cached.version;
  const version = hash(readFileSync(file)).slice(0, 16);
  assetVersions.set(name, { stamp, version });
  return version;
}
const imageNames = new Set([
  'headphones',
  'bag',
  'lamp',
  'mug',
  'watch',
  'chair',
  'shoes',
  'speaker',
  'sunglasses',
  'camera',
  'plant',
  'notebook',
]);
const imageRevision = hash(
  Buffer.concat(
    [...imageNames, 'hero'].map((name) => readFileSync(resolve(root, 'images', `${name}.jpg`))),
  ),
).slice(0, 16);
if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
  const mail = email(process.env.ADMIN_EMAIL);
  if (!store.get('SELECT id FROM users WHERE email=?', mail)) {
    const password = await passwordHash(process.env.ADMIN_PASSWORD);
    store.run(
      'INSERT INTO users(id,email,name,password,role,email_verified) VALUES(?,?,?,?,?,?)',
      randomUUID(),
      mail,
      'Administrator',
      password,
      'admin',
      Date.now(),
    );
  }
}
const rate = new Map();
let activeAuth = 0;
const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};
function limit(key, max, windowMs) {
  const now = Date.now();
  if (rate.size > 10000) for (const [id, entry] of rate) if (entry.until <= now) rate.delete(id);
  requireThat(
    rate.size < 12000 || rate.has(key),
    503,
    'Too many active requests. Please try again later.',
  );
  let entry = rate.get(key);
  if (!entry || entry.until <= now) {
    entry = { count: 0, until: now + windowMs };
    rate.set(key, entry);
  }
  if (++entry.count > max) {
    const wait = Math.max(1,Math.ceil((entry.until-now)/1000));
    const error = new Problem(429, `Too many requests. Try again in ${wait} seconds.`);
    error.retryAfter=wait;
    throw error;
  }
}
const viewers = productPresence();
const GC = setInterval(() => {
  viewers.expire();
  for (const [key, entry] of rate) if (entry.until <= Date.now()) rate.delete(key);
  store.inventory.expire();
  store.run('DELETE FROM sessions WHERE expires<=?', Date.now());
  store.run('DELETE FROM email_challenges WHERE expires<=?', Date.now() - 86400000);
  store.run(
    "DELETE FROM reservations WHERE state IN ('released','expired') AND expires<?",
    Date.now() - 7 * 86400000,
  );
  media.cleanup();
  try {
    clearExpiredLocalMail();
  } catch (error) {
    console.error('Local mail retention failed', error.message);
  }
}, 60000);
GC.unref();
function headers(res, nonce) {
  const captchaOrigins =
    captchaConfig.mode === 'off'
      ? ''
      : ' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/';
  const frames =
    captchaConfig.mode === 'off'
      ? "frame-src 'none';"
      : 'frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/;';
  res.setHeader(
    'Content-Security-Policy',
    `default-src 'none'; script-src 'nonce-${nonce}' 'strict-dynamic'${captchaOrigins}; style-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; font-src 'self'; connect-src 'self'${captchaOrigins}; ${frames} manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'`,
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (production) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Accept-Encoding');
}
function send(req, res, status, content, type = 'text/html; charset=utf-8', cache = 'no-store') {
  const original = Buffer.isBuffer(content) ? content : Buffer.from(content);
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', cache);
  if (cache !== 'no-store') {
    const etag = `W/"${hash(original)}"`;
    res.setHeader('ETag', etag);
    if (req.headers['if-none-match'] === etag && status === 200) {
      res.writeHead(304);
      res.end();
      return;
    }
  }
  let body = original;
  if (original.length > 1024 && /^(text\/|application\/(json|xml))/.test(type)) {
    if (/(?:^|,\s*)br(?:\s*,|$)/.test(req.headers['accept-encoding'] || '')) {
      body = brotliCompressSync(original, {
        params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 },
      });
      res.setHeader('Content-Encoding', 'br');
    } else if (/(?:^|,\s*)gzip(?:\s*,|$)/.test(req.headers['accept-encoding'] || '')) {
      body = gzipSync(original);
      res.setHeader('Content-Encoding', 'gzip');
    }
  }
  res.setHeader('Content-Length', body.length);
  res.writeHead(status);
  res.end(req.method === 'HEAD' ? undefined : body);
}
function json(req, res, value, status = 200, cache = 'no-store') {
  send(req, res, status, JSON.stringify(value), 'application/json; charset=utf-8', cache);
}
function cookie(res, session) {
  res.setHeader(
    'Set-Cookie',
    `${cookieName}=${session.raw}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.max(0, Math.ceil((session.expires - Date.now()) / 1000))}${production ? '; Secure' : ''}`,
  );
}
function getSession(req) {
  const auth = req.headers.authorization;
  if (auth?.startsWith('Bearer ')) return store.session(auth.slice(7));
  const raw = (req.headers.cookie || '')
    .split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
  return store.session(raw);
}
function identity(s) {
  return {
    csrf: s.csrf,
    user: s.user_id
      ? {
          id: s.user_id,
          name: s.name,
          email: s.email,
          role: s.role,
          seller: s.seller,
          emailVerified: Boolean(s.email_verified),
          sessionRemainingMs: Math.max(0, s.expires - Date.now()),
          restricted: Boolean(s.restricted),
          restrictionReason: s.restriction_reason ?? null,
          mfa: Boolean(
            store.get('SELECT enabled FROM mfa WHERE user_id=? AND enabled=1', s.user_id),
          ),
        }
      : null,
    cart: store.cart(s.owner),
    wishlist: store
      .all('SELECT product FROM wishlist WHERE owner=?', s.owner)
      .map((x) => x.product),
    invitations: s.user_id
      ? store.all(
          'SELECT id,seller,role FROM invitations WHERE user_id=? AND accepted=0 AND expires>?',
          s.user_id,
          Date.now(),
        )
      : [],
    captcha: captchaConfig,
    imageRevision,
    preferences: store.market.prefs(s.owner),
    unread: store.get(
      'SELECT count(*) AS count FROM notifications WHERE owner=? AND read=0',
      s.owner,
    ).count,
  };
}
function isNative(req) {
  return (
    req.headers['x-cartfletch-client'] === 'native' && !req.headers.origin && !req.headers.cookie
  );
}
function issue(req, res, s) {
  if (!isNative(req)) cookie(res, s);
  return { ...identity(s), ...(isNative(req) ? { token: s.raw } : {}) };
}
async function body(req) {
  requireThat(
    req.headers['content-type']?.split(';')[0].trim() === 'application/json',
    415,
    'Use application/json.',
  );
  requireThat(
    !req.headers['content-encoding'] || req.headers['content-encoding'] === 'identity',
    415,
    'Unsupported request encoding.',
  );
  requireThat(Number(req.headers['content-length'] || 0) <= 32768, 413, 'Request is too large.');
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    requireThat(length <= 32768, 413, 'Request is too large.');
    chunks.push(chunk);
  }
  let result;
  try {
    result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Problem(400, 'Invalid JSON.');
  }
  requireThat(
    result && typeof result === 'object' && !Array.isArray(result),
    400,
    'Expected a JSON object.',
  );
  return result;
}
function csrf(req, s) {
  const provided = req.headers['x-csrf-token'];
  requireThat(
    s &&
      typeof provided === 'string' &&
      /^[A-Za-z0-9_-]{43}$/.test(provided) &&
      timingSafeEqual(Buffer.from(provided), Buffer.from(s.csrf)),
    403,
    'Session verification failed. Refresh and try again.',
  );
  requireThat(
    (isNative(req) && req.headers.authorization?.startsWith('Bearer ')) ||
      allowedOrigins.has(req.headers.origin),
    403,
    'Request origin is not allowed.',
  );
  requireThat(req.headers['sec-fetch-site'] !== 'cross-site', 403, 'Cross-site request rejected.');
}
function consumeMfa(userId, factor, input) {
  const step = matchCode(store.openFactor(factor.secret), input);
  if (step !== null)
    return (
      store.run(
        'UPDATE mfa SET last_step=? WHERE user_id=? AND enabled=1 AND last_step<?',
        step,
        userId,
        step,
      ).changes === 1
    );
  if (typeof input === 'string' && /^[a-f0-9]{16}$/i.test(input))
    return (
      store.run(
        'DELETE FROM mfa_recovery WHERE user_id=? AND digest=?',
        userId,
        hash(input.toLowerCase()),
      ).changes === 1
    );
  return false;
}
function role(s, ...roles) {
  requireThat(s?.user_id, 401, 'Sign in to continue.');
  requireThat(
    !s.restricted,
    403,
    'This account is restricted. Submit an appeal from your account.',
  );
  requireThat(roles.includes(s.role), 403, 'You do not have permission for this action.');
}
function productId(data) {
  return str(data.product, 'product ID', 100);
}
function sellerScope(s) {
  return s.role === 'admin' ? '' : s.seller;
}
function operations(s) {
  role(s, 'seller', 'staff', 'stock', 'fulfillment', 'support', 'moderator', 'admin');
  const scope = sellerScope(s);
  const commerce = ['seller', 'staff', 'stock', 'fulfillment', 'admin'].includes(s.role);
  const items = commerce
    ? store.all("SELECT *,EXISTS (SELECT 1 FROM publication_queue WHERE product=products.id) AS queued FROM products WHERE (?='' OR seller=?) AND NOT EXISTS(SELECT 1 FROM listing_trash WHERE product=products.id) ORDER BY name", scope, scope)
    : [];
  const lines = commerce
    ? store.all(
        "SELECT l.*,o.created FROM order_lines l JOIN orders o ON o.id=l.order_id WHERE (?='' OR l.seller=?) ORDER BY o.created DESC LIMIT 200",
        scope,
        scope,
      )
    : [];
  const tickets = ['admin', 'support'].includes(s.role)
    ? store.all(
        'SELECT id,subject,message,status,response,created FROM tickets ORDER BY created DESC LIMIT 100',
      )
    : [];
  const returns = ['admin', 'support'].includes(s.role)
    ? store.all(
        'SELECT r.*,l.seller,l.price FROM returns r JOIN order_lines l ON l.order_id=r.order_id AND l.product=r.product ORDER BY r.created DESC LIMIT 100',
      )
    : [];
  const reviews = ['admin', 'moderator'].includes(s.role)
    ? store.all(
        'SELECT r.*,p.name FROM reviews r JOIN products p ON p.id=r.product ORDER BY r.created DESC LIMIT 100',
      )
    : [];
  const audit =
    s.role === 'admin'
      ? store.all('SELECT id,action,target,created FROM audit ORDER BY created DESC LIMIT 100')
      : [];
  return {
    vendorStatus:s.seller?store.get('SELECT status FROM vendors WHERE seller=?',s.seller)?.status:null,
    items,
    lines,
    tickets,
    returns,
    reviews,
    audit,
    inventory: commerce ? store.inventory.details(s) : null,
    controls: store.market.adminData(s),
    media: ['admin', 'seller'].includes(s.role) ? media.list(s) : [],
    auditIntegrity: s.role === 'admin' ? store.auditIntegrity() : null,
    metrics: {
      products: items.length,
      units: items.reduce((a, p) => a + p.stock, 0),
      ...(commerce ? store.get(`SELECT count(DISTINCT order_id) AS orders,
        coalesce(sum(CASE WHEN status!='canceled' THEN qty*price ELSE 0 END),0) AS revenue
        FROM order_lines WHERE (?='' OR seller=?)`,scope,scope) : { orders:0, revenue:0 }),
    },
  };
}
async function api(req, res, url) {
  const path = url.pathname,
    method = req.method;
  let s = getSession(req);
  if (method === 'GET' && path === '/api/suggest') {
    const q=(url.searchParams.get('q')||'').trim().slice(0,120);
    const rows=q ? store.catalog({q,grouped:true,limit:6}).map(({id,name,price,image,seller,category})=>({id,name,price,image,seller,category})) : [];
    return json(req,res,rows);
  }
  if (method === 'GET' && path === '/api/catalog')
    return json(
      req,
      res,
      store.catalog(Object.fromEntries(url.searchParams)),
      200,
      'public, max-age=0, must-revalidate',
    );
  if (method === 'GET' && path === '/api/session') {
    if (s) return json(req, res, identity(s));
    requireThat(
      req.headers['sec-fetch-site'] !== 'cross-site',
      403,
      'Cross-site request rejected.',
    );
    const fresh = store.newSession(null, null, isNative(req) ? 'Mobile' : 'Browser');
    return json(req, res, issue(req, res, fresh));
  }
  if (method === 'GET' && path.startsWith('/api/products/')) {
    const item = store.product(path.slice(14));
    requireThat(item, 404, 'Product not found.');
    return json(
      req,
      res,
      {
        ...item,
        variants: item.variant_group
          ? store.all(
              'SELECT id,name,price,stock,image,attributes_json FROM products WHERE seller=? AND variant_group=? AND active=1 ORDER BY name,id',
              item.seller,
              item.variant_group,
            )
          : [],
        reviews: store.all(
          'SELECT r.rating,r.body,r.created,r.is_demo,u.name FROM reviews r JOIN users u ON u.id=r.user_id WHERE product=? AND published=1 ORDER BY r.created DESC',
          item.id,
        ),
      },
      200,
      'public, max-age=0, must-revalidate',
    );
  }
  if (method === 'GET' && path === '/api/health') return json(req, res, { status: 'ok' });
  if (method === 'GET' && path === '/api/compare') {
    const ids = (url.searchParams.get('ids') || '').split(',').filter(Boolean);
    requireThat(
      ids.length >= 1 && ids.length <= 3 && new Set(ids).size === ids.length,
      400,
      'Select up to three different products.',
    );
    return json(
      req,
      res,
      ids.map((id) => store.product(id)).filter(Boolean),
      200,
      'public, max-age=0, must-revalidate',
    );
  }
  if (s?.restricted)
    requireThat(
      ['/api/appeals', '/api/logout'].includes(path),
      403,
      'Your account is restricted. You can submit an appeal from your account.',
    );
  if (method === 'GET') {
    requireThat(s, 401, 'Start a session to continue.');
    if (path === '/api/cart')
      return json(req, res, store.cart(s.owner, url.searchParams.get('coupon') || ''));
    if (path === '/api/wishlist')
      return json(
        req,
        res,
        store.all(
          'SELECT p.* FROM wishlist w JOIN products p ON p.id=w.product WHERE owner=? AND p.active=1',
          s.owner,
        ),
      );
    if (path === '/api/orders')
      return json(
        req,
        res,
        store.all(
          'SELECT id,total,status,payment,created FROM orders WHERE owner=? ORDER BY created DESC',
          s.owner,
        ),
      );
    if (path.startsWith('/api/orders/')) {
      const result = store.order(path.slice(12), s.owner);
      requireThat(result, 404, 'Order not found.');
      return json(req, res, result);
    }
    if (path === '/api/tickets')
      return json(
        req,
        res,
        store.all(
          'SELECT id,subject,message,status,response,created FROM tickets WHERE owner=? ORDER BY created DESC',
          s.owner,
        ),
      );
    if (path === '/api/preferences') return json(req, res, store.market.prefs(s.owner));
    if (path === '/api/recommendations')
      return json(req, res, store.market.recommendations(s.owner));
    if (path === '/api/notifications') return json(req, res, store.market.notices(s.owner));
    if (path === '/api/appeals') return json(req, res, store.market.appealList(s));
    if (path === '/api/account/sessions') {
      requireThat(s.user_id, 401, 'Sign in to continue.');
      return json(
        req,
        res,
        store
          .all(
            'SELECT id,device,created_at,expires FROM sessions WHERE user_id=? AND expires>? ORDER BY created_at DESC',
            s.user_id,
            Date.now(),
          )
          .map((row) => ({ ...row, current: row.id === s.id })),
      );
    }
    if (path === '/api/team/access' || path === '/api/team') {
      requireThat(s.user_id, 401, 'Sign in first.');
      const section = url.searchParams.get('section');
      const result = path === '/api/team/access'
        ? staff.scope(s, section)
        : staff.dashboard(s, section, url.searchParams.get('days') ?? '30');
      return json(req, res, result);
    }
    if(path==='/api/account/profile'||path==='/api/account/avatar'){
      requireThat(s.user_id,401,'Sign in first.');
      if(path==='/api/account/avatar'){
        const id=store.get('SELECT avatar FROM profiles WHERE user_id=?',s.user_id)?.avatar;
        requireThat(id,404,'No avatar.');
        return send(req,res,200,media.readPrivate(avatarScope(s),id),'image/jpeg');
      }
      return json(req, res, accounts.profile(s));
    }
    if (path === '/api/account/export') {
      requireThat(s.user_id, 401, 'Sign in to continue.');
      return json(req, res, {
        profile: { name: s.name, email: s.email, role: s.role, ...accounts.profile(s) },
        orders: store
          .all('SELECT id FROM orders WHERE owner=? ORDER BY created', s.owner)
          .map((row) => store.order(row.id, s.owner)),
        wishlist: store.all('SELECT product FROM wishlist WHERE owner=?', s.owner),
        preferences: store.market.prefs(s.owner),
        tickets: store.all(
          'SELECT subject,message,status,response,created FROM tickets WHERE owner=?',
          s.owner,
        ),
        notifications: store.market.notices(s.owner),
      });
    }
    if (path.startsWith('/api/operations/media/')) {
      role(s, 'seller', 'admin');
      const id = path.slice('/api/operations/media/'.length);
      return send(req, res, 200, media.readPrivate(s, id), 'image/jpeg');
    }
    if (path === '/api/operations') return json(req, res, operations(s));
    throw new Problem(404, 'Endpoint not found.');
  }
  requireThat(method === 'POST', 405, 'Method not allowed.');
  if (path === '/api/webhooks/payment') {
    const data = await body(req),
      secret = process.env.PAYMENT_WEBHOOK_SECRET;
    requireThat(secret?.length >= 32, 503, 'Webhook integration is disabled.');
    const timestamp = integer(data.timestamp, 'timestamp', 0, Number.MAX_SAFE_INTEGER),
      id = str(data.id, 'event ID'),
      orderId = str(data.order, 'order ID');
    requireThat(
      Math.abs(Date.now() - timestamp) < 300000 && data.status === 'paid',
      400,
      'Expired or invalid payment event.',
    );
    const expected = createHmac('sha256', secret)
      .update(JSON.stringify([id, orderId, data.status, timestamp]))
      .digest('hex');
    const sig = req.headers['x-payment-signature'];
    requireThat(
      typeof sig === 'string' &&
        /^[a-f0-9]{64}$/.test(sig) &&
        timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex')),
      403,
      'Invalid signature.',
    );
    return json(
      req,
      res,
      store.tx(() => {
        if (store.get('SELECT id FROM webhooks WHERE id=?', id)) return { duplicate: true };
        requireThat(
          store.get('SELECT id FROM orders WHERE id=? AND payment=?', orderId, 'sandbox-paid'),
          404,
          'Payment not found.',
        );
        store.run('INSERT INTO webhooks(id) VALUES(?)', id);
        store.audit(null, 'payment-webhook', orderId);
        return { accepted: true };
      }),
    );
  }
  csrf(req, s);
  limit(`mutation:${s.owner}`, 80, 60000);
  if (path === '/api/operations/media'||path==='/api/account/avatar') {
    const avatar=path==='/api/account/avatar';
    if(avatar)requireThat(s.user_id,401,'Sign in first.');
    else role(s, 'seller', 'admin');
    limit('media:' + s.owner, 20, 3600000);
    requireThat(activeUploads < 6, 503, 'Upload capacity is busy. Please retry shortly.');
    activeUploads++;
    try {
      const mime = (req.headers['content-type'] || '').split(';')[0];
      requireThat(
        Number(req.headers['content-length'] || 0) <= MAX_MEDIA_BYTES,
        413,
        'Image exceeds the 3 MB limit.',
      );
      requireThat(!req.headers['content-encoding'], 415, 'Compressed uploads are not accepted.');
      const chunks = [];
      let total = 0;
      for await (const chunk of req) {
        total += chunk.length;
        requireThat(total <= MAX_MEDIA_BYTES, 413, 'Image exceeds the 3 MB limit.');
        chunks.push(chunk);
      }
      if(avatar){
        const result=media.receive(avatarScope(s),Buffer.concat(chunks),mime,'avatar');
        store.run('INSERT INTO profiles(user_id,avatar) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET avatar=excluded.avatar',s.user_id,result.id);
        return json(req,res,result,202);
      }
      return json(
        req,
        res,
        media.receive(
          s,
          Buffer.concat(chunks),
          mime,
          url.searchParams.get('filename'),
          url.searchParams.get('seller'),
        ),
        202,
      );
    } finally {
      activeUploads--;
    }
  }
  const data = await body(req);
  if (path === '/api/team' || path.startsWith('/api/operations/')) {
    const current = getSession(req);
    requireThat(current?.user_id && current.id === s.id, 401, 'Sign in again to continue.');
    requireThat(!current.restricted && current.email_verified, 403, 'Verified access required.');
    s = current;
  }
  if (path === '/api/team' && data.action === 'grant') {
    role(s, 'admin');
    limit('team-permissions:' + s.user_id, 8, 60000);
    const { password } = store.get('SELECT password FROM users WHERE id=?', s.user_id);
    const valid = typeof data.password === 'string' && data.password.length <= 128 &&
      await verifyPassword(data.password, password);
    const current = getSession(req);
    role(current, 'admin');
    requireThat(current.id === s.id && current.email_verified &&
      store.get('SELECT 1 FROM users WHERE id=? AND password=?', s.user_id, password),
      403, 'Your account changed. Sign in again.');
    if (!valid) store.audit(s.user_id, 'team-verification-failed', 'permissions');
    requireThat(valid, 403, 'Confirm your current password to change access.');
    s = current;
  }
  if(path.startsWith('/api/account/manage/')||path==='/api/team'){
    requireThat(s.user_id,401,'Sign in first.');
    return json(req,res,path==='/api/team'?staff.update(s,data):await accounts.change(s,path.split('/').pop(),data));
  }
  if (path === '/api/presence') {
    requireThat(typeof data.product === 'string' && store.product(data.product), 404, 'Product not found.');
    return json(req, res, { count: viewers.visit(data.product, s.owner) });
  }
  if (path === '/api/preferences') return json(req, res, store.market.setPrefs(s.owner, data));
  if (path === '/api/notifications/read')
    return json(req, res, store.market.markRead(s.owner, data.id));
  if (path === '/api/appeals') return json(req, res, store.market.appeal(s, data), 201);
  if (path === '/api/account/sessions/revoke') {
    requireThat(s.user_id, 401, 'Sign in to continue.');
    const id = str(data.id, 'session ID', 64);
    if (id === 'others')
      store.run('DELETE FROM sessions WHERE user_id=? AND id<>?', s.user_id, s.id);
    else {
      requireThat(id !== s.id, 400, 'Use sign out to end this session.');
      requireThat(
        store.run('DELETE FROM sessions WHERE id=? AND user_id=?', id, s.user_id).changes === 1,
        404,
        'Session not found.',
      );
    }
    store.audit(s.user_id, 'session-revoke', s.user_id);
    return json(req, res, { updated: true });
  }
  if (path === '/api/cart/reserve') return json(req, res, store.reserveCart(s.owner, data));
  if (path === '/api/cart/release') {
    store.inventory.release(s.owner);
    return json(req, res, { released: true });
  }
  if (path === '/api/disputes') return json(req, res, store.market.dispute(s, data), 201);
  if (path === '/api/operations/location') {
    role(s, 'seller', 'admin');
    return json(req, res, store.inventory.createLocation(s, data), 201);
  }
  if (path === '/api/operations/transfer') {
    role(s, 'seller', 'admin', 'stock');
    return json(req, res, store.inventory.transfer(s, data));
  }
  if (path === '/api/operations/scan') {
    role(s, 'seller', 'admin', 'staff', 'stock', 'fulfillment');
    return json(req, res, store.scan(s, data));
  }
  if (path === '/api/operations/tracking') {
    role(s, 'seller', 'admin', 'staff', 'fulfillment');
    const sh = store.inventory.advance(s, str(data.id, 'shipment ID'));
    store.market.orderNotice(
      sh.order_id,
      'tracking-' + sh.id + '-' + sh.status,
      'Shipment tracking updated',
      sh.status.replaceAll('-', ' '),
    );
    return json(req, res, sh);
  }
  if (path === '/api/operations/media/retry') {
    role(s, 'seller', 'admin');
    return json(req, res, media.retry(s, str(data.id, 'image ID')));
  }
  if (path === '/api/operations/promotion') {
    role(s, 'admin');
    return json(req, res, store.market.createPromotion(s, data), 201);
  }
  if (path === '/api/operations/promotion/status') {
    role(s, 'admin');
    return json(req, res, store.market.changePromotion(s, data));
  }
  if (path === '/api/operations/campaign') {
    role(s, 'admin');
    return json(req, res, store.market.campaign(s, data), 202);
  }
  if (path === '/api/operations/account-status') {
    role(s, 'admin');
    return json(req, res, store.market.restrict(s, data));
  }
  if (path === '/api/operations/appeal') {
    role(s, 'admin');
    return json(req, res, store.market.resolveAppeal(s, data));
  }
  if (path === '/api/operations/payout') {
    role(s, 'seller');
    return json(req, res, store.market.requestPayout(s, data), 201);
  }
  if (path === '/api/operations/payout/resolve') {
    role(s, 'admin');
    return json(req, res, store.market.processPayout(s, data));
  }
  if (path === '/api/operations/dispute') {
    if(!staff.can(s,'support'))role(s, 'admin', 'support');
    return json(req, res, store.market.resolveDispute(s, data));
  }
  if (['/api/register', '/api/login', '/api/password/reset'].includes(path)) {
    requireThat(!s.user_id, 409, 'Sign out before changing accounts.');
    limit(`auth:${req.socket.remoteAddress}`, 12, 60000);
    const mail = email(data.email);
    limit(`auth-account:${hash(mail)}`, 8, 60000);
    const action = path === '/api/password/reset' ? 'password_reset' : path.slice(5);
    await protectForm(data, action, captchaHosts);
    if (path === '/api/password/reset') {
      limit(`email-send:${hash(mail)}`, 5, 600000);
      const user = store.get('SELECT id,password FROM users WHERE email=?', mail);
      return json(
        req,
        res,
        await challenges.create(s, {
          email: mail,
          purpose: 'reset',
          user_id: user?.id,
          password: user?.password,
        }),
        202,
      );
    }
    requireThat(activeAuth < 4, 503, 'Authentication is busy. Try again shortly.');
    activeAuth++;
    try {
      if (path === '/api/register') {
        requireThat(
          !isDisposable(mail.split('@')[1]),
          400,
          'Use a permanent email address to create an account.',
        );
        limit(`email-send:${hash(mail)}`, 5, 600000);
        const name = str(data.name, 'name', 70),
          password = await passwordHash(data.password);
        return json(
          req,
          res,
          await challenges.create(s, { email: mail, purpose: 'register', name, password }),
          202,
        );
      }
      const user = store.get('SELECT * FROM users WHERE email=?', mail);
      requireThat(
        await verifyPassword(data.password, user?.password),
        401,
        'Email or password is incorrect.',
      );
      const factor = store.get('SELECT * FROM mfa WHERE user_id=? AND enabled=1', user.id);
      if (factor && !consumeMfa(user.id, factor, data.code)) {
        const error = new Problem(
          401,
          'Enter a fresh authenticator code or an unused recovery code.',
        );
        error.code = 'MFA_REQUIRED';
        throw error;
      }
      // An unauthenticated reset request must not exhaust the sign-in mail budget.
      limit(`login-send:${hash(mail)}`, 5, 600000);
      return json(req,res,await challenges.create(s,{
        email:mail,purpose:'login',user_id:user.id,password:user.password,
      }),202);
    } finally {
      activeAuth--;
    }
  }
  if (path === '/api/email/resend') {
    requireThat(!s.user_id, 409, 'This account is already signed in.');
    limit(`resend-ip:${req.socket.remoteAddress}`,12,600000);
    const challenge = challenges.get(s, data.challengeId);
    const budget = challenge.purpose==='login' ? 'login-send:' : 'email-send:';
    limit(budget+hash(challenge.email),5,600000);
    await protectForm(data, 'email_resend', captchaHosts);
    return json(req, res, await challenges.resend(s, data.challengeId), 202);
  }
  if (path === '/api/email/verify') {
    requireThat(!s.user_id, 409, 'This account is already signed in.');
    limit(`email-verify:${s.id}`, 12, 60000);
    limit(`confirm-ip:${req.socket.remoteAddress}`,40,60000);
    const userId = challenges.verifyAccount(s, data.challengeId, data.code);
    return json(
      req,
      res,
      issue(req, res, store.newSession(s, userId, isNative(req) ? 'Mobile' : 'Browser')),
    );
  }
  if (path === '/api/password/confirm') {
    requireThat(!s.user_id, 409, 'Sign out before resetting a password.');
    limit(`email-verify:${s.id}`, 12, 60000);
    limit(`confirm-ip:${req.socket.remoteAddress}`,40,60000);
    const pending = challenges.get(s, data.challengeId);
    requireThat(
      pending.purpose === 'reset',
      400,
      'Verification request does not match this action.',
    );
    requireThat(activeAuth < 4, 503, 'Authentication is busy. Try again shortly.');
    activeAuth++;
    try {
      const password = await passwordHash(data.password);
      challenges.consume(s, data.challengeId, data.code, (challenge) => {
        requireThat(
          challenge.user_id &&
            store.run(
              'UPDATE users SET password=?,email_verified=? WHERE id=? AND email=? AND password=?',
              password,
              Date.now(),
              challenge.user_id,
              challenge.email,
              challenge.password,
            ).changes === 1,
          400,
          'Code is invalid or expired. Request another code.',
        );
        store.run('DELETE FROM sessions WHERE user_id=?', challenge.user_id);
        store.run('DELETE FROM email_challenges WHERE user_id=?', challenge.user_id);
        store.audit(challenge.user_id, 'password-reset', challenge.user_id);
      });
      return json(req, res, { reset: true });
    } finally {
      activeAuth--;
    }
  }
  if (path === '/api/mfa/start' || path === '/api/mfa/disable' || path === '/api/mfa/confirm') {
    requireThat(s.user_id, 401, 'Sign in to continue.');
    limit('mfa:' + s.user_id, 6, 60000);
    const factor = store.get('SELECT * FROM mfa WHERE user_id=?', s.user_id);
    if (path === '/api/mfa/confirm') {
      requireThat(factor && !factor.enabled, 409, 'No pending authenticator setup.');
      const step = matchCode(store.openFactor(factor.secret), data.code);
      requireThat(step !== null, 400, 'Invalid authenticator code.');
      const recovery = Array.from({ length: 8 }, () => randomBytes(8).toString('hex'));
      return json(
        req,
        res,
        store.tx(() => {
          requireThat(
            store.run(
              'UPDATE mfa SET enabled=1,last_step=? WHERE user_id=? AND enabled=0 AND secret=?',
              step,
              s.user_id,
              factor.secret,
            ).changes === 1,
            409,
            'Authenticator setup changed.',
          );
          store.run('DELETE FROM mfa_recovery WHERE user_id=?', s.user_id);
          for (const code of recovery)
            store.run('INSERT INTO mfa_recovery VALUES(?,?)', s.user_id, hash(code));
          store.run('DELETE FROM sessions WHERE user_id=? AND id<>?', s.user_id, s.id);
          store.audit(s.user_id, 'mfa-enabled', s.user_id);
          return { enabled: true, recovery };
        }),
      );
    }
    const user = store.get('SELECT password FROM users WHERE id=?', s.user_id);
    requireThat(activeAuth < 4, 503, 'Authentication is busy. Try again shortly.');
    activeAuth++;
    try {
      requireThat(
        await verifyPassword(data.password, user.password),
        401,
        'Password is incorrect.',
      );
    } finally {
      activeAuth--;
    }
    if (path === '/api/mfa/start') {
      requireThat(!factor?.enabled, 409, 'Authenticator is already enabled.');
      const secret = createSecret();
      requireThat(
        store.run(
          'INSERT INTO mfa(user_id,secret) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET secret=excluded.secret,last_step=-1 WHERE enabled=0',
          s.user_id,
          store.sealFactor(secret),
        ).changes === 1,
        409,
        'Authenticator is already enabled.',
      );
      return json(req, res, { secret });
    }
    requireThat(factor?.enabled, 409, 'Authenticator is not enabled.');
    return json(
      req,
      res,
      store.tx(() => {
        requireThat(
          consumeMfa(s.user_id, factor, data.code),
          401,
          'Enter a fresh authenticator code or an unused recovery code.',
        );
        store.run('DELETE FROM mfa WHERE user_id=?', s.user_id);
        store.run('DELETE FROM mfa_recovery WHERE user_id=?', s.user_id);
        store.run('DELETE FROM sessions WHERE user_id=? AND id<>?', s.user_id, s.id);
        store.audit(s.user_id, 'mfa-disabled', s.user_id);
        return { enabled: false };
      }),
    );
  }
  if (path === '/api/logout') {
    store.run('DELETE FROM sessions WHERE id=?', s.id);
    return json(
      req,
      res,
      issue(req, res, store.newSession(null, null, isNative(req) ? 'Mobile' : 'Browser')),
    );
  }
  if (path === '/api/cart') {
    let id = productId(data),
      qty = integer(data.qty, 'quantity', 0, 99);
    return json(
      req,
      res,
      store.setCart(
        s.owner,
        id,
        qty,
        data.delta === true,
        data.expected === undefined
          ? undefined
          : integer(data.expected, 'previous quantity', 0, 99),
      ),
    );
  }
  if (path === '/api/wishlist') {
    const id = productId(data);
    requireThat(store.product(id), 404, 'Product not found.');
    requireThat(typeof data.saved === 'boolean', 400, 'Invalid saved state.');
    if (data.saved) store.run('INSERT OR IGNORE INTO wishlist VALUES(?,?)', s.owner, id);
    else store.run('DELETE FROM wishlist WHERE owner=? AND product=?', s.owner, id);
    return json(req, res, { saved: data.saved });
  }
  if (path === '/api/checkout') {
    limit(`checkout:${s.owner}`, 15, 60000);
    let idem = str(req.headers['idempotency-key'], 'checkout key', 100, 16);
    return json(req, res, store.checkout(s, data, idem), 201);
  }
  if (path === '/api/orders/cancel')
    return json(req, res, store.cancel(s, str(data.order, 'order ID')));
  if (path === '/api/returns') {
    const id = str(data.order, 'order ID'),
      pid = productId(data),
      qty = integer(data.qty, 'quantity', 1, 99),
      reason = str(data.reason, 'reason', 500, 5);
    return json(
      req,
      res,
      store.tx(() => {
        const order = store.order(id, s.owner),
          line = order?.items.find((l) => l.product === pid);
        requireThat(
          line?.status === 'delivered' && qty <= line.qty,
          409,
          'This item is not eligible for a return.',
        );
        const rid = randomUUID();
        requireThat(
          store.run(
            'INSERT OR IGNORE INTO returns(id,order_id,product,qty,reason) VALUES(?,?,?,?,?)',
            rid,
            id,
            pid,
            qty,
            reason,
          ).changes === 1,
          409,
          'A return already exists for this item.',
        );
        store.audit(s.owner, 'return', rid);
        return { id: rid };
      }),
      201,
    );
  }
  if (path === '/api/reviews') {
    role(s, 'shopper', 'seller', 'staff', 'stock', 'fulfillment', 'support', 'moderator', 'admin');
    store.submitReview(s, data);
    return json(req, res, { saved: true });
  }
  if (path === '/api/tickets') {
    const id = randomUUID();
    store.run(
      'INSERT INTO tickets(id,owner,subject,message) VALUES(?,?,?,?)',
      id,
      s.owner,
      str(data.subject, 'subject', 100),
      str(data.message, 'message', 2000, 10),
    );
    return json(req, res, { id }, 201);
  }
  if (path === '/api/seller/apply') {
    role(s, 'shopper');
    const name = str(data.name, 'shop name', 60, 3);
    requireThat(!name.toLowerCase().startsWith('@avatar/'),400,'Reserved shop name.');
    return json(
      req,
      res,
      store.tx(() => {
        requireThat(
          !store.get('SELECT id FROM products WHERE lower(seller)=lower(?)', name) &&
            !store.get('SELECT id FROM users WHERE lower(seller)=lower(?)', name),
          409,
          'Shop name is taken.',
        );
        store.run(
          'UPDATE users SET role=?,seller=? WHERE id=? AND role=?',
          'seller',
          name,
          s.user_id,
          'shopper',
        );
        store.run("INSERT INTO vendors VALUES(?,'pending')",name);
        store.audit(s.user_id, 'seller-onboarding', name);
        return { seller: name };
      }),
    );
  }
  if (path === '/api/operations/stock') {
    role(s, 'seller', 'stock', 'admin');
    return json(
      req,
      res,
      store.stock(
        s,
        productId(data),
        integer(data.delta, 'stock change', -99999, 99999),
        integer(data.version, 'version', 0, Number.MAX_SAFE_INTEGER),
        data.location ? str(data.location, 'stock location') : undefined,
      ),
    );
  }
  if (path === '/api/operations/fulfillment') {
    const delegate=staff.can(s,'fulfillment');
    if(!delegate)role(s, 'seller', 'staff', 'fulfillment', 'admin');
    return json(
      req,
      res,
      store.fulfillment(
        s,
        str(data.order, 'order ID'),
        productId(data),
        str(data.status, 'status', 20),
      ),
    );
  }
  if (path === '/api/operations/product') {
    role(s, 'seller', 'admin');
    const name = str(data.name, 'product name', 100),
      cat = str(data.category, 'category'),
      seller = s.role === 'admin' ? str(data.seller, 'seller', 60) : s.seller,
      price = integer(data.price, 'price', 1, 10000000),
      description = str(data.description, 'description', 1000, 10),
      image = str(data.image, 'image', 60),
      barcode = str(data.barcode, 'barcode', 50);
    requireThat(
      categories.includes(cat) &&
        (imageNames.has(image) || media.isApproved(seller, image)) &&
        /^[A-Za-z0-9-]+$/.test(barcode),
      400,
      'Invalid category, approved image or barcode.',
    );
    const group = data.variantGroup
      ? str(data.variantGroup, 'variant group', 60).toLowerCase()
      : null;
    const attributes = {};
    for (const key of ['color', 'size', 'material'])
      if (data[key]) attributes[key] = str(data[key], key, 60);
    const attributeJson = JSON.stringify(attributes);
    requireThat(!seller.toLowerCase().startsWith('@avatar/'),400,'Reserved shop name.');
    const approved = store.get('SELECT status FROM vendors WHERE seller=?',seller)?.status==='approved';
    const visible = data.active !== false && approved ? 1 : 0;
    function queue(id) {
      if(!approved && data.active!==false)store.run('INSERT OR IGNORE INTO publication_queue VALUES(?)',id);
      else store.run('DELETE FROM publication_queue WHERE product=?',id);
    }
    return json(
      req,
      res,
      store.tx(() => {
        if(s.role==='admin') store.run("INSERT OR IGNORE INTO vendors VALUES(?,'pending')",seller);
        if (data.id) {
          const id = str(data.id, 'product ID');
          const result = store.run(
            'UPDATE products SET name=?,category=?,price=?,description=?,image=?,active=?,variant_group=?,attributes_json=?,version=version+1 WHERE id=? AND seller=? AND version=? AND NOT EXISTS(SELECT 1 FROM listing_trash WHERE product=products.id) AND NOT EXISTS(SELECT 1 FROM listing_locks WHERE product=products.id AND expires>?)',
            name,
            cat,
            price,
            description,
            image,
            visible,
            group,
            attributeJson,
            id,
            seller,
            integer(data.version, 'version', 0, Number.MAX_SAFE_INTEGER),
            Date.now(),
          );
          requireThat(result.changes === 1, 409, 'Product is unavailable, locked or has changed.');
          queue(id);
          store.audit(s.user_id, 'product-update', id);
          return { id };
        }
        const id =
          name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') +
          '-' +
          randomBytes(3).toString('hex');
        requireThat(
          store.run(
            'INSERT OR IGNORE INTO products(id,name,category,seller,price,stock,image,description,barcode,active,variant_group,attributes_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
            id,
            name,
            cat,
            seller,
            price,
            integer(data.stock, 'stock', 0, 99999),
            image,
            description,
            barcode,
            visible,
            group,
            attributeJson,
          ).changes === 1,
          409,
          'Barcode is already used.',
        );
        store.inventory.initialize(store.get('SELECT * FROM products WHERE id=?', id));
        queue(id);
        store.audit(s.user_id, 'product-create', id);
        return { id };
      }),
      201,
    );
  }
  if (path === '/api/invitations/accept') {
    role(s, 'shopper');
    const id = str(data.id, 'invitation ID');
    return json(
      req,
      res,
      store.tx(() => {
        const invite = store.get(
          'SELECT * FROM invitations WHERE id=? AND user_id=? AND accepted=0 AND expires>?',
          id,
          s.user_id,
          Date.now(),
        );
        requireThat(invite, 404, 'Invitation not found or expired.');
        if(invite.role==='seller')store.run("INSERT OR IGNORE INTO vendors(seller,status) VALUES(?,'pending')",invite.seller);
        requireThat(
          store.run(
            'UPDATE users SET role=?,seller=? WHERE id=? AND role=?',
            invite.role,
            invite.seller,
            s.user_id,
            'shopper',
          ).changes === 1,
          409,
          'Account access has already changed.',
        );
        store.run('UPDATE invitations SET accepted=1 WHERE id=?', id);
        store.audit(s.user_id, 'invitation-accept', id);
        return { accepted: true };
      }),
    );
  }
  if (path === '/api/operations/staff') {
    role(s, 'seller', 'admin');
    const mail = email(data.email),
      assigned = str(data.role, 'role');
    const roles =
      s.role === 'admin'
        ? ['seller', 'staff', 'stock', 'fulfillment', 'support', 'moderator']
        : ['staff', 'stock', 'fulfillment'];
    requireThat(roles.includes(assigned), 400, 'Invalid role.');
    const seller = s.role === 'admin' ? str(data.seller || 'Platform', 'seller', 60) : s.seller;
    requireThat(!seller.toLowerCase().startsWith('@avatar/'),400,'Reserved shop name.');
    const target = store.get(
      'SELECT id FROM users WHERE email=? AND role=? AND seller IS NULL',
      mail,
      'shopper',
    );
    requireThat(target, 409, 'User is unavailable for invitation.');
    return json(
      req,
      res,
      store.tx(() => {
        const existing = store.get(
          'SELECT id FROM invitations WHERE user_id=? AND seller=? AND role=? AND accepted=0 AND expires>?',
          target.id,
          seller,
          assigned,
          Date.now(),
        );
        requireThat(!existing, 409, 'An active invitation already exists.');
        const id = randomUUID();
        store.run(
          'INSERT INTO invitations VALUES(?,?,?,?,?,?,0)',
          id,
          target.id,
          seller,
          assigned,
          s.user_id,
          Date.now() + 7 * 86400000,
        );
        store.audit(s.user_id, 'role-invite', id);
        store.market.notify(
          target.id,
          'invitation-' + id,
          'Workspace invitation',
          'You have a new invitation to ' + seller + '.',
          '/account',
        );
        return { invited: true };
      }),
    );
  }
  if (path === '/api/operations/ticket') {
    if(!staff.can(s,'support'))role(s,'support','admin');
    const id = str(data.id, 'ticket ID');
    requireThat(
      store.run(
        'UPDATE tickets SET response=?,status=? WHERE id=? AND status=?',
        str(data.response, 'response', 2000, 5),
        'closed',
        id,
        'open',
      ).changes === 1,
      409,
      'Ticket is already closed or unavailable.',
    );
    store.audit(s.user_id, 'ticket-close', id);
    return json(req, res, { closed: true });
  }
  if (path === '/api/operations/review') {
    role(s, 'moderator', 'admin');
    requireThat(typeof data.published === 'boolean', 400, 'Invalid moderation action.');
    store.run(
      'UPDATE reviews SET published=? WHERE product=? AND user_id=?',
      Number(data.published),
      productId(data),
      str(data.user, 'user ID'),
    );
    store.audit(s.user_id, 'review-moderation', data.product);
    return json(req, res, { updated: true });
  }
  if (path === '/api/operations/return') {
    if(!staff.can(s,'support'))role(s,'support','admin');
    const id = str(data.id, 'return ID');
    return json(
      req,
      res,
      store.tx(() => {
        const row = store.get('SELECT * FROM returns WHERE id=? AND status=?', id, 'requested');
        requireThat(row, 409, 'Return is unavailable.');
        requireThat(['approved', 'rejected'].includes(data.status), 400, 'Invalid return status.');
        store.run('UPDATE returns SET status=? WHERE id=?', data.status, id);
        if (data.status === 'approved') {
          store.inventory.restore(row.order_id, row.product, row.qty, 'return', s.user_id);
          const order = store.get(
            'SELECT subtotal,total,discount,tax FROM orders WHERE id=?',
            row.order_id,
          );
          const line = store.get(
            'SELECT price FROM order_lines WHERE order_id=? AND product=?',
            row.order_id,
            row.product,
          );
          const preceding = store.get(
            'SELECT coalesce(sum(price*qty),0) AS gross FROM order_lines WHERE order_id=? AND product<?',
            row.order_id,
            row.product,
          ).gross;
          const parts = lineAmount(
              line.price * row.qty,
              preceding,
              order.subtotal,
              order.discount,
              order.tax,
            ),
            amount = parts.net + parts.tax;
          store.run(
            'INSERT INTO refunds(id,order_id,return_id,amount,reason) VALUES(?,?,?,?,?)',
            randomUUID(),
            row.order_id,
            id,
            amount,
            'return',
          );
          const refunded = store.get(
            'SELECT coalesce(sum(amount),0) AS amount FROM refunds WHERE order_id=?',
            row.order_id,
          ).amount;
          store.run(
            'UPDATE orders SET payment=? WHERE id=?',
            refunded === order.total ? 'sandbox-refunded' : 'sandbox-partial-refund',
            row.order_id,
          );
        }
        store.audit(s.user_id, 'return-' + data.status, id);
        store.market.orderNotice(
          row.order_id,
          'return-' + id,
          'Return ' + data.status,
          'A support agent updated your return request.',
        );
        return { updated: true };
      }),
    );
  }
  throw new Problem(404, 'Endpoint not found.');
}

const server = createServer(
  { requestTimeout: 15000, headersTimeout: 10000, maxHeaderSize: 16384 },
  async (req, res) => {
    const nonce = randomBytes(18).toString('base64');
    headers(res, nonce);
    res.setHeader('X-Request-Id', randomUUID());
    try {
      requireThat(req.url.length <= 2048, 414, 'Request URL is too long.');
      const url = new URL(req.url, origin);
      requireThat(url.origin === origin, 400, 'Invalid request URL.');
      const path = url.pathname;
      const asset = /^\/(?:images\/[a-z0-9-]+\.(?:jpg|png|webp)|models\/studio-\d\d\.glb|fonts\/[a-z0-9-]+\.woff2)$/.test(path);
      limit((asset?'asset:':'ip:')+req.socket.remoteAddress,asset?900:360,60000);
      if (path.startsWith('/api/')) return await api(req, res, url);
      requireThat(['GET', 'HEAD'].includes(req.method), 405, 'Method not allowed.');
      if (path === '/robots.txt')
        return send(
          req,
          res,
          200,
          `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /cart\nDisallow: /checkout\nDisallow: /account\nDisallow: /orders\nDisallow: /saved\nDisallow: /operations\nDisallow: /admin\nDisallow: /vendor\nDisallow: /returns\nDisallow: /tracking\nDisallow: /support\nDisallow: /notifications\nDisallow: /compare\nSitemap: ${canonical}/sitemap.xml\n`,
          'text/plain; charset=utf-8',
          'public, max-age=3600',
        );
      if (path === '/sitemap.xml')
        return send(
          req,
          res,
          200,
          `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/shop', '/offers', '/collections','/faq','/terms','/privacy','/warranty', ...categories.map((c) => '/shop?category=' + encodeURIComponent(c)), ...store.all('SELECT id FROM products WHERE active=1 ORDER BY id LIMIT 49988').map((p) => '/product/' + p.id)].map((p) => `<url><loc>${xml(canonical + p)}</loc></url>`).join('')}</urlset>`,
          'application/xml; charset=utf-8',
          'public, max-age=0, must-revalidate',
        );
      if (['/llms.txt', '/llms-full.txt'].includes(path))
        return send(
          req,
          res,
          200,
          readFileSync(resolve(path.slice(1))),
          'text/plain; charset=utf-8',
          'public, max-age=3600',
        );
      if (/^\/images\/upload-[a-f0-9-]{36}\.jpg$/.test(path)) {
        const bytes = media.readPublic(path.slice(8, -4));
        if (bytes)
          return send(req, res, 200, bytes, 'image/jpeg', 'public, max-age=0, must-revalidate');
        throw new Problem(404, 'Image not found.');
      }
      if (path === '/vendor/purify.min.js') {
        return send(
          req,
          res,
          200,
          readFileSync(resolve('node_modules/dompurify/dist/purify.min.js')),
          MIME['.js'],
          'public, max-age=0, must-revalidate',
        );
      }
      if (path==='/vendor/leaflet.js'||path==='/vendor/leaflet.css') {
        return send(req,res,200,readFileSync(resolve('node_modules/leaflet/dist',path.slice(8))),MIME[extname(path)],'public, max-age=0, must-revalidate');
      }
      const addon = path.slice('/vendor/addons/'.length);
      if(path.startsWith('/vendor/addons/') && ['environments/RoomEnvironment.js','loaders/GLTFLoader.js','utils/BufferGeometryUtils.js','utils/SkeletonUtils.js'].includes(addon)) {
        return send(req,res,200,readFileSync(resolve('node_modules/three/examples/jsm',addon)),MIME['.js'],'public, max-age=0, must-revalidate');
      }
      if (path === '/vendor/three.module.js' || path === '/vendor/three.core.js') {
        const moduleName = path.slice('/vendor/'.length);
        return send(
          req,
          res,
          200,
          readFileSync(resolve('node_modules/three/build', moduleName)),
          MIME['.js'],
          'public, max-age=0, must-revalidate',
        );
      }
      if (
        /^\/(?:models\/studio-[0-9]{2}\.glb|images\/[a-z0-9-]+\.(?:jpg|png|webp)|fonts\/[a-z0-9-]+\.woff2|(?:style\.css|admin\.css|admin\.js|app\.js|glacier\.js|viewer\.js|workspace\.js|gallery\.css|atelier\.css|logo\.svg|favicon\.svg|favicon\.ico|manifest\.json))$/.test(
          path,
        )
      ) {
        const file = resolve(root, '.' + path);
        if (existsSync(file)) {
          const contents = readFileSync(file);
          const fingerprint = url.searchParams.get('v');
          const cache =
            fingerprint && fingerprint === hash(contents).slice(0, 16)
              ? 'public, max-age=31536000, immutable'
              : asset ? 'public, max-age=300' : 'public, max-age=0, must-revalidate';
          return send(req, res, 200, contents, MIME[extname(file)] || 'application/json', cache);
        }
      }
      const page = renderPage({
        store, url, nonce, canonical, assetVersion,
        adminAccess: (section) => staff.access(getSession(req), section),
      });
      if (page.productView && req.headers.accept === 'application/vnd.cartfletch.variant+json')
        return json(req,res,page.productView);
      return send(req, res, page.status, page.html);
    } catch (error) {
      if (res.headersSent) {
        res.end();
        return;
      }
      const status = error instanceof Problem ? error.status : 500;
      if (status === 500) console.error('Request failed', error.message);
      if (status === 429) res.setHeader('Retry-After',String(error.retryAfter||60));
      const message = status === 500 ? 'Something went wrong. Try again shortly.' : error.message;
      if (req.url.startsWith('/api/'))
        return json(
          req,
          res,
          {
            error: message,
            ...(['CAPTCHA_CHALLENGE', 'MFA_REQUIRED'].includes(error.code)
              ? { code: error.code }
              : {}),
          },
          status,
        );
      return send(
        req,
        res,
        status,
        `<!doctype html><html lang="en"><meta charset="utf-8"><title>Cartfletch</title><h1>${escape(message)}</h1><a href="/">Return home</a></html>`,
      );
    }
  },
);
server.maxConnections = 250;
server.listen(port, process.env.HOST || '127.0.0.1', () =>
  console.log(`Cartfletch listening on ${port}`),
);
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(worker);
  clearInterval(GC);
  server.close(async () => {
    while (jobBusy) await new Promise((r) => setTimeout(r, 25));
    store.db.close();
    process.exit(0);
  });
  server.closeIdleConnections();
}
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, shutdown);
if (process.send)
  process.on('message', (message) => {
    if (message === 'shutdown') shutdown();
  });
