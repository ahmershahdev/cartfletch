import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { domainToASCII } from 'node:url';
import {
  randomUUID,
  randomBytes,
  createHash,
  createHmac,
  createCipheriv,
  createDecipheriv,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';
import { products, categories } from './catalog.js';
import { migrateWorkspace } from './workspace-schema.js';
import { seedStudio } from './studio.js';
import { migrateEnterprise } from './enterprise-schema.js';
import { inventoryService } from './inventory.js';
import { marketplaceService, lineAmount } from './marketplace.js';

const derive = promisify(scrypt);
export const token = () => randomBytes(32).toString('base64url');
export const hash = (value) => createHash('sha256').update(value).digest('hex');
export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function requireThat(condition, status, message) {
  if (!condition) throw new Problem(status, message);
}
export function str(value, label, max = 120, min = 1) {
  requireThat(
    typeof value === 'string' && value.trim().length >= min && value.trim().length <= max,
    400,
    `Enter a valid ${label}.`,
  );
  return value.trim();
}
export function integer(value, label, min = 0, max = 99999) {
  requireThat(
    Number.isSafeInteger(value) && value >= min && value <= max,
    400,
    `Enter a valid ${label}.`,
  );
  return value;
}
export function email(value) {
  const result = str(value, 'email address', 254).toLowerCase();
  const parts = result.split('@');
  const local = parts[0],
    domain = parts.length === 2 ? domainToASCII(parts[1]) : '';
  requireThat(
    local.length > 0 &&
      local.length <= 64 &&
      !local.startsWith('.') &&
      !local.endsWith('.') &&
      !local.includes('..') &&
      /^[a-z0-9.!#$%&'*+/=?^_{|}~-]+$/i.test(local) &&
      /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(
        domain,
      ),
    400,
    'Enter a valid email address.',
  );
  return local + '@' + domain;
}
export async function passwordHash(password) {
  requireThat(
    typeof password === 'string' && password.length >= 12 && password.length <= 128,
    400,
    'Use a password of 12–128 characters.',
  );
  requireThat(
    new Set(password).size >= 4 &&
      !/^(.{1,4})\1+$/s.test(password) &&
      !/^(?:password|qwerty|letmein|1234567890)\d*!?$/i.test(password),
    400,
    'Choose a longer, unique password or passphrase.',
  );
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
  return `${salt}:${key.toString('hex')}`;
}
export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || password.length > 128) return false;
  const [salt, key] = (stored || '00000000000000000000000000000000:' + '00'.repeat(64)).split(':');
  if (!/^[a-f0-9]{32}$/.test(salt) || !/^[a-f0-9]{128}$/.test(key || '')) return false;
  const calculated = await derive(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  });
  return Boolean(stored) && timingSafeEqual(calculated, Buffer.from(key, 'hex'));
}

