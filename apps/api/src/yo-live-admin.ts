import type { Env } from './types/env';
import { YoContent } from './yo-content';
import { YoWriteError } from './yo-write';
import { topicCapacity } from './yo-governance';
import { assignCategory } from './yo-directory';

const now=()=>Math.floor(Date.now()/1000);
const adminAllowed="EXISTS(SELECT 1 FROM bbs_user a WHERE a.uid=? AND a.gid=1 AND a.ban_scope=0 AND a.username='YOAdmin' AND a.email='yo-admin@local.invalid')";
const visible="WITH RECURSIVE vt(id,space_id,depth) AS (SELECT t.id,t.space_id,t.depth FROM yo_topics t JOIN yo_spaces s ON s.id=t.space_id WHERE s.status='published' AND s.visibility='public' AND t.parent_id IS NULL AND t.depth=1 AND t.status='published' UNION ALL SELECT t.id,t.space_id,t.depth FROM yo_topics t JOIN vt ON t.parent_id=vt.id AND t.space_id=vt.space_id AND t.depth=vt.depth+1 WHERE t.status='published' AND t.depth<=3) ";
type Context={id:number;kind:'chat'|'topic_chat'|'channel';depth:number|null};
function id(v:string|null):number {if(!v||!/^[1-9][0-9]*$/.test(v)||!Number.isSafeInteger(Number(v)))throw new YoWriteError(400,'Invalid ID');return Number(v);}
function text(v:string|null,max:number,empty=false):string {
  const s=(v??'').trim();
  if((!empty&&!s)||[...s].length>max)throw new YoWriteError(400,'Invalid text');
  return s;
}
async function context(env:Env,uid:number,space:number,topic:number|null):Promise<Context>{
  const row=await env.DB.prepare(visible+"SELECT s.id,s.kind,vt.depth FROM yo_spaces s LEFT JOIN vt ON vt.space_id=s.id AND vt.id=? WHERE s.id=? AND s.status='published' AND s.visibility='public' AND (? IS NULL OR (s.kind='topic_chat' AND vt.id IS NOT NULL)) AND "+adminAllowed).bind(topic,space,topic,uid).first<Context>();
  if(!row)throw new YoWriteError(403,'Unavailable');
  return row;
}
// Caller also verifies the real admin session and CSRF before calling this service.
// Public context is rechecked on every request; no arbitrary identifiers or actor from client.
export async function liveAdminAction(env:Env,uid:number,f:URLSearchParams):Promise<{space:number;topic:number|null;root?:boolean}> {
  const space=id(f.get('space')),topic=f.get('topic')?id(f.get('topic')):null;
  const action=f.get('action'),s=await context(env,uid,space,topic);
  const dest={space,topic};
  const content=new YoContent(env.DB,{uid,gid:1,banned:false});
  if(action==='publish'){
    if(s.kind==='topic_chat'&&topic===null)throw new YoWriteError(400,'Topic required');
    const mode=f.get('authorMode')??'personal';if(mode!=='personal'&&mode!=='community')throw new YoWriteError(400,'Invalid author mode');
    const body=text(f.get('body'),10000),reply=f.get('reply')?id(f.get('reply')):null;
    const r=await env.DB.prepare(visible+"INSERT INTO yo_messages(space_id,space_kind,topic_id,author_uid,body,created_at,reply_to,author_mode,status) SELECT s.id,s.kind,?,?,?,?,?,?,'published' FROM yo_spaces s WHERE s.id=? AND s.status='published' AND s.visibility='public' AND ((s.kind IN ('chat','channel') AND ? IS NULL) OR (s.kind='topic_chat' AND EXISTS(SELECT 1 FROM vt WHERE vt.id=? AND vt.space_id=s.id))) AND (? IS NULL OR (s.kind<>'channel' AND EXISTS(SELECT 1 FROM yo_messages parent JOIN bbs_user pu ON pu.uid=parent.author_uid LEFT JOIN yo_member_accounts pa ON pa.uid=pu.uid WHERE parent.id=? AND parent.space_id=s.id AND parent.topic_id IS ? AND parent.status='published' AND pu.ban_scope=0 AND (pu.gid=1 OR (pu.gid=6 AND pa.state='active'))))) AND "+adminAllowed).bind(topic,uid,body,now(),reply,mode,space,topic,topic,reply,reply,topic,uid).run();
    if(r.meta.changes!==1)throw new YoWriteError(409,'Unavailable');
    return dest;
  }
  if(action==='editCommunity'){
    const title=text(f.get('title'),120),description=text(f.get('description'),2000,true);
    const guard="id=? AND status='published' AND visibility='public' AND "+adminAllowed;
    const r=await env.DB.batch([
      env.DB.prepare('UPDATE yo_spaces SET title=?,description=? WHERE '+guard).bind(title,description,space,uid),
      env.DB.prepare("INSERT INTO yo_moderation_log(space_id,actor_uid,action,target_id,created_at) SELECT id,?,'space:edit',id,? FROM yo_spaces WHERE "+guard).bind(uid,now(),space,uid)
    ]);
    if(r.some(x=>x.meta.changes!==1))throw new YoWriteError(409,'Unavailable');
    return dest;
  }
  if(action==='category'){await assignCategory(env,uid,true,f);return dest;}
  if(action==='hideCommunity'||action==='archiveCommunity'){
    await content.setSpaceState(space,action==='archiveCommunity'?'archived':'published','private');
    return {space,topic:null,root:true};
  }
  if(action==='createTopic'){
    if(s.kind!=='topic_chat'||(s.depth??0)>=3)throw new YoWriteError(400,'Unavailable');
    const title=text(f.get('title'),120);
    const r=await env.DB.prepare(visible+"INSERT INTO yo_topics(space_id,parent_id,parent_depth,depth,title,status) SELECT s.id,?,?,?,?,'published' FROM yo_spaces s WHERE s.id=? AND s.kind='topic_chat' AND s.status='published' AND s.visibility='public' AND (? IS NULL OR EXISTS(SELECT 1 FROM vt WHERE vt.id=? AND vt.space_id=s.id AND vt.depth=?)) AND "+topicCapacity('s.id','?')+" AND "+adminAllowed+" RETURNING id").bind(topic,s.depth,(s.depth??0)+1,title,space,topic,topic,s.depth,topic,topic,uid).first<{id:number}>();
    if(!r)throw new YoWriteError(409,'Topic limit or unavailable');
    return {space,topic:r.id};
  }
  if(action==='hideTopic'||action==='archiveTopic'){
    if(s.kind!=='topic_chat'||topic===null)throw new YoWriteError(400,'Topic required');
    await content.setTopicState(space,topic,action==='archiveTopic'?'archived':'draft');
    return {space,topic:null};
  }
  if(!['hideMessage','pinMessage','editMessage'].includes(action??''))throw new YoWriteError(400,'Unknown action');
  if(s.kind==='topic_chat'&&topic===null)throw new YoWriteError(400,'Topic required');
  const message=id(f.get('message'));
  const m=await env.DB.prepare("SELECT id,author_uid FROM yo_messages WHERE id=? AND space_id=? AND status='published' AND ((? IS NULL AND topic_id IS NULL) OR topic_id=?)").bind(message,space,topic,topic).first<{id:number;author_uid:number|null}>();
  if(!m)throw new YoWriteError(404,'Message not found');
  if(action==='hideMessage')await content.editMessage(space,message,{status:'hidden',pinned:false});
  if(action==='pinMessage'){
    const pinned=f.get('pinned');
    if(pinned!=='0'&&pinned!=='1')throw new YoWriteError(400,'Invalid pin');
    await content.editMessage(space,message,{pinned:pinned==='1'});
  }
  if(action==='editMessage'){
    if(m.author_uid!==uid)throw new YoWriteError(403,'Cannot edit another author');
    await content.editMessage(space,message,{body:text(f.get('body'),10000)});
  }
  return dest;
}
