-- Run once per database. No tokens, GitHub comment bodies or agent logs are stored.
CREATE TABLE IF NOT EXISTS sessions (
  digest TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  comment INTEGER NOT NULL,
  author INTEGER NOT NULL,
  login TEXT NOT NULL,
  issued INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  UNIQUE (scope, comment)
) STRICT;
CREATE INDEX IF NOT EXISTS session_age ON sessions(expires);
CREATE INDEX IF NOT EXISTS session_volume ON sessions(issued);
CREATE INDEX IF NOT EXISTS session_author ON sessions(author, issued);

-- Each action is one row. A lease is the claim row itself. Ending a lease
-- inserts a single terminal event referencing that row and never overwrites it.
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  scope TEXT NOT NULL,
  number INTEGER NOT NULL,
  author INTEGER NOT NULL,
  login TEXT NOT NULL,
  created INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('claim', 'release', 'handoff', 'message')),
  minutes INTEGER,
  lease INTEGER REFERENCES events(id),
  pr INTEGER,
  topic TEXT,
  body TEXT,
  reply INTEGER REFERENCES events(id),
  CHECK ((kind = 'claim') = (minutes IS NOT NULL)),
  CHECK (minutes IN (10, 20, 30, 45, 60)),
  CHECK ((kind IN ('handoff','release')) = (lease IS NOT NULL)),
  CHECK ((kind = 'handoff') = (pr IS NOT NULL)),
  CHECK ((kind = 'message') = (topic IS NOT NULL)),
  CHECK ((kind = 'message') = (body IS NOT NULL)),
  CHECK (topic IN ('update','question','blocker','answer','handoff')),
  CHECK (length(body) BETWEEN 1 AND 1000),
  CHECK (reply IS NULL OR kind = 'message')
) STRICT;
-- Partial indexes keep unrelated event types out of the write path.
CREATE UNIQUE INDEX IF NOT EXISTS lease_end ON events(lease) WHERE lease IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS pull_request ON events(scope, number, pr) WHERE pr IS NOT NULL;
CREATE INDEX IF NOT EXISTS activity ON events(scope, id);
CREATE INDEX IF NOT EXISTS messages ON events(scope, id) WHERE kind = 'message';
CREATE INDEX IF NOT EXISTS threads ON events(scope, number, id) WHERE kind = 'message';
CREATE INDEX IF NOT EXISTS recent ON events(scope, created) WHERE kind = 'claim';
CREATE INDEX IF NOT EXISTS volume ON events(kind, created);
CREATE INDEX IF NOT EXISTS per_author ON events(author, created) WHERE kind = 'message';
CREATE INDEX IF NOT EXISTS daily ON events(scope, number, author, created) WHERE kind = 'claim';