export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('shopper','seller','staff','stock','fulfillment','support','moderator','admin')), seller TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP, email_verified INTEGER);
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, csrf TEXT NOT NULL, user_id TEXT REFERENCES users(id), expires INTEGER NOT NULL, cart_key TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, seller TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>=0), stock INTEGER NOT NULL CHECK(stock>=0), image TEXT NOT NULL, description TEXT NOT NULL, barcode TEXT UNIQUE NOT NULL, active INTEGER NOT NULL DEFAULT 1, version INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS carts(owner TEXT NOT NULL, product TEXT NOT NULL REFERENCES products(id), qty INTEGER NOT NULL CHECK(qty BETWEEN 1 AND 99), PRIMARY KEY(owner,product));
    CREATE TABLE IF NOT EXISTS wishlist(owner TEXT NOT NULL, product TEXT NOT NULL REFERENCES products(id), PRIMARY KEY(owner,product));
    CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, owner TEXT NOT NULL, user_id TEXT REFERENCES users(id), email TEXT NOT NULL, name TEXT NOT NULL, address TEXT NOT NULL, subtotal INTEGER NOT NULL, shipping INTEGER NOT NULL, discount INTEGER NOT NULL, total INTEGER NOT NULL, status TEXT NOT NULL, payment TEXT NOT NULL, idem TEXT NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(owner,idem));
    CREATE TABLE IF NOT EXISTS order_lines(order_id TEXT NOT NULL REFERENCES orders(id), product TEXT NOT NULL REFERENCES products(id), name TEXT NOT NULL, seller TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'confirmed', PRIMARY KEY(order_id,product));
    CREATE TABLE IF NOT EXISTS stock_moves(id TEXT PRIMARY KEY, product TEXT NOT NULL REFERENCES products(id), delta INTEGER NOT NULL, reason TEXT NOT NULL, actor TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS reviews(product TEXT NOT NULL REFERENCES products(id), user_id TEXT NOT NULL REFERENCES users(id), rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), body TEXT NOT NULL, published INTEGER DEFAULT 1, created TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(product,user_id));
    CREATE TABLE IF NOT EXISTS returns(id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), product TEXT NOT NULL REFERENCES products(id), qty INTEGER NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'requested', created TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(order_id,product));
    CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY, owner TEXT NOT NULL, subject TEXT NOT NULL, message TEXT NOT NULL, status TEXT DEFAULT 'open', response TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY, actor TEXT, action TEXT NOT NULL, target TEXT NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS webhooks(id TEXT PRIMARY KEY, created TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS refunds(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),return_id TEXT UNIQUE REFERENCES returns(id),amount INTEGER NOT NULL CHECK(amount>=0),reason TEXT NOT NULL,created TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS mfa(user_id TEXT PRIMARY KEY REFERENCES users(id),secret TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 0,last_step INTEGER NOT NULL DEFAULT -1);
    CREATE TABLE IF NOT EXISTS mfa_recovery(user_id TEXT NOT NULL REFERENCES users(id),digest TEXT NOT NULL,PRIMARY KEY(user_id,digest));
    CREATE TABLE IF NOT EXISTS invitations(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),seller TEXT NOT NULL,role TEXT NOT NULL,actor TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL,accepted INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS email_challenges(id TEXT PRIMARY KEY, session_id TEXT NOT NULL, email TEXT NOT NULL, purpose TEXT NOT NULL CHECK(purpose IN ('register','login','reset')), digest TEXT NOT NULL, name TEXT, password TEXT, user_id TEXT, created INTEGER NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, UNIQUE(session_id,purpose));
    CREATE INDEX IF NOT EXISTS email_challenges_expiry ON email_challenges(expires);
    CREATE INDEX IF NOT EXISTS orders_owner ON orders(owner,created); CREATE INDEX IF NOT EXISTS products_category ON products(active,category); CREATE INDEX IF NOT EXISTS lines_seller ON order_lines(seller,status);`);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  function tx(action) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = action();
      db.exec('COMMIT');
      return value;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  if (!all('PRAGMA table_info(users)').some((column) => column.name === 'email_verified')) {
    tx(() => {
      db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER');
      run("UPDATE users SET email_verified=? WHERE role='admin'", Date.now());
      run(
        'DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email_verified IS NULL)',
      );
    });
  }
  function localKey(name) {
    if (path === ':memory:') return randomBytes(32);
    const file = join(dirname(path), name + '.key');
    try {
      writeFileSync(file, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    const key = readFileSync(file, 'utf8').trim();
    requireThat(/^[a-f0-9]{64}$/.test(key), 500, 'Invalid local security key.');
    return Buffer.from(key, 'hex');
  }
  const auditKey = localKey('audit-chain'),
    factorKey = localKey('mfa-encryption');
  function auditDigest(previous, id, actor, action, target, created) {
    return createHmac('sha256', auditKey)
      .update(JSON.stringify([previous, id, actor, action, target, created]))
      .digest('hex');
  }
  function audit(actor, action, target) {
    const id = randomUUID(),
      created = new Date().toISOString().slice(0, 19).replace('T', ' '),
      previous =
        get('SELECT entry_hash FROM audit ORDER BY rowid DESC LIMIT 1')?.entry_hash || 'genesis';
    run(
      'INSERT INTO audit(id,actor,action,target,created,previous_hash,entry_hash) VALUES(?,?,?,?,?,?,?)',
      id,
      actor ?? null,
      action,
      target,
      created,
      previous,
      auditDigest(previous, id, actor ?? null, action, target, created),
    );
  }
  function auditIntegrity() {
    let previous = 'genesis',
      entries = 0;
    for (const row of all('SELECT * FROM audit ORDER BY rowid')) {
      if (
        row.previous_hash !== previous ||
        row.entry_hash !==
          auditDigest(previous, row.id, row.actor, row.action, row.target, row.created)
      )
        return { valid: false, entries, invalid: row.id };
      previous = row.entry_hash;
      entries++;
    }
    return { valid: true, entries };
  }
  function sealFactor(secret) {
    const iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', factorKey, iv);
    const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return [
      'v1',
      iv.toString('hex'),
      cipher.getAuthTag().toString('hex'),
      encrypted.toString('hex'),
    ].join(':');
  }
  function openFactor(value) {
    if (!value.startsWith('v1:')) return value;
    const [, iv, tag, encrypted] = value.split(':');
    const decipher = createDecipheriv('aes-256-gcm', factorKey, Buffer.from(iv, 'hex'));
    decipher.setAuthTag(Buffer.from(tag, 'hex'));
    return Buffer.concat([
      decipher.update(Buffer.from(encrypted, 'hex')),
      decipher.final(),
    ]).toString('utf8');
  }
  if (!get('SELECT value FROM metadata WHERE key=?', 'seed'))
    tx(() => {
      for (const [i, product] of products.entries())
        run(
          'INSERT INTO products(id,name,category,seller,price,stock,image,description,barcode) VALUES(?,?,?,?,?,?,?,?,?)',
          ...product,
          String(810000000000 + i),
        );
      run('INSERT INTO metadata VALUES(?,?)', 'seed', '1');
    });
  migrateEnterprise(db, all, run, tx);
  if (!all('PRAGMA table_info(reviews)').some(column=>column.name==='is_demo')) {
    db.exec('ALTER TABLE reviews ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0 CHECK(is_demo IN (0,1))');
  }
  seedStudio({ get, run, tx });
  tx(()=>migrateWorkspace(db));
  const staffLifetime = 60 * 60 * 1000;
  const staffIds = "SELECT id FROM users WHERE role='admin' UNION SELECT user_id FROM grants";
  run(
    `UPDATE sessions SET expires=created_at+? WHERE expires>created_at+? AND user_id IN (${staffIds})`,
    staffLifetime, staffLifetime,
  );
  const inventory = inventoryService({ get, all, run, tx, audit }),
    market = marketplaceService({ get, all, run, tx, audit });
  if (!get('SELECT value FROM metadata WHERE key=?', 'security-migration-v1'))
    tx(() => {
      let previous = 'genesis';
      for (const row of all('SELECT * FROM audit ORDER BY rowid')) {
        const digest = auditDigest(
          previous,
          row.id,
          row.actor,
          row.action,
          row.target,
          row.created,
        );
        run('UPDATE audit SET previous_hash=?,entry_hash=? WHERE id=?', previous, digest, row.id);
        previous = digest;
      }
      for (const row of all('SELECT user_id,secret FROM mfa'))
        if (!row.secret.startsWith('v1:'))
          run('UPDATE mfa SET secret=? WHERE user_id=?', sealFactor(row.secret), row.user_id);
      for (const order of all('SELECT id,subtotal,discount,tax FROM orders')) {
        let preceding = 0;
        for (const line of all(
          'SELECT product,price,qty,seller FROM order_lines WHERE order_id=? ORDER BY product',
          order.id,
        )) {
          const gross = line.price * line.qty,
            amount = lineAmount(gross, preceding, order.subtotal, order.discount, order.tax);
          run(
            'UPDATE order_lines SET discount=?,tax=? WHERE order_id=? AND product=?',
            amount.discount,
            amount.tax,
            order.id,
            line.product,
          );
          preceding += gross;
        }
        for (const seller of all(
          'SELECT DISTINCT seller FROM order_lines WHERE order_id=?',
          order.id,
        ))
          inventory.syncShipment(order.id, seller.seller);
      }
      run('INSERT INTO metadata VALUES(?,?)', 'security-migration-v1', '1');
    });
  function session(raw) {
    if (!raw || !/^[A-Za-z0-9_-]{43}$/.test(raw)) return null;
    const result = get(
      'SELECT s.*,u.email,u.name,u.role,u.seller,u.email_verified,coalesce(a.active,0) AS restricted,a.reason AS restriction_reason FROM sessions s LEFT JOIN users u ON u.id=s.user_id LEFT JOIN account_restrictions a ON a.user_id=u.id WHERE s.id=? AND s.expires>?',
      hash(raw),
      Date.now(),
    );
    return result ? { ...result, owner: result.user_id || result.cart_key } : null;
  }
  function newSession(prior, userId, device = prior?.device || 'Browser') {
    const raw = token(),
      csrf = token(),
      owner = userId || prior?.cart_key || randomUUID();
    tx(() => {
      if (prior)
        requireThat(
          get('SELECT id FROM sessions WHERE id=? AND expires>?', prior.id, Date.now()),
          409,
          'Your session has changed. Refresh and try again.',
        );
      if (prior && userId && prior.owner !== userId) {
        for (const row of all('SELECT product,qty FROM carts WHERE owner=?', prior.owner))
          run(
            'INSERT INTO carts VALUES(?,?,?) ON CONFLICT(owner,product) DO UPDATE SET qty=min(99,qty+excluded.qty)',
            userId,
            row.product,
            row.qty,
          );
        run('DELETE FROM carts WHERE owner=?', prior.owner);
        run(
          'INSERT OR IGNORE INTO wishlist SELECT ?,product FROM wishlist WHERE owner=?',
          userId,
          prior.owner,
        );
        run('DELETE FROM wishlist WHERE owner=?', prior.owner);
        for (const order of all('SELECT id,idem FROM orders WHERE owner=?', prior.owner))
          if (get('SELECT id FROM orders WHERE owner=? AND idem=?', userId, order.idem))
            run('UPDATE orders SET idem=? WHERE id=?', randomUUID(), order.id);
        run('UPDATE orders SET owner=?,user_id=? WHERE owner=?', userId, userId, prior.owner);
        run('UPDATE tickets SET owner=? WHERE owner=?', userId, prior.owner);
        market.mergeOwner(prior.owner, userId);
      }
      if (prior) run('DELETE FROM sessions WHERE id=?', prior.id);
      const privileged = userId && get(`SELECT 1 WHERE ? IN (${staffIds})`, userId);
      const now = Date.now();
      run('DELETE FROM sessions WHERE expires<=?', now);
      run(
        'INSERT INTO sessions(id,csrf,user_id,expires,cart_key,created_at,device) VALUES(?,?,?,?,?,?,?)',
        hash(raw),
        csrf,
        userId || null,
        now + (privileged ? staffLifetime : 30 * 86400000),
        owner,
        now,
        device,
      );
    });
    return { raw, ...session(raw) };
  }
  function catalog(query = {}, { lookAhead = false } = {}) {
    const q = String(query.q || '')
      .slice(0, 120)
      .trim()
      .toLowerCase();
    const category = categories.includes(query.category) ? query.category : '';
    const sorts = new Map([
      ['price', 'price ASC,id'],
      ['expensive', 'price DESC,id'],
      ['name', 'name,id'],
    ]);
    const order = sorts.get(query.sort) || 'rowid';
    const limit = Math.min(200, Math.max(1, Number.parseInt(query.limit, 10) || 200));
    const page = Math.min(9999, Math.max(1, Number.parseInt(query.page, 10) || 1));
    const offset = (page - 1) * limit;
    const grouped = query.grouped === true;
    const ranked = grouped ? "row_number() OVER (PARTITION BY seller,variant_group,CASE WHEN variant_group IS NULL THEN id END ORDER BY stock=0,rowid) AS rank" : '1 AS rank';
    const rows = all(
      `SELECT * FROM (SELECT *,rowid AS position,${ranked} FROM products WHERE active=1 AND (?='' OR category=?) AND (?='' OR instr(lower(name||' '||category||' '||description||' '||seller||' '||barcode||' '||short_code||' '||attributes_json),?)>0)) WHERE rank=1 ORDER BY ${order==='rowid'?'position':order} LIMIT ? OFFSET ?`,
      category,
      category,
      q,
      q,
      lookAhead ? limit + 1 : limit,
      offset,
    );
    if(grouped && rows.length){
      const variants=all(`SELECT seller,variant_group,id,name,image,stock,price,attributes_json,short_code,barcode FROM products
        WHERE active=1 AND variant_group IS NOT NULL AND (seller,variant_group) IN
        (${rows.map(()=>'(?,?)').join(',')}) ORDER BY rowid`,...rows.flatMap(p=>[p.seller,p.variant_group]));
      const key = ({ seller, variant_group }) => JSON.stringify([seller, variant_group]);
      const options = new Map();
      for (const variant of variants) {
        const group = key(variant);
        if (!options.has(group)) options.set(group, []);
        options.get(group).push(variant);
      }
      for (const row of rows) row.options = options.get(key(row)) ?? [];
    }
    return rows.map(({rank,position,...p})=>{
      if(grouped && !q && !query.sort && p.options.length && /^studio-/.test(p.image)){
        const palette=[1,4,2,5,3,6,7];
        const color=palette[(Number(p.image.slice(7,9))*3)%palette.length];
        const option=p.options.find(v=>v.image.endsWith('-'+color)&&v.stock>0);
        if(option)return {...p,...option,short_code:option.short_code,barcode:option.barcode};
      }
      return p;
    });
  }
  const product = (id) => get('SELECT * FROM products WHERE id=? AND active=1', id);
  function cart(owner, coupon = '') {
    const items = all(
      'SELECT p.*,c.qty FROM carts c JOIN products p ON p.id=c.product WHERE c.owner=? ORDER BY p.id',
      owner,
    );
    const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0),
      quote = market.price(owner, subtotal, coupon);
    const revision = hash(
      JSON.stringify([
        items.map((item) => [item.id, item.price, item.qty, item.active]),
        quote.shipping,
        quote.discount,
        quote.tax,
        quote.total,
        quote.coupon,
      ]),
    );
    return {
      items,
      subtotal,
      ...quote,
      revision,
      count: items.reduce((sum, item) => sum + item.qty, 0),
    };
  }
  function reserveCart(owner, data) {
    return tx(() => {
      const quote = cart(owner, data.coupon || '');
      requireThat(!quote.couponError, 400, quote.couponError);
      requireThat(
        data.revision === quote.revision,
        409,
        'Your bag has changed. Review it before reserving stock.',
      );
      const hold = inventory.hold(owner, quote);
      return { id: hold.id, expiresAt: hold.expires, revision: quote.revision };
    });
  }
  function setCart(owner, id, qty, delta = false, expected) {
    return tx(() => {
      const item = product(id);
      requireThat(item || qty === 0, 404, 'Product no longer available.');
      const previous =
        get('SELECT qty FROM carts WHERE owner=? AND product=?', owner, id)?.qty || 0;
      requireThat(
        expected === undefined || previous === expected,
        409,
        'Your bag has changed. Refresh it and try again.',
      );
      const next = delta ? previous + qty : qty;
      requireThat(
        next >= 0 && next <= 99 && (next === 0 || item.stock >= next),
        409,
        'The requested quantity is no longer in stock.',
      );
      if (next !== previous) inventory.release(owner);
      if (next === 0) run('DELETE FROM carts WHERE owner=? AND product=?', owner, id);
      else
        run(
          'INSERT INTO carts VALUES(?,?,?) ON CONFLICT(owner,product) DO UPDATE SET qty=excluded.qty',
          owner,
          id,
          next,
        );
      return cart(owner);
    });
  }
  function order(id, owner) {
    const row = get('SELECT * FROM orders WHERE id=? AND owner=?', id, owner);
    return (
      row && {
        ...row,
        items: all(
          'SELECT l.*,p.image FROM order_lines l JOIN products p ON p.id=l.product WHERE order_id=?',
          id,
        ),
        returns: all('SELECT * FROM returns WHERE order_id=?', id),
        shipments: inventory.shipments(id),
        disputes: all(
          'SELECT id,reason,status,resolution,created FROM disputes WHERE order_id=? AND owner=?',
          id,
          owner,
        ),
        refunded: get('SELECT coalesce(sum(amount),0) AS amount FROM refunds WHERE order_id=?', id)
          .amount,
      }
    );
  }
  function checkout(s, data, idem) {
    const result = tx(() => {
      const prior = get('SELECT id FROM orders WHERE owner=? AND idem=?', s.owner, idem);
      if (prior) return order(prior.id, s.owner);
      if (
        get(
          "SELECT id FROM payment_attempts WHERE owner=? AND idem=? AND status='declined'",
          s.owner,
          idem,
        )
      )
        return { declined: true };
      const name = str(data.name, 'full name', 100),
        mail = email(data.email),
        address = str(data.address, 'shipping address', 500, 8),
        coupon = data.coupon ? str(data.coupon, 'coupon', 30) : '';
      requireThat(
        data.paymentMethod === undefined ||
          ['sandbox-card', 'sandbox-decline'].includes(data.paymentMethod),
        400,
        'Choose a sandbox payment method.',
      );
      const current = cart(s.owner, coupon);
      requireThat(!current.couponError, 400, current.couponError);
      requireThat(current.items.length, 409, 'Your bag is empty.');
      requireThat(
        data.total === current.total && data.revision === current.revision,
        409,
        'Your bag has changed. Review it before checking out.',
      );
      const hold = inventory.resolveHold(
        s.owner,
        current,
        data.reservationId ? str(data.reservationId, 'reservation ID') : undefined,
      );
      if (data.paymentMethod === 'sandbox-decline') {
        run(
          'INSERT INTO payment_attempts VALUES(?,?,?,?,?,?,?)',
          randomUUID(),
          s.owner,
          idem,
          null,
          current.total,
          'declined',
          Date.now(),
        );
        inventory.release(s.owner);
        audit(s.owner, 'payment-declined', hold.id);
        return { declined: true };
      }
      const id = randomUUID();
      run(
        'INSERT INTO orders(id,owner,user_id,email,name,address,subtotal,shipping,discount,tax,coupon,total,status,payment,idem) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        id,
        s.owner,
        s.user_id,
        mail,
        name,
        address,
        current.subtotal,
        current.shipping,
        current.discount,
        current.tax,
        current.coupon || null,
        current.total,
        'confirmed',
        'sandbox-paid',
        idem,
      );
      let preceding = 0;
      for (const item of current.items) {
        requireThat(
          run(
            'UPDATE products SET stock=stock-?,version=version+1 WHERE id=? AND active=1 AND stock>=? AND price=?',
            item.qty,
            item.id,
            item.qty,
            item.price,
          ).changes === 1,
          409,
          `${item.name} is no longer available in that quantity.`,
        );
        const gross = item.qty * item.price,
          amount = lineAmount(gross, preceding, current.subtotal, current.discount, current.tax);
        run(
          'INSERT INTO order_lines(order_id,product,name,seller,qty,price,discount,tax) VALUES(?,?,?,?,?,?,?,?)',
          id,
          item.id,
          item.name,
          item.seller,
          item.qty,
          item.price,
          amount.discount,
          amount.tax,
        );
        preceding += gross;
        inventory.shipment(id, item.seller);
      }
      inventory.consume(hold, id, s.owner);
      market.redeem(s.owner, id, current);
      run(
        'INSERT INTO payment_attempts VALUES(?,?,?,?,?,?,?)',
        randomUUID(),
        s.owner,
        idem,
        id,
        current.total,
        'paid',
        Date.now(),
      );
      run('DELETE FROM carts WHERE owner=?', s.owner);
      audit(s.owner, 'checkout', id);
      market.orderNotice(
        id,
        'order-confirmed',
        'Order confirmed',
        'Your sandbox payment was successful.',
      );
      return order(id, s.owner);
    });
    if (result.declined)
      throw new Problem(
        402,
        'The sandbox payment was declined. Your bag is saved. Choose a successful payment method and try again.',
      );
    return result;
  }
  function cancel(s, id) {
    return tx(() => {
      const current = order(id, s.owner);
      requireThat(
        current &&
          current.status === 'confirmed' &&
          current.items.every((item) => item.status === 'confirmed'),
        409,
        'This order can no longer be canceled.',
      );
      for (const item of current.items)
        inventory.restore(id, item.product, item.qty, 'cancellation', s.owner);
      run('UPDATE orders SET status=?,payment=? WHERE id=?', 'canceled', 'sandbox-refunded', id);
      run(
        'INSERT INTO refunds(id,order_id,amount,reason) VALUES(?,?,?,?)',
        randomUUID(),
        id,
        current.total,
        'cancellation',
      );
      run('UPDATE order_lines SET status=? WHERE order_id=?', 'canceled', id);
      for (const seller of new Set(current.items.map((item) => item.seller)))
        inventory.syncShipment(id, seller);
      audit(s.owner, 'cancel', id);
      market.orderNotice(
        id,
        'order-canceled',
        'Order canceled',
        'Your sandbox payment was refunded.',
      );
      return order(id, s.owner);
    });
  }
  function fulfillLine(s, id, productId, status) {
    const line = get('SELECT * FROM order_lines WHERE order_id=? AND product=?', id, productId);
    requireThat(
      line && (s.role === 'admin' || line.seller === s.seller || get("SELECT 1 FROM grants WHERE user_id=? AND permission='fulfillment'",s.user_id)),
      404,
      'Order line not found.',
    );
    const allowed =
      {
        confirmed: ['picked', 'packed'],
        picked: ['packed'],
        packed: ['shipped'],
        shipped: ['delivered'],
      }[line.status] || [];
    requireThat(allowed.includes(status), 409, 'Invalid fulfillment transition.');
    run('UPDATE order_lines SET status=? WHERE order_id=? AND product=?', status, id, productId);
    const state = inventory.syncOrder(id),
      shipment = inventory.syncShipment(id, line.seller);
    audit(s.user_id, 'fulfill', id);
    if (['shipped', 'delivered'].includes(status))
      market.orderNotice(
        id,
        'shipment-' + shipment.id + '-' + status,
        status === 'shipped' ? 'Shipment dispatched' : 'Shipment delivered',
        line.seller + ' updated your shipment.',
      );
    return { status: state, shipment };
  }
  function fulfillment(s, id, productId, status) {
    return tx(() => fulfillLine(s, id, productId, status));
  }
  function scan(s, data) {
    const id = str(data.eventId, 'scan event ID', 100),
      action = str(data.action, 'scan action'),
      barcode = str(data.barcode, 'barcode', 50);
    requireThat(['receive', 'pick', 'pack'].includes(action), 400, 'Invalid scan action.');
    const receiving = action === 'receive';
    requireThat(
      (receiving
        ? ['seller', 'admin', 'stock']
        : ['seller', 'admin', 'staff', 'fulfillment']
      ).includes(s.role),
      403,
      'Operation requires warehouse access.',
    );
    const qty = receiving ? integer(data.qty, 'quantity', 1, 99999) : null,
      location = receiving ? data.location || null : null,
      orderId = receiving ? null : str(data.order, 'order ID');
    const fingerprint = hash(JSON.stringify([action, barcode, qty, location, orderId]));
    return tx(() => {
      const prior = get('SELECT * FROM warehouse_scans WHERE actor=? AND id=?', s.user_id, id);
      if (prior) {
        requireThat(
          prior.fingerprint === fingerprint,
          409,
          'Scan ID was already used for another action.',
        );
        return JSON.parse(prior.result);
      }
      const p = get('SELECT * FROM products WHERE barcode=?', barcode);
      requireThat(p && (s.role === 'admin' || p.seller === s.seller), 404, 'Barcode not found.');
      const result = receiving
        ? inventory.adjust(s, p.id, qty, p.version, location, 'barcode-receive')
        : fulfillLine(s, orderId, p.id, action === 'pick' ? 'picked' : 'packed');
      run(
        'INSERT INTO warehouse_scans VALUES(?,?,?,?,?)',
        id,
        s.user_id,
        fingerprint,
        JSON.stringify(result),
        Date.now(),
      );
      return result;
    });
  }
  function submitReview(s, data, demo = false) {
    const id = str(data.product, 'product ID', 100),
      rating = integer(data.rating, 'rating', 1, 5),
      review = str(data.body, 'review', 1000, 5);
    requireThat(
      get(
        'SELECT 1 FROM order_lines l JOIN orders o ON o.id=l.order_id WHERE o.user_id=? AND l.product=? AND l.status=?',
        s.user_id,
        id,
        'delivered',
      ),
      403,
      'Only verified buyers can review delivered products.',
    );
    run(
      'INSERT INTO reviews(product,user_id,rating,body,is_demo) VALUES(?,?,?,?,?) ON CONFLICT(product,user_id) DO UPDATE SET rating=excluded.rating,body=excluded.body,published=1,is_demo=excluded.is_demo',
      id,
      s.user_id,
      rating,
      review,
      Number(demo),
    );
  }
  function stock(s, id, delta, version, location, reason = 'adjustment') {
    return tx(() => inventory.adjust(s, id, delta, version, location, reason));
  }
  return {
    db,
    get,
    all,
    run,
    tx,
    audit,
    session,
    newSession,
    catalog,
    product,
    cart,
    setCart,
    submitReview,
    order,
    checkout,
    cancel,
    fulfillment,
    scan,
    stock,
    inventory,
    market,
    reserveCart,
    auditIntegrity,
    sealFactor,
    openFactor,
  };
}
