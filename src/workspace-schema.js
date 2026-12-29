export function migrateWorkspace(db) {
  db.exec(`
    CREATE INDEX IF NOT EXISTS orders_created ON orders(created);
    CREATE INDEX IF NOT EXISTS refunds_order ON refunds(order_id);
    CREATE TABLE IF NOT EXISTS profiles(
      user_id TEXT PRIMARY KEY REFERENCES users(id), username TEXT UNIQUE COLLATE NOCASE, phone TEXT, avatar TEXT
    );
    CREATE TABLE IF NOT EXISTS contacts(
      email TEXT PRIMARY KEY COLLATE NOCASE, user_id TEXT NOT NULL REFERENCES users(id), verified INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS contacts_user ON contacts(user_id);
    CREATE TABLE IF NOT EXISTS addresses(
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), label TEXT NOT NULL,
      address TEXT NOT NULL, lat REAL, lng REAL, preferred INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS address_book ON addresses(user_id);
    CREATE UNIQUE INDEX IF NOT EXISTS one_default ON addresses(user_id) WHERE preferred=1;
    CREATE TABLE IF NOT EXISTS wallet(
      user_id TEXT REFERENCES users(id), code TEXT REFERENCES promotions(code), PRIMARY KEY(user_id,code)
    );
    CREATE TABLE IF NOT EXISTS vendors(
      seller TEXT PRIMARY KEY COLLATE NOCASE, status TEXT CHECK(status IN ('pending','approved','suspended')) NOT NULL
    );
    INSERT OR IGNORE INTO vendors SELECT DISTINCT seller,'approved' FROM products;
    INSERT OR IGNORE INTO vendors SELECT DISTINCT seller,'approved' FROM users WHERE role='seller';
    CREATE TABLE IF NOT EXISTS grants(
      user_id TEXT REFERENCES users(id), permission TEXT NOT NULL, PRIMARY KEY(user_id,permission)
    );
    CREATE TABLE IF NOT EXISTS listing_trash(
      product TEXT PRIMARY KEY REFERENCES products(id), removed_at INTEGER NOT NULL,
      removed_by TEXT NOT NULL REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS listing_locks(
      product TEXT PRIMARY KEY REFERENCES products(id), session TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      token TEXT NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS protect_trashed_listing BEFORE UPDATE OF active ON products
      WHEN NEW.active=1 AND EXISTS(SELECT 1 FROM listing_trash WHERE product=NEW.id)
      BEGIN SELECT RAISE(ABORT,'Restore this listing before publishing'); END;
    CREATE TABLE IF NOT EXISTS publication_queue(product TEXT PRIMARY KEY REFERENCES products(id));
    CREATE TRIGGER IF NOT EXISTS enforce_new_vendor BEFORE INSERT ON products
      WHEN NEW.active=1 AND EXISTS(SELECT 1 FROM vendors WHERE seller=NEW.seller AND status!='approved')
      BEGIN SELECT RAISE(ABORT,'Shop needs approval'); END;
    CREATE TRIGGER IF NOT EXISTS enforce_vendor_update BEFORE UPDATE OF active ON products
      WHEN NEW.active=1 AND EXISTS(SELECT 1 FROM vendors WHERE seller=NEW.seller AND status!='approved')
      BEGIN SELECT RAISE(ABORT,'Shop needs approval'); END;
  `);
  if (
    !db
      .prepare("SELECT sql FROM sqlite_master WHERE name='email_challenges'")
      .get()
      .sql.includes("'contact'")
  ) {
    db.exec(`
      ALTER TABLE email_challenges RENAME TO previous_challenges;
      CREATE TABLE email_challenges(id TEXT PRIMARY KEY, session_id TEXT NOT NULL, email TEXT NOT NULL,
        purpose TEXT NOT NULL CHECK(purpose IN ('register','login','reset','contact')), digest TEXT NOT NULL,
        name TEXT, password TEXT, user_id TEXT, created INTEGER NOT NULL, expires INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0, UNIQUE(session_id,purpose));
      INSERT INTO email_challenges SELECT * FROM previous_challenges;
      DROP TABLE previous_challenges;
      CREATE INDEX email_challenges_expiry ON email_challenges(expires);
    `);
  }
}
