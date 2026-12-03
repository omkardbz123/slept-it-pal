-- Split It Pal D1 schema. Safe to run again: every statement is IF NOT EXISTS.
CREATE TABLE IF NOT EXISTS trips (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  meta_at INTEGER NOT NULL DEFAULT 0,
  admins TEXT NOT NULL DEFAULT '[]',
  admins_at INTEGER NOT NULL DEFAULT 0,
  rev INTEGER NOT NULL DEFAULT 0
);
-- Who can open a trip (everyone who joined it).
CREATE TABLE IF NOT EXISTS access (
  trip_id TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (trip_id, email)
);
CREATE INDEX IF NOT EXISTS access_email ON access (email);
-- Members, expenses and payments. data is the JSON record; newest updated_at wins.
CREATE TABLE IF NOT EXISTS items (
  trip_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  created_by TEXT NOT NULL DEFAULT '',
  rev INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (trip_id, kind, id)
);
CREATE INDEX IF NOT EXISTS items_rev ON items (trip_id, rev);
-- Activity log, append only. email is verified by the server.
CREATE TABLE IF NOT EXISTS logs (
  trip_id TEXT NOT NULL,
  id TEXT NOT NULL,
  at INTEGER NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (trip_id, id)
);
CREATE INDEX IF NOT EXISTS logs_rev ON logs (trip_id, rev);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  picture TEXT NOT NULL DEFAULT '',
  expires_at INTEGER NOT NULL
);
