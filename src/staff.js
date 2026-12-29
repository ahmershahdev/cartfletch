import { randomUUID } from 'node:crypto';
import { requireThat, str, email } from './store.js';
import { salesReport } from './analytics.js';

const powers = ['vendors', 'support', 'catalog', 'fulfillment'];
export function staffService(store) {
  const { all, get, run, tx, audit } = store;
  function can(s, power) {
    return (
      s.role === 'admin' ||
      !!get('SELECT 1 FROM grants WHERE user_id=? AND permission=?', s.user_id, power)
    );
  }
  function access(s, section) {
    if (!s?.user_id) return 401;
    if (s.restricted || !s.email_verified) return 403;
    if (s.role === 'admin') return 200;
    if (section === 'trash') return can(s, 'catalog') ? 200 : 403;
    if (!section || section === 'overview' || section === 'security')
      return powers.some((key) => can(s, key)) ? 200 : 403;
    return powers.includes(section) && can(s, section) ? 200 : 403;
  }
  function scope(s, section) {
    requireThat(
      !section ||
        ['overview', 'team', 'operations', 'security', 'trash', ...powers].includes(section),
      400,
      'Unknown section.',
    );
    requireThat(access(s, section) === 200, 403, 'Staff access required.');
    return {
      permissions: powers.filter((key) => can(s, key)),
      owner: s.role === 'admin',
      expires: s.expires,
    };
  }
  function dashboard(s, section, days = '30') {
    const result = scope(s, section);
    const { permissions, owner } = result;
    const show = (key) => !section || section === key;
    if (owner && show('overview'))
      result.metrics = get(`SELECT
        (SELECT count(*) FROM orders) AS orders,
        (SELECT count(*) FROM products WHERE active=1) AS listings,
        (SELECT count(*) FROM vendors WHERE status='pending') AS pending,
        (SELECT count(*) FROM reviews WHERE published=1) AS reviews`);
    if (owner && section === 'overview') result.report = salesReport(store, days);
    if (owner && show('team'))
      result.team = all(
        'SELECT email,permission FROM grants JOIN users ON users.id=grants.user_id ORDER BY email',
      );
    if (show('vendors') && permissions.includes('vendors'))
      result.vendors = all(
        'SELECT seller,status,(SELECT count(*) FROM products p WHERE p.seller=v.seller) AS total FROM vendors v ORDER BY status DESC,seller',
      );
    if (show('catalog') && permissions.includes('catalog'))
      result.products = all(
        `SELECT p.id,p.name,p.active,p.version,p.seller,p.image,p.short_code,
          EXISTS(SELECT 1 FROM listing_locks WHERE product=p.id AND expires>?) AS locked
          FROM products p WHERE NOT EXISTS(SELECT 1 FROM listing_trash WHERE product=p.id) ORDER BY seller,name`,
        Date.now(),
      );
    if (section === 'trash')
      result.products = all(
        `SELECT p.id,p.name,p.version,p.seller,p.image,p.short_code,t.removed_at,
          EXISTS(SELECT 1 FROM listing_locks WHERE product=p.id AND expires>?) AS locked
          FROM listing_trash t JOIN products p ON p.id=t.product ORDER BY t.removed_at DESC`,
        Date.now(),
      );
    if (show('support') && permissions.includes('support')) {
      result.tickets = all(
        'SELECT id,subject,message,status FROM tickets ORDER BY rowid DESC LIMIT 100',
      );
      result.returns = all("SELECT id,reason,qty FROM returns WHERE status='requested'");
      result.disputes = all('SELECT id,reason,status FROM disputes ORDER BY rowid DESC LIMIT 100');
    }
    if (show('fulfillment') && permissions.includes('fulfillment'))
      result.lines = all(
        "SELECT l.order_id,l.product,l.qty,l.status,l.seller,l.name FROM order_lines l WHERE l.status IN ('confirmed','picked','packed','shipped') ORDER BY l.rowid DESC LIMIT 200",
      );
    return result;
  }
  function review(s, data) {
    const seller = str(data.seller, 'seller', 60);
    requireThat(can(s, 'vendors'), 403, 'Vendor access required.');
    const status = data.status;
    requireThat(['approved', 'suspended'].includes(status), 400, 'Choose a vendor status.');
    requireThat(
      run(
        'UPDATE vendors SET status=? WHERE seller=? AND status=?',
        status,
        seller,
        str(data.previous, 'previous status'),
      ).changes,
      409,
      'Refresh the vendor list.',
    );
    requireThat(
      !get(
        `SELECT 1 FROM products p JOIN listing_locks l ON p.id=l.product
      WHERE p.seller=? AND l.expires>?`,
        seller,
        Date.now(),
      ),
      409,
      'A listing is being reviewed. Try again shortly.',
    );
    if (status === 'suspended') {
      run(
        'INSERT OR IGNORE INTO publication_queue SELECT id FROM products WHERE seller=? AND active=1',
        seller,
      );
      run('UPDATE products SET active=0,version=version+1 WHERE seller=? AND active=1', seller);
    } else {
      run(
        'UPDATE products SET active=1,version=version+1 WHERE seller=? AND id IN (SELECT product FROM publication_queue)',
        seller,
      );
      run(
        'DELETE FROM publication_queue WHERE product IN (SELECT id FROM products WHERE seller=?)',
        seller,
      );
    }
    audit(s.user_id, 'vendor-' + status, seller);
  }
  // SQLite serializes the short write transaction. A lease covers the time spent
  // reading the confirmation dialog without holding a database transaction open.
  function changeListing(s, data) {
    requireThat(can(s, 'catalog'), 403, 'Catalog access required.');
    const id = str(data.id, 'product', 100);
    const release = () =>
      run(
        'DELETE FROM listing_locks WHERE product=? AND session=? AND token=?',
        id,
        s.id,
        data.token,
      );
    if (data.action === 'unlock') {
      requireThat(typeof data.token === 'string', 400, 'Missing lock token.');
      release();
      return { released: true };
    }
    requireThat(Number.isSafeInteger(data.version), 400, 'Invalid listing version.');
    const product = get(
      `SELECT p.version,p.seller,t.product AS trashed
      FROM products p LEFT JOIN listing_trash t ON t.product=p.id WHERE p.id=?`,
      id,
    );
    const conflict = 'This listing changed. Refresh before trying again.';
    requireThat(product && product.version === data.version, 409, conflict);
    const now = Date.now();
    const lock = get(
      'SELECT session,token FROM listing_locks WHERE product=? AND expires>?',
      id,
      now,
    );
    if (data.action === 'lock') {
      requireThat(!lock, 409, 'Someone is reviewing this listing. Try again shortly.');
      const token = randomUUID();
      const expires = Math.min(now + 90000, s.expires);
      run(
        `INSERT INTO listing_locks VALUES(?,?,?,?)
        ON CONFLICT(product) DO UPDATE SET session=excluded.session,token=excluded.token,expires=excluded.expires`,
        id,
        s.id,
        token,
        expires,
      );
      return { leaseId: token, expires };
    }
    // Existing clients can still change visibility with a version if no lease exists.
    if (lock || data.token !== undefined || data.action !== 'catalog') {
      requireThat(
        lock && lock.session === s.id && lock.token === data.token,
        409,
        'The listing lock expired or belongs to another reviewer. Refresh and try again.',
      );
      release();
    }
    requireThat(Boolean(product.trashed) === (data.action === 'restore'), 409, conflict);
    if (data.action === 'catalog') {
      requireThat(typeof data.active === 'boolean', 400, 'Invalid visibility change.');
      requireThat(
        !data.active ||
          !get("SELECT 1 FROM vendors WHERE seller=? AND status!='approved'", product.seller),
        409,
        'Approve the shop before publishing this listing.',
      );
    }
    requireThat(
      run(
        'UPDATE products SET active=?,version=version+1 WHERE id=? AND version=?',
        Number(data.action === 'catalog' && data.active),
        id,
        data.version,
      ).changes,
      409,
      conflict,
    );
    run('DELETE FROM publication_queue WHERE product=?', id);
    if (data.action === 'trash') run('INSERT INTO listing_trash VALUES(?,?,?)', id, now, s.user_id);
    if (data.action === 'restore') run('DELETE FROM listing_trash WHERE product=?', id);
    audit(s.user_id, 'listing-' + (data.action === 'catalog' ? 'visibility' : data.action), id);
    return { updated: true };
  }

  function update(s, data) {
    return tx(() => {
      if (data.action === 'vendor') review(s, data);
      else if (data.action === 'grant') {
        requireThat(s.role === 'admin', 403, 'Administrator required.');
        requireThat(
          data.revoke === undefined || data.revoke === true || data.revoke === 'yes',
          400,
          'Invalid permission change.',
        );
        const user = get(
          "SELECT id FROM users WHERE email=? AND email_verified IS NOT NULL AND role!='admin'",
          email(data.email),
        );
        requireThat(
          user && powers.includes(data.permission),
          400,
          'Choose a verified non-admin account and permission.',
        );
        const grant = run(
          data.revoke
            ? 'DELETE FROM grants WHERE user_id=? AND permission=?'
            : 'INSERT OR IGNORE INTO grants VALUES(?,?)',
          user.id,
          data.permission,
        );
        requireThat(grant.changes, 409, 'Access already changed. Refresh the team list.');
        if (data.revoke && data.permission === 'catalog')
          run(
            'DELETE FROM listing_locks WHERE session IN (SELECT id FROM sessions WHERE user_id=?)',
            user.id,
          );
        if (!data.revoke) run('DELETE FROM sessions WHERE user_id=?', user.id);
        audit(s.user_id, (data.revoke ? 'revoke-' : 'grant-') + data.permission, user.id);
      } else if (['lock', 'unlock', 'catalog', 'trash', 'restore'].includes(data.action)) {
        return changeListing(s, data);
      } else requireThat(false, 400, 'Unknown staff action.');
      return { updated: true };
    });
  }
  return { access, can, scope, dashboard, update };
}
