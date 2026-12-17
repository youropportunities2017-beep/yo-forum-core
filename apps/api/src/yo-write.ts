import { validCategory } from './yo-directory';
import type { Env } from './types/env';
import { topicCapacity } from './yo-governance';
import { permits, type Actor, type Space, type SpaceKind } from './yo-permissions';

// Internal service only. Actor must come from verified, fresh server-side auth.
// Do not mount as HTTP routes until CSRF, ban and session checks are integrated.
export class YoWriteError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}
function requirePermission(ok: boolean): void {
  if (!ok) throw new YoWriteError(403, 'Forbidden');
}
function validId(id: number): boolean { return Number.isSafeInteger(id) && id > 0; }
function clean(value: string, max: number): string {
  if (typeof value !== 'string') throw new YoWriteError(400, 'Invalid text');
  const result = value.trim();
  if (!result || [...result].length > max) throw new YoWriteError(400, 'Invalid text length');
  return result;
}
const now = () => Math.floor(Date.now() / 1000);

export class YoWrite {
  constructor(private readonly db: Env['DB'], private readonly actor: Actor) {}
  private async space(id: number): Promise<Space> {
    if (!validId(id)) throw new YoWriteError(400, 'Invalid space');
    const row = await this.db.prepare('SELECT id, kind, status, visibility FROM yo_spaces WHERE id = ?').bind(id).first<Space>();
    if (!row) throw new YoWriteError(404, 'Space not found');
    return row;
  }
  async createSpace(input: { slug: string; title: string; description?: string; kind: SpaceKind; categoryId?: number|null }): Promise<number> {
    requirePermission(permits('createSpace', this.actor, null));
    if (!['chat', 'topic_chat', 'channel'].includes(input.kind) || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(input.slug)) throw new YoWriteError(400, 'Invalid space');
    const description = input.description ?? '';
    if (typeof description !== 'string' || [...description].length > 2000) throw new YoWriteError(400, 'Invalid description');
    const category=input.categoryId??null;
    if(category!==null&&!validId(category))throw new YoWriteError(400,'Invalid category');
    const row = await this.db.prepare('INSERT INTO yo_spaces (slug,title,description,kind,created_at,category_id) SELECT ?,?,?,?,?,? WHERE '+validCategory+' RETURNING id').bind(input.slug, clean(input.title,120), description, input.kind, now(),category,category,category).first<{id:number}>();
    if (!row) throw new YoWriteError(400, 'Invalid or unavailable category');
    return row.id;
  }
  async createTopic(spaceId: number, title: string, parentId: number | null = null): Promise<number> {
    const space = await this.space(spaceId);
    requirePermission(permits('configureSpace', this.actor, space));
    if (space.kind !== 'topic_chat' || space.status === 'archived') throw new YoWriteError(400, 'Invalid space type or status');
    let parentDepth: number | null = null;
    if (parentId !== null) {
      if (!validId(parentId)) throw new YoWriteError(400, 'Invalid parent');
      const parent = await this.db.prepare("SELECT depth FROM yo_topics WHERE id = ? AND space_id = ? AND status <> 'archived'").bind(parentId,spaceId).first<{depth:number}>();
      if (!parent || parent.depth >= 3) throw new YoWriteError(400, 'Invalid parent or maximum depth');
      parentDepth = parent.depth;
    }
    const row = await this.db.prepare('WITH target(space_id,parent_id,parent_depth,depth,title) AS (VALUES (?,?,?,?,?)) INSERT INTO yo_topics (space_id,parent_id,parent_depth,depth,title) SELECT space_id,parent_id,parent_depth,depth,title FROM target WHERE '+topicCapacity('target.space_id','target.parent_id')+' RETURNING id').bind(spaceId,parentId,parentDepth,(parentDepth ?? 0)+1,clean(title,120)).first<{id:number}>();
    if (!row) throw new YoWriteError(409, 'Topic limit reached');
    return row.id;
  }
  async createMessage(spaceId: number, body: string, topicId: number | null = null, authorMode = 'personal'): Promise<number> {
    const space = await this.space(spaceId);
    // Admin console: publish directly only in public chats with visible topics. Channels and non-public content remain drafts.
    requirePermission(this.actor.gid === 1 && permits('publish',this.actor,space));
    if(authorMode!=='personal'&&authorMode!=='community')throw new YoWriteError(400,'Invalid author mode');
    if (space.kind === 'topic_chat') {
      if (topicId === null || !validId(topicId)) throw new YoWriteError(400,'Topic required');
      const topic = await this.db.prepare("SELECT id FROM yo_topics WHERE id = ? AND space_id = ? AND status <> 'archived'").bind(topicId,spaceId).first();
      if (!topic) throw new YoWriteError(404,'Topic not found');
    } else if (topicId !== null) throw new YoWriteError(400,'Invalid topic');
    const row = await this.db.prepare("WITH RECURSIVE visible(id,depth) AS (SELECT id,depth FROM yo_topics WHERE space_id=? AND parent_id IS NULL AND depth=1 AND status='published' UNION ALL SELECT t.id,t.depth FROM yo_topics t JOIN visible v ON t.parent_id=v.id AND t.depth=v.depth+1 WHERE t.space_id=? AND t.status='published' AND t.depth<=3) INSERT INTO yo_messages (space_id,space_kind,topic_id,author_uid,body,created_at,author_mode,status) SELECT s.id,s.kind,?,?,?,?,?,CASE WHEN s.status='published' AND s.visibility='public' AND (s.kind='chat' OR (s.kind='topic_chat' AND EXISTS(SELECT 1 FROM visible WHERE id=?))) THEN 'published' ELSE 'draft' END FROM yo_spaces s WHERE s.id=? AND s.status<>'archived' RETURNING id").bind(spaceId,spaceId,topicId,this.actor.uid,clean(body,10000),now(),authorMode,topicId,spaceId).first<{id:number}>();
    if (!row) throw new YoWriteError(503,'Write failed');
    return row.id;
  }
}
