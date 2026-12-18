import { Hono, type Context } from 'hono';
import { Code, GroupId } from '@freeidx/shared';
import { AppError, ok } from '../../middleware/envelope';
import { loadViewer } from '../../core/loaders';
import { adminUidOf, core, readJsonObject, type ReadEnv } from '../shared';

type Ctx = Context<ReadEnv>;
type State = 'requested' | 'invited' | 'active' | 'declined' | 'withdrawn' | 'revoked';
type Actor = 'member' | 'administrator';
type Transition = { from: State; to: State };

/** Membership is voluntary in both directions; approval is never inferred from an invitation or request. */
export function membershipTransition(actor: Actor, action: string): Transition | undefined {
  if (actor === 'member') {
    switch (action) {
      case 'accept': return { from: 'invited', to: 'active' };
      case 'decline': return { from: 'invited', to: 'declined' };
      case 'cancel': return { from: 'requested', to: 'withdrawn' };
      case 'leave': return { from: 'active', to: 'withdrawn' };
    }
  } else {
    switch (action) {
      case 'approve': return { from: 'requested', to: 'active' };
      case 'reject': return { from: 'requested', to: 'declined' };
      case 'cancel': return { from: 'invited', to: 'revoked' };
      case 'remove': return { from: 'active', to: 'revoked' };
    }
  }
  return undefined;
}

const enabled = (c: Ctx) => c.env.COMMUNITY_MEMBERSHIP_PILOT === '1';
const now = () => Math.floor(Date.now() / 1000);
const denied = () => new AppError(Code.NO_PERMISSION, 'Community membership is unavailable.');
const invalid = () => new AppError(Code.VALIDATION_ERROR, 'This membership action is not available.');
function requirePilot(c: Ctx): void {
  if (!enabled(c)) throw denied();
}
function id(raw: unknown): number {
  const v = Number(raw);
  if (!Number.isSafeInteger(v) || v <= 0) throw invalid();
  return v;
}
async function memberUid(c: Ctx): Promise<number> {
  requirePilot(c);
  const { db, cache } = core(c);
  const v = await loadViewer(cache, db, c);
  if (v.uid <= 0 || v.gid < GroupId.LEVEL1 || v.ok !== 1) throw denied();
  return v.uid;
}
async function administratorUid(c: Ctx): Promise<number> {
  requirePilot(c);
  const uid = await adminUidOf(c);
  if (uid <= 0) throw denied();
  return uid;
}
async function assertCommunity(c: Ctx, fid: number): Promise<void> {
  const row = await core(c).db.prepare<{ fid: number }>(
    'SELECT fid FROM bbs_forum WHERE fid=? AND membership_on=1 AND accesson=1',
  ).bind(fid).first();
  if (!row) throw denied();
}
async function createPending(c: Ctx, fid: number, uid: number, state: 'requested' | 'invited', actorUid: number) {
  await assertCommunity(c, fid);
  const ts = now();
  // No repeated invitations after a decline; no automatic membership when the opposite request already exists.
  const row = await core(c).db.prepare<{ uid: number }>(
    "INSERT INTO bbs_forum_member (fid,uid,state,created_at,updated_at,updated_by) SELECT ?,uid,?,?,?,? FROM bbs_user WHERE uid=? AND gid>=100 AND ok=1 ON CONFLICT(fid,uid) DO NOTHING RETURNING uid",
  ).bind(fid, state, ts, ts, actorUid, uid).first();
  if (!row) throw invalid();
  return ok(c, 'ok', { data: { state } });
}
async function changeState(c: Ctx, fid: number, uid: number, actor: Actor, actorUid: number, action: string) {
  await assertCommunity(c, fid);
  const tr = membershipTransition(actor, action);
  if (!tr) throw invalid();
  const row = await core(c).db.prepare<{ state: State }>(
    'UPDATE bbs_forum_member SET state=?,updated_at=?,updated_by=? WHERE fid=? AND uid=? AND state=? RETURNING state',
  ).bind(tr.to, now(), actorUid, fid, uid, tr.from).first();
  if (!row) throw invalid();
  return ok(c, 'ok', { data: { state: row.state } });
}

