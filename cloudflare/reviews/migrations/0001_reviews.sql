CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY NOT NULL,
  text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 200),
  nick TEXT NOT NULL CHECK(length(nick) <= 10),
  subject TEXT NOT NULL,
  edu TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  hidden_at INTEGER,
  rate_tag TEXT
) STRICT;
CREATE INDEX IF NOT EXISTS reviews_recent ON reviews(hidden_at, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS reviews_rate ON reviews(rate_tag, created_at) WHERE rate_tag IS NOT NULL;
