-- Closed-by-default YO registration; reuse the existing bbs_user identity.
CREATE TABLE yo_member_settings (
  id INTEGER PRIMARY KEY CHECK(id=1),
  registration_open INTEGER NOT NULL DEFAULT 0 CHECK(registration_open IN (0,1))
);
INSERT INTO yo_member_settings(id,registration_open) VALUES (1,0);

CREATE TABLE yo_member_accounts (
  uid INTEGER PRIMARY KEY REFERENCES bbs_user(uid) ON DELETE CASCADE,
  handle TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK(length(handle) BETWEEN 3 AND 24),
  password_hash TEXT NOT NULL,
  recovery_hash TEXT NOT NULL UNIQUE CHECK(length(recovery_hash)=64 AND recovery_hash NOT GLOB '*[^0-9a-f]*'),
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','active','rejected','suspended')),
  session_version INTEGER NOT NULL DEFAULT 0 CHECK(session_version>=0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX yo_member_state_idx ON yo_member_accounts(state,uid);

CREATE TABLE yo_member_sessions (
  token_hash TEXT PRIMARY KEY CHECK(length(token_hash)=64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
  uid INTEGER NOT NULL REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK(version>=0),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX yo_member_sessions_uid_idx ON yo_member_sessions(uid,expires_at);
