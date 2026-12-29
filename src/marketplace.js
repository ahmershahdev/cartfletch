import { randomUUID } from 'node:crypto';
import { requireThat, str, integer } from './store.js';

export const TAX_PERCENT = 5; // Synthetic flat checkout tax for the local marketplace only.
export function lineAmount(gross, preceding, subtotal, discount, tax) {
  if (!subtotal) return { discount: 0, tax: 0, net: 0 };
  const prorate = (amount, part, total) => Number((BigInt(amount) * BigInt(part)) / BigInt(total));
  const left = prorate(discount, preceding, subtotal),
    right = prorate(discount, preceding + gross, subtotal);
  const discountedSubtotal = subtotal - discount;
  const leftTax = discountedSubtotal ? prorate(tax, preceding - left, discountedSubtotal) : 0;
  const rightTax = discountedSubtotal
    ? prorate(tax, preceding + gross - right, discountedSubtotal)
    : 0;
  return { discount: right - left, tax: rightTax - leftTax, net: gross - (right - left) };
}
export function marketplaceService({ get, all, run, tx, audit }) {
  function price(owner, subtotal, coupon = '') {
    const code = String(coupon).trim().toUpperCase();
    let discount = 0,
      couponError = null;
    if (code) {
      const p = get(
        'SELECT * FROM promotions WHERE code=? AND active=1 AND starts<=? AND ends>?',
        code,
        Date.now(),
        Date.now(),
      );
      if (!p || subtotal < p.minimum)
        couponError = 'This promotion is unavailable for the current bag.';
      else {
        const count = get('SELECT count(*) AS n FROM redemptions WHERE code=?', code).n,
          personal = get(
            'SELECT count(*) AS n FROM redemptions WHERE code=? AND owner=?',
            code,
            owner,
          ).n;
        if (count >= p.max_uses || personal >= p.per_owner)
          couponError = 'This promotion has reached its usage limit.';
        else discount = Math.floor((subtotal * p.percent) / 100);
      }
    }
    const shipping = subtotal === 0 || subtotal >= 10000 ? 0 : 700,
      tax = Math.floor(((subtotal - discount) * TAX_PERCENT) / 100),
      total = subtotal + shipping + tax - discount;
    return { shipping, discount, tax, total, coupon: code, couponError };
  }
  function redeem(owner, order, quote) {
    if (quote.coupon && quote.discount)
      run('INSERT INTO redemptions VALUES(?,?,?,?)', order, owner, quote.coupon, quote.discount);
  }
  function createPromotion(s, data) {
    const code = str(data.code, 'promotion code', 30).toUpperCase();
    requireThat(
      /^[A-Z0-9-]+$/.test(code),
      400,
      'Promotion code must be letters, numbers or hyphens.',
    );
    const percent = integer(data.percent, 'discount percent', 1, 75),
      minimum = integer(data.minimum, 'minimum subtotal', 0, 10000000),
      max = integer(data.maxUses, 'maximum uses', 1, 100000),
      per = integer(data.perOwner, 'uses per shopper', 1, max),
      days = integer(data.days, 'duration in days', 1, 365);
    return tx(() => {
      requireThat(
        run(
          'INSERT OR IGNORE INTO promotions VALUES(?,?,?,?,?,?,?,1)',
          code,
          percent,
          minimum,
          max,
          per,
          Date.now(),
          Date.now() + days * 86400000,
        ).changes === 1,
        409,
        'Promotion code is already used.',
      );
      if (data.listed === true) run('INSERT INTO listed_promotions VALUES(?)', code);
      audit(s.user_id, 'promotion-create', code);
      return { code };
    });
  }
  function changePromotion(s, data) {
    const code = str(data.code, 'promotion code', 30).toUpperCase();
    requireThat(typeof data.active === 'boolean', 400, 'Choose whether the promotion is active.');
    requireThat(
      run('UPDATE promotions SET active=? WHERE code=?', Number(data.active), code).changes === 1,
      404,
      'Promotion not found.',
    );
    audit(s.user_id, 'promotion-status', code);
    return { updated: true };
  }
  function prefs(owner) {
    return (
      get('SELECT personalized,campaigns,push FROM preferences WHERE owner=?', owner) || {
        personalized: 1,
        campaigns: 0,
        push: 0,
      }
    );
  }
  function setPrefs(owner, data) {
    for (const key of ['personalized', 'campaigns', 'push'])
      requireThat(typeof data[key] === 'boolean', 400, `Choose a value for ${key}.`);
    run(
      'INSERT INTO preferences VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET personalized=excluded.personalized,campaigns=excluded.campaigns,push=excluded.push',
      owner,
      Number(data.personalized),
      Number(data.campaigns),
      Number(data.push),
    );
    return prefs(owner);
  }
  function recommendations(owner) {
    const preference = prefs(owner);
    const categories = preference.personalized
      ? all(
          `SELECT category,sum(weight) AS score FROM (SELECT p.category,3 AS weight FROM wishlist w JOIN products p ON p.id=w.product WHERE w.owner=? UNION ALL SELECT p.category,2 AS weight FROM orders o JOIN order_lines l ON l.order_id=o.id JOIN products p ON p.id=l.product WHERE o.owner=? AND o.status<>'canceled') GROUP BY category ORDER BY score DESC,category LIMIT 3`,
          owner,
          owner,
        )
      : [];
    let products = [];
    for (const c of categories) {
      for (const item of all(
        'SELECT * FROM products WHERE active=1 AND stock>0 AND category=? AND id NOT IN(SELECT product FROM wishlist WHERE owner=?) ORDER BY stock DESC,id LIMIT 4',
        c.category,
        owner,
      )) {
        if (!products.some((p) => p.id === item.id)) products.push(item);
      }
    }
    if (products.length < 4) {
      for (const item of all(
        'SELECT * FROM products WHERE active=1 AND stock>0 ORDER BY rowid LIMIT 8',
      ))
        if (!products.some((p) => p.id === item.id)) products.push(item);
    }
    return { personalized: categories.length > 0, products: products.slice(0, 8) };
  }
  function notify(owner, kind, title, body, link) {
    run(
      'INSERT OR IGNORE INTO notifications(id,owner,kind,title,body,link,created) VALUES(?,?,?,?,?,?,?)',
      randomUUID(),
      owner,
      kind,
      title,
      body,
      link ?? null,
      Date.now(),
    );
  }
  function notices(owner) {
    return all(
      'SELECT id,kind,title,body,link,read,created FROM notifications WHERE owner=? ORDER BY created DESC,rowid DESC LIMIT 100',
      owner,
    );
  }
  function markRead(owner, id) {
    if (id === 'all') run('UPDATE notifications SET read=1 WHERE owner=?', owner);
    else
      requireThat(
        run(
          'UPDATE notifications SET read=1 WHERE id=? AND owner=?',
          str(id, 'notification ID'),
          owner,
        ).changes === 1,
        404,
        'Notification not found.',
      );
    return { updated: true };
  }
  function enqueue(kind, payload, available = Date.now()) {
    const id = randomUUID();
    run(
      'INSERT INTO jobs(id,kind,payload,available) VALUES(?,?,?,?)',
      id,
      kind,
      JSON.stringify(payload),
      available,
    );
    return id;
  }
  function campaign(s, data) {
    const title = str(data.title, 'campaign title', 90),
      body = str(data.body, 'campaign message', 500, 5),
      category = data.category ? str(data.category, 'category', 40) : null;
    if (category)
      requireThat(
        ['Technology', 'Living', 'Style', 'Everyday'].includes(category),
        400,
        'Invalid category.',
      );
    return tx(() => {
      const id = randomUUID();
      run(
        'INSERT INTO campaigns(id,title,body,category,created) VALUES(?,?,?,?,?)',
        id,
        title,
        body,
        category,
        Date.now(),
      );
      enqueue('campaign', { id });
      audit(s.user_id, 'campaign-queue', id);
      return { id, status: 'queued' };
    });
  }
  function jobTick() {
    const job = get(
      "SELECT * FROM jobs WHERE state='queued' AND available<=? ORDER BY available,rowid LIMIT 1",
      Date.now(),
    );
    if (!job) return false;
    try {
      return tx(() => {
        requireThat(
          run("UPDATE jobs SET state='running' WHERE id=? AND state='queued'", job.id).changes ===
            1,
          409,
          'Job claimed.',
        );
        const data = JSON.parse(job.payload);
        if (job.kind === 'campaign') {
          const c = get('SELECT * FROM campaigns WHERE id=?', data.id);
          requireThat(c, 404, 'Campaign not found.');
          const recipients = all(
            `SELECT p.owner FROM preferences p JOIN users u ON u.id=p.owner LEFT JOIN account_restrictions a ON a.user_id=u.id WHERE p.campaigns=1 AND u.email_verified IS NOT NULL AND coalesce(a.active,0)=0 AND (? IS NULL OR EXISTS(SELECT 1 FROM wishlist w JOIN products pr ON pr.id=w.product WHERE w.owner=p.owner AND pr.category=?) OR EXISTS(SELECT 1 FROM orders o JOIN order_lines l ON l.order_id=o.id JOIN products pr ON pr.id=l.product WHERE o.owner=p.owner AND pr.category=?))`,
            c.category,
            c.category,
            c.category,
          );
          for (const person of recipients)
            notify(
              person.owner,
              'campaign-' + c.id,
              c.title,
              c.body,
              c.category ? '/shop?category=' + encodeURIComponent(c.category) : '/shop',
            );
          run(
            "UPDATE campaigns SET status='sent',recipient_count=? WHERE id=?",
            recipients.length,
            c.id,
          );
        } else if (job.kind === 'notice') {
          notify(data.owner, data.kind, data.title, data.body, data.link);
        } else throw Error('Unsupported background job');
        run("UPDATE jobs SET state='done',error=NULL WHERE id=?", job.id);
        return true;
      });
    } catch (error) {
      run(
        "UPDATE jobs SET attempts=attempts+1,state=CASE WHEN attempts>=2 THEN 'failed' ELSE 'queued' END,available=?,error=? WHERE id=?",
        Date.now() + 30000,
        'Job processing failed',
        job.id,
      );
      return false;
    }
  }
  function orderNotice(orderId, kind, title, body) {
    const order = get('SELECT owner FROM orders WHERE id=?', orderId);
    if (order)
      enqueue('notice', { owner: order.owner, kind, title, body, link: '/orders/' + orderId });
  }
  function restrict(s, data) {
    const user = str(data.user, 'account ID'),
      active = data.active;
    requireThat(typeof active === 'boolean', 400, 'Choose an account status.');
    const target = get('SELECT id,role FROM users WHERE id=?', user);
    requireThat(
      target && target.role !== 'admin' && user !== s.user_id,
      404,
      'Account cannot be restricted.',
    );
    const reason = str(data.reason, 'reason', 400, 5);
    return tx(() => {
      run(
        'INSERT INTO account_restrictions VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET active=excluded.active,reason=excluded.reason,actor=excluded.actor,updated=excluded.updated',
        user,
        Number(active),
        reason,
        s.user_id,
        Date.now(),
      );
      run('DELETE FROM sessions WHERE user_id=?', user);
      run('DELETE FROM email_challenges WHERE user_id=?', user);
      audit(s.user_id, active ? 'account-ban' : 'account-unban', user);
      return { updated: true };
    });
  }
  function appeal(s, data) {
    requireThat(s?.user_id && s.restricted, 403, 'An active account restriction is required.');
    const message = str(data.message, 'appeal', 1000, 10);
    return tx(() => {
      const id = randomUUID();
      requireThat(
        run(
          'INSERT OR IGNORE INTO appeals(id,user_id,message,created) VALUES(?,?,?,?)',
          id,
          s.user_id,
          message,
          Date.now(),
        ).changes === 1,
        409,
        'An open appeal already exists.',
      );
      audit(s.user_id, 'appeal-create', id);
      return { id };
    });
  }
  function appealList(s) {
    requireThat(s?.user_id, 401, 'Sign in to continue.');
    return all(
      'SELECT id,message,status,resolution,created FROM appeals WHERE user_id=? ORDER BY created DESC',
      s.user_id,
    );
  }
  function resolveAppeal(s, data) {
    const id = str(data.id, 'appeal ID'),
      status = str(data.status, 'decision'),
      resolution = str(data.resolution, 'resolution', 1000, 5);
    requireThat(['approved', 'rejected'].includes(status), 400, 'Invalid appeal decision.');
    return tx(() => {
      const row = get('SELECT * FROM appeals WHERE id=? AND status=?', id, 'open');
      requireThat(row, 409, 'Appeal is unavailable.');
      run('UPDATE appeals SET status=?,resolution=? WHERE id=?', status, resolution, id);
      if (status === 'approved') {
        run(
          'UPDATE account_restrictions SET active=0,reason=?,actor=?,updated=? WHERE user_id=?',
          resolution,
          s.user_id,
          Date.now(),
          row.user_id,
        );
        run('DELETE FROM sessions WHERE user_id=?', row.user_id);
      }
      audit(s.user_id, 'appeal-' + status, id);
      return { updated: true };
    });
  }
  function payoutBalance(seller) {
    const sold = all(
      "SELECT l.*,o.subtotal,o.discount AS order_discount,o.tax AS order_tax FROM order_lines l JOIN orders o ON o.id=l.order_id WHERE l.seller=? AND l.status='delivered'",
      seller,
    );
    let net = 0;
    for (const l of sold) {
      net += l.qty * l.price - l.discount;
      const r = get(
        "SELECT qty FROM returns WHERE order_id=? AND product=? AND status='approved'",
        l.order_id,
        l.product,
      );
      if (r) {
        const previous = get(
          'SELECT coalesce(sum(price*qty),0) AS gross FROM order_lines WHERE order_id=? AND product<?',
          l.order_id,
          l.product,
        ).gross;
        net -= lineAmount(r.qty * l.price, previous, l.subtotal, l.order_discount, l.order_tax).net;
      }
    }
    const reserved = get(
      "SELECT coalesce(sum(amount),0) AS amount FROM payouts WHERE seller=? AND status IN ('requested','paid')",
      seller,
    ).amount;
    return { earned: net, reserved, available: Math.max(0, net - reserved) };
  }
  function requestPayout(s, data) {
    const amount = integer(data.amount, 'payout amount', 1, 100000000);
    return tx(() => {
      requireThat(
        amount <= payoutBalance(s.seller).available,
        409,
        'Payout exceeds the available sandbox balance.',
      );
      const id = randomUUID();
      run(
        'INSERT INTO payouts(id,seller,amount,created) VALUES(?,?,?,?)',
        id,
        s.seller,
        amount,
        Date.now(),
      );
      audit(s.user_id, 'payout-request', id);
      return { id };
    });
  }
  function processPayout(s, data) {
    const id = str(data.id, 'payout ID'),
      status = str(data.status, 'decision');
    requireThat(['paid', 'rejected'].includes(status), 400, 'Invalid payout decision.');
    return tx(() => {
      const p = get('SELECT * FROM payouts WHERE id=? AND status=?', id, 'requested');
      requireThat(p, 409, 'Payout is unavailable.');
      if (status === 'paid')
        requireThat(
          payoutBalance(p.seller).earned >= payoutBalance(p.seller).reserved,
          409,
          'Refunds changed the available balance. Reject this payout before requesting a new one.',
        );
      run(
        'UPDATE payouts SET status=?,actor=?,processed=? WHERE id=?',
        status,
        s.user_id,
        Date.now(),
        id,
      );
      audit(s.user_id, 'payout-' + status, id);
      return { updated: true };
    });
  }
  function dispute(s, data) {
    const orderId = str(data.order, 'order ID'),
      reason = str(data.reason, 'dispute', 1000, 10);
    return tx(() => {
      requireThat(
        get('SELECT id FROM orders WHERE id=? AND owner=?', orderId, s.owner),
        404,
        'Order not found.',
      );
      const id = randomUUID();
      requireThat(
        run(
          'INSERT OR IGNORE INTO disputes(id,order_id,owner,reason,created) VALUES(?,?,?,?,?)',
          id,
          orderId,
          s.owner,
          reason,
          Date.now(),
        ).changes === 1,
        409,
        'A dispute already exists for this order.',
      );
      audit(s.owner, 'dispute-create', id);
      return { id };
    });
  }
  function resolveDispute(s, data) {
    const id = str(data.id, 'dispute ID'),
      status = str(data.status, 'decision'),
      resolution = str(data.resolution, 'resolution', 1000, 5);
    requireThat(['upheld', 'rejected'].includes(status), 400, 'Invalid dispute decision.');
    return tx(() => {
      const d = get('SELECT * FROM disputes WHERE id=? AND status=?', id, 'open');
      requireThat(d, 409, 'Dispute is unavailable.');
      run('UPDATE disputes SET status=?,resolution=? WHERE id=?', status, resolution, id);
      notify(
        d.owner,
        'dispute-' + id,
        'Order dispute resolved',
        resolution,
        '/orders/' + d.order_id,
      );
      audit(s.user_id, 'dispute-' + status, id);
      return { updated: true };
    });
  }
  function adminData(s) {
    const admin = s.role === 'admin',
      support = ['admin', 'support'].includes(s.role),
      seller = s.role === 'seller';
    return {
      promotions: admin
        ? all(
            'SELECT p.*,EXISTS(SELECT 1 FROM listed_promotions l WHERE l.code=p.code) AS listed,(SELECT count(*) FROM redemptions r WHERE r.code=p.code) AS uses FROM promotions p ORDER BY code',
          )
        : [],
      campaigns: admin ? all('SELECT * FROM campaigns ORDER BY created DESC LIMIT 100') : [],
      users: admin
        ? all(
            'SELECT u.id,u.name,u.email,u.role,u.seller,coalesce(a.active,0) AS restricted,a.reason FROM users u LEFT JOIN account_restrictions a ON a.user_id=u.id ORDER BY u.created DESC LIMIT 200',
          )
        : [],
      appeals: admin
        ? all(
            'SELECT a.*,u.name,u.email FROM appeals a JOIN users u ON u.id=a.user_id ORDER BY a.created DESC LIMIT 100',
          )
        : [],
      payouts: admin
        ? all('SELECT * FROM payouts ORDER BY created DESC LIMIT 100')
        : seller
          ? all('SELECT * FROM payouts WHERE seller=? ORDER BY created DESC LIMIT 100', s.seller)
          : [],
      balance: seller ? payoutBalance(s.seller) : null,
      salesReport: admin
        ? get(
            'SELECT count(*) AS orders,coalesce(sum(subtotal),0) AS subtotal,coalesce(sum(discount),0) AS discounts,coalesce(sum(tax),0) AS tax,coalesce(sum(total),0) AS total,(SELECT coalesce(sum(amount),0) FROM refunds) AS refunded FROM orders',
          )
        : null,
      disputes: support
        ? all(
            'SELECT id,order_id,reason,status,resolution,created FROM disputes ORDER BY created DESC LIMIT 100',
          )
        : [],
      jobReport: admin ? all('SELECT state,count(*) AS count FROM jobs GROUP BY state') : [],
    };
  }
  function mergeOwner(oldOwner, newOwner) {
    if (oldOwner === newOwner) return;
    run('UPDATE redemptions SET owner=? WHERE owner=?', newOwner, oldOwner);
    for (const p of all('SELECT id,idem FROM payment_attempts WHERE owner=?', oldOwner)) {
      if (get('SELECT id FROM payment_attempts WHERE owner=? AND idem=?', newOwner, p.idem))
        run('UPDATE payment_attempts SET idem=? WHERE id=?', randomUUID(), p.id);
      run('UPDATE payment_attempts SET owner=? WHERE id=?', newOwner, p.id);
    }
    run(
      "UPDATE jobs SET payload=json_set(payload,'$.owner',?) WHERE kind='notice' AND state='queued' AND json_extract(payload,'$.owner')=?",
      newOwner,
      oldOwner,
    );
    run(
      'INSERT OR IGNORE INTO preferences SELECT ?,personalized,campaigns,push FROM preferences WHERE owner=?',
      newOwner,
      oldOwner,
    );
    run('DELETE FROM preferences WHERE owner=?', oldOwner);
    run('UPDATE OR IGNORE notifications SET owner=? WHERE owner=?', newOwner, oldOwner);
    run('DELETE FROM notifications WHERE owner=?', oldOwner);
    run('UPDATE disputes SET owner=? WHERE owner=?', newOwner, oldOwner);
    run(
      "UPDATE reservations SET state='released' WHERE owner IN (?,?) AND state='held'",
      newOwner,
      oldOwner,
    );
  }
  return {
    price,
    redeem,
    createPromotion,
    changePromotion,
    prefs,
    setPrefs,
    recommendations,
    notify,
    notices,
    markRead,
    enqueue,
    jobTick,
    orderNotice,
    campaign,
    restrict,
    appeal,
    appealList,
    resolveAppeal,
    payoutBalance,
    requestPayout,
    processPayout,
    dispute,
    resolveDispute,
    adminData,
    mergeOwner,
  };
}
