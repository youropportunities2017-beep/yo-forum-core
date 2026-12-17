import { mediaPlaceholder } from './yo-media-placeholder';
import type { Env } from './types/env';
import { limitSQL, GovernanceError } from './yo-governance';
import { channelPublisher, ownerGrant } from './yo-ownership';

export type ModerationActor={uid:number;admin:boolean};
type Scope={id:number;title:string;kind:string;topic_id:number|null;topic_title:string|null};
type QueueRow={id:number;space_id:number;title:string;body:string;handle:string|null;status:string;topic_id:number|null;topic_title:string|null};
type ReportRow=QueueRow & {report_id:number;reason:string};
const ts=()=>Math.floor(Date.now()/1000);
const reasons={spam:'Սպամ կամ գովազդ',harassment:'Վիրավորանք կամ հետապնդում',privacy:'Անձնական տվյալների տարածում',unsafe:'Վտանգավոր բովանդակություն',other:'Այլ խնդիր'} as const;
export class ModerationError extends Error {}
function esc(v:unknown){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c));}
function id(v:string|null){if(!v||!/^[1-9][0-9]*$/.test(v))throw new ModerationError('Invalid ID');const x=Number(v);if(!Number.isSafeInteger(x))throw new ModerationError('Invalid ID');return x;}
function hidden(k:string,v:unknown){return '<input type="hidden" name="'+esc(k)+'" value="'+esc(v)+'">';}
function form(path:string,nonce:string,action:string,values:Record<string,unknown>,label:string){return '<form method="post" action="'+path+'">'+nonce+hidden('action',action)+Object.entries(values).map(([k,v])=>hidden(k,v)).join('')+'<button class="secondary">'+esc(label)+'</button></form>';}
export const visibleTopics="WITH RECURSIVE vt(id,space_id,depth) AS (SELECT t.id,t.space_id,t.depth FROM yo_topics t JOIN yo_spaces s ON s.id=t.space_id WHERE s.status='published' AND s.visibility='public' AND t.parent_id IS NULL AND t.depth=1 AND t.status='published' UNION ALL SELECT t.id,t.space_id,t.depth FROM yo_topics t JOIN vt ON t.parent_id=vt.id AND t.space_id=vt.space_id AND t.depth=vt.depth+1 WHERE t.status='published' AND t.depth<=3) ";
const topicVisible="(s.kind IN ('chat','channel') AND m.topic_id IS NULL OR s.kind='topic_chat' AND EXISTS(SELECT 1 FROM vt WHERE vt.id=m.topic_id AND vt.space_id=s.id))";
export const publicMessage="m.status='published' AND s.status='published' AND s.visibility='public' AND "+topicVisible+" AND u.ban_scope=0 AND (u.gid=1 OR (u.gid=6 AND ma.state='active'))";
// Ordinary members must join the chat before writing; owners retain their management access.
export const chatWriter=(space:string,uid:string)=>"(EXISTS(SELECT 1 FROM yo_subscriptions sub WHERE sub.space_id="+space+" AND sub.uid="+uid+") OR "+ownerGrant(space,uid)+")";
// Staff can publish inside the communities they are authorized to manage,
// without needing to create a subscriber record.
export const memberWriter=(space:string,uid:string)=>"(EXISTS(SELECT 1 FROM yo_subscriptions sub WHERE sub.space_id="+space+" AND sub.uid="+uid+") OR "+channelPublisher(space,uid)+")";
export const activeViewer="EXISTS(SELECT 1 FROM yo_member_accounts viewer JOIN bbs_user vu ON vu.uid=viewer.uid WHERE viewer.uid=? AND viewer.state='active' AND vu.gid=6 AND vu.ban_scope=0)";
const moderatorScope="EXISTS(SELECT 1 FROM yo_member_accounts viewer JOIN bbs_user vu ON vu.uid=viewer.uid WHERE viewer.uid=? AND viewer.state='active' AND vu.gid=6 AND vu.ban_scope=0 AND (EXISTS(SELECT 1 FROM yo_space_roles r WHERE r.space_id=m.space_id AND r.uid=viewer.uid AND r.can_moderate=1) OR EXISTS(SELECT 1 FROM yo_global_moderators g WHERE g.uid=viewer.uid) OR "+ownerGrant('m.space_id','viewer.uid')+")) AND m.author_uid<>? AND EXISTS(SELECT 1 FROM yo_member_accounts owner WHERE owner.uid=m.author_uid)";
const adminScope="EXISTS(SELECT 1 FROM bbs_user admin WHERE admin.uid=? AND admin.gid=1 AND admin.ban_scope=0 AND admin.username='YOAdmin' AND admin.email='yo-admin@local.invalid')";
function scope(actor:ModerationActor){return actor.admin?{sql:adminScope,values:[actor.uid]}:{sql:moderatorScope,values:[actor.uid,actor.uid]};}
export async function hasModeratorRole(env:Env,uid:number){
  return !!await env.DB.prepare("SELECT a.uid FROM yo_member_accounts a JOIN bbs_user u ON u.uid=a.uid WHERE a.uid=? AND a.state='active' AND u.gid=6 AND u.ban_scope=0 AND (EXISTS(SELECT 1 FROM yo_space_roles r WHERE r.uid=a.uid AND r.can_moderate=1) OR EXISTS(SELECT 1 FROM yo_global_moderators g WHERE g.uid=a.uid) OR EXISTS(SELECT 1 FROM yo_space_owners o WHERE o.uid=a.uid)) LIMIT 1").bind(uid).first();
}
export async function postingOpen(env:Env){return (await env.DB.prepare('SELECT posting_open FROM yo_member_settings WHERE id=1').first<{posting_open:number}>())?.posting_open===1;}
async function composeScope(env:Env,uid:number,space:number,topic:number|null):Promise<Scope|null>{
  return env.DB.prepare(visibleTopics+"SELECT s.id,s.title,s.kind,t.id topic_id,t.title topic_title FROM yo_spaces s LEFT JOIN yo_topics t ON t.id=? AND t.space_id=s.id WHERE s.id=? AND s.status='published' AND s.visibility='public' AND ((s.kind='chat' AND ? IS NULL) OR (s.kind='topic_chat' AND EXISTS(SELECT 1 FROM vt WHERE vt.id=? AND vt.space_id=s.id AND EXISTS(SELECT 1 FROM yo_topics opened WHERE opened.id=vt.id AND opened.topic_closed=0))) OR (s.kind='channel' AND ? IS NULL AND "+channelPublisher('s.id','?')+"))").bind(topic,space,topic,topic,topic,uid,uid,uid).first<Scope>();
}
function topicId(v:string|null){return v===null||v===''?null:id(v);}
export async function composePanel(env:Env,url:URL,nonce:string,uid:number){
  const sid=id(url.searchParams.get('space')),tid=topicId(url.searchParams.get('topic'));
  const s=await composeScope(env,uid,sid,tid);
  if(!s)return '<h1>Քննարկումն անհասանելի է</h1><a href="/">Վերադառնալ համայնք</a>';
  if(s.kind!=='channel'&&!await env.DB.prepare("SELECT 1 WHERE "+memberWriter('?', '?')+" AND "+activeViewer).bind(sid,uid,sid,uid,sid,uid,uid,uid).first())return '<h1>Մասնակցելու համար միացիր համայնքին</h1><p>Միայն բաժանորդագրված անդամները կարող են գրել այս չատում։</p><a href="/yo-member?view=subscription&amp;space='+sid+'">Միանալ / Բաժանորդագրվել</a> · <a href="/?space='+sid+(tid?'&amp;topic='+tid:'')+'">Վերադառնալ չատ</a>';
  if(!await postingOpen(env))return '<h1>Հրապարակումները դեռ փակ են</h1><a href="/?space='+sid+'">Վերադառնալ քննարկում</a>';
  const canUseCommunity=!!await env.DB.prepare("SELECT 1 WHERE "+channelPublisher('?', '?')+" AND "+activeViewer).bind(sid,uid,sid,uid,uid,uid).first();
  const identity=canUseCommunity?'<label>Հրապարակել որպես<select name="authorMode"><option value="personal">Իմ օգտանունը</option><option value="community">'+esc(s.title)+' (համայնք)</option></select></label>':'';
  return '<h1>Նոր հաղորդագրություն</h1><p>'+esc(s.title)+(s.topic_title?' · '+esc(s.topic_title):'')+'</p><p>'+(s.kind==='channel'?'Հրապարակումը կերևա մոդերացիայից հետո։':'Հաղորդագրությունը կհրապարակվի անմիջապես և կարող է հետագայում մոդերացվել։')+' Մի ավելացրու անձնական կամ կապի տվյալներ։</p><form method="post" action="/yo-member">'+nonce+hidden('action','submitMessage')+hidden('space',sid)+(tid?hidden('topic',tid):'')+identity+'<label>Հաղորդագրություն<textarea name="body" maxlength="2000" rows="6" required></textarea></label>'+mediaPlaceholder('attachments')+'<button>'+(s.kind==='channel'?'Ուղարկել հաստատման':'Հրապարակել հաղորդագրությունը')+'</button></form><a href="/?space='+sid+(tid?'&amp;topic='+tid:'')+'">Վերադառնալ քննարկում</a>';
}
export async function submitMessage(env:Env,uid:number,f:URLSearchParams){
  const sid=id(f.get('space')),tid=topicId(f.get('topic')),reply=topicId(f.get('reply')),body=(f.get('body')??'').trim();
  const mode=f.get('authorMode')??'personal';
  if(mode!=='personal'&&mode!=='community')throw new ModerationError('Invalid author mode');
  if(!body||[...body].length>2000)throw new ModerationError('Invalid message');
  const q=env.DB.prepare(visibleTopics+"INSERT INTO yo_messages(space_id,space_kind,topic_id,author_uid,body,created_at,reply_to,author_mode,status) SELECT s.id,s.kind,?,?,?,?,?,?,CASE WHEN s.kind='channel' THEN 'draft' ELSE 'published' END FROM yo_spaces s WHERE s.id=? AND s.status='published' AND s.visibility='public' AND ((s.kind='chat' AND ? IS NULL) OR (s.kind='topic_chat' AND EXISTS(SELECT 1 FROM vt WHERE vt.id=? AND vt.space_id=s.id AND EXISTS(SELECT 1 FROM yo_topics opened WHERE opened.id=vt.id AND opened.topic_closed=0))) OR (s.kind='channel' AND ? IS NULL AND "+channelPublisher('s.id','?')+")) AND (s.kind='channel' OR "+memberWriter('s.id','?')+") AND (?='personal' OR "+channelPublisher('s.id','?')+") AND "+activeViewer+" AND (SELECT posting_open FROM yo_member_settings WHERE id=1)=1 AND (? IS NULL OR (s.kind<>'channel' AND EXISTS(SELECT 1 FROM yo_messages parent JOIN bbs_user pu ON pu.uid=parent.author_uid LEFT JOIN yo_member_accounts pa ON pa.uid=pu.uid WHERE parent.id=? AND parent.space_id=s.id AND parent.topic_id IS ? AND parent.status='published' AND pu.ban_scope=0 AND (pu.gid=1 OR (pu.gid=6 AND pa.state='active'))))) AND (s.kind<>'channel' OR ((SELECT COUNT(*) FROM yo_messages WHERE author_uid=? AND status='draft')<10 AND (SELECT COUNT(*) FROM yo_messages m JOIN yo_member_accounts a ON a.uid=m.author_uid WHERE m.status='draft')<200)) RETURNING id,status").bind(tid,uid,body,ts(),reply,mode,sid,tid,tid,tid,uid,uid,uid,uid,uid,uid,uid,mode,uid,uid,uid,uid,reply,reply,tid,uid);
  const r=await q.first<{id:number;status:string}>();if(!r)throw new ModerationError('Unavailable or channel pending cap reached');return r;
}
async function reportTarget(env:Env,message:number,space:number){
  return env.DB.prepare(visibleTopics+"SELECT m.id,m.body,s.title FROM yo_messages m JOIN yo_spaces s ON s.id=m.space_id JOIN bbs_user u ON u.uid=m.author_uid LEFT JOIN yo_member_accounts ma ON ma.uid=u.uid WHERE m.id=? AND s.id=? AND "+publicMessage).bind(message,space).first<{id:number;body:string;title:string}>();
}
export async function reportPanel(env:Env,url:URL,nonce:string){
  const sid=id(url.searchParams.get('space')),mid=id(url.searchParams.get('message')),m=await reportTarget(env,mid,sid);
  if(!m)return '<h1>Հաղորդագրությունն անհասանելի է</h1><a href="/">Վերադառնալ համայնք</a>';
  return '<h1>Բողոքարկել հաղորդագրությունը</h1><p>'+esc(m.title)+'</p><p class="message">'+esc(m.body)+'</p><form method="post" action="/yo-member">'+nonce+hidden('action','reportMessage')+hidden('space',sid)+hidden('message',mid)+'<label>Պատճառ<select name="reason">'+Object.entries(reasons).map(([k,v])=>'<option value="'+k+'">'+esc(v)+'</option>').join('')+'</select></label><button>Ուղարկել բողոքը</button></form><a href="/?space='+sid+'">Վերադառնալ համայնք</a>';
}
export async function submitReport(env:Env,uid:number,f:URLSearchParams){
  const sid=id(f.get('space')),mid=id(f.get('message')),reason=f.get('reason');
  if(!reason||!Object.prototype.hasOwnProperty.call(reasons,reason))throw new ModerationError('Invalid reason');
  const r=await env.DB.prepare(visibleTopics+"INSERT OR IGNORE INTO yo_message_reports(message_id,reporter_uid,reason,created_at) SELECT m.id,?,?,? FROM yo_messages m JOIN yo_spaces s ON s.id=m.space_id JOIN bbs_user u ON u.uid=m.author_uid LEFT JOIN yo_member_accounts ma ON ma.uid=u.uid WHERE m.id=? AND s.id=? AND "+publicMessage+" AND "+activeViewer).bind(uid,reason,ts(),mid,sid,uid).run();
  if(r.meta.changes!==1)throw new ModerationError('Report unavailable or already submitted');
}
export async function moderationPanel(env:Env,actor:ModerationActor,nonce:string,url:URL){
  const sc=scope(actor),p=actor.admin?'/yo-admin':'/yo-member',filterSpace=url.searchParams.has('space')?id(url.searchParams.get('space')):null,cursor=url.searchParams.get('before')?id(url.searchParams.get('before')):Number.MAX_SAFE_INTEGER,reportCursor=url.searchParams.get('reportBefore')?id(url.searchParams.get('reportBefore')):Number.MAX_SAFE_INTEGER;
  const pending=(await env.DB.prepare("SELECT m.id,m.space_id,m.body,m.status,s.title,a.handle,m.topic_id,t.title topic_title FROM yo_messages m JOIN yo_spaces s ON s.id=m.space_id JOIN yo_member_accounts a ON a.uid=m.author_uid LEFT JOIN yo_topics t ON t.id=m.topic_id WHERE m.status='draft' AND m.id<? AND (? IS NULL OR m.space_id=?) AND "+sc.sql+" ORDER BY m.id DESC LIMIT 51").bind(cursor,filterSpace,filterSpace,...sc.values).all<QueueRow>()).results;
  const reports=(await env.DB.prepare("SELECT r.id report_id,r.reason,m.id,m.space_id,m.body,m.status,s.title,a.handle,m.topic_id,t.title topic_title FROM yo_message_reports r JOIN yo_messages m ON m.id=r.message_id JOIN yo_spaces s ON s.id=m.space_id LEFT JOIN yo_member_accounts a ON a.uid=m.author_uid LEFT JOIN yo_topics t ON t.id=m.topic_id WHERE r.state='open' AND r.id<? AND (? IS NULL OR m.space_id=?) AND "+sc.sql+" ORDER BY r.id DESC LIMIT 51").bind(reportCursor,filterSpace,filterSpace,...sc.values).all<ReportRow>()).results;
  const base=(actor.admin?'/yo-admin?panel=moderation':'/yo-member?view=moderation')+(filterSpace?'&amp;space='+filterSpace:'');
  const describe=(m:QueueRow)=>'<p>'+esc(m.title)+(m.topic_title?' · '+esc(m.topic_title):'')+' · '+esc(m.handle??'YO Community')+'</p><p class="message">'+esc(m.body)+'</p>';
  const open=actor.admin?await postingOpen(env):false;
  return '<h2>Մոդերացիայի հերթ</h2>'+(actor.admin?'<p>Անդամների հրապարակումներն այս պահին '+(open?'բաց են․ չատերում անմիջապես, ալիքներում՝ հաստատումից հետո։':'փակ են։')+'</p>'+form(p,nonce,'postingSwitch',{open:open?'0':'1'},open?'Փակել անդամների հրապարակումները':'Բացել անդամների հրապարակումները'):'')+
    '<h3>Սպասող հաղորդագրություններ</h3>'+(pending.length?pending.slice(0,50).map(m=>'<details><summary>#'+m.id+' · '+esc(m.handle??'Անդամ')+'</summary>'+describe(m)+form(p,nonce,'reviewMessage',{message:m.id,decision:'approve'},'Հաստատել և հրապարակել')+form(p,nonce,'reviewMessage',{message:m.id,decision:'reject'},'Մերժել')+'</details>').join(''):'<p>Սպասող հաղորդագրություններ չկան։</p>')+
    (pending.length>50?'<a href="'+base+'&amp;before='+pending[49]!.id+'">Ավելի հին հաղորդագրություններ</a>':'')+
    '<h3>Բողոքներ</h3>'+(reports.length?reports.slice(0,50).map(m=>'<details><summary>#'+m.report_id+' · '+esc(reasons[m.reason as keyof typeof reasons]??m.reason)+'</summary>'+describe(m)+(m.status==='published'?form(p,nonce,'reviewMessage',{message:m.id,decision:'hide'},'Թաքցնել հաղորդագրությունը'):'<p>Հաղորդագրությունն արդեն տեսանելի չէ։</p>')+form(p,nonce,'reviewReport',{report:m.report_id,decision:'resolved'},'Նշել ուսումնասիրված')+form(p,nonce,'reviewReport',{report:m.report_id,decision:'dismissed'},'Մերժել բողոքը')+'</details>').join(''):'<p>Բաց բողոքներ չկան։</p>')+(reports.length>50?'<a href="'+base+'&amp;reportBefore='+reports[49]!.report_id+'">Ավելի հին բողոքներ</a>':'');
}
export async function moderateAction(env:Env,actor:ModerationActor,f:URLSearchParams){
  const sc=scope(actor),action=f.get('action');
  if(action==='postingSwitch'){
    if(!actor.admin||(f.get('open')!=='0'&&f.get('open')!=='1'))throw new ModerationError('Forbidden');
    const r=await env.DB.prepare('UPDATE yo_member_settings SET posting_open=? WHERE id=1 AND '+adminScope).bind(Number(f.get('open')),actor.uid).run();if(r.meta.changes!==1)throw new ModerationError('Invalid settings');
    return;
  }
  if(action==='reviewReport'){
    const rid=id(f.get('report')),decision=f.get('decision');
    if(decision!=='resolved'&&decision!=='dismissed')throw new ModerationError('Invalid decision');
    const r=await env.DB.prepare("UPDATE yo_message_reports SET state=?,reviewed_at=?,reviewer_uid=? WHERE id=? AND state='open' AND EXISTS(SELECT 1 FROM yo_messages m WHERE m.id=yo_message_reports.message_id AND "+sc.sql+")").bind(decision,ts(),actor.uid,rid,...sc.values).run();
    if(r.meta.changes!==1)throw new ModerationError('Forbidden or already reviewed');return;
  }
  if(action!=='reviewMessage')throw new ModerationError('Invalid action');
  const mid=id(f.get('message')),decision=f.get('decision');
  if(decision!=='approve'&&decision!=='reject'&&decision!=='hide')throw new ModerationError('Invalid decision');
  const old=decision==='hide'?'published':'draft',next=decision==='approve'?'published':decision==='reject'?'archived':'hidden';
  const memberOnly=decision==='hide'?'':' AND EXISTS(SELECT 1 FROM yo_member_accounts a WHERE a.uid=m.author_uid)';
  const approval=decision==='approve'?" AND EXISTS(SELECT 1 FROM yo_member_accounts a JOIN bbs_user u ON u.uid=a.uid WHERE a.uid=m.author_uid AND a.state='active' AND u.gid=6 AND u.ban_scope=0) AND EXISTS(SELECT 1 FROM yo_spaces s WHERE s.id=m.space_id AND s.status='published' AND s.visibility='public' AND (s.kind IN ('chat','topic_chat') OR (s.kind='channel' AND "+channelPublisher('s.id','m.author_uid')+")) AND "+topicVisible+")":'';
  // Both statements use the same authorization predicate inside a D1 transaction.
  const criteria="m.id=? AND m.status=? AND "+sc.sql+memberOnly+approval;
  const audit=env.DB.prepare(visibleTopics+'INSERT INTO yo_moderation_log(space_id,actor_uid,action,target_id,created_at) SELECT m.space_id,?,?,m.id,? FROM yo_messages m WHERE '+criteria).bind(actor.uid,'member:'+decision,ts(),mid,old,...sc.values);
  const update=env.DB.prepare(visibleTopics+'UPDATE yo_messages AS m SET status=? WHERE '+criteria).bind(next,mid,old,...sc.values);
  const r=await env.DB.batch([audit,update]);if(r[0]?.meta.changes!==1||r[1]?.meta.changes!==1)throw new ModerationError('Forbidden, inaccessible or already reviewed');
}
export async function rolePanel(env:Env,nonce:string){
  const spaces=(await env.DB.prepare('SELECT id,title,kind FROM yo_spaces WHERE status<>? ORDER BY id DESC LIMIT 100').bind('archived').all<{id:number;title:string}>()).results;
  const members=(await env.DB.prepare("SELECT a.uid,a.handle FROM yo_member_accounts a JOIN bbs_user u ON u.uid=a.uid WHERE a.state='active' AND u.gid=6 AND u.ban_scope=0 ORDER BY a.uid DESC LIMIT 100").all<{uid:number;handle:string}>()).results;
  const grants=(await env.DB.prepare('SELECT r.space_id,r.uid,s.title,a.handle,a.state FROM yo_space_roles r JOIN yo_spaces s ON s.id=r.space_id JOIN yo_member_accounts a ON a.uid=r.uid WHERE r.can_moderate=1 ORDER BY r.space_id,r.uid LIMIT 200').all<{space_id:number;uid:number;title:string;handle:string;state:string}>()).results;
  return '<h2>Մոդերատորներ</h2><p>Մոդերատորն իրավունք ունի հաստատելու, մերժելու կամ թաքցնելու միայն իրեն վստահված տարածքի անդամների հաղորդագրությունները և ուսումնասիրելու բողոքները։ Ալիքի մոդերատորը կարող է նաև հրապարակում ուղարկել նախնական հաստատման։ Նա չի կարող հաստատել սեփական հաղորդագրությունը, կառավարել հաշիվները կամ տեսնել գաղտնաբառերը։</p>'+(spaces.length&&members.length?'<form method="post" action="/yo-admin">'+nonce+hidden('action','assignModerator')+'<label>Տարածք<select name="space">'+spaces.map(s=>'<option value="'+s.id+'">'+esc(s.title)+'</option>').join('')+'</select></label><label>Հաստատված անդամ<select name="uid">'+members.map(m=>'<option value="'+m.uid+'">'+esc(m.handle)+'</option>').join('')+'</select></label><button>Նշանակել մոդերատոր</button></form>':'<p>Անհրաժեշտ է ունենալ առնվազն մեկ տարածք և հաստատված անդամ։</p>')+
  '<h3>Նշանակված մոդերատորներ</h3>'+(grants.length?grants.map(g=>'<details><summary>'+esc(g.handle)+' · '+esc(g.title)+'</summary><p>Հաշվի կարգավիճակ՝ '+esc(g.state)+'</p>'+form('/yo-admin',nonce,'removeModerator',{space:g.space_id,uid:g.uid},'Հեռացնել իրավունքը')+'</details>').join(''):'<p>Մոդերատորներ դեռ չկան։</p>');
}
export async function roleAction(env:Env,actor:ModerationActor,f:URLSearchParams){
  if(!actor.admin)throw new ModerationError('Forbidden');
  const sid=id(f.get('space')),uid=id(f.get('uid')),action=f.get('action');
  if(action==='assignModerator'){
    const assignment=env.DB.prepare("INSERT INTO yo_space_roles(space_id,uid,can_moderate,can_publish) SELECT s.id,a.uid,1,0 FROM yo_spaces s JOIN yo_member_accounts a ON a.uid=? JOIN bbs_user u ON u.uid=a.uid WHERE s.id=? AND s.status<>'archived' AND a.state='active' AND u.gid=6 AND u.ban_scope=0 AND "+adminScope+" AND (EXISTS(SELECT 1 FROM yo_space_roles existing WHERE existing.space_id=s.id AND existing.uid=a.uid AND existing.can_moderate=1) OR (SELECT COUNT(*) FROM yo_space_roles current WHERE current.space_id=s.id AND current.can_moderate=1)<"+limitSQL('community_moderator_limit')+") ON CONFLICT(space_id,uid) DO UPDATE SET can_moderate=1,can_publish=0").bind(uid,sid,actor.uid);
    const r=await env.DB.batch([assignment,env.DB.prepare("DELETE FROM yo_owner_appointments WHERE space_id=? AND uid=? AND "+adminScope+" AND EXISTS(SELECT 1 FROM yo_space_roles r WHERE r.space_id=? AND r.uid=? AND r.can_moderate=1)").bind(sid,uid,actor.uid,sid,uid)]);
    if(r[0]?.meta.changes!==1)throw new GovernanceError(409,'Assignment unavailable or limit reached');return;
  }
  if(action==='removeModerator'){
    const r=await env.DB.prepare('DELETE FROM yo_space_roles WHERE space_id=? AND uid=? AND EXISTS(SELECT 1 FROM yo_member_accounts WHERE uid=?) AND '+adminScope).bind(sid,uid,uid,actor.uid).run();
    if(r.meta.changes!==1)throw new ModerationError('Not found');return;
  }
  throw new ModerationError('Invalid action');
}


