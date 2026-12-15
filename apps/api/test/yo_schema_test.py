import sqlite3
from pathlib import Path
import unittest

MIGRATION = Path(__file__).resolve().parents[1] / "migrations" / "1000_yo_community.sql"

class CommunitySchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.execute("CREATE TABLE bbs_user(uid INTEGER PRIMARY KEY)")
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.executemany("INSERT INTO yo_spaces(id,slug,title,kind,created_at) VALUES (?,?,?,?,0)", [
            (1,"a","A","topic_chat"),(2,"b","B","topic_chat"),(3,"c","C","channel")])
        self.db.execute("INSERT INTO yo_topics(id,space_id,depth,title) VALUES (1,1,1,'Root')")
        self.db.execute("INSERT INTO yo_topics(id,space_id,parent_id,parent_depth,depth,title) VALUES (2,1,1,1,2,'Child')")
        self.db.execute("INSERT INTO yo_topics(id,space_id,parent_id,parent_depth,depth,title) VALUES (3,1,2,2,3,'Leaf')")

    def reject(self, sql):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(sql)

    def test_topic_constraints(self):
        self.reject("INSERT INTO yo_topics(space_id,parent_id,parent_depth,depth,title) VALUES (1,3,3,4,'Too deep')")
        self.reject("INSERT INTO yo_topics(space_id,parent_id,parent_depth,depth,title) VALUES (2,1,1,2,'Wrong space')")
        self.reject("INSERT INTO yo_topics(space_id,depth,title) VALUES (3,1,'Channel topic')")
        self.reject("UPDATE yo_topics SET parent_id=3,parent_depth=2 WHERE id=3")
        self.reject("INSERT INTO yo_topics(space_id,parent_id,parent_depth,depth,title) VALUES (1,1,NULL,2,'Null depth')")

    def test_message_constraints(self):
        self.db.execute("INSERT INTO yo_messages(space_id,space_kind,topic_id,body,created_at) VALUES (1,'topic_chat',3,'Valid',0)")
        self.reject("INSERT INTO yo_messages(space_id,space_kind,topic_id,body,created_at) VALUES (2,'topic_chat',3,'Wrong space',0)")
        self.reject("INSERT INTO yo_messages(space_id,space_kind,body,created_at) VALUES (1,'topic_chat','Missing topic',0)")
        self.reject("INSERT INTO yo_messages(space_id,space_kind,topic_id,body,created_at) VALUES (3,'channel',3,'Wrong kind',0)")
        self.reject("INSERT INTO yo_messages(space_id,space_kind,body,created_at) VALUES (3,'channel',' ',0)")

    def test_private_draft_defaults(self):
        self.assertEqual(self.db.execute("SELECT status,visibility FROM yo_spaces WHERE id=1").fetchone(),("draft","private"))
        self.assertEqual(self.db.execute("SELECT status FROM yo_topics WHERE id=1").fetchone(),("draft",))

if __name__ == "__main__":
    unittest.main()
