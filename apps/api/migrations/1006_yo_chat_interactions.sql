-- Optional reply relationship and anonymous aggregate reactions on public messages.
ALTER TABLE yo_messages ADD COLUMN reply_to INTEGER REFERENCES yo_messages(id) ON DELETE SET NULL;
CREATE TABLE yo_reactions (
  message_id INTEGER NOT NULL REFERENCES yo_messages(id) ON DELETE CASCADE,
  uid INTEGER NOT NULL REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  reaction TEXT NOT NULL CHECK(reaction IN ('like','heart','thanks','celebrate')),
  PRIMARY KEY(message_id,uid)
);
CREATE INDEX yo_reactions_uid_idx ON yo_reactions(uid,message_id);
CREATE INDEX yo_messages_pinned_idx ON yo_messages(space_id,topic_id,status,pinned,id);
