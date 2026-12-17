import { manageTopic,topicActions,manageTopicRequest,topicRequestActions,topicRequestState } from './yo-topic-chat';
import type { Env } from './types/env';
import { assignCategory, changeSubscription, subscriberCount } from './yo-directory';
import { channelPublisher, ownerGrant, globalGrant,changeOwnVisibility } from './yo-ownership';
import { activeViewer, chatWriter, memberWriter, visibleTopics, publicMessage, postingOpen, submitMessage, submitReport, moderateAction, ModerationError } from './yo-moderation';

function id(v:string|null):number{
  if(!v||!/^[1-9][0-9]*$/.test(v)||!Number.isSafeInteger(Number(v)))throw new ModerationError('Invalid ID');
  return Number(v);
}
function optional(v:string|null){return v? id(v):null;}
const ts=()=>Math.floor(Date.now()/1000);
const reactionKeys=['like','heart','thanks','celebrate'] as const;

// Every call is scoped to a currently visible community/topic and an active member.
export async function memberCommunityState(env:Env,uid:number,space:number,topic:number|null){
  const row=await env.DB.prepare(visibleTopics+"SELECT s.id,s.kind,COALESCE((SELECT topic_closed FROM yo_topics WHERE id=? AND space_id=s.id),0) topic_closed,EXISTS(SELECT 1 FROM yo_subscriptions sub WHERE sub.uid=? AND sub.space_id=s.id) joined,"+ownerGrant('s.id','?')+" owner,"+channelPublisher('s.id','?')+" staff,"+globalGrant('?')+" global_mod,"+subscriberCount('s.id')+" subscriber_count FROM yo_spaces s WHERE s.id=? AND s.status='published' AND s.visibility='public' AND (? IS NULL OR (s.kind='topic_chat' AND EXISTS(SELECT 1 FROM vt WHERE vt.id=? AND vt.space_id=s.id))) AND "+activeViewer).bind(topic,uid,uid,uid,uid,uid,uid,space,topic,topic,uid).first<{id:number;kind:string;topic_closed:number;joined:number;owner:number;staff:number;global_mod:number;subscriber_count:number}>();
  if(!row)throw new ModerationError('Unavailable');
  const hasConversation=row.kind!=='topic_chat'||topic!==null;
  const open=await postingOpen(env);
  return {
    joined:row.joined===1,
    owner:row.owner===1,
    canModerate:row.staff===1,globalModerator:row.global_mod===1,
    topicClosed:row.topic_closed===1,
    canWrite:open&&row.topic_closed===0&&hasConversation&&(row.kind==='channel'?row.staff===1:row.joined===1||row.staff===1),
    canPostAsCommunity:open&&row.topic_closed===0&&hasConversation&&row.staff===1,
    canReact:hasConversation&&(row.joined===1||row.owner===1),
    postingOpen:open,
    subscriberCount:row.subscriber_count,
    ...(row.kind==='topic_chat'&&topic===null?await topicRequestState(env,{uid,admin:false},space):{topicRequestsOpen:false,topicRequests:[]})
  };
}

