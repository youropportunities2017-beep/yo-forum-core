-- Optional classifications and explicit subscriptions. Existing communities stay unchanged.
CREATE TABLE yo_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 80),
  name_key TEXT NOT NULL UNIQUE CHECK(length(name_key)>0),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1))
);
ALTER TABLE yo_spaces ADD COLUMN category_id INTEGER REFERENCES yo_categories(id) ON DELETE SET NULL;
ALTER TABLE yo_space_requests ADD COLUMN category_id INTEGER REFERENCES yo_categories(id) ON DELETE SET NULL;
CREATE INDEX yo_spaces_category_idx ON yo_spaces(category_id);
CREATE TABLE yo_subscriptions (
  space_id INTEGER NOT NULL REFERENCES yo_spaces(id) ON DELETE CASCADE,
  uid INTEGER NOT NULL REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(space_id,uid)
);
CREATE INDEX yo_subscriptions_uid_idx ON yo_subscriptions(uid,space_id);

INSERT INTO yo_categories(name,name_key) VALUES
  ('Երիտասարդական','երիտասարդական'),
  ('Պատանեկան','պատանեկան'),
  ('Ուսանողական','ուսանողական'),
  ('Մասնագիտական','մասնագիտական'),
  ('Կրթություն և կրթաթոշակներ','կրթություն և կրթաթոշակներ'),
  ('Միջազգային ծրագրեր','միջազգային ծրագրեր'),
  ('Կամավորություն','կամավորություն'),
  ('Դրամաշնորհներ','դրամաշնորհներ'),
  ('Արվեստ և մշակույթ','արվեստ և մշակույթ'),
  ('Գիտություն և տեխնոլոգիաներ','գիտություն և տեխնոլոգիաներ'),
  ('Կարիերա և աշխատանք','կարիերա և աշխատանք'),
  ('Այլ','այլ');
