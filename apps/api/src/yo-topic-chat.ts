import type { Env } from './types/env';
import { channelPublisher } from './yo-ownership';
import { topicCapacity } from './yo-governance';
import { GovernanceError } from './yo-governance';

// One flat topic directory, but legacy nested topics retain ancestor visibility.
// Actor is always obtained from the authenticated admin/member endpoint.
const visible="WITH RECURSIVE vt(id,space_id,depth) AS (SELECT t.id,t.space_id,t.depth FROM yo_topics t JOIN yo_spaces s ON s.id=t.space_id WHERE s.status='published' AND s.visibility='public' AND t.parent_id IS NULL AND t.depth=1 AND t.status='published' UNION ALL SELECT t.id,t.space_id,t.depth FROM yo_topics t JOIN vt ON t.parent_id=vt.id AND t.space_id=vt.space_id AND t.depth=vt.depth+1 WHERE t.status='published' AND t.depth<=3) ";
export const topicActions=['createTopic','renameTopic','pinTopic','closeTopic'] as const;
export async function manageTopic(env:Env,actor:{uid:number;admin:boolean},space:number,topic:number|null,f:URLSearchParams):Promise<{space:number;topic:number|null}>{
  const uid=actor.uid;
  if(!Number.isSafeInteger(uid)||uid<=0)throw new GovernanceError(403,'Forbidden');
  const auth=actor.admin
    ?"EXISTS(SELECT 1 FROM bbs_user a WHERE a.uid=? AND a.gid=1 AND a.ban_scope=0 AND a.username='YOAdmin' AND a.email='yo-admin@local.invalid')"
    :"EXISTS(SELECT 1 FROM yo_member_accounts a JOIN bbs_user u ON u.uid=a.uid WHERE a.uid=? AND a.state='active' AND u.gid=6 AND u.ban_scope=0 AND "+channelPublisher('s.id','a.uid')+")";
  const action=f.get('action'),title=(f.get('title')??'').trim();
  if(action==='createTopic'){
    if(topic!==null||!title||[...title].length>120)throw new GovernanceError(400,'Invalid topic');
    const row=await env.DB.prepare("INSERT INTO yo_topics(space_id,depth,title,status) SELECT s.id,1,?,'published' FROM yo_spaces s WHERE s.id=? AND s.kind='topic_chat' AND s.status='published' AND s.visibility='public' AND "+auth+" AND "+topicCapacity('s.id','NULL')+" RETURNING id").bind(title,space,uid).first<{id:number}>();
    if(!row)throw new GovernanceError(409,'Topic unavailable or limit reached');
    return {space,topic:row.id};
  }
  if(topic===null)throw new GovernanceError(400,'Topic required');
  let field:string,value:string|number;
  if(action==='renameTopic'){if(!title||[...title].length>120)throw new GovernanceError(400,'Invalid title');field='title';value=title;}
  else if(action==='pinTopic'||action==='closeTopic'){
    const v=f.get('value');if(v!=='0'&&v!=='1')throw new GovernanceError(400,'Invalid value');
    field=action==='pinTopic'?'topic_pinned':'topic_closed';value=Number(v);
  }else throw new GovernanceError(400,'Unknown action');
  const guard="t.id=? AND t.space_id=? AND EXISTS(SELECT 1 FROM vt WHERE vt.id=t.id AND vt.space_id=t.space_id) AND EXISTS(SELECT 1 FROM yo_spaces s WHERE s.id=t.space_id AND "+auth+")";
  const result=await env.DB.batch([
    env.DB.prepare(visible+"INSERT INTO yo_moderation_log(space_id,actor_uid,action,target_id,created_at) SELECT t.space_id,?,?,t.id,? FROM yo_topics t WHERE "+guard).bind(uid,'topic:'+action,Math.floor(Date.now()/1000),topic,space,uid),
    env.DB.prepare(visible+"UPDATE yo_topics AS t SET "+field+"=? WHERE "+guard).bind(value,topic,space,uid)
  ]);
  if(result.some(r=>r.meta.changes!==1))throw new GovernanceError(403,'Unavailable');
  return {space,topic};
}

export const topicRequestActions=['topicRequestSwitch','requestTopic','reviewTopicRequest'] as const;
const activeAccount=(uid:string)=>"EXISTS(SELECT 1 FROM yo_member_accounts a JOIN bbs_user u ON u.uid=a.uid WHERE a.uid="+uid+" AND a.state='active' AND u.gid=6 AND u.ban_scope=0)";
const staff=(actor:{uid:number;admin:boolean},alias='s')=>actor.admin
  ?"EXISTS(SELECT 1 FROM bbs_user a WHERE a.uid=? AND a.gid=1 AND a.ban_scope=0 AND a.username='YOAdmin' AND a.email='yo-admin@local.invalid')"
  :"EXISTS(SELECT 1 FROM yo_member_accounts a JOIN bbs_user u ON u.uid=a.uid WHERE a.uid=? AND a.state='active' AND u.gid=6 AND u.ban_scope=0 AND "+channelPublisher(alias+'.id','a.uid')+")";
