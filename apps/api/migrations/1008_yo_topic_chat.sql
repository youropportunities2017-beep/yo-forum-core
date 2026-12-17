-- Flat topic directory. Keep existing topic and message IDs, including old nested topics.
ALTER TABLE yo_topics ADD COLUMN is_general INTEGER NOT NULL DEFAULT 0 CHECK(is_general IN (0,1));
ALTER TABLE yo_topics ADD COLUMN topic_pinned INTEGER NOT NULL DEFAULT 0 CHECK(topic_pinned IN (0,1));
ALTER TABLE yo_topics ADD COLUMN topic_closed INTEGER NOT NULL DEFAULT 0 CHECK(topic_closed IN (0,1));
CREATE UNIQUE INDEX yo_topics_general_idx ON yo_topics(space_id) WHERE is_general=1;

-- Reuse an existing visible General topic if one exists, rather than duplicate it.
UPDATE yo_topics SET is_general=1 WHERE id IN (
  SELECT MIN(t.id) FROM yo_topics t JOIN yo_spaces s ON s.id=t.space_id
  WHERE s.kind='topic_chat' AND t.parent_id IS NULL AND t.status='published'
    AND lower(trim(t.title)) IN ('general','Ընդհանուր','Ընդհանուր քննարկում')
  GROUP BY t.space_id
);
INSERT INTO yo_topics(space_id,depth,title,status,is_general)
SELECT s.id,1,'Ընդհանուր','published',1 FROM yo_spaces s
WHERE s.kind='topic_chat' AND NOT EXISTS(SELECT 1 FROM yo_topics t WHERE t.space_id=s.id AND t.is_general=1);

-- Community-specific opt-in for requests from approved, subscribed members.
ALTER TABLE yo_spaces ADD COLUMN topic_requests_open INTEGER NOT NULL DEFAULT 0 CHECK(topic_requests_open IN (0,1));
ALTER TABLE yo_topics ADD COLUMN source_request_id INTEGER;
CREATE UNIQUE INDEX yo_topics_request_idx ON yo_topics(source_request_id) WHERE source_request_id IS NOT NULL;
CREATE TABLE yo_topic_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id INTEGER NOT NULL REFERENCES yo_spaces(id),
  requester_uid INTEGER NOT NULL REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 120),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  created_at INTEGER NOT NULL,
  reviewer_uid INTEGER REFERENCES bbs_user(uid) ON DELETE SET NULL,
  reviewed_at INTEGER,
  topic_id INTEGER REFERENCES yo_topics(id)
);
CREATE INDEX yo_topic_requests_queue_idx ON yo_topic_requests(space_id,status,id);
CREATE INDEX yo_topic_requests_user_idx ON yo_topic_requests(requester_uid,status,id);