export function communityMembershipRoutes(): Hono<ReadEnv> {
  const app = new Hono<ReadEnv>();

  // Pilot communities explicitly opt in to showing their name to registered, approved accounts.
  app.get('/api/my/community-memberships', async (c) => {
    c.header('Cache-Control', 'no-store');
    if (!enabled(c)) return ok(c, 'ok', { data: { enabled: false, list: [] } });
    const uid = await memberUid(c);
    const rows = await core(c).db.prepare<{ fid: number; name: string; brief: string; state: State | null }>(
      'SELECT f.fid,f.name,f.brief,m.state FROM bbs_forum f LEFT JOIN bbs_forum_member m ON m.fid=f.fid AND m.uid=? WHERE f.membership_on=1 AND f.accesson=1 ORDER BY f.rank,f.fid LIMIT 100',
    ).bind(uid).all();
    return ok(c, 'ok', { data: { enabled: true, list: rows.results } });
  });
  app.post('/api/my/community-memberships/:fid', async (c) => {
    const uid = await memberUid(c);
    const fid = id(c.req.param('fid'));
    const b = await readJsonObject(c);
    const action = String(b.action ?? '');
    return action === 'request'
      ? createPending(c, fid, uid, 'requested', uid)
      : changeState(c, fid, uid, 'member', uid, action);
  });

  // Admin routes use the existing adminGuard at /api/admin/*; ordinary users cannot manage others' requests.
  app.get('/api/admin/forums/:fid/memberships', async (c) => {
    c.header('Cache-Control', 'no-store');
    if (!enabled(c)) return ok(c, 'ok', { data: { enabled: false, active: false, list: [] } });
    await administratorUid(c);
    const fid = id(c.req.param('fid'));
    const f = await core(c).db.prepare<{ membership_on: number; accesson: number }>(
      'SELECT membership_on,accesson FROM bbs_forum WHERE fid=?',
    ).bind(fid).first();
    if (!f || f.accesson !== 1) throw denied();
    const rows = f.membership_on ? await core(c).db.prepare<{ uid: number; username: string; state: State }>(
      'SELECT m.uid,u.username,m.state FROM bbs_forum_member m JOIN bbs_user u ON u.uid=m.uid WHERE m.fid=? ORDER BY m.updated_at DESC LIMIT 100',
    ).bind(fid).all() : null;
    return ok(c, 'ok', { data: { enabled: true, active: !!f.membership_on, list: rows?.results ?? [] } });
  });
  app.post('/api/admin/forums/:fid/memberships/enable', async (c) => {
    await administratorUid(c);
    const { db, cache } = core(c);
    const fid = id(c.req.param('fid'));
    // Restrict this pilot to new empty, standalone, already-closed forums.
    const updated = await db.prepare<{ fid: number }>(
      'UPDATE bbs_forum SET membership_on=1 WHERE fid=? AND accesson=1 AND membership_on=0 AND parent_fid=0 AND NOT EXISTS (SELECT 1 FROM bbs_thread WHERE fid=bbs_forum.fid) AND NOT EXISTS (SELECT 1 FROM bbs_forum AS child WHERE child.parent_fid=bbs_forum.fid) AND NOT EXISTS (SELECT 1 FROM bbs_forum_access a WHERE a.fid=bbs_forum.fid AND a.gid<>1 AND (a.allowread=1 OR a.allowthread=1 OR a.allowpost=1)) RETURNING fid',
    ).bind(fid).first();
    if (!updated) throw invalid();
    await cache.del('forumlist');
    return ok(c, 'ok', { data: { active: true } });
  });
  app.post('/api/admin/forums/:fid/memberships/invite', async (c) => {
    const actorUid = await administratorUid(c);
    const fid = id(c.req.param('fid'));
    await assertCommunity(c, fid);
    const b = await readJsonObject(c);
    const username = String(b.username ?? '').trim().slice(0, 64);
    if (!username) throw invalid();
    // Exact public username only. No personal data or message body is collected or sent.
    const u = await core(c).db.prepare<{ uid: number }>(
      'SELECT uid FROM bbs_user WHERE username=? AND gid>=100 AND ok=1',
    ).bind(username).first();
    if (!u) throw invalid();
    return createPending(c, fid, Number(u.uid), 'invited', actorUid);
  });
  app.post('/api/admin/forums/:fid/memberships/:uid', async (c) => {
    const actorUid = await administratorUid(c);
    const fid = id(c.req.param('fid'));
    const uid = id(c.req.param('uid'));
    const b = await readJsonObject(c);
    return changeState(c, fid, uid, 'administrator', actorUid, String(b.action ?? ''));
  });
  return app;
}
