import { randomUUID, createHash } from 'node:crypto';
import { requireThat, str, integer } from './store.js';

const HOLD_MS = 10 * 60 * 1000;
export function inventoryService({ get, all, run, tx, audit }) {
  function defaultLocation(seller) {
    run(
      'INSERT OR IGNORE INTO stock_locations(id,seller,code,name) VALUES(?,?,?,?)',
      randomUUID(),
      seller,
      'MAIN',
      'Main stockroom',
    );
    return get('SELECT * FROM stock_locations WHERE seller=? AND code=?', seller, 'MAIN');
  }
  function initialize(product) {
    const location = defaultLocation(product.seller);
    run(
      'INSERT OR IGNORE INTO stock_levels(product,location,quantity) VALUES(?,?,?)',
      product.id,
      location.id,
      product.stock,
    );
    if (product.stock) move(product.id, location.id, product.stock, 'opening', null, product.id);
  }
  function move(product, location, delta, reason, actor, reference) {
    run(
      'INSERT INTO stock_moves(id,product,delta,reason,actor,location,reference) VALUES(?,?,?,?,?,?,?)',
      randomUUID(),
      product,
      delta,
      reason,
      actor ?? null,
      location,
      reference ?? null,
    );
  }
  function scope(s, id) {
    const p = get('SELECT * FROM products WHERE id=?', id);
    requireThat(p && (s.role === 'admin' || p.seller === s.seller), 404, 'Product not found.');
    return p;
  }
  function locationFor(seller, id) {
    if (!id) return defaultLocation(seller);
    const l = get('SELECT * FROM stock_locations WHERE id=? AND seller=?', id, seller);
    requireThat(l, 404, 'Stock location not found.');
    return l;
  }
  function reserved(product, location, now = Date.now()) {
    return get(
      "SELECT coalesce(sum(l.qty),0) AS qty FROM reservation_lines l JOIN reservations r ON r.id=l.reservation WHERE l.product=? AND l.location=? AND r.state='held' AND r.expires>?",
      product,
      location,
      now,
    ).qty;
  }
  function createLocation(s, data) {
    const seller = s.role === 'admin' ? str(data.seller, 'seller', 60) : s.seller;
    const name = str(data.name, 'location name', 60, 2),
      code = str(data.code, 'location code', 20).toUpperCase();
    requireThat(
      /^[A-Z0-9-]+$/.test(code),
      400,
      'Use letters, numbers and hyphens for the location code.',
    );
    return tx(() => {
      const id = randomUUID();
      requireThat(
        run('INSERT OR IGNORE INTO stock_locations VALUES(?,?,?,?)', id, seller, code, name)
          .changes === 1,
        409,
        'Location code is already used.',
      );
      audit(s.user_id, 'location-create', id);
      return get('SELECT * FROM stock_locations WHERE id=?', id);
    });
  }
  function adjust(s, id, delta, version, locationId, reason = 'adjustment') {
    const item = scope(s, id),
      location = locationFor(item.seller, locationId);
    run('INSERT OR IGNORE INTO stock_levels VALUES(?,?,0)', id, location.id);
    const level = get(
      'SELECT quantity FROM stock_levels WHERE product=? AND location=?',
      id,
      location.id,
    ).quantity;
    requireThat(
      level + delta >= reserved(id, location.id),
      409,
      'Stock is reserved or the location has insufficient units.',
    );
    requireThat(
      run(
        'UPDATE products SET stock=stock+?,version=version+1 WHERE id=? AND version=? AND stock+?>=0',
        delta,
        id,
        version,
        delta,
      ).changes === 1,
      409,
      'Stock has changed. Refresh and try again.',
    );
    run(
      'UPDATE stock_levels SET quantity=quantity+? WHERE product=? AND location=?',
      delta,
      id,
      location.id,
    );
    if (delta) move(id, location.id, delta, reason, s.user_id, id);
    audit(s.user_id, 'stock', id);
    return get('SELECT * FROM products WHERE id=?', id);
  }
  function transfer(s, data) {
    const id = str(data.product, 'product ID'),
      qty = integer(data.qty, 'quantity', 1, 99999),
      version = integer(data.version, 'version', 0, Number.MAX_SAFE_INTEGER);
    return tx(() => {
      const p = scope(s, id),
        from = locationFor(p.seller, str(data.from, 'source location')),
        to = locationFor(p.seller, str(data.to, 'destination location'));
      requireThat(from.id !== to.id, 400, 'Choose two different locations.');
      const level =
        get('SELECT quantity FROM stock_levels WHERE product=? AND location=?', id, from.id)
          ?.quantity || 0;
      requireThat(
        level - qty >= reserved(id, from.id),
        409,
        'Source stock is unavailable or reserved.',
      );
      requireThat(
        run('UPDATE products SET version=version+1 WHERE id=? AND version=?', id, version)
          .changes === 1,
        409,
        'Stock has changed. Refresh and try again.',
      );
      run(
        'UPDATE stock_levels SET quantity=quantity-? WHERE product=? AND location=?',
        qty,
        id,
        from.id,
      );
      run(
        'INSERT INTO stock_levels VALUES(?,?,?) ON CONFLICT(product,location) DO UPDATE SET quantity=quantity+excluded.quantity',
        id,
        to.id,
        qty,
      );
      const ref = randomUUID();
      move(id, from.id, -qty, 'transfer', s.user_id, ref);
      move(id, to.id, qty, 'transfer', s.user_id, ref);
      audit(s.user_id, 'stock-transfer', ref);
      return get('SELECT * FROM products WHERE id=?', id);
    });
  }
  function expire(now = Date.now()) {
    return run("UPDATE reservations SET state='expired' WHERE state='held' AND expires<=?", now)
      .changes;
  }
  function release(owner) {
    run("UPDATE reservations SET state='released' WHERE owner=? AND state='held'", owner);
  }
  function hold(owner, quote) {
    const now = Date.now();
    expire(now);
    requireThat(quote.items.length, 409, 'Your bag is empty.');
    const existing = get(
      "SELECT * FROM reservations WHERE owner=? AND state='held' AND revision=? AND expires>?",
      owner,
      quote.revision,
      now,
    );
    if (existing) return existing;
    release(owner);
    const id = randomUUID();
    run(
      'INSERT INTO reservations VALUES(?,?,?,?,?,?)',
      id,
      owner,
      quote.revision,
      now + HOLD_MS,
      'held',
      now,
    );
    for (const item of quote.items) {
      requireThat(item.active, 409, `${item.name} is no longer available.`);
      let remaining = item.qty;
      for (const level of all(
        'SELECT * FROM stock_levels WHERE product=? ORDER BY location',
        item.id,
      )) {
        const available = Math.max(0, level.quantity - reserved(item.id, level.location, now));
        const allocation = Math.min(remaining, available);
        if (allocation) {
          run(
            'INSERT INTO reservation_lines VALUES(?,?,?,?)',
            id,
            item.id,
            level.location,
            allocation,
          );
          remaining -= allocation;
        }
        if (!remaining) break;
      }
      requireThat(remaining === 0, 409, `${item.name} is no longer available in that quantity.`);
    }
    return get('SELECT * FROM reservations WHERE id=?', id);
  }
  function resolveHold(owner, quote, id) {
    if (!id) return hold(owner, quote);
    const h = get(
      "SELECT * FROM reservations WHERE id=? AND owner=? AND revision=? AND state='held' AND expires>?",
      id,
      owner,
      quote.revision,
      Date.now(),
    );
    requireThat(
      h,
      409,
      'Your stock reservation expired or the bag changed. Review the updated bag.',
    );
    return h;
  }
  function consume(hold, orderId, owner) {
    requireThat(
      run(
        "UPDATE reservations SET state='consumed' WHERE id=? AND state='held' AND expires>?",
        hold.id,
        Date.now(),
      ).changes === 1,
      409,
      'Stock reservation has expired.',
    );
    for (const l of all('SELECT * FROM reservation_lines WHERE reservation=?', hold.id)) {
      requireThat(
        run(
          'UPDATE stock_levels SET quantity=quantity-? WHERE product=? AND location=? AND quantity>=?',
          l.qty,
          l.product,
          l.location,
          l.qty,
        ).changes === 1,
        409,
        'Stock reservation could not be fulfilled.',
      );
      run('INSERT INTO order_allocations VALUES(?,?,?,?)', orderId, l.product, l.location, l.qty);
      move(l.product, l.location, -l.qty, 'checkout', owner, orderId);
    }
  }
  function restore(orderId, product, qty, reason, actor) {
    const p = get('SELECT * FROM products WHERE id=?', product);
    requireThat(p, 404, 'Product missing.');
    let remaining = qty;
    const allocations = all(
      'SELECT * FROM order_allocations WHERE order_id=? AND product=? ORDER BY location',
      orderId,
      product,
    );
    for (const l of allocations) {
      const restored = Math.min(l.qty, remaining);
      if (restored) {
        run(
          'UPDATE stock_levels SET quantity=quantity+? WHERE product=? AND location=?',
          restored,
          product,
          l.location,
        );
        move(product, l.location, restored, reason, actor, orderId);
        remaining -= restored;
      }
      if (!remaining) break;
    }
    if (remaining) {
      const loc = defaultLocation(p.seller);
      run(
        'INSERT INTO stock_levels VALUES(?,?,?) ON CONFLICT(product,location) DO UPDATE SET quantity=quantity+excluded.quantity',
        product,
        loc.id,
        remaining,
      );
      move(product, loc.id, remaining, reason, actor, orderId);
    }
    run('UPDATE products SET stock=stock+?,version=version+1 WHERE id=?', qty, product);
  }
  function shipment(orderId, seller) {
    const old = get('SELECT * FROM shipments WHERE order_id=? AND seller=?', orderId, seller);
    if (old) return old;
    const id = randomUUID(),
      tracking = 'CF-' + createHash('sha256').update(id).digest('hex').slice(0, 12).toUpperCase();
    run(
      'INSERT INTO shipments VALUES(?,?,?,?,?,?)',
      id,
      orderId,
      seller,
      tracking,
      'pending',
      Date.now(),
    );
    event(id, 'pending');
    return get('SELECT * FROM shipments WHERE id=?', id);
  }
  function event(shipmentId, status) {
    run(
      'INSERT INTO shipment_events VALUES(?,?,?,?)',
      randomUUID(),
      shipmentId,
      status,
      Date.now(),
    );
  }
  function setShipment(ship, status) {
    if (ship.status !== status) {
      run('UPDATE shipments SET status=?,updated=? WHERE id=?', status, Date.now(), ship.id);
      event(ship.id, status);
    }
    return get('SELECT * FROM shipments WHERE id=?', ship.id);
  }
  function syncShipment(orderId, seller) {
    const ship = shipment(orderId, seller),
      lines = all('SELECT status FROM order_lines WHERE order_id=? AND seller=?', orderId, seller);
    let status = 'pending';
    if (lines.every((l) => l.status === 'canceled')) status = 'canceled';
    else if (lines.every((l) => l.status === 'delivered')) status = 'delivered';
    else if (lines.every((l) => ['shipped', 'delivered'].includes(l.status)))
      status = ['in-transit', 'out-for-delivery'].includes(ship.status)
        ? ship.status
        : 'in-transit';
    else if (lines.every((l) => ['packed', 'shipped', 'delivered'].includes(l.status)))
      status = 'packed';
    else if (lines.some((l) => l.status !== 'confirmed')) status = 'picking';
    return setShipment(ship, status);
  }
  function syncOrder(id) {
    const lines = all('SELECT status FROM order_lines WHERE order_id=?', id);
    const state = lines.every((l) => l.status === 'canceled')
      ? 'canceled'
      : lines.every((l) => l.status === 'delivered')
        ? 'delivered'
        : lines.every((l) => ['shipped', 'delivered'].includes(l.status))
          ? 'shipped'
          : lines.every((l) => l.status === 'confirmed')
            ? 'confirmed'
            : 'processing';
    run('UPDATE orders SET status=? WHERE id=?', state, id);
    return state;
  }
  function advance(s, id) {
    return tx(() => {
      const sh = get('SELECT * FROM shipments WHERE id=?', id);
      requireThat(sh && (s.role === 'admin' || sh.seller === s.seller), 404, 'Shipment not found.');
      const next = { 'in-transit': 'out-for-delivery', 'out-for-delivery': 'delivered' }[sh.status];
      requireThat(next, 409, 'Shipment must be dispatched before tracking can advance.');
      if (next === 'delivered') {
        run(
          "UPDATE order_lines SET status='delivered' WHERE order_id=? AND seller=? AND status='shipped'",
          sh.order_id,
          sh.seller,
        );
        syncOrder(sh.order_id);
      }
      const result = setShipment(sh, next);
      audit(s.user_id, 'tracking-' + next, id);
      return result;
    });
  }
  function shipments(orderId) {
    return all('SELECT * FROM shipments WHERE order_id=? ORDER BY seller', orderId).map((sh) => ({
      ...sh,
      events: all(
        'SELECT status,created FROM shipment_events WHERE shipment=? ORDER BY created,rowid',
        sh.id,
      ),
    }));
  }
  function details(s) {
    const seller = s.role === 'admin' ? '' : s.seller;
    return {
      locations: all(
        "SELECT l.*,coalesce(sum(z.quantity),0) AS units FROM stock_locations l LEFT JOIN stock_levels z ON z.location=l.id WHERE (?='' OR l.seller=?) GROUP BY l.id ORDER BY l.seller,l.code",
        seller,
        seller,
      ),
      levels: all(
        "SELECT z.*,l.name,l.code,p.name AS product_name,p.barcode,p.version FROM stock_levels z JOIN stock_locations l ON l.id=z.location JOIN products p ON p.id=z.product WHERE (?='' OR p.seller=?) ORDER BY p.name,l.code",
        seller,
        seller,
      ),
      movements: all(
        "SELECT m.*,p.name,l.code FROM stock_moves m JOIN products p ON p.id=m.product LEFT JOIN stock_locations l ON l.id=m.location WHERE (?='' OR p.seller=?) ORDER BY m.rowid DESC LIMIT 100",
        seller,
        seller,
      ),
      shipments: all(
        "SELECT * FROM shipments WHERE (?='' OR seller=?) ORDER BY updated DESC LIMIT 100",
        seller,
        seller,
      ),
      ledgerReconciliation: all(
        "SELECT z.product,z.location,p.name,z.quantity,coalesce((SELECT sum(m.delta) FROM stock_moves m WHERE m.product=z.product AND m.location=z.location),0) AS ledger FROM stock_levels z JOIN products p ON p.id=z.product WHERE (?='' OR p.seller=?) AND z.quantity<>coalesce((SELECT sum(m.delta) FROM stock_moves m WHERE m.product=z.product AND m.location=z.location),0)",
        seller,
        seller,
      ),
      reconciliation: all(
        "SELECT p.id,p.name,p.stock,coalesce(sum(z.quantity),0) AS locations FROM products p LEFT JOIN stock_levels z ON z.product=p.id WHERE (?='' OR p.seller=?) GROUP BY p.id HAVING p.stock<>coalesce(sum(z.quantity),0)",
        seller,
        seller,
      ),
    };
  }
  return {
    defaultLocation,
    initialize,
    createLocation,
    adjust,
    transfer,
    expire,
    release,
    hold,
    resolveHold,
    consume,
    restore,
    shipment,
    syncShipment,
    syncOrder,
    advance,
    shipments,
    details,
  };
}
