const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const cfg = require('./config');

fs.mkdirSync(path.dirname(cfg.dbFile), { recursive: true });

const db = new Database(cfg.dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name     TEXT    NOT NULL,
  email         TEXT    UNIQUE,
  phone         TEXT    UNIQUE,
  password_hash TEXT    NOT NULL,
  country       TEXT    NOT NULL DEFAULT 'ZM',
  currency      TEXT    NOT NULL DEFAULT 'ZMW',
  role          TEXT    NOT NULL DEFAULT 'user',
  avatar_url    TEXT,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS wallets (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance    REAL    NOT NULL DEFAULT 0,
  currency   TEXT    NOT NULL DEFAULT 'ZMW',
  updated_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS transactions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT    NOT NULL,
  amount      REAL    NOT NULL,
  currency    TEXT    NOT NULL DEFAULT 'ZMW',
  status      TEXT    NOT NULL DEFAULT 'pending',
  reference   TEXT    NOT NULL UNIQUE,
  description TEXT,
  meta        TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS payments (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  amount       REAL    NOT NULL,
  currency     TEXT    NOT NULL DEFAULT 'ZMW',
  method       TEXT    NOT NULL,
  purpose      TEXT    NOT NULL,
  reference    TEXT    NOT NULL UNIQUE,
  provider_ref TEXT,
  status       TEXT    NOT NULL DEFAULT 'pending',
  meta         TEXT,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS partners (
  slot        TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT 'brokerage',
  logo_url    TEXT,
  description TEXT,
  services    TEXT,
  meta        TEXT,
  active      INTEGER NOT NULL DEFAULT 1,
  featured    INTEGER NOT NULL DEFAULT 0,
  views       INTEGER NOT NULL DEFAULT 0,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS partner_applications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slot       TEXT NOT NULL REFERENCES partners(slot) ON DELETE CASCADE,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  phone      TEXT NOT NULL,
  service    TEXT NOT NULL,
  notes      TEXT,
  status     TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS partner_registrations (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  company      TEXT NOT NULL,
  category     TEXT NOT NULL,
  years        INTEGER,
  website      TEXT,
  city         TEXT NOT NULL,
  employees    TEXT,
  contact_name TEXT NOT NULL,
  contact_role TEXT,
  email        TEXT NOT NULL,
  phone        TEXT NOT NULL,
  services     TEXT NOT NULL,
  motivation   TEXT,
  status       TEXT NOT NULL DEFAULT 'pending',
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS companies (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT UNIQUE NOT NULL,
  symbol     TEXT UNIQUE NOT NULL,
  price      REAL NOT NULL,
  min_shares INTEGER NOT NULL DEFAULT 1,
  active     INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS share_applications (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  full_name      TEXT NOT NULL,
  gender         TEXT,
  dob            TEXT,
  nrc            TEXT NOT NULL,
  country        TEXT NOT NULL,
  phone          TEXT NOT NULL,
  email          TEXT NOT NULL,
  address        TEXT,
  company_id     INTEGER NOT NULL REFERENCES companies(id),
  quantity       INTEGER NOT NULL,
  amount         REAL NOT NULL,
  payment_method TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending',
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS holdings (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  shares     INTEGER NOT NULL DEFAULT 0,
  avg_price  REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, company_id)
);

CREATE TABLE IF NOT EXISTS loans (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount          REAL NOT NULL,
  term_months     INTEGER NOT NULL,
  interest_rate   REAL NOT NULL,
  monthly_payment REAL NOT NULL,
  total_repayable REAL NOT NULL,
  purpose         TEXT,
  status          TEXT NOT NULL DEFAULT 'pending',
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS etf_assets (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  symbol     TEXT UNIQUE NOT NULL,
  name       TEXT NOT NULL,
  price      REAL NOT NULL,
  change_pct REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS etf_orders (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asset_id   INTEGER NOT NULL REFERENCES etf_assets(id),
  side       TEXT NOT NULL,
  quantity   REAL NOT NULL,
  price      REAL NOT NULL,
  total      REAL NOT NULL,
  status     TEXT NOT NULL DEFAULT 'filled',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS bet_markets (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL,
  category   TEXT NOT NULL DEFAULT 'sports',
  odds_home  REAL NOT NULL DEFAULT 2.00,
  odds_draw  REAL NOT NULL DEFAULT 3.00,
  odds_away  REAL NOT NULL DEFAULT 2.50,
  status     TEXT NOT NULL DEFAULT 'open',
  starts_at  TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS bet_slips (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  market_id        INTEGER NOT NULL REFERENCES bet_markets(id),
  selection        TEXT NOT NULL,
  stake            REAL NOT NULL,
  odds             REAL NOT NULL,
  potential_return REAL NOT NULL,
  status           TEXT NOT NULL DEFAULT 'open',
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rentals (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title       TEXT NOT NULL,
  description TEXT,
  location    TEXT NOT NULL,
  price       REAL NOT NULL,
  period      TEXT NOT NULL DEFAULT 'month',
  bedrooms    INTEGER DEFAULT 0,
  bathrooms   INTEGER DEFAULT 0,
  images      TEXT,
  status      TEXT NOT NULL DEFAULT 'active',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rental_inquiries (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  rental_id  INTEGER NOT NULL REFERENCES rentals(id) ON DELETE CASCADE,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL,
  message    TEXT,
  status     TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS hub_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  hub         TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT 'item',
  title       TEXT NOT NULL,
  description TEXT,
  price       REAL NOT NULL DEFAULT 0,
  currency    TEXT NOT NULL DEFAULT 'ZMW',
  image_url   TEXT,
  location    TEXT,
  owner_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status      TEXT NOT NULL DEFAULT 'active',
  featured    INTEGER NOT NULL DEFAULT 0,
  views       INTEGER NOT NULL DEFAULT 0,
  meta        TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_hub_items ON hub_items(hub, kind, status);

CREATE TABLE IF NOT EXISTS orders (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hub        TEXT NOT NULL,
  item_id    INTEGER REFERENCES hub_items(id) ON DELETE SET NULL,
  title      TEXT,
  quantity   INTEGER NOT NULL DEFAULT 1,
  unit_price REAL NOT NULL DEFAULT 0,
  total      REAL NOT NULL DEFAULT 0,
  status     TEXT NOT NULL DEFAULT 'pending',
  reference  TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS consultations (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic        TEXT NOT NULL,
  notes        TEXT,
  scheduled_at TEXT,
  duration_min INTEGER NOT NULL DEFAULT 30,
  price        REAL NOT NULL DEFAULT 0,
  status       TEXT NOT NULL DEFAULT 'pending',
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tutor_sessions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject    TEXT NOT NULL,
  topic      TEXT,
  level      TEXT,
  message    TEXT,
  status     TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS adverts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title       TEXT NOT NULL,
  category    TEXT NOT NULL,
  description TEXT NOT NULL,
  price       REAL DEFAULT 0,
  contact     TEXT NOT NULL,
  location    TEXT,
  image_url   TEXT,
  tier        TEXT NOT NULL DEFAULT 'free',
  status      TEXT NOT NULL DEFAULT 'pending',
  views       INTEGER NOT NULL DEFAULT 0,
  starts_at   TEXT,
  expires_at  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

module.exports = db;