-- FreeIDX 终态 schema 快照 —— 自动生成，请勿手工编辑
--
-- 生成：pnpm --filter @freeidx/api db:schema:dump
-- 校验：pnpm --filter @freeidx/api db:schema:check（CI 门禁，不一致即红）
--
-- 来源：migrations/*.sql 全量应用后的本地 D1 库（sqlite_master 导出，无数据）
-- 用途：唯一可读的终态事实源。migrations/ 保留为增量历史与升级路径，
--       本文件只描述「全部应用完之后长什么样」，方便零 JOIN 地看懂全库结构。
--
-- 改完迁移后若 check 报「新增/缺失/定义变化」，说明本文件没同步：
--   pnpm --filter @freeidx/api db:apply && pnpm --filter @freeidx/api db:schema:dump
-- 并把 migrations/ 与 schema.sql 一起提交。
--
-- 对象统计：55 表 / 100 索引

-- ===== 表（55）=====
CREATE TABLE bbs_ad_slot (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  position TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'html',
  config TEXT NOT NULL DEFAULT '{}',
  enabled INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  start_date INTEGER NOT NULL DEFAULT 0,
  end_date INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_announcement (
  aid INTEGER PRIMARY KEY AUTOINCREMENT,
  nid INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL DEFAULT '',
  isshow INTEGER NOT NULL DEFAULT 1,
  create_date INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_attach (
  aid INTEGER PRIMARY KEY AUTOINCREMENT,
  tid INTEGER NOT NULL DEFAULT 0,
  pid INTEGER NOT NULL DEFAULT 0,
  uid INTEGER NOT NULL DEFAULT 0,
  filesize INTEGER NOT NULL DEFAULT 0,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  filename TEXT NOT NULL DEFAULT '',
  orgfilename TEXT NOT NULL DEFAULT '',
  filetype TEXT NOT NULL DEFAULT '',
  create_date INTEGER NOT NULL DEFAULT 0,
  comment TEXT NOT NULL DEFAULT '',
  downloads INTEGER NOT NULL DEFAULT 0,
  credits INTEGER NOT NULL DEFAULT 0,
  golds INTEGER NOT NULL DEFAULT 0,
  rmbs INTEGER NOT NULL DEFAULT 0,
  isimage INTEGER NOT NULL DEFAULT 0,
  status INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_cache (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL DEFAULT '',
  expiry INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_card (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL DEFAULT '',
  plan_id INTEGER NOT NULL DEFAULT 0,
  batch_no TEXT NOT NULL DEFAULT '',
  status INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL DEFAULT 0,
  redeemed_uid INTEGER NOT NULL DEFAULT 0,
  redeemed_date INTEGER NOT NULL DEFAULT 0,
  expire_date INTEGER NOT NULL DEFAULT 0,
  redeemed_order_no TEXT NOT NULL DEFAULT ''
);

CREATE TABLE bbs_checkin (
  uid INTEGER NOT NULL,
  day INTEGER NOT NULL,
  exp INTEGER NOT NULL DEFAULT 0,
  gold INTEGER NOT NULL DEFAULT 0,
  rmb INTEGER NOT NULL DEFAULT 0,
  vip_days INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL,
  PRIMARY KEY (uid, day)
);

CREATE TABLE bbs_email_code (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL DEFAULT '',
  scene TEXT NOT NULL DEFAULT '',
  create_date INTEGER NOT NULL DEFAULT 0,
  expiry INTEGER NOT NULL DEFAULT 0,
  used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_favorite (
  uid INTEGER NOT NULL DEFAULT 0,
  tid INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_follow (
  follower_uid INTEGER NOT NULL DEFAULT 0,
  followee_uid INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL DEFAULT 0,
  comment TEXT NOT NULL DEFAULT '',
  show_dynamic INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE bbs_forum (
  fid INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL DEFAULT '',
  rank INTEGER NOT NULL DEFAULT 0,
  threads INTEGER NOT NULL DEFAULT 0,
  todayposts INTEGER NOT NULL DEFAULT 0,
  todaythreads INTEGER NOT NULL DEFAULT 0,
  brief TEXT NOT NULL DEFAULT '',
  announcement TEXT NOT NULL DEFAULT '',
  accesson INTEGER NOT NULL DEFAULT 0,
  orderby INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL DEFAULT 0,
  icon INTEGER NOT NULL DEFAULT 0,
  moduids TEXT NOT NULL DEFAULT '',
  seo_title TEXT NOT NULL DEFAULT '',
  seo_keywords TEXT NOT NULL DEFAULT '',
  icon_file TEXT NOT NULL DEFAULT '',
  icon_time INTEGER NOT NULL DEFAULT 0,
  thread_check INTEGER NOT NULL DEFAULT 0,
  post_check INTEGER NOT NULL DEFAULT 0,
  edit_check INTEGER NOT NULL DEFAULT 0,
  parent_fid INTEGER NOT NULL DEFAULT 0,
  lang TEXT NOT NULL DEFAULT '',
  name_i18n TEXT NOT NULL DEFAULT '',
  brief_i18n TEXT NOT NULL DEFAULT '',
  announcement_i18n TEXT NOT NULL DEFAULT '',
  seo_title_i18n TEXT NOT NULL DEFAULT '',
  seo_keywords_i18n TEXT NOT NULL DEFAULT '',
  icon_show INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE bbs_forum_access (
  fid INTEGER NOT NULL DEFAULT 0,
  gid INTEGER NOT NULL DEFAULT 0,
  allowread INTEGER NOT NULL DEFAULT 0,
  allowthread INTEGER NOT NULL DEFAULT 0,
  allowpost INTEGER NOT NULL DEFAULT 0,
  allowattach INTEGER NOT NULL DEFAULT 0,
  allowdown INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (fid, gid)
);

CREATE TABLE bbs_group (
  gid INTEGER PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  creditsfrom INTEGER NOT NULL DEFAULT 0,
  creditsto INTEGER NOT NULL DEFAULT 0,
  allowread INTEGER NOT NULL DEFAULT 0,
  allowthread INTEGER NOT NULL DEFAULT 0,
  allowpost INTEGER NOT NULL DEFAULT 0,
  allowattach INTEGER NOT NULL DEFAULT 0,
  allowdown INTEGER NOT NULL DEFAULT 0,
  allowtop INTEGER NOT NULL DEFAULT 0,
  allowupdate INTEGER NOT NULL DEFAULT 0,
  allowdelete INTEGER NOT NULL DEFAULT 0,
  allowmove INTEGER NOT NULL DEFAULT 0,
  allowbanuser INTEGER NOT NULL DEFAULT 0,
  allowdeleteuser INTEGER NOT NULL DEFAULT 0,
  allowviewip INTEGER NOT NULL DEFAULT 0,
  thread_check INTEGER NOT NULL DEFAULT 0,
  post_check INTEGER NOT NULL DEFAULT 0,
  edit_check INTEGER NOT NULL DEFAULT 0,
  see_check INTEGER NOT NULL DEFAULT 0,
  allowsell INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_kv (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL DEFAULT '',
  expiry INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_like (
  uid INTEGER NOT NULL DEFAULT 0,
  tid INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_mcp_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid INTEGER NOT NULL DEFAULT 0,
  token_id INTEGER NOT NULL DEFAULT 0,
  tool TEXT NOT NULL DEFAULT '',
  ok INTEGER NOT NULL DEFAULT 0,
  ms INTEGER NOT NULL DEFAULT 0,
  ip_hash TEXT NOT NULL DEFAULT '',
  create_date INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_mcp_token (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid INTEGER NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  token_prefix TEXT NOT NULL DEFAULT '',
  token_hash TEXT NOT NULL,
  scopes TEXT NOT NULL DEFAULT 'read',
  expire_at INTEGER NOT NULL DEFAULT 0,
  last_used_at INTEGER NOT NULL DEFAULT 0,
  revoked INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_modlog (
  logid INTEGER PRIMARY KEY AUTOINCREMENT,
  uid INTEGER NOT NULL DEFAULT 0,
  tid INTEGER NOT NULL DEFAULT 0,
  pid INTEGER NOT NULL DEFAULT 0,
  subject TEXT NOT NULL DEFAULT '',
  comment TEXT NOT NULL DEFAULT '',
  rmbs INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL DEFAULT 0,
  action TEXT NOT NULL DEFAULT ''
);

CREATE TABLE bbs_mypost (
  uid INTEGER NOT NULL DEFAULT 0,
  tid INTEGER NOT NULL DEFAULT 0,
  pid INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (uid, pid)
);

CREATE TABLE bbs_mythread (
  uid INTEGER NOT NULL DEFAULT 0,
  tid INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (uid, tid)
);

CREATE TABLE bbs_notice (
  nid INTEGER PRIMARY KEY AUTOINCREMENT,
  fromuid INTEGER NOT NULL DEFAULT 0,
  recvuid INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL DEFAULT 0,
  isread INTEGER NOT NULL DEFAULT 0,
  type INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL DEFAULT ''
);

CREATE TABLE bbs_order (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL DEFAULT '',
  uid INTEGER NOT NULL DEFAULT 0,
  plan_id INTEGER NOT NULL DEFAULT 0,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'CNY',
  status TEXT NOT NULL DEFAULT 'pending',
  provider TEXT NOT NULL DEFAULT '',
  provider_ref TEXT NOT NULL DEFAULT '',
  created_date INTEGER NOT NULL DEFAULT 0,
  paid_date INTEGER NOT NULL DEFAULT 0,
  fulfilled_date INTEGER NOT NULL DEFAULT 0,
  plan_duration_days INTEGER NOT NULL DEFAULT -1,
  plan_credits INTEGER NOT NULL DEFAULT -1,
  plan_gid INTEGER NOT NULL DEFAULT -1
);

CREATE TABLE bbs_paylist (
  plid INTEGER PRIMARY KEY AUTOINCREMENT,
  tid INTEGER NOT NULL DEFAULT 0,
  uid INTEGER NOT NULL DEFAULT 0,
  num INTEGER NOT NULL DEFAULT 0,
  credit_type INTEGER NOT NULL DEFAULT 0,
  type INTEGER NOT NULL DEFAULT 0,
  rate INTEGER NOT NULL DEFAULT 0,
  paytime INTEGER NOT NULL DEFAULT 0,
  nonce TEXT NOT NULL DEFAULT ''
);

CREATE TABLE bbs_point_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid INTEGER NOT NULL DEFAULT 0,
  change INTEGER NOT NULL DEFAULT 0,
  balance INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT '',
  biz_key TEXT NOT NULL DEFAULT '',
  create_date INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_post (
  pid INTEGER PRIMARY KEY AUTOINCREMENT,
  tid INTEGER NOT NULL DEFAULT 0,
  uid INTEGER NOT NULL DEFAULT 0,
  isfirst INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL DEFAULT 0,
  userip INTEGER NOT NULL DEFAULT 0,
  images INTEGER NOT NULL DEFAULT 0,
  files INTEGER NOT NULL DEFAULT 0,
  doctype INTEGER NOT NULL DEFAULT 0,
  quotepid INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL DEFAULT '',
  message_fmt TEXT NOT NULL DEFAULT '',
  ok INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE bbs_post_like (
  uid INTEGER NOT NULL DEFAULT 0,
  pid INTEGER NOT NULL DEFAULT 0,
  tid INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_queue (
  queueid INTEGER NOT NULL DEFAULT 0,
  v INTEGER NOT NULL DEFAULT 0,
  expiry INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (queueid, v)
);

CREATE TABLE bbs_runtime (
  k TEXT PRIMARY KEY,
  v INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_session (
  sid TEXT PRIMARY KEY,
  uid INTEGER NOT NULL DEFAULT 0,
  fid INTEGER NOT NULL DEFAULT 0,
  url TEXT NOT NULL DEFAULT '',
  ip INTEGER NOT NULL DEFAULT 0,
  useragent TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL DEFAULT '',
  last_date INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_table_day (
  year INTEGER NOT NULL DEFAULT 0,
  month INTEGER NOT NULL DEFAULT 0,
  day INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL DEFAULT 0,
  "table" TEXT NOT NULL DEFAULT '',
  maxid INTEGER NOT NULL DEFAULT 0,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (year, month, day, "table")
);

CREATE TABLE bbs_thread (
  tid INTEGER PRIMARY KEY AUTOINCREMENT,
  fid INTEGER NOT NULL DEFAULT 0,
  top INTEGER NOT NULL DEFAULT 0,
  digest INTEGER NOT NULL DEFAULT 0,
  uid INTEGER NOT NULL DEFAULT 0,
  username TEXT NOT NULL DEFAULT '',
  avatar INTEGER NOT NULL DEFAULT 0,
  userip INTEGER NOT NULL DEFAULT 0,
  subject TEXT NOT NULL DEFAULT '',
  create_date INTEGER NOT NULL DEFAULT 0,
  last_date INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  posts INTEGER NOT NULL DEFAULT 0,
  images INTEGER NOT NULL DEFAULT 0,
  files INTEGER NOT NULL DEFAULT 0,
  mods INTEGER NOT NULL DEFAULT 0,
  closed INTEGER NOT NULL DEFAULT 0,
  firstpid INTEGER NOT NULL DEFAULT 0,
  lastuid INTEGER NOT NULL DEFAULT 0,
  lastusername TEXT NOT NULL DEFAULT '',
  lastpid INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 1,
  content_buy INTEGER NOT NULL DEFAULT 0,
  content_buy_type INTEGER NOT NULL DEFAULT 1,
  tags TEXT NOT NULL DEFAULT '',
  image_urls TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT ''
);

CREATE TABLE bbs_thread_top (
  tid INTEGER PRIMARY KEY,
  fid INTEGER NOT NULL DEFAULT 0,
  top INTEGER NOT NULL DEFAULT 0,
  top_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_user (
  uid INTEGER PRIMARY KEY AUTOINCREMENT,
  gid INTEGER NOT NULL DEFAULT 0,
  email TEXT NOT NULL DEFAULT '',
  username TEXT NOT NULL DEFAULT '',
  realname TEXT NOT NULL DEFAULT '',
  idnumber TEXT NOT NULL DEFAULT '',
  password TEXT NOT NULL DEFAULT '',
  password_sms TEXT NOT NULL DEFAULT '',
  salt TEXT NOT NULL DEFAULT '',
  mobile TEXT NOT NULL DEFAULT '',
  qq TEXT NOT NULL DEFAULT '',
  threads INTEGER NOT NULL DEFAULT 0,
  posts INTEGER NOT NULL DEFAULT 0,
  credits INTEGER NOT NULL DEFAULT 0,
  golds INTEGER NOT NULL DEFAULT 0,
  rmbs INTEGER NOT NULL DEFAULT 0,
  create_ip INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL DEFAULT 0,
  login_ip INTEGER NOT NULL DEFAULT 0,
  login_date INTEGER NOT NULL DEFAULT 0,
  logins INTEGER NOT NULL DEFAULT 0,
  avatar INTEGER NOT NULL DEFAULT 0,
  token_version INTEGER NOT NULL DEFAULT 0,
  vip_expire_at INTEGER NOT NULL DEFAULT 0,
  vip_from_gid INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 1,
  v TEXT NOT NULL DEFAULT '0',
  avatar_auto TEXT NOT NULL DEFAULT '0',
  bgimg TEXT NOT NULL DEFAULT '0',
  ban_scope INTEGER NOT NULL DEFAULT 0,
  ban_until INTEGER NOT NULL DEFAULT 0,
  ban_reason TEXT NOT NULL DEFAULT '',
  ban_at INTEGER NOT NULL DEFAULT 0,
  ban_by INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_user_ban (
  bid INTEGER PRIMARY KEY AUTOINCREMENT,
  uid INTEGER NOT NULL DEFAULT 0,
  scope INTEGER NOT NULL DEFAULT 1,
  reason TEXT NOT NULL DEFAULT '',
  operator_uid INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL DEFAULT 0,
  expire_date INTEGER NOT NULL DEFAULT 0,
  lifted_at INTEGER NOT NULL DEFAULT 0,
  lifted_by INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE bbs_user_pay (
  cid INTEGER PRIMARY KEY AUTOINCREMENT,
  uid INTEGER NOT NULL DEFAULT 0,
  status INTEGER NOT NULL DEFAULT 0,
  num INTEGER NOT NULL DEFAULT 0,
  type INTEGER NOT NULL DEFAULT 1,
  credit_type INTEGER NOT NULL DEFAULT 1,
  code TEXT NOT NULL DEFAULT '',
  time INTEGER NOT NULL DEFAULT 0,
  nonce TEXT NOT NULL DEFAULT ''
);

CREATE TABLE bbs_v_apply (
  uid INTEGER PRIMARY KEY,
  create_time INTEGER NOT NULL DEFAULT 0,
  v TEXT NOT NULL DEFAULT '',
  v_info TEXT NOT NULL DEFAULT '',
  v_file TEXT NOT NULL DEFAULT '',
  status INTEGER NOT NULL DEFAULT 0,
  remark TEXT NOT NULL DEFAULT '',
  nonce TEXT NOT NULL DEFAULT ''
);

CREATE TABLE bbs_vip_plan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL DEFAULT '',
  duration_days INTEGER NOT NULL DEFAULT 0,
  price_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'CNY',
  perks TEXT NOT NULL DEFAULT '{}',
  enabled INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  create_date INTEGER NOT NULL DEFAULT 0,
  gid INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE yo_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 80),
  name_key TEXT NOT NULL UNIQUE CHECK(length(name_key)>0),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1))
);

CREATE TABLE yo_global_moderators (
  uid INTEGER PRIMARY KEY REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  assigned_by INTEGER REFERENCES bbs_user(uid) ON DELETE SET NULL,
  assigned_at INTEGER NOT NULL
);

CREATE TABLE yo_governance_settings (
  id INTEGER PRIMARY KEY CHECK(id=1),
  global_moderator_limit INTEGER NOT NULL DEFAULT 10 CHECK(global_moderator_limit BETWEEN 0 AND 1000),
  community_moderator_limit INTEGER NOT NULL DEFAULT 5 CHECK(community_moderator_limit BETWEEN 0 AND 1000),
  member_space_limit INTEGER NOT NULL DEFAULT 3 CHECK(member_space_limit BETWEEN 0 AND 1000),
  root_topic_limit INTEGER NOT NULL DEFAULT 50 CHECK(root_topic_limit BETWEEN 0 AND 1000),
  child_topic_limit INTEGER NOT NULL DEFAULT 20 CHECK(child_topic_limit BETWEEN 0 AND 1000)
);

CREATE TABLE yo_member_accounts (
  uid INTEGER PRIMARY KEY REFERENCES bbs_user(uid) ON DELETE CASCADE,
  handle TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK(length(handle) BETWEEN 3 AND 24),
  password_hash TEXT NOT NULL,
  recovery_hash TEXT NOT NULL UNIQUE CHECK(length(recovery_hash)=64 AND recovery_hash NOT GLOB '*[^0-9a-f]*'),
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','active','rejected','suspended')),
  session_version INTEGER NOT NULL DEFAULT 0 CHECK(session_version>=0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE yo_member_sessions (
  token_hash TEXT PRIMARY KEY CHECK(length(token_hash)=64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
  uid INTEGER NOT NULL REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK(version>=0),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE yo_member_settings (
  id INTEGER PRIMARY KEY CHECK(id=1),
  registration_open INTEGER NOT NULL DEFAULT 0 CHECK(registration_open IN (0,1)),
  posting_open INTEGER NOT NULL DEFAULT 0 CHECK(posting_open IN (0,1))
);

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
  reply_to INTEGER REFERENCES yo_messages(id) ON DELETE SET NULL,
  author_mode TEXT NOT NULL DEFAULT 'personal' CHECK(author_mode IN ('personal','community')),
  CHECK((space_kind = 'topic_chat' AND topic_id IS NOT NULL) OR (space_kind IN ('chat','channel') AND topic_id IS NULL)),
  FOREIGN KEY(space_id, space_kind) REFERENCES yo_spaces(id, kind),
  FOREIGN KEY(space_id, topic_id) REFERENCES yo_topics(space_id, id)
);

CREATE TABLE yo_moderation_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id INTEGER NOT NULL REFERENCES yo_spaces(id),
  actor_uid INTEGER REFERENCES bbs_user(uid) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_id INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE yo_owner_appointments (
  space_id INTEGER NOT NULL,
  uid INTEGER NOT NULL,
  appointed_by INTEGER NOT NULL REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  PRIMARY KEY(space_id,uid),
  FOREIGN KEY(space_id,uid) REFERENCES yo_space_roles(space_id,uid) ON DELETE CASCADE
);

CREATE TABLE yo_reactions (
  message_id INTEGER NOT NULL REFERENCES yo_messages(id) ON DELETE CASCADE,
  uid INTEGER NOT NULL REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  reaction TEXT NOT NULL CHECK(reaction IN ('like','heart','thanks','celebrate')),
  PRIMARY KEY(message_id,uid)
);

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

CREATE TABLE yo_space_owners (
  space_id INTEGER PRIMARY KEY REFERENCES yo_spaces(id) ON DELETE CASCADE,
  uid INTEGER NOT NULL REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  assigned_at INTEGER NOT NULL
);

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
  reviewer_uid INTEGER REFERENCES bbs_user(uid) ON DELETE SET NULL,
  category_id INTEGER REFERENCES yo_categories(id) ON DELETE SET NULL
);

CREATE TABLE yo_space_roles (
  space_id INTEGER NOT NULL REFERENCES yo_spaces(id),
  uid INTEGER NOT NULL REFERENCES bbs_user(uid) ON DELETE CASCADE,
  can_moderate INTEGER NOT NULL DEFAULT 0 CHECK(can_moderate IN (0,1)),
  can_publish INTEGER NOT NULL DEFAULT 0 CHECK(can_publish IN (0,1)),
  PRIMARY KEY(space_id, uid)
);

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
  category_id INTEGER REFERENCES yo_categories(id) ON DELETE SET NULL,
  owner_closed INTEGER NOT NULL DEFAULT 0 CHECK(owner_closed IN (0,1)),
  topic_requests_open INTEGER NOT NULL DEFAULT 0 CHECK(topic_requests_open IN (0,1)),
  UNIQUE(id, kind)
);

CREATE TABLE yo_subscriptions (
  space_id INTEGER NOT NULL REFERENCES yo_spaces(id) ON DELETE CASCADE,
  uid INTEGER NOT NULL REFERENCES yo_member_accounts(uid) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(space_id,uid)
);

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
  is_general INTEGER NOT NULL DEFAULT 0 CHECK(is_general IN (0,1)),
  topic_pinned INTEGER NOT NULL DEFAULT 0 CHECK(topic_pinned IN (0,1)),
  topic_closed INTEGER NOT NULL DEFAULT 0 CHECK(topic_closed IN (0,1)),
  source_request_id INTEGER,
  CHECK((depth = 1 AND parent_id IS NULL AND parent_depth IS NULL) OR (depth > 1 AND parent_id IS NOT NULL AND parent_depth IS NOT NULL AND parent_depth = depth - 1)),
  UNIQUE(space_id, id),
  UNIQUE(space_id, id, depth),
  FOREIGN KEY(space_id, space_kind) REFERENCES yo_spaces(id, kind),
  FOREIGN KEY(space_id, parent_id, parent_depth) REFERENCES yo_topics(space_id, id, depth)
);

-- ===== 索引（100）=====
CREATE INDEX bbs_ad_slot_position ON bbs_ad_slot (position, enabled, sort);

CREATE INDEX bbs_announcement_isshow ON bbs_announcement (isshow, aid);

CREATE INDEX bbs_attach_pid ON bbs_attach (pid);

CREATE INDEX bbs_attach_status_date ON bbs_attach (status, create_date);

CREATE INDEX bbs_attach_tid ON bbs_attach (tid);

CREATE INDEX bbs_attach_uid ON bbs_attach (uid);

CREATE INDEX bbs_card_batch ON bbs_card (batch_no, status);

CREATE UNIQUE INDEX bbs_card_code ON bbs_card (code);

CREATE INDEX bbs_email_code_email_scene ON bbs_email_code (email, scene, id);

CREATE INDEX bbs_favorite_tid_date ON bbs_favorite (tid, create_date DESC);

CREATE INDEX bbs_favorite_uid ON bbs_favorite (uid);

CREATE UNIQUE INDEX bbs_favorite_uid_tid ON bbs_favorite (uid, tid);

CREATE INDEX bbs_follow_followee ON bbs_follow (followee_uid);

CREATE UNIQUE INDEX bbs_follow_pair ON bbs_follow (follower_uid, followee_uid);

CREATE INDEX bbs_forum_parent ON bbs_forum (parent_fid);

CREATE INDEX bbs_forum_rank ON bbs_forum (rank);

CREATE INDEX bbs_like_tid ON bbs_like (tid);

CREATE UNIQUE INDEX bbs_like_uid_tid ON bbs_like (uid, tid);

CREATE INDEX bbs_mcp_audit_date ON bbs_mcp_audit (create_date DESC);

CREATE INDEX bbs_mcp_audit_tool ON bbs_mcp_audit (tool, create_date DESC);

CREATE UNIQUE INDEX bbs_mcp_token_hash ON bbs_mcp_token (token_hash);

CREATE INDEX bbs_mcp_token_uid ON bbs_mcp_token (uid, create_date DESC);

CREATE INDEX bbs_modlog_tid ON bbs_modlog (tid);

CREATE INDEX bbs_modlog_uid_logid ON bbs_modlog (uid, logid);

CREATE INDEX bbs_mypost_tid ON bbs_mypost (tid);

CREATE INDEX bbs_mythread_tid ON bbs_mythread (tid);

CREATE INDEX bbs_notice_recvuid ON bbs_notice (recvuid, isread);

CREATE INDEX bbs_notice_recvuid_nid ON bbs_notice (recvuid, nid DESC);

CREATE INDEX bbs_notice_recvuid_type ON bbs_notice (recvuid, type);

CREATE UNIQUE INDEX bbs_order_no ON bbs_order (order_no);

CREATE UNIQUE INDEX bbs_order_provider_ref ON bbs_order (provider_ref) WHERE provider_ref <> '';

CREATE INDEX bbs_order_status ON bbs_order (status, created_date);

CREATE INDEX bbs_order_uid ON bbs_order (uid, id);

CREATE INDEX bbs_paylist_nonce ON bbs_paylist (uid, nonce);

CREATE UNIQUE INDEX bbs_paylist_plid_tid ON bbs_paylist (plid, tid);

CREATE INDEX bbs_paylist_tid ON bbs_paylist (tid);

CREATE UNIQUE INDEX bbs_paylist_tid_uid ON bbs_paylist (tid, uid) WHERE type = 1;

CREATE INDEX bbs_paylist_uid ON bbs_paylist (uid, paytime);

CREATE UNIQUE INDEX bbs_point_log_biz ON bbs_point_log (uid, biz_key) WHERE biz_key <> '';

CREATE INDEX bbs_point_log_uid ON bbs_point_log (uid, id);

CREATE INDEX bbs_post_like_pid ON bbs_post_like (pid);

CREATE INDEX bbs_post_like_tid ON bbs_post_like (tid);

CREATE UNIQUE INDEX bbs_post_like_uid_pid ON bbs_post_like (uid, pid);

CREATE INDEX bbs_post_ok_pid ON bbs_post (ok, pid);

CREATE INDEX bbs_post_quotepid ON bbs_post (quotepid, create_date);

CREATE INDEX bbs_post_tid_pid ON bbs_post (tid, pid);

CREATE INDEX bbs_post_uid ON bbs_post (uid);

CREATE INDEX bbs_queue_expiry ON bbs_queue (expiry);

CREATE INDEX bbs_session_fid ON bbs_session (fid);

CREATE INDEX bbs_session_last_date ON bbs_session (last_date);

CREATE INDEX bbs_session_uid_last_date ON bbs_session (uid, last_date);

CREATE INDEX bbs_thread_fid_digest ON bbs_thread (fid, digest, tid);

CREATE INDEX bbs_thread_fid_lastpid ON bbs_thread (fid, lastpid);

CREATE INDEX bbs_thread_fid_ok_views ON bbs_thread (fid, ok, views DESC);

CREATE INDEX bbs_thread_fid_tid ON bbs_thread (fid, tid);

CREATE INDEX bbs_thread_lang_lastpid ON bbs_thread (lang, lastpid);

CREATE INDEX bbs_thread_lang_tid ON bbs_thread (lang, tid);

CREATE INDEX bbs_thread_ok_tid ON bbs_thread (ok, tid);

CREATE INDEX bbs_thread_ok_views ON bbs_thread (ok, views DESC);

CREATE INDEX bbs_thread_top_fid_top ON bbs_thread_top (fid, top);

CREATE INDEX bbs_thread_top_top_tid ON bbs_thread_top (top, tid);

CREATE INDEX bbs_thread_uid ON bbs_thread (uid);

CREATE INDEX bbs_user_ban_uid ON bbs_user_ban (uid, create_date DESC);

CREATE INDEX bbs_user_ban_until ON bbs_user (ban_until) WHERE ban_scope > 0;

CREATE UNIQUE INDEX bbs_user_email ON bbs_user (email);

CREATE INDEX bbs_user_gid ON bbs_user (gid);

CREATE INDEX bbs_user_ok_credits ON bbs_user (ok, credits DESC, uid ASC);

CREATE INDEX bbs_user_ok_golds ON bbs_user (ok, golds DESC, uid ASC);

CREATE INDEX bbs_user_ok_posts ON bbs_user (ok, posts DESC, uid ASC);

CREATE INDEX bbs_user_ok_rmbs ON bbs_user (ok, rmbs DESC, uid ASC);

CREATE INDEX bbs_user_ok_threads ON bbs_user (ok, threads DESC, uid ASC);

CREATE INDEX bbs_user_ok_uid ON bbs_user (ok, uid);

CREATE INDEX bbs_user_pay_nonce ON bbs_user_pay (uid, nonce);

CREATE INDEX bbs_user_pay_uid ON bbs_user_pay (uid, time);

CREATE INDEX bbs_user_pay_uid_type ON bbs_user_pay (uid, type, time);

CREATE UNIQUE INDEX bbs_user_username ON bbs_user (username);

CREATE INDEX bbs_v_apply_nonce ON bbs_v_apply (uid, nonce);

CREATE INDEX bbs_v_apply_status ON bbs_v_apply (status, create_time);

CREATE INDEX idx_card_redeemed_order ON bbs_card(redeemed_order_no);

CREATE INDEX yo_log_space_idx ON yo_moderation_log(space_id, id);

CREATE INDEX yo_member_sessions_uid_idx ON yo_member_sessions(uid,expires_at);

CREATE INDEX yo_member_state_idx ON yo_member_accounts(state,uid);

CREATE INDEX yo_messages_feed_idx ON yo_messages(space_id, topic_id, status, id);

CREATE INDEX yo_messages_pinned_idx ON yo_messages(space_id,topic_id,status,pinned,id);

CREATE INDEX yo_reactions_uid_idx ON yo_reactions(uid,message_id);

CREATE INDEX yo_reports_state_idx ON yo_message_reports(state,id);

CREATE INDEX yo_role_invites_inbox_idx ON yo_role_invites(invitee_uid,state,id);

CREATE INDEX yo_role_invites_space_idx ON yo_role_invites(space_id,state,id);

CREATE INDEX yo_roles_user_idx ON yo_space_roles(uid, space_id);

CREATE INDEX yo_space_owners_uid_idx ON yo_space_owners(uid,space_id);

CREATE INDEX yo_space_requests_state_idx ON yo_space_requests(status,id);

CREATE INDEX yo_space_requests_user_idx ON yo_space_requests(requester_uid,status,id);

CREATE INDEX yo_spaces_category_idx ON yo_spaces(category_id);

CREATE INDEX yo_spaces_public_idx ON yo_spaces(visibility, status, sort_order, id);

CREATE INDEX yo_subscriptions_uid_idx ON yo_subscriptions(uid,space_id);

CREATE INDEX yo_topic_requests_queue_idx ON yo_topic_requests(space_id,status,id);

CREATE INDEX yo_topic_requests_user_idx ON yo_topic_requests(requester_uid,status,id);

CREATE UNIQUE INDEX yo_topics_general_idx ON yo_topics(space_id) WHERE is_general=1;

CREATE UNIQUE INDEX yo_topics_request_idx ON yo_topics(source_request_id) WHERE source_request_id IS NOT NULL;

CREATE INDEX yo_topics_space_idx ON yo_topics(space_id, parent_id, status, sort_order, id);
