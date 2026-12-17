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


class MemberSchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.execute("CREATE TABLE bbs_user(uid INTEGER PRIMARY KEY)")
        self.db.executemany("INSERT INTO bbs_user(uid) VALUES (?)", [(1,), (2,)])
        migration = MIGRATION.with_name("1001_yo_members.sql")
        self.db.executescript(migration.read_text(encoding="utf-8"))

    def test_closed_default_and_pending(self):
        self.assertEqual(self.db.execute("SELECT registration_open FROM yo_member_settings").fetchone(), (0,))
        self.db.execute("INSERT INTO yo_member_accounts(uid,handle,password_hash,recovery_hash,created_at,updated_at) VALUES (1,'member','test',?,0,0)", ("a"*64,))
        self.assertEqual(self.db.execute("SELECT state,session_version FROM yo_member_accounts").fetchone(), ("pending",0))

    def test_unique_handles_and_recovery_hashes(self):
        self.db.execute("INSERT INTO yo_member_accounts(uid,handle,password_hash,recovery_hash,created_at,updated_at) VALUES (1,'member','test',?,0,0)", ("a"*64,))
        for handle, recovery in [("MEMBER","b"*64),("another","a"*64),("another","bad")]:
            with self.assertRaises(sqlite3.IntegrityError):
                self.db.execute("INSERT INTO yo_member_accounts(uid,handle,password_hash,recovery_hash,created_at,updated_at) VALUES (2,?,'test',?,0,0)", (handle,recovery))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE yo_member_accounts SET state='admin' WHERE uid=1")

    def test_session_requires_member_and_cascades(self):
        self.db.execute("INSERT INTO yo_member_accounts(uid,handle,password_hash,recovery_hash,created_at,updated_at) VALUES (1,'member','test',?,0,0)", ("a"*64,))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO yo_member_sessions VALUES (?,2,0,10,0)", ("c"*64,))
        self.db.execute("INSERT INTO yo_member_sessions VALUES (?,1,0,10,0)", ("b"*64,))
        self.db.execute("DELETE FROM bbs_user WHERE uid=1")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM yo_member_sessions").fetchone(), (0,))

class ModerationSchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.execute("CREATE TABLE bbs_user(uid INTEGER PRIMARY KEY)")
        self.db.execute("INSERT INTO bbs_user VALUES (1)")
        for path in [MIGRATION, MIGRATION.with_name("1001_yo_members.sql"), MIGRATION.with_name("1002_yo_moderation.sql")]:
            self.db.executescript(path.read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO yo_member_accounts(uid,handle,password_hash,recovery_hash,created_at,updated_at) VALUES (1,'member','test',?,0,0)", ("a"*64,))
        self.db.execute("INSERT INTO yo_spaces(id,slug,title,kind,created_at) VALUES (1,'chat','Chat','chat',0)")
        self.db.execute("INSERT INTO yo_messages(id,space_id,space_kind,author_uid,body,created_at) VALUES (1,1,'chat',1,'Test',0)")

    def test_closed_posting_and_draft_default(self):
        self.assertEqual(self.db.execute("SELECT posting_open FROM yo_member_settings").fetchone(), (0,))
        self.assertEqual(self.db.execute("SELECT status FROM yo_messages").fetchone(), ("draft",))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE yo_member_settings SET posting_open=2")

    def test_report_default_and_constraints(self):
        self.db.execute("INSERT INTO yo_message_reports(message_id,reporter_uid,reason,created_at) VALUES (1,1,'privacy',0)")
        self.assertEqual(self.db.execute("SELECT state FROM yo_message_reports").fetchone(), ("open",))
        for values in [(1,1,"spam"),(2,1,"spam"),(1,2,"spam"),(1,1,"invalid")]:
            with self.assertRaises(sqlite3.IntegrityError):
                self.db.execute("INSERT INTO yo_message_reports(message_id,reporter_uid,reason,created_at) VALUES (?,?,?,0)", values)
        self.db.execute("DELETE FROM yo_messages WHERE id=1")
        self.assertEqual(self.db.execute("SELECT count(*) FROM yo_message_reports").fetchone(), (0,))

class GovernanceSchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.execute("CREATE TABLE bbs_user(uid INTEGER PRIMARY KEY)")
        self.db.executemany("INSERT INTO bbs_user VALUES (?)", [(1,), (2,)])
        for name in ("1000_yo_community.sql", "1001_yo_members.sql", "1002_yo_moderation.sql", "1003_yo_governance.sql"):
            self.db.executescript(MIGRATION.with_name(name).read_text(encoding="utf-8"))

    def test_governance_defaults_and_bounds(self):
        self.assertEqual(self.db.execute("SELECT global_moderator_limit,community_moderator_limit,member_space_limit,root_topic_limit,child_topic_limit FROM yo_governance_settings").fetchone(), (10,5,3,50,20))
        for value in (-1, 1001):
            with self.assertRaises(sqlite3.IntegrityError):
                self.db.execute("UPDATE yo_governance_settings SET root_topic_limit=?", (value,))
        self.db.execute("UPDATE yo_governance_settings SET root_topic_limit=0")

    def test_global_moderator_account_integrity(self):
        self.db.execute("INSERT INTO yo_member_accounts(uid,handle,password_hash,recovery_hash,created_at,updated_at) VALUES (2,'member','test',?,0,0)", ("a"*64,))
        self.db.execute("INSERT INTO yo_global_moderators VALUES (2,1,0)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO yo_global_moderators VALUES (2,1,0)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO yo_global_moderators VALUES (1,1,0)")
        self.db.execute("DELETE FROM yo_member_accounts WHERE uid=2")
        self.assertEqual(self.db.execute("SELECT count(*) FROM yo_global_moderators").fetchone(), (0,))

class OwnershipSchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.execute("CREATE TABLE bbs_user(uid INTEGER PRIMARY KEY)")
        self.db.executemany("INSERT INTO bbs_user VALUES (?)", [(1,), (2,), (3,)])
        for name in ("1000_yo_community.sql","1001_yo_members.sql","1002_yo_moderation.sql","1003_yo_governance.sql","1004_yo_community_controls.sql"):
            self.db.executescript(MIGRATION.with_name(name).read_text(encoding="utf-8"))
        for uid in (2,3):
            self.db.execute("INSERT INTO yo_member_accounts(uid,handle,password_hash,recovery_hash,created_at,updated_at) VALUES (?,?,'test',?,0,0)", (uid,"member"+str(uid),str(uid)*64))
        self.db.execute("INSERT INTO yo_spaces(id,slug,title,kind,created_at) VALUES (1,'channel','Channel','channel',0)")

    def test_ownership_and_requests(self):
        self.db.execute("INSERT INTO yo_space_requests(requester_uid,title,kind,created_at) VALUES (2,'Channel','channel',0)")
        self.assertEqual(self.db.execute("SELECT status,space_id FROM yo_space_requests").fetchone(), ("pending",None))
        self.db.execute("INSERT INTO yo_space_owners VALUES (1,2,0)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO yo_space_owners VALUES (1,3,0)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO yo_space_owners VALUES (2,1,0)")

    def test_invitation_and_grant_integrity(self):
        self.db.execute("INSERT INTO yo_role_invites(space_id,inviter_uid,invitee_uid,created_at,expires_at) VALUES (1,2,3,0,10)")
        self.assertEqual(self.db.execute("SELECT state,accept_token FROM yo_role_invites").fetchone(), ("pending",None))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO yo_role_invites(space_id,inviter_uid,invitee_uid,created_at,expires_at) VALUES (1,2,2,0,10)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO yo_owner_appointments VALUES(1,3,2)")
        self.db.execute("INSERT INTO yo_space_roles(space_id,uid,can_moderate) VALUES(1,3,1)")
        self.db.execute("INSERT INTO yo_owner_appointments VALUES(1,3,2)")
        self.db.execute("DELETE FROM yo_space_roles WHERE space_id=1 AND uid=3")
        self.assertEqual(self.db.execute("SELECT count(*) FROM yo_owner_appointments").fetchone(), (0,))

if __name__ == "__main__":
    unittest.main()