const openSpace="s.kind='topic_chat' AND s.status='published' AND s.visibility='public'";
export async function topicRequestState(env:Env,actor:{uid:number;admin:boolean},space:number){
  const actorGuard=staff(actor);
  const row=await env.DB.prepare("SELECT topic_requests_open,CASE WHEN "+actorGuard+" THEN 1 ELSE 0 END can_manage FROM yo_spaces s WHERE s.id=? AND "+openSpace).bind(actor.uid,space).first<{topic_requests_open:number;can_manage:number}>();
  if(!row)return {topicRequestsOpen:false,topicRequests:[]};
  const requests=row.can_manage===1?(await env.DB.prepare("SELECT r.id,r.title,a.handle FROM yo_topic_requests r JOIN yo_member_accounts a ON a.uid=r.requester_uid JOIN yo_spaces s ON s.id=r.space_id WHERE r.space_id=? AND r.status='pending' AND "+openSpace+" AND "+actorGuard+" ORDER BY r.id LIMIT 100").bind(space,actor.uid).all<{id:number;title:string;handle:string}>()).results:[];
  return {topicRequestsOpen:row.topic_requests_open===1,topicRequests:requests};
}
export async function manageTopicRequest(env:Env,actor:{uid:number;admin:boolean},space:number,topic:number|null,f:URLSearchParams){
  if(topic!==null)throw new GovernanceError(400,'Use the topic directory');
  const uid=actor.uid,action=f.get('action'),now=Math.floor(Date.now()/1000);
  if(action==='requestTopic'){
    const title=(f.get('title')??'').trim();
    if(actor.admin||!title||[...title].length>120)throw new GovernanceError(400,'Invalid request');
    const row=await env.DB.prepare("INSERT INTO yo_topic_requests(space_id,requester_uid,title,created_at) SELECT s.id,?,?,? FROM yo_spaces s WHERE s.id=? AND "+openSpace+" AND s.topic_requests_open=1 AND "+activeAccount('?')+" AND EXISTS(SELECT 1 FROM yo_subscriptions WHERE uid=? AND space_id=s.id) AND (SELECT COUNT(*) FROM yo_topic_requests WHERE requester_uid=? AND status='pending')<5 AND (SELECT COUNT(*) FROM yo_topic_requests WHERE space_id=s.id AND status='pending')<100").bind(uid,title,now,space,uid,uid,uid).run();
    if(row.meta.changes!==1)throw new GovernanceError(403,'Requests unavailable or limit reached');
    return {space,topic:null,pending:true};
  }
  if(action==='topicRequestSwitch'){
    const value=f.get('value');if(value!=='0'&&value!=='1')throw new GovernanceError(400,'Invalid setting');
    const r=await env.DB.prepare("UPDATE yo_spaces AS s SET topic_requests_open=? WHERE s.id=? AND "+openSpace+" AND "+staff(actor)).bind(Number(value),space,uid).run();
    if(r.meta.changes!==1)throw new GovernanceError(403,'Forbidden');
    return {space,topic:null};
  }
  const request=Number(f.get('request')),decision=f.get('decision');
  if(action!=='reviewTopicRequest'||!Number.isSafeInteger(request)||request<=0||(decision!=='approve'&&decision!=='reject'))throw new GovernanceError(400,'Invalid review');
  const guard="r.id=? AND r.space_id=? AND r.status='pending' AND EXISTS(SELECT 1 FROM yo_spaces s WHERE s.id=r.space_id AND "+openSpace+" AND "+staff(actor)+")";
  if(decision==='reject'){
    const r=await env.DB.prepare("UPDATE yo_topic_requests AS r SET status='rejected',reviewer_uid=?,reviewed_at=? WHERE "+guard).bind(uid,now,request,space,uid).run();
    if(r.meta.changes!==1)throw new GovernanceError(403,'Unavailable');return {space,topic:null};
  }
  const ready=guard+" AND "+activeAccount('r.requester_uid')+" AND EXISTS(SELECT 1 FROM yo_subscriptions WHERE uid=r.requester_uid AND space_id=r.space_id) AND "+topicCapacity('r.space_id','NULL');
  const result=await env.DB.batch([
    env.DB.prepare("INSERT INTO yo_topics(space_id,depth,title,status,source_request_id) SELECT r.space_id,1,r.title,'published',r.id FROM yo_topic_requests r WHERE "+ready).bind(request,space,uid),
    env.DB.prepare("UPDATE yo_topic_requests AS r SET status='approved',topic_id=(SELECT id FROM yo_topics WHERE source_request_id=r.id),reviewer_uid=?,reviewed_at=? WHERE "+guard+" AND EXISTS(SELECT 1 FROM yo_topics WHERE source_request_id=r.id)").bind(uid,now,request,space,uid)
  ]);
  if(result.some(r=>r.meta.changes!==1))throw new GovernanceError(409,'Unavailable, member left, or topic limit reached');
  return {space,topic:null};
}
