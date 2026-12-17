-- Additive controlled community/ownership workflows and moderation restrictions.
CREATE TABLE yo_space_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  requester_uid INTEGER NOT NULL REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 120),
  description TEXT NOT NULL DEFAULT '' CHECK(length(description)<=2000),
  kind TEXT NOT NULL CHECK(kind IN ('chat','topic_chat','channel')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  space_id INTEGER REFERENCES yo_spaces(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  reviewer_uid INTEGER REFERENCES bbs_user(uid) ON DELETE SET NULL
);
CREATE INDEX yo_space_requests_state_idx ON yo_space_requests(status,id);
CREATE INDEX yo_space_requests_user_idx ON yo_space_requests(requester_uid,status,id);
CREATE TABLE yo_space_owners (
  space_id INTEGER PRIMARY KEY REFERENCES yo_spaces(id) ON DELETE CASCADE,
  uid INTEGER NOT NULL REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  assigned_at INTEGER NOT NULL
);
CREATE INDEX yo_space_owners_uid_idx ON yo_space_owners(uid,space_id);

CREATE TABLE yo_role_invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id INTEGER NOT NULL REFERENCES yo_spaces(id) ON DELETE CASCADE,
  inviter_uid INTEGER NOT NULL REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  invitee_uid INTEGER NOT NULL REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','accepted','declined','revoked')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  accept_token TEXT,
  CHECK(inviter_uid<>invitee_uid)
);
CREATE INDEX yo_role_invites_inbox_idx ON yo_role_invites(invitee_uid,state,id);
CREATE INDEX yo_role_invites_space_idx ON yo_role_invites(space_id,state,id);

CREATE TABLE yo_owner_appointments (
  space_id INTEGER NOT NULL,
  uid INTEGER NOT NULL,
  appointed_by INTEGER NOT NULL REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  PRIMARY KEY(space_id,uid),
  FOREIGN KEY(space_id,uid) REFERENCES yo_space_roles(space_id,uid) ON DELETE CASCADE
);

