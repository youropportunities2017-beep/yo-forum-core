-- Member submissions remain closed until an administrator explicitly enables them.
ALTER TABLE yo_member_settings ADD COLUMN posting_open INTEGER NOT NULL DEFAULT 0 CHECK(posting_open IN (0,1));

CREATE TABLE yo_message_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL REFERENCES yo_messages(id) ON DELETE CASCADE,
  reporter_uid INTEGER NOT NULL REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK(reason IN ('spam','harassment','privacy','unsafe','other')),
  state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','resolved','dismissed')),
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  reviewer_uid INTEGER REFERENCES bbs_user(uid) ON DELETE SET NULL,
  UNIQUE(message_id,reporter_uid)
);
CREATE INDEX yo_reports_state_idx ON yo_message_reports(state,id);
