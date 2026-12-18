-- Per-community voluntary membership; no change to the user's global group.
ALTER TABLE bbs_forum ADD COLUMN membership_on INTEGER NOT NULL DEFAULT 0;
CREATE TABLE bbs_forum_member (
  fid INTEGER NOT NULL,
  uid INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('requested','invited','active','declined','withdrawn','revoked')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by INTEGER NOT NULL,
  PRIMARY KEY (fid, uid),
  FOREIGN KEY (fid) REFERENCES bbs_forum(fid) ON DELETE CASCADE,
  FOREIGN KEY (uid) REFERENCES bbs_user(uid) ON DELETE CASCADE
);
CREATE INDEX bbs_forum_member_uid ON bbs_forum_member (uid, state, fid);
