-- BPM Finder: contract indexes and the orders.updated_at column (0001 was applied before this was noticed).
ALTER TABLE shipsite_orders ADD COLUMN updated_at INTEGER;
UPDATE shipsite_orders SET updated_at = created_at WHERE updated_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_orders_user ON shipsite_orders (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON shipsite_sessions (expires_at);