export async function memberInteraction(env:Env,uid:number,f:URLSearchParams){
  const space=id(f.get('space')),topic=optional(f.get('topic')),action=f.get('action');
  const state=await memberCommunityState(env,uid,space,topic);
  if(topicRequestActions.some(a=>a===action))return {ok:true,...await manageTopicRequest(env,{uid,admin:false},space,topic,f)};
  if(topicActions.some(a=>a===action)){if(!state.canModerate)throw new ModerationError('Forbidden');return {ok:true,...await manageTopic(env,{uid,admin:false},space,topic,f)};}
  if(action==='subscription'){
    await changeSubscription(env,uid,f);
    return {ok:true,...await memberCommunityState(env,uid,space,topic)};
  }
  if(action==='setVisibility'){
    if(!state.owner)throw new ModerationError('Forbidden');
    await changeOwnVisibility(env,uid,f);return {ok:true,closed:f.get('visibility')==='private'};
  }
  if(action==='setCategory'){
    if(!state.owner)throw new ModerationError('Forbidden');
    await assignCategory(env,uid,false,f);return {ok:true};
  }
  if(action==='publish'){
    if(!state.canWrite)throw new ModerationError('Posting unavailable');
    const message=await submitMessage(env,uid,f);
    return {ok:true,messageId:message.id,published:message.status==='published'};
  }
  const message=id(f.get('message'));
  // Shared scope: public, same conversation, active visible author.
  const target="m.id=? AND s.id=? AND m.topic_id IS ? AND "+publicMessage;
  const targetQuery=visibleTopics+"SELECT m.id,m.author_uid FROM yo_messages m JOIN yo_spaces s ON s.id=m.space_id JOIN bbs_user u ON u.uid=m.author_uid LEFT JOIN yo_member_accounts ma ON ma.uid=u.uid WHERE "+target;
  const row=await env.DB.prepare(targetQuery).bind(message,space,topic).first<{id:number;author_uid:number}>();
  if(!row)throw new ModerationError('Message unavailable');
  if(action==='report'){await submitReport(env,uid,f);return {ok:true};}
  if(action==='moderatorHide'){
    if(!state.canModerate)throw new ModerationError('Forbidden');
    await moderateAction(env,{uid,admin:false},new URLSearchParams({action:'reviewMessage',message:String(message),decision:'hide'}));
    return {ok:true};
  }
  if(action==='editOwn'||action==='hideOwn'){
    if(row.author_uid!==uid)throw new ModerationError('Forbidden');
    const edit=action==='editOwn', body=(f.get('body')??'').trim();
    if(edit&&(!state.canWrite||!body||[...body].length>2000))throw new ModerationError('Invalid edit');
    // Edit only a published chat message. Channel edits must go through the existing review workflow.
    // Hiding one's own content stays available after leaving a public community.
    const guard="m.id=? AND m.space_id=? AND m.topic_id IS ? AND m.author_uid=? AND m.status='published' AND "+activeViewer+" AND EXISTS(SELECT 1 FROM yo_spaces s WHERE s.id=m.space_id AND s.status='published' AND s.visibility='public' "+(edit?"AND s.kind<>'channel' AND (m.topic_id IS NULL OR EXISTS(SELECT 1 FROM yo_topics t WHERE t.id=m.topic_id AND t.topic_closed=0)) AND "+memberWriter('s.id','?')+" AND (SELECT posting_open FROM yo_member_settings WHERE id=1)=1 ":"")+"AND (s.kind IN ('chat','channel') OR EXISTS(SELECT 1 FROM vt WHERE vt.id=m.topic_id AND vt.space_id=s.id)))";
    const values=edit?[message,space,topic,uid,uid,uid,uid,uid,uid]:[message,space,topic,uid,uid];
    const update=env.DB.prepare(visibleTopics+"UPDATE yo_messages AS m SET "+(edit?"body=?,edited_at=?":"status='hidden',pinned=0")+" WHERE "+guard).bind(...(edit?[body,ts(),...values]:values));
    const audit=env.DB.prepare(visibleTopics+"INSERT INTO yo_moderation_log(space_id,actor_uid,action,target_id,created_at) SELECT m.space_id,?,?,m.id,? FROM yo_messages m WHERE "+guard).bind(uid,edit?'member:edit-own':'member:hide-own',ts(),...values);
    const result=await env.DB.batch([audit,update]);
    if(result.some(r=>r.meta.changes!==1))throw new ModerationError('Unavailable');
    return {ok:true};
  }
  if(action==='reaction'){
    if(!state.canReact)throw new ModerationError('Join the community first');
    const value=f.get('reaction');
    if(value!=='none'&&!(reactionKeys as readonly string[]).includes(value??''))throw new ModerationError('Invalid reaction');
    // Single reaction per account per message; identities never exposed in public API.
    const exists=visibleTopics+"SELECT m.id FROM yo_messages m JOIN yo_spaces s ON s.id=m.space_id JOIN bbs_user u ON u.uid=m.author_uid LEFT JOIN yo_member_accounts ma ON ma.uid=u.uid WHERE "+target+" AND "+activeViewer+" AND "+chatWriter('s.id','?');
    if(value==='none'){
      await env.DB.prepare("DELETE FROM yo_reactions WHERE message_id=? AND uid=? AND message_id IN ("+exists+")").bind(message,uid,message,space,topic,uid,uid,uid).run();
    }else{
      const result=await env.DB.prepare("INSERT INTO yo_reactions(message_id,uid,reaction) SELECT id,?,? FROM ("+exists+") WHERE true ON CONFLICT(message_id,uid) DO UPDATE SET reaction=excluded.reaction").bind(uid,value,message,space,topic,uid,uid,uid).run();
      if(result.meta.changes!==1)throw new ModerationError('Unavailable');
    }
    return {ok:true};
  }
  throw new ModerationError('Unknown action');
}
