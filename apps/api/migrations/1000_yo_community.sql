-- YO Community additive schema; no changes to upstream accounts.
CREATE TABLE yo_spaces (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 120),
  description TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL CHECK(kind IN ('chat','topic_chat','channel')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('public','private')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE(id, kind)
);

CREATE TABLE yo_topics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id INTEGER NOT NULL,
  space_kind TEXT NOT NULL DEFAULT 'topic_chat' CHECK(space_kind = 'topic_chat'),
  parent_id INTEGER,
  parent_depth INTEGER,
  depth INTEGER NOT NULL CHECK(depth BETWEEN 1 AND 3),
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 120),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  CHECK((depth = 1 AND parent_id IS NULL AND parent_depth IS NULL) OR (depth > 1 AND parent_id IS NOT NULL AND parent_depth IS NOT NULL AND parent_depth = depth - 1)),
  UNIQUE(space_id, id),
  UNIQUE(space_id, id, depth),
  FOREIGN KEY(space_id, space_kind) REFERENCES yo_spaces(id, kind),
  FOREIGN KEY(space_id, parent_id, parent_depth) REFERENCES yo_topics(space_id, id, depth)
);

CREATE TABLE yo_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id INTEGER NOT NULL,
  space_kind TEXT NOT NULL,
  topic_id INTEGER,
  author_uid INTEGER REFERENCES bbs_user(uid) ON DELETE SET NULL,
  body TEXT NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 10000),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','hidden','archived')),
  pinned INTEGER NOT NULL DEFAULT 0 CHECK(pinned IN (0,1)),
  created_at INTEGER NOT NULL,
  edited_at INTEGER,
  CHECK((space_kind = 'topic_chat' AND topic_id IS NOT NULL) OR (space_kind IN ('chat','channel') AND topic_id IS NULL)),
  FOREIGN KEY(space_id, space_kind) REFERENCES yo_spaces(id, kind),
  FOREIGN KEY(space_id, topic_id) REFERENCES yo_topics(space_id, id)
);

CREATE TABLE yo_space_roles (
  space_id INTEGER NOT NULL REFERENCES yo_spaces(id),
  uid INTEGER NOT NULL REFERENCES bbs_user(uid) ON DELETE CASCADE,
  can_moderate INTEGER NOT NULL DEFAULT 0 CHECK(can_moderate IN (0,1)),
  can_publish INTEGER NOT NULL DEFAULT 0 CHECK(can_publish IN (0,1)),
  PRIMARY KEY(space_id, uid)
);

CREATE TABLE yo_moderation_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id INTEGER NOT NULL REFERENCES yo_spaces(id),
  actor_uid INTEGER REFERENCES bbs_user(uid) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_id INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX yo_spaces_public_idx ON yo_spaces(visibility, status, sort_order, id);
CREATE INDEX yo_topics_space_idx ON yo_topics(space_id, parent_id, status, sort_order, id);
CREATE INDEX yo_messages_feed_idx ON yo_messages(space_id, topic_id, status, id);
CREATE INDEX yo_roles_user_idx ON yo_space_roles(uid, space_id);
CREATE INDEX yo_log_space_idx ON yo_moderation_log(space_id, id);
