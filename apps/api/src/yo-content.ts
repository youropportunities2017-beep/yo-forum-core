import type { Env } from './types/env';
import { topicCapacity } from './yo-governance';
import { permits, type Actor, type Space } from './yo-permissions';
import { YoWriteError } from './yo-write';

// Internal admin-only alpha service. HTTP integration must verify current
// identity, bans and CSRF before constructing the service.
export class YoContent {
  constructor(private readonly db: Env['DB'], private readonly actor: Actor) {}
  private async adminSpace(id: number): Promise<Space> {
    if (!permits('createSpace', this.actor, null)) throw new YoWriteError(403, 'Forbidden');
    if (!Number.isSafeInteger(id) || id <= 0) throw new YoWriteError(400, 'Invalid space');
    const space = await this.db.prepare('SELECT id,kind,status,visibility FROM yo_spaces WHERE id=?').bind(id).first<Space>();
    if (!space) throw new YoWriteError(404, 'Space not found');
    return space;
  }
  private timestamp(): number { return Math.floor(Date.now()/1000); }

  async setSpaceState(id: number, status: Space['status'], visibility: Space['visibility']): Promise<void> {
    await this.adminSpace(id);
    if (!['draft','published','archived'].includes(status) || !['public','private'].includes(visibility)) throw new YoWriteError(400,'Invalid state');
    // Archive always removes public visibility.
    const effectiveVisibility = status === 'published' ? visibility : 'private';
    await this.db.batch([
      this.db.prepare('UPDATE yo_spaces SET status=?,visibility=?,owner_closed=0 WHERE id=?').bind(status,effectiveVisibility,id),
      this.db.prepare('INSERT INTO yo_moderation_log(space_id,actor_uid,action,target_id,created_at) VALUES (?,?,?,?,?)').bind(id,this.actor.uid,'space:'+status+':'+effectiveVisibility,id,this.timestamp()),
    ]);
  }

  async setTopicState(spaceId: number, topicId: number, status: 'draft'|'published'|'archived'): Promise<void> {
    const space = await this.adminSpace(spaceId);
    if (space.kind !== 'topic_chat' || space.status === 'archived') throw new YoWriteError(400,'Invalid space');
    if (!Number.isSafeInteger(topicId) || topicId <= 0 || !['draft','published','archived'].includes(status)) throw new YoWriteError(400,'Invalid topic or state');
    // Public reads independently enforce all ancestor visibility.
    const topic = await this.db.prepare('SELECT id,is_general FROM yo_topics WHERE space_id=? AND id=?').bind(spaceId,topicId).first<{id:number;is_general:number}>();
    if (!topic) throw new YoWriteError(404,'Topic not found');
    if(topic.is_general===1&&status!=='published')throw new YoWriteError(400,'General topic cannot be hidden or archived');
    const guard="t.space_id=? AND t.id=? AND (?='archived' OR t.status<>'archived' OR "+topicCapacity('t.space_id','t.parent_id')+")";
    const result=await this.db.batch([
      this.db.prepare('INSERT INTO yo_moderation_log(space_id,actor_uid,action,target_id,created_at) SELECT t.space_id,?,?,t.id,? FROM yo_topics t WHERE '+guard).bind(this.actor.uid,'topic:'+status,this.timestamp(),spaceId,topicId,status),
      this.db.prepare('UPDATE yo_topics AS t SET status=? WHERE '+guard).bind(status,spaceId,topicId,status),
    ]);
    if(result[0]?.meta.changes!==1||result[1]?.meta.changes!==1)throw new YoWriteError(409,'Topic limit reached');
  }

  async editMessage(spaceId: number, messageId: number, input: {body?: string; status?: 'draft'|'published'|'hidden'|'archived'; pinned?: boolean}): Promise<void> {
    const space = await this.adminSpace(spaceId);
    if (space.status === 'archived') throw new YoWriteError(400,'Archived space');
    if (!Number.isSafeInteger(messageId) || messageId <= 0) throw new YoWriteError(400,'Invalid message');
    if (input.status !== undefined && !['draft','published','hidden','archived'].includes(input.status)) throw new YoWriteError(400,'Invalid state');
    if (input.pinned !== undefined && typeof input.pinned !== 'boolean') throw new YoWriteError(400,'Invalid pin');
    let body: string | null = null;
    if (input.body !== undefined) {
      if (typeof input.body !== 'string') throw new YoWriteError(400,'Invalid body');
      body = input.body.trim();
      if (!body || [...body].length > 10000) throw new YoWriteError(400,'Invalid body');
    }
    if (body === null && input.status === undefined && input.pinned === undefined) throw new YoWriteError(400,'No changes');
    const message = await this.db.prepare('SELECT id FROM yo_messages WHERE id=? AND space_id=?').bind(messageId,spaceId).first();
    if (!message) throw new YoWriteError(404,'Message not found');
    const ts = this.timestamp();
    await this.db.batch([
      this.db.prepare('UPDATE yo_messages SET body=COALESCE(?,body),status=COALESCE(?,status),pinned=COALESCE(?,pinned),edited_at=CASE WHEN ? IS NULL THEN edited_at ELSE ? END WHERE id=? AND space_id=?').bind(body,input.status ?? null,input.pinned === undefined ? null : Number(input.pinned),body,ts,messageId,spaceId),
      this.db.prepare('INSERT INTO yo_moderation_log(space_id,actor_uid,action,target_id,created_at) VALUES (?,?,?,?,?)').bind(spaceId,this.actor.uid,'message:edit',messageId,ts),
    ]);
  }
}
