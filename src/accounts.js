import { randomUUID } from 'node:crypto';
import { hash, email, passwordHash, verifyPassword, requireThat, str } from './store.js';
import { isDisposable } from 'disposable-email-domain';

export function accountService(store, challenges, limit, checkFactor) {
  const { get, all, run, tx, audit } = store;
  const addressBook = (id) =>
    all('SELECT * FROM addresses WHERE user_id=? ORDER BY preferred DESC,rowid', id);
  function profile(s) {
    const id = s.user_id;
    const saved = all(
      `SELECT p.code,p.percent,p.minimum,p.ends,p.per_owner,
      (SELECT count(*) FROM redemptions r WHERE r.code=p.code AND owner=?) AS uses
      FROM wallet w JOIN promotions p USING(code) WHERE w.user_id=?`,
      s.owner,
      id,
    );
    const subtotal = store.cart(s.owner).subtotal;
    return {
      ...get('SELECT username,phone FROM profiles WHERE user_id=?', id),
      avatar: get(
        'SELECT status FROM media_uploads WHERE id=(SELECT avatar FROM profiles WHERE user_id=?)',
        id,
      )?.status,
      contacts: all('SELECT email FROM contacts WHERE user_id=? ORDER BY email', id),
      addresses: addressBook(id),
      wallet: saved.map((p) => ({
        ...p,
        reason: store.market.price(s.owner, subtotal, p.code).couponError,
      })),
      permissions: all('SELECT permission FROM grants WHERE user_id=?', id).map((r) => r.permission),
      vendor: s.seller ? get('SELECT status FROM vendors WHERE seller=?', s.seller)?.status : null,
    };
  }
  async function authenticate(s, data) {
    limit('verify-profile:' + s.user_id, 8, 600000);
    const credential = get('SELECT password FROM users WHERE id=?', s.user_id).password;
    requireThat(
      typeof data.password === 'string' && (await verifyPassword(data.password, credential)),
      403,
      'Check your current password.',
    );
    const factor = get('SELECT * FROM mfa WHERE user_id=? AND enabled=1', s.user_id);
    if (factor)
      requireThat(checkFactor(s.user_id, factor, data.factor), 403, 'Enter your authenticator code.');
    return credential;
  }
  function available(mail) {
    requireThat(
      !get('SELECT 1 FROM users WHERE email=?', mail) &&
        !get('SELECT 1 FROM contacts WHERE email=?', mail),
      409,
      'Email unavailable.',
    );
  }
  async function change(s, action, data) {
    const id = s.user_id;
    if (action === 'contact-start') {
      await authenticate(s, data);
      const mail = email(data.email);
      requireThat(!isDisposable(mail.split('@')[1]), 400, 'Use a permanent email address.');
      limit('contact:' + id, 5, 600000);
      limit('email-send:'+hash(mail), 5, 600000);
      available(mail);
      return challenges.create(s, { purpose: 'contact', email: mail, user_id: id });
    }
    if (action === 'contact-confirm') {
      limit('verify-contact:'+id,12,60000);
      return challenges.consume(s, data.challengeId, data.code, (c) => {
        requireThat(c.purpose === 'contact' && c.user_id === id, 403, 'Invalid confirmation.');
        available(c.email);
        run('INSERT INTO contacts VALUES(?,?,?)', c.email, id, Date.now());
        audit(id, 'contact-confirm', id);
        return { updated: true };
      });
    }
    const secure = ['promote', 'remove-contact', 'password'].includes(action);
    const credential = secure ? await authenticate(s, data) : null;
    const next = action === 'password' ? await passwordHash(data.newPassword) : null;
    return tx(() => {
      if (secure)
        requireThat(
          get(
            'SELECT 1 FROM users u JOIN sessions s ON u.id=s.user_id WHERE s.id=? AND u.id=? AND u.password=? AND u.email=?',
            s.id,
            id,
            credential,
            s.email,
          ),
          409,
          'Sign in again.',
        );
      if (action === 'profile') {
        const username = str(data.username, 'username', 30, 3).toLowerCase();
        requireThat(
          /^[a-z0-9][a-z0-9_.-]+$/.test(username),
          400,
          'Use letters, numbers, dots, underscores or hyphens.',
        );
        requireThat(
          !get('SELECT 1 FROM profiles WHERE username=? AND user_id<>?', username, id),
          409,
          'Username unavailable.',
        );
        const phone = String(data.phone || '').replace(/[ ()-]/g, '');
        requireThat(
          !phone || /^\+?\d{7,15}$/.test(phone),
          400,
          'Enter a phone number with 7 to 15 digits.',
        );
        run('UPDATE users SET name=? WHERE id=?', str(data.name, 'display name', 70), id);
        run(
          'INSERT INTO profiles(user_id,username,phone) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET username=excluded.username,phone=excluded.phone',
          id,
          username,
          phone,
        );
      } else if (action === 'password' || action === 'promote' || action === 'remove-contact') {
        if (action === 'password') run('UPDATE users SET password=? WHERE id=?', next, id);
        else {
          const mail = email(data.email);
          requireThat(
            run('DELETE FROM contacts WHERE user_id=? AND email=?', id, mail).changes,
            404,
            'Verified contact not found.',
          );
          if (action === 'promote') {
            available(mail);
            run('UPDATE users SET email=?,email_verified=? WHERE id=?', mail, Date.now(), id);
            run('INSERT INTO contacts VALUES(?,?,?)', s.email, id, Date.now());
          }
        }
        run('DELETE FROM email_challenges WHERE user_id=? OR email=?', id, s.email);
        run('DELETE FROM sessions WHERE user_id=? AND id<>?', id, s.id);
      } else if (action === 'address') {
        const label = str(data.label, 'address label', 48),
          address = str(data.address, 'address', 500, 8);
        const lat = data.lat,
          lng = data.lng;
        requireThat(
          (lat == null && lng == null) ||
            (Number.isFinite(lat) &&
              Number.isFinite(lng) &&
              Math.abs(lat) <= 90 &&
              Math.abs(lng) <= 180),
          400,
          'Invalid map location.',
        );
        if (data.id)
          requireThat(
            run(
              'UPDATE addresses SET label=?,address=?,lat=?,lng=? WHERE id=? AND user_id=?',
              label,
              address,
              lat ?? null,
              lng ?? null,
              str(data.id, 'address id'),
              id,
            ).changes,
            404,
            'Address not found.',
          );
        else {
          const count = get('SELECT count(*) AS n FROM addresses WHERE user_id=?', id).n;
          requireThat(count < 20, 409, 'Remove an address before adding another.');
          run(
            'INSERT INTO addresses VALUES(?,?,?,?,?,?,?)',
            randomUUID(),
            id,
            label,
            address,
            lat ?? null,
            lng ?? null,
            Number(!count),
          );
        }
      } else if (action === 'address-default' || action === 'address-delete') {
        const key = str(data.id, 'address id');
        if (action === 'address-default') run('UPDATE addresses SET preferred=0 WHERE user_id=?', id);
        const sql =
          action === 'address-default' ? 'UPDATE addresses SET preferred=1' : 'DELETE FROM addresses';
        requireThat(run(sql + ' WHERE user_id=? AND id=?', id, key).changes, 404, 'Address not found.');
        const first = addressBook(id)[0];
        if (first && !first.preferred) run('UPDATE addresses SET preferred=1 WHERE id=?', first.id);
      } else if (action === 'wallet') {
        const code = str(data.code, 'promotion code', 30).toUpperCase();
        if (data.remove) run('DELETE FROM wallet WHERE user_id=? AND code=?', id, code);
        else {
          limit('wallet:' + id, 20, 60000);
          requireThat(
            get(
              'SELECT 1 FROM promotions WHERE code=? AND active=1 AND starts<=? AND ends>?',
              code,
              Date.now(),
              Date.now(),
            ),
            404,
            'Code unavailable.',
          );
          run('INSERT OR IGNORE INTO wallet VALUES(?,?)', id, code);
        }
      } else requireThat(false, 404, 'Unknown profile action.');
      audit(id, 'account-' + action, id);
      return { updated: true };
    });
  }
  return { profile, change };
}
