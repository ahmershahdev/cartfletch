import { randomInt, randomBytes, randomUUID } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  existsSync,
  writeFileSync,
  renameSync,
  readFileSync,
  readdirSync,
  unlinkSync,
} from 'node:fs';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { openStore, passwordHash, verifyPassword } from '../src/store.js';
import { accountService } from '../src/accounts.js';
import { mediaService } from '../src/media.js';
import { sampleReview } from './demo-reviews.js';

const root = resolve('runtime');
const target = join(root, 'showcase');
if (process.env.NODE_ENV === 'production' || existsSync(target))
  throw Error('Requires a new, local showcase folder.');
mkdirSync(root, { recursive: true });
const dir = mkdtempSync(join(root, 'showcase-build-'));
const outbox = join(dir, 'mail');
const database = join(dir, 'market.sqlite');
Object.assign(process.env, {
  NODE_ENV: 'development',
  DATABASE_PATH: database,
  RESEND_API_KEY: '',
  CLAMAV_HOST: '',
  MAIL_OUTBOX_PATH: outbox,
  EMAIL_CODE_SECRET: '',
  EMAIL_CODE_SECRET_FILE: '',
});
const { emailChallenges } = await import('../src/auth-security.js');
const store = openStore(database);
const challenges = emailChallenges(store);
const accounts = accountService(
  store,
  challenges,
  () => {},
  () => false,
);
const media = mediaService(store, { root: join(dir, 'media') });
const names = [
  'Amal',
  'Nico',
  'Mira',
  'Theo',
  'Zara',
  'Lena',
  'Omar',
  'Iris',
  'Noah',
  'Sana',
  'Hugo',
  'Ari',
  'June',
  'Kim',
  'Dev',
  'Maya',
];
const surnames = [
  'Shah',
  'Park',
  'Taylor',
  'Costa',
  'Yun',
  'Ellis',
  'Lane',
  'Das',
  'Malik',
  'Frost',
  'Rossi',
  'Kim',
];
const cities = [
  ['Seattle', 'WA', '98101', 47.61, -122.33],
  ['Denver', 'CO', '80202', 39.75, -104.99],
  ['Portland', 'OR', '97205', 45.52, -122.69],
  ['Austin', 'TX', '78701', 30.27, -97.74],
  ['Chicago', 'IL', '60601', 41.88, -87.62],
  ['Boston', 'MA', '02108', 42.36, -71.06],
];
const colors = ['#294ddc', '#811e3a', '#db6239', '#21645a', '#4a3f6b', '#334155'];
function password() {
  return randomBytes(22).toString('base64url');
}
function code(challenge) {
  const file = readdirSync(outbox).find((name) => name.includes(challenge.challengeId));
  assert.ok(file, 'Expected local verification email');
  const path = join(outbox, file);
  const match = readFileSync(path, 'utf8').match(/code is (\d{6})\./);
  unlinkSync(path);
  assert.ok(match, 'Expected a six-digit verification code');
  return match[1];
}
function logout(session) {
  store.run('DELETE FROM sessions WHERE id=?', session.id);
}
async function login({ email, password }) {
  const session = store.newSession();
  const user = store.get('SELECT * FROM users WHERE email=?', email);
  assert.ok(await verifyPassword(password, user.password));
  const issued = await challenges.create(session, {
    purpose: 'login',
    email,
    user_id: user.id,
    password: user.password,
  });
  const id = challenges.verifyAccount(session, issued.challengeId, code(issued));
  return store.newSession(session, id);
}
async function avatar(i, session) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240">
    <rect width="240" height="240" fill="${colors[i % colors.length]}"/>
    <g transform="rotate(${i * 17} 120 120)">
      <rect x="36" y="36" width="82" height="168" rx="41" fill="#fff2d3"/>
      <circle cx="169" cy="77" r="41" fill="#ffffff" />
      <path d="M128 130h82a82 82 0 0 1-82 82z" fill="#e4b866"/>
    </g></svg>`;
  const bytes = await sharp(Buffer.from(svg)).png().toBuffer();
  const result = media.receive(
    { ...session, seller: '@avatar/' + session.user_id },
    bytes,
    'image/png',
    'avatar',
  );
  await media.processNext();
  assert.equal(store.get('SELECT status FROM media_uploads WHERE id=?', result.id).status, 'approved');
  store.run('UPDATE profiles SET avatar=? WHERE user_id=?', result.id, session.user_id);
}
async function onboard(i) {
  const first = names[i % names.length],
    last = surnames[(i + Math.floor(i / names.length)) % surnames.length];
  const username = (first + '.' + last).toLowerCase();
  const credentials = { email: username + '@example.test', password: password() };
  const guest = store.newSession();
  const issued = await challenges.create(guest, {
    purpose: 'register',
    email: credentials.email,
    name: first,
    password: await passwordHash(credentials.password),
  });
  const user = challenges.verifyAccount(guest, issued.challengeId, code(issued));
  logout(store.newSession(guest, user));
  const session = await login(credentials);
  const name = first + ' ' + last;
  await accounts.change(session, 'profile', {
    username,
    name,
    phone: '+1202555' + String(100 + i).padStart(4, '0'),
  });
  await avatar(i, session);
  const [city, state, zip, lat, lng] = cities[i % cities.length];
  const address = `${100 + i} Sample Lane, ${city}, ${state} ${zip}, USA`;
  await accounts.change(session, 'address', { label: 'Home', address, lat, lng });
  if (i === 0) {
    const contact = await accounts.change(session, 'contact-start', {
      email: 'amal.contact@example.test',
      password: credentials.password,
    });
    await accounts.change(session, 'contact-confirm', {
      challengeId: contact.challengeId,
      code: code(contact),
    });
    await accounts.change(session, 'wallet', { code: 'FLETCH10' });
  }
  return { session, name, address, credentials, purchases: [] };
}
function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function buyAndReview(buyer, admin, items) {
  const { session, name, address } = buyer;
  for (const { product } of items) store.setCart(session.owner, product, 1);
  const { total, revision } = store.cart(session.owner);
  const reservation = store.reserveCart(session.owner, { revision });
  const order = store.checkout(
    session,
    {
      name,
      address,
      email: session.email,
      total,
      revision,
      reservationId: reservation.id,
    },
    randomUUID(),
  );
  assert.equal(order.status, 'confirmed');
  assert.equal(admin.role, 'admin');
  store.audit(admin.user_id, 'order-confirm', order.id);
  for (const status of ['picked', 'packed', 'shipped', 'delivered']) {
    for (const item of items) store.fulfillment(admin, order.id, item.product, status);
  }
  assert.equal(store.order(order.id, session.owner).status, 'delivered');
  for (const item of items) store.submitReview(session, item, true);
}
async function populate() {
  const owner = { email: 'owner@example.test', password: password() };
  store.run(
    "INSERT INTO users(id,email,name,password,role,email_verified) VALUES(?,?,?,?,'admin',?)",
    randomUUID(),
    owner.email,
    'Showcase Owner',
    await passwordHash(owner.password),
    Date.now(),
  );
  const admin = await login(owner);
  const shoppers = [];
  for (let i = 0; i < 48; i++) {
    shoppers.push(await onboard(i));
    if ((i + 1) % 12 === 0) console.log(i + 1, 'profiles verified');
  }
  const products = store.all('SELECT * FROM products WHERE active=1');
  const used = new Set();
  for (const p of products) {
    const count = Math.min(randomInt(2, 5), p.stock - 1);
    const buyers = shuffle([...shoppers]).slice(0, count);
    for (const buyer of buyers) buyer.purchases.push(sampleReview(p, used));
  }
  for (const buyer of shoppers) {
    const bag = shuffle(buyer.purchases);
    while (bag.length) buyAndReview(buyer, admin, bag.splice(0, randomInt(1, 5)));
    logout(buyer.session);
  }
  logout(admin);
  const { get } = store;
  const summary = get(`SELECT
    (SELECT count(*) FROM users u JOIN profiles p ON p.user_id=u.id JOIN addresses a ON a.user_id=u.id
     JOIN media_uploads m ON m.id=p.avatar WHERE u.email_verified IS NOT NULL AND m.status='approved' AND a.preferred=1) AS profiles,
    (SELECT count(*) FROM orders WHERE status='delivered') AS deliveredOrders,
    (SELECT count(*) FROM reviews WHERE is_demo=1) AS sampleReviews,
    (SELECT count(DISTINCT product) FROM reviews WHERE is_demo=1) AS reviewedProducts`);
  assert.equal(summary.profiles, shoppers.length);
  assert.equal(summary.reviewedProducts, products.length);
  assert.equal(get('SELECT count(*) n FROM products WHERE active=1 AND stock<1').n, 0);
  assert.equal(get("SELECT count(*) n FROM orders WHERE status!='delivered'").n, 0);
  assert.equal(get('SELECT count(*) n FROM order_lines').n, summary.sampleReviews);
  assert.equal(
    get(`SELECT count(*) n FROM reviews r WHERE NOT EXISTS(
    SELECT 1 FROM orders o JOIN order_lines l ON o.id=l.order_id
    WHERE l.product=r.product AND o.user_id=r.user_id AND l.status='delivered')`).n,
    0,
  );
  assert.equal(get('SELECT count(*) n FROM sessions').n, 0);
  assert.equal(get('PRAGMA integrity_check').integrity_check, 'ok');
  assert.equal(store.all('PRAGMA foreign_key_check').length, 0);
  assert.ok(store.auditIntegrity().valid);
  writeFileSync(
    join(dir, 'accounts.json'),
    JSON.stringify({ shopper: shoppers[0].credentials, owner }, null, 2),
    { mode: 0o600 },
  );
  writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 2));
}
try {
  await populate();
} finally {
  store.db.close();
}
renameSync(dir, target);
