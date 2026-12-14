-- "Report missing or wrong info" (binding FEEDBACK). Applied with:
--   npx wrangler d1 migrations apply aigato-feedback --remote --config wrangler.toml
-- got: server time in ms (retention is counted from it, never from the phone's clock).
-- contact: only when the visitor asked for an answer; cleared on "done" or after 90 days (see tidyReports).
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  got INTEGER NOT NULL,
  at TEXT NOT NULL,
  lang TEXT NOT NULL,
  place TEXT,
  v TEXT,
  text TEXT NOT NULL,
  contact TEXT,
  status TEXT NOT NULL DEFAULT 'new'
);
CREATE INDEX IF NOT EXISTS reports_got ON reports (got);
-- Reports per hashed address and day ("n:rep:<date>:<hmac>", the same key KV used): rows older than 2 days are deleted.
CREATE TABLE IF NOT EXISTS daycount (
  k TEXT PRIMARY KEY,
  n INTEGER NOT NULL
);
