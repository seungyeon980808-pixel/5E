CREATE TABLE IF NOT EXISTS installations (
  fingerprint TEXT PRIMARY KEY,
  last_day TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS last_active ON installations(last_day);