export function parseMessageIds(value:string):number[]{
  const parts=value.split(',');
  if(parts.length>50)throw new ModerationError('Too many messages');
  return [...new Set(parts.map(id))];
}
export async function communityMessageRights(env:Env,actor:ModerationActor,space:number,topic:number|null,ids:number[]){
  if(ids.length===0||ids.length>50||ids.some(n=>!Number.isSafeInteger(n)||n<1))throw new ModerationError('Invalid messages');
  const sc=scope(actor),eligible=actor.admin?adminScope:activeViewer;
  const placeholders=ids.map(()=>'?').join(',');
  const rows=await env.DB.prepare(visibleTopics+"SELECT m.id,CASE WHEN m.author_uid=? THEN 1 ELSE 0 END AS own,CASE WHEN "+sc.sql+" THEN 1 ELSE 0 END AS can_moderate FROM yo_messages m JOIN yo_spaces s ON s.id=m.space_id JOIN bbs_user u ON u.uid=m.author_uid LEFT JOIN yo_member_accounts ma ON ma.uid=u.uid WHERE m.author_mode='community' AND s.id=? AND m.topic_id IS ? AND m.id IN ("+placeholders+") AND "+publicMessage+" AND "+eligible).bind(actor.uid,...sc.values,space,topic,...ids,actor.uid).all<{id:number;own:number;can_moderate:number}>();
  return rows.results;
}
