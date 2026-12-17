-- Administrator-configured community limits; no existing content is removed.
CREATE TABLE yo_governance_settings (
  id INTEGER PRIMARY KEY CHECK(id=1),
  global_moderator_limit INTEGER NOT NULL DEFAULT 10 CHECK(global_moderator_limit BETWEEN 0 AND 1000),
  community_moderator_limit INTEGER NOT NULL DEFAULT 5 CHECK(community_moderator_limit BETWEEN 0 AND 1000),
  member_space_limit INTEGER NOT NULL DEFAULT 3 CHECK(member_space_limit BETWEEN 0 AND 1000),
  root_topic_limit INTEGER NOT NULL DEFAULT 50 CHECK(root_topic_limit BETWEEN 0 AND 1000),
  child_topic_limit INTEGER NOT NULL DEFAULT 20 CHECK(child_topic_limit BETWEEN 0 AND 1000)
);
INSERT INTO yo_governance_settings(id) VALUES(1);

CREATE TABLE yo_global_moderators (
  uid INTEGER PRIMARY KEY REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  assigned_by INTEGER REFERENCES bbs_user(uid) ON DELETE SET NULL,
  assigned_at INTEGER NOT NULL
);
