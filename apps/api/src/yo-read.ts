import { subscriberCount } from './yo-directory';
import type { Env } from './types/env';

// Read-only YO Alpha API. Exposes only public, published spaces and approved publications.
// Never return account email, IP, roles or moderation records.
const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers });
}
function positive(value: string | null): number | null {
  if (!value || !/^[1-9][0-9]*$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : null;
}
export async function yoRead(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  const url = new URL(request.url);
  const path = url.pathname;
  const rawLimit = url.searchParams.get('limit');
  const rawBefore = url.searchParams.get('before');
  const limit = rawLimit === null ? 30 : positive(rawLimit);
  const before = rawBefore === null ? Number.MAX_SAFE_INTEGER : positive(rawBefore);
  if (limit === null || limit > 50 || before === null) return json({ error: 'Invalid pagination' }, 400);
  const db = env.DB;
  const publicSpace = "visibility = 'public' AND status = 'published'";
  try {
    if (path === '/api/yo/spaces') {
      const rows = await db.prepare("SELECT s.id,s.slug,s.title,s.description,s.kind,s.sort_order,c.id category_id,c.name category_name,"+subscriberCount('s.id')+" subscriber_count FROM yo_spaces s LEFT JOIN yo_categories c ON c.id=s.category_id AND c.enabled=1 WHERE s.visibility='public' AND s.status='published' AND s.id < ? ORDER BY s.id DESC LIMIT ?").bind(before, limit + 1).all<{ id: number }>();
      let postingOpen=false;
      try{postingOpen=(await db.prepare('SELECT posting_open FROM yo_member_settings WHERE id=1').first<{posting_open:number}>())?.posting_open===1;}catch{/* Closed by default before migration. */}
      const categoryRows=before===Number.MAX_SAFE_INTEGER?(await db.prepare("SELECT c.id,c.name,(SELECT COUNT(*) FROM yo_spaces s WHERE s.category_id=c.id AND s.status='published' AND s.visibility='public') community_count FROM yo_categories c WHERE c.enabled=1 ORDER BY c.id LIMIT 100").all<{id:number;name:string;community_count:number}>()).results:[];
      return page(rows.results,limit,{postingOpen,categories:categoryRows});
    }
    const match = /^\/api\/yo\/spaces\/([1-9][0-9]*)\/(topics|messages)$/.exec(path);
    if (!match) return json({ error: 'Not found' }, 404);
    const id = positive(match[1] ?? null);
    if (id === null) return json({ error: 'Not found' }, 404);
    const space = await db.prepare("SELECT id, kind FROM yo_spaces WHERE id = ? AND " + publicSpace).bind(id).first<{ id: number; kind: string }>();
    if (!space) return json({ error: 'Not found' }, 404);
    // Recursive CTE includes only published topics with published ancestors.
    const visibleTopics = "WITH RECURSIVE visible(id, parent_id, depth, title, sort_order) AS (SELECT t.id, t.parent_id, t.depth, t.title, t.sort_order FROM yo_topics t JOIN yo_spaces s ON s.id=t.space_id WHERE t.space_id = ? AND s.status='published' AND s.visibility='public' AND t.parent_id IS NULL AND t.depth = 1 AND t.status = 'published' UNION ALL SELECT t.id, t.parent_id, t.depth, t.title, t.sort_order FROM yo_topics t JOIN visible v ON t.parent_id = v.id AND t.depth = v.depth + 1 WHERE t.space_id = ? AND t.status = 'published' AND t.depth <= 3) ";
    if (match[2] === 'topics') {
      if (space.kind !== 'topic_chat') return json({ error: 'Not found' }, 404);
      const permitted="m.status='published' AND u.ban_scope=0 AND (u.gid=1 OR (u.gid=6 AND a.state='active'))";
      const rows = await db.prepare(visibleTopics + `, topic_page AS (SELECT v.* FROM visible v WHERE v.id < ? ORDER BY v.id DESC LIMIT ?)
        SELECT p.*, t.is_general, t.topic_pinned, t.topic_closed,
          (SELECT COUNT(*) FROM yo_messages m JOIN bbs_user u ON u.uid=m.author_uid LEFT JOIN yo_member_accounts a ON a.uid=u.uid WHERE m.space_id=t.space_id AND m.topic_id=t.id AND `+permitted+`) message_count,
          lm.id last_message_id, lm.created_at last_message_at, substr(lm.body,1,100) last_message
        FROM topic_page p JOIN yo_topics t ON t.id=p.id
        LEFT JOIN yo_messages lm ON lm.id=(SELECT m.id FROM yo_messages m JOIN bbs_user u ON u.uid=m.author_uid LEFT JOIN yo_member_accounts a ON a.uid=u.uid WHERE m.space_id=t.space_id AND m.topic_id=t.id AND `+permitted+` ORDER BY m.id DESC LIMIT 1)
        ORDER BY p.id DESC`).bind(id,id,before,limit+1).all<{id:number}>();
      return page(rows.results, limit);
    }
    const rawTopic = url.searchParams.get('topic');
    const topic = positive(rawTopic);
    if (space.kind === 'topic_chat') {
      if (topic === null) return json({ error: 'Topic required' }, 400);
      const visible = await db.prepare(visibleTopics + 'SELECT id FROM visible WHERE id = ?').bind(id, id, topic).first();
      if (!visible) return json({ error: 'Not found' }, 404);
    } else if (rawTopic !== null) {
      return json({ error: 'Invalid topic' }, 400);
    }
    const q=(url.searchParams.get('q')??'').trim();
    const mode=url.searchParams.get('mode')??'all';
    const rawMessage=url.searchParams.get('message'),message=positive(rawMessage);
    if([...q].length>100||!['all','pinned','links'].includes(mode)||(rawMessage!==null&&message===null))return json({error:'Invalid filter'},400);
    const visibleReply="rp.id IS NOT NULL AND ru.ban_scope=0 AND (ru.gid=1 OR (ru.gid=6 AND ra.state='active'))";
    const counts=['like','heart','thanks','celebrate'].map((key,index)=>"(SELECT COUNT(*) FROM yo_reactions r JOIN yo_member_accounts a ON a.uid=r.uid JOIN bbs_user bu ON bu.uid=r.uid WHERE r.message_id=m.id AND r.reaction='"+key+"' AND a.state='active' AND bu.gid=6 AND bu.ban_scope=0) AS "+['likes','hearts','thanks','celebrations'][index]).join(',');
    const rows = await db.prepare(visibleTopics + "SELECT m.id, m.body, m.pinned, m.created_at, m.edited_at, CASE WHEN m.author_mode='community' THEN s.title WHEN u.gid=1 AND u.username='YOAdmin' AND u.email='yo-admin@local.invalid' THEN 'Ադմին (YOAdmin)' WHEN u.gid=1 THEN 'YO Community' ELSE ma.handle END AS author, CASE WHEN m.author_mode='personal' AND u.gid=1 AND u.username='YOAdmin' AND u.email='yo-admin@local.invalid' THEN 1 ELSE 0 END AS is_admin, m.author_mode, CASE WHEN "+visibleReply+" THEN rp.id ELSE NULL END AS reply_to, CASE WHEN "+visibleReply+" THEN substr(rp.body,1,160) ELSE NULL END AS reply_excerpt, "+counts+" FROM yo_messages m JOIN yo_spaces s ON s.id=m.space_id JOIN bbs_user u ON u.uid=m.author_uid AND u.ban_scope=0 LEFT JOIN yo_member_accounts ma ON ma.uid=u.uid LEFT JOIN yo_messages rp ON rp.id=m.reply_to AND rp.space_id=m.space_id AND rp.topic_id IS m.topic_id AND rp.status='published' LEFT JOIN bbs_user ru ON ru.uid=rp.author_uid LEFT JOIN yo_member_accounts ra ON ra.uid=ru.uid WHERE (u.gid=1 OR (u.gid=6 AND ma.state='active')) AND m.space_id=? AND s.visibility='public' AND s.status='published' AND m.status='published' AND m.id<? AND ((? IS NULL AND m.topic_id IS NULL) OR (m.topic_id=? AND m.topic_id IN (SELECT id FROM visible))) AND (? IS NULL OR m.id=?) AND (?='' OR instr(lower(m.body),lower(?))>0) AND (?<>'pinned' OR m.pinned=1) AND (?<>'links' OR instr(m.body,'https://')>0 OR instr(m.body,'http://')>0) ORDER BY m.id DESC LIMIT ?").bind(id,id,id,before,topic,topic,message,message,q,q,mode,mode,limit+1).all<{id:number}>();
    return page(rows.results, limit);
  } catch {
    return json({ error: 'Service unavailable' }, 503);
  }
}
function page<T extends { id: number }>(rows: T[], limit: number,extra:Record<string,unknown>={}): Response {
  const items = rows.slice(0, limit);
  return json({items,nextBefore:rows.length>limit?items[items.length-1]?.id??null:null,...extra});
}

