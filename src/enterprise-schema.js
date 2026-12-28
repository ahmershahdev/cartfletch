import { randomUUID } from 'node:crypto';

// All callers use the existing single-writer SQLite transaction boundary.
export function migrateEnterprise(db, all, run, tx) {
  const columns = {
    products: { short_code: 'TEXT', variant_group: 'TEXT', attributes_json: "TEXT NOT NULL DEFAULT '{}'" },
    orders: { tax: 'INTEGER NOT NULL DEFAULT 0', coupon: 'TEXT' },
    order_lines: { discount: 'INTEGER NOT NULL DEFAULT 0', tax: 'INTEGER NOT NULL DEFAULT 0' },
    stock_moves: { location: 'TEXT', reference: 'TEXT' },
    sessions: { created_at: 'INTEGER', device: "TEXT NOT NULL DEFAULT 'Browser'" },
    audit: { previous_hash: 'TEXT', entry_hash: 'TEXT' },
  };
  tx(() => {
    for (const [table, definitions] of Object.entries(columns)) {
      const existing = new Set(all(`PRAGMA table_info(${table})`).map((c) => c.name));
      for (const [name, definition] of Object.entries(definitions))
        if (!existing.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS stock_locations(id TEXT PRIMARY KEY,seller TEXT NOT NULL,code TEXT NOT NULL,name TEXT NOT NULL,UNIQUE(seller,code));
      UPDATE products SET short_code=printf('C%05X',rowid) WHERE short_code IS NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS product_code ON products(short_code);
      CREATE TRIGGER IF NOT EXISTS assign_product_code AFTER INSERT ON products WHEN NEW.short_code IS NULL BEGIN
        UPDATE products SET short_code=printf('C%05X',NEW.rowid) WHERE id=NEW.id;
      END;
      CREATE TABLE IF NOT EXISTS stock_levels(product TEXT NOT NULL REFERENCES products(id),location TEXT NOT NULL REFERENCES stock_locations(id),quantity INTEGER NOT NULL CHECK(quantity>=0),PRIMARY KEY(product,location));
      CREATE TABLE IF NOT EXISTS reservations(id TEXT PRIMARY KEY,owner TEXT NOT NULL,revision TEXT NOT NULL,expires INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN ('held','consumed','released','expired')),created INTEGER NOT NULL);
      CREATE UNIQUE INDEX IF NOT EXISTS reservation_owner ON reservations(owner) WHERE state='held';
      CREATE TABLE IF NOT EXISTS reservation_lines(reservation TEXT NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,product TEXT NOT NULL REFERENCES products(id),location TEXT NOT NULL REFERENCES stock_locations(id),qty INTEGER NOT NULL CHECK(qty>0),PRIMARY KEY(reservation,product,location));
      CREATE INDEX IF NOT EXISTS reservation_stock ON reservation_lines(product,location);
      CREATE TABLE IF NOT EXISTS order_allocations(order_id TEXT NOT NULL REFERENCES orders(id),product TEXT NOT NULL REFERENCES products(id),location TEXT NOT NULL REFERENCES stock_locations(id),qty INTEGER NOT NULL CHECK(qty>0),PRIMARY KEY(order_id,product,location));
      CREATE TABLE IF NOT EXISTS shipments(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),seller TEXT NOT NULL,tracking TEXT NOT NULL UNIQUE,status TEXT NOT NULL,updated INTEGER NOT NULL,UNIQUE(order_id,seller));
      CREATE TABLE IF NOT EXISTS shipment_events(id TEXT PRIMARY KEY,shipment TEXT NOT NULL REFERENCES shipments(id),status TEXT NOT NULL,created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS payment_attempts(id TEXT PRIMARY KEY,owner TEXT NOT NULL,idem TEXT NOT NULL,order_id TEXT REFERENCES orders(id),amount INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN ('paid','declined')),created INTEGER NOT NULL,UNIQUE(owner,idem));
      CREATE TABLE IF NOT EXISTS promotions(code TEXT PRIMARY KEY,percent INTEGER NOT NULL CHECK(percent BETWEEN 1 AND 75),minimum INTEGER NOT NULL CHECK(minimum>=0),max_uses INTEGER NOT NULL CHECK(max_uses>0),per_owner INTEGER NOT NULL CHECK(per_owner>0),starts INTEGER NOT NULL,ends INTEGER NOT NULL,active INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE IF NOT EXISTS listed_promotions(code TEXT PRIMARY KEY REFERENCES promotions(code));
      CREATE TABLE IF NOT EXISTS redemptions(order_id TEXT PRIMARY KEY REFERENCES orders(id),owner TEXT NOT NULL,code TEXT NOT NULL REFERENCES promotions(code),discount INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS account_restrictions(user_id TEXT PRIMARY KEY REFERENCES users(id),active INTEGER NOT NULL,reason TEXT NOT NULL,actor TEXT NOT NULL,updated INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS appeals(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'open',resolution TEXT,created INTEGER NOT NULL);
      CREATE UNIQUE INDEX IF NOT EXISTS appeal_open ON appeals(user_id) WHERE status='open';
      CREATE TABLE IF NOT EXISTS preferences(owner TEXT PRIMARY KEY,personalized INTEGER NOT NULL DEFAULT 1,campaigns INTEGER NOT NULL DEFAULT 0,push INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY,owner TEXT NOT NULL,kind TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,link TEXT,read INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL,UNIQUE(owner,kind,link));
      CREATE INDEX IF NOT EXISTS notification_owner ON notifications(owner,created);
      CREATE TABLE IF NOT EXISTS campaigns(id TEXT PRIMARY KEY,title TEXT NOT NULL,body TEXT NOT NULL,category TEXT,created INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'queued',recipient_count INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,kind TEXT NOT NULL,payload TEXT NOT NULL,available INTEGER NOT NULL,state TEXT NOT NULL DEFAULT 'queued',attempts INTEGER NOT NULL DEFAULT 0,error TEXT);
      CREATE INDEX IF NOT EXISTS queued_jobs ON jobs(state,available);
      CREATE TABLE IF NOT EXISTS payouts(id TEXT PRIMARY KEY,seller TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),status TEXT NOT NULL DEFAULT 'requested',actor TEXT,created INTEGER NOT NULL,processed INTEGER);
      CREATE TABLE IF NOT EXISTS disputes(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),owner TEXT NOT NULL,reason TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'open',resolution TEXT,created INTEGER NOT NULL,UNIQUE(order_id,owner));
      CREATE TABLE IF NOT EXISTS media_uploads(id TEXT PRIMARY KEY,seller TEXT NOT NULL,filename TEXT NOT NULL,bytes INTEGER NOT NULL,mime TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'queued',reason TEXT,created INTEGER NOT NULL,updated INTEGER NOT NULL,content_hash TEXT);
      CREATE INDEX IF NOT EXISTS media_scan_queue ON media_uploads(status,created);
      CREATE TABLE IF NOT EXISTS warehouse_scans(id TEXT NOT NULL,actor TEXT NOT NULL,fingerprint TEXT NOT NULL,result TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(actor,id));
      CREATE INDEX IF NOT EXISTS product_variants ON products(seller,variant_group);
    `);
    if (!all("SELECT value FROM metadata WHERE key='enterprise-stock-initialized'").length) {
      for (const seller of all('SELECT DISTINCT seller FROM products'))
        run(
          'INSERT OR IGNORE INTO stock_locations(id,seller,code,name) VALUES(?,?,?,?)',
          randomUUID(),
          seller.seller,
          'MAIN',
          'Main stockroom',
        );
      run(
        `INSERT OR IGNORE INTO stock_levels(product,location,quantity) SELECT p.id,l.id,p.stock FROM products p JOIN stock_locations l ON l.seller=p.seller AND l.code='MAIN' WHERE NOT EXISTS(SELECT 1 FROM stock_levels z WHERE z.product=p.id)`,
      );
      run("INSERT INTO metadata VALUES('enterprise-stock-initialized','1')");
    }
    if (!all("SELECT value FROM metadata WHERE key='enterprise-ledger-initialized'").length) {
      run(
        "UPDATE stock_moves SET location=(SELECT l.id FROM products p JOIN stock_locations l ON l.seller=p.seller AND l.code='MAIN' WHERE p.id=stock_moves.product) WHERE location IS NULL",
      );
      for (const level of all(
        'SELECT z.product,z.location,z.quantity-coalesce((SELECT sum(m.delta) FROM stock_moves m WHERE m.product=z.product AND m.location=z.location),0) AS delta FROM stock_levels z',
      ))
        if (level.delta !== 0)
          run(
            'INSERT INTO stock_moves(id,product,delta,reason,location,reference) VALUES(?,?,?,?,?,?)',
            randomUUID(),
            level.product,
            level.delta,
            'opening-reconciliation',
            level.location,
            level.product,
          );
      run("INSERT INTO metadata VALUES('enterprise-ledger-initialized','1')");
    }
    run(
      'INSERT OR IGNORE INTO promotions VALUES(?,?,?,?,?,?,?,1)',
      'FLETCH10',
      10,
      0,
      10000,
      2,
      0,
      Date.UTC(2099, 0, 1),
    );
    db.exec("CREATE INDEX IF NOT EXISTS coupon_usage ON redemptions(code,owner)");
    run("INSERT OR IGNORE INTO listed_promotions VALUES('FLETCH10')");
    run('UPDATE sessions SET created_at=? WHERE created_at IS NULL', Date.now());
  });
}
