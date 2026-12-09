-- BPM Finder: schema per the backend contract (backend-contract.md, migration 0001_init).
CREATE TABLE IF NOT EXISTS shipsite_plans (
  id TEXT PRIMARY KEY,
  max_files_per_session INTEGER NOT NULL,
  export INTEGER NOT NULL,
  price_monthly_usd REAL NOT NULL,
  price_annual_usd REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS shipsite_orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tier TEXT NOT NULL,
  billing_period TEXT NOT NULL,
  status TEXT NOT NULL,
  provider_order_id TEXT,
  amount_usd REAL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  name TEXT,
  email TEXT,
  message TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS shipsite_auth_states (
  state TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO shipsite_plans (id, max_files_per_session, export, price_monthly_usd, price_annual_usd) VALUES
  ('free',   5,    0, 0,    0),
  ('pro',    100,  1, 4.99, 49.99),
  ('studio', 1000, 1, 9.99, 99.99);
