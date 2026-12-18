import { categories,categorySelect,categoryValue,validCategory } from './yo-directory';
import { mediaPlaceholder } from './yo-media-placeholder';
import type { Env } from './types/env';
import { limitSQL, GovernanceError } from './yo-governance';

export const ownerGrant=(space:string,uid:string)=>"EXISTS(SELECT 1 FROM yo_space_owners o WHERE o.space_id="+space+" AND o.uid="+uid+")";
export const localGrant=(space:string,uid:string)=>"EXISTS(SELECT 1 FROM yo_space_roles lr WHERE lr.space_id="+space+" AND lr.uid="+uid+" AND lr.can_moderate=1)";
export const globalGrant=(uid:string)=>"EXISTS(SELECT 1 FROM yo_global_moderators gg WHERE gg.uid="+uid+")";
export const channelPublisher=(space:string,uid:string)=>"("+ownerGrant(space,uid)+" OR "+localGrant(space,uid)+" OR "+globalGrant(uid)+")";
const active=(uid:string)=>"EXISTS(SELECT 1 FROM yo_member_accounts ma JOIN bbs_user u ON u.uid=ma.uid WHERE ma.uid="+uid+" AND ma.state='active' AND u.gid=6 AND u.ban_scope=0)";
const admin=(uid:string)=>"EXISTS(SELECT 1 FROM bbs_user a WHERE a.uid="+uid+" AND a.gid=1 AND a.ban_scope=0 AND a.username='YOAdmin' AND a.email='yo-admin@local.invalid')";
const now=()=>Math.floor(Date.now()/1000);
const kinds={chat:'Ընդհանուր չատ',topic_chat:'Թեմատիկ համայնք',channel:'Տեղեկատվական ալիք'} as const;
const states:Record<string,string>={pending:'Սպասում է հաստատման',approved:'Հաստատված',rejected:'Մերժված',published:'Հրապարակված',draft:'Սևագիր',archived:'Արխիվացված',accepted:'Ընդունված',declined:'Մերժված',revoked:'Չեղարկված'};
function esc(v:unknown){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c))}
function id(v:unknown){const s=String(v??'');if(!/^[1-9][0-9]*$/.test(s)||!Number.isSafeInteger(Number(s)))throw new GovernanceError(400,'Invalid ID');return Number(s)}
function hidden(k:string,v:unknown){return '<input type="hidden" name="'+esc(k)+'" value="'+esc(v)+'">'}
function form(path:string,nonce:string,action:string,inner:string,label:string){return '<form method="post" action="'+path+'">'+nonce+hidden('action',action)+inner+'<button>'+label+'</button></form>'}
type Space={id:number;title:string;kind:keyof typeof kinds;status:string;visibility:string;category_id?:number|null;owner_reopen?:number};
type SpaceRequest={id:number;title:string;description:string;kind:keyof typeof kinds;status:string;handle?:string;space_id:number|null;category_name?:string|null};
const kindOptions=Object.entries(kinds).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('');
const ownerCapacity=(uid:string)=>"(SELECT COUNT(*) FROM yo_space_owners so WHERE so.uid="+uid+") < "+limitSQL('member_space_limit');
export const creationVisibilitySelect='<label>Հասանելիություն<select name="visibility"><option value="public">Հանրային</option><option value="private" disabled>Փակ (առայժմ անհասանելի)</option></select></label><small>Փակ համայնքների ստեղծումը դեռ չի սպասարկվում։</small>';
// Admins may prepare a closed draft, but closed membership is not available.
export const adminCreationVisibilitySelect='<label>Հասանելիություն<select name="visibility"><option value="public">Հանրային</option><option value="private">Փակ (սևագիր)</option></select></label><small>Փակ սևագիրը հասանելի է միայն կառավարման բաժնում։ Անդամներ և հրավերներ դեռ չեն կարող ավելացվել։</small>';
export function adminCreationPublish(f:URLSearchParams):boolean {
  const visibility=f.get('visibility')??'public';
  if(visibility!=='public'&&visibility!=='private')throw new GovernanceError(400,'Invalid visibility');
  if(visibility==='private'&&f.get('publish')==='1')throw new GovernanceError(400,'Closed communities can only be saved as drafts');
  return visibility==='public'&&f.get('publish')==='1';
}
export function assertPublicCreation(f:URLSearchParams){
  if((f.get('visibility')??'public')!=='public')throw new GovernanceError(400,'Private community creation is unavailable');
}
// An owner may reopen an owner-initiated closure, not an administrative hold.
export async function changeOwnVisibility(env:Env,uid:number,f:URLSearchParams){
  const actor=id(uid),space=id(f.get('space')),visibility=f.get('visibility');
  if(visibility!=='public'&&visibility!=='private')throw new GovernanceError(400,'Invalid visibility');
  const guard="s.id=? AND s.status='published' AND "+active('?')+" AND "+ownerGrant('s.id','?')+" AND (s.visibility='public' OR s.owner_closed=1)";
  const audit=env.DB.prepare("INSERT INTO yo_moderation_log(space_id,actor_uid,action,target_id,created_at) SELECT s.id,?,?,s.id,? FROM yo_spaces s WHERE "+guard).bind(actor,'owner:visibility:'+visibility,now(),space,actor,actor);
  const update=env.DB.prepare("UPDATE yo_spaces AS s SET visibility=?,owner_closed=? WHERE "+guard).bind(visibility,visibility==='private'?1:0,space,actor,actor);
  const result=await env.DB.batch([audit,update]);
  if(result[0]?.meta.changes!==1||result[1]?.meta.changes!==1)throw new GovernanceError(403,'Unavailable or held by administrator');
}
export async function requestSpace(env:Env,uid:number,f:URLSearchParams){
  assertPublicCreation(f);
  const actor=id(uid),title=(f.get('title')??'').trim(),description=(f.get('description')??'').trim(),kind=f.get('kind')??'',category=categoryValue(f.get('category'));
  if(!title||[...title].length>120||[...description].length>2000||!Object.prototype.hasOwnProperty.call(kinds,kind))throw new GovernanceError(400,'Invalid application');
  const result=await env.DB.prepare("INSERT INTO yo_space_requests(requester_uid,title,description,kind,created_at,category_id) SELECT ?,?,?,?,?,? WHERE "+active(String(actor))+" AND (SELECT COUNT(*) FROM yo_space_owners WHERE uid=?) + (SELECT COUNT(*) FROM yo_space_requests WHERE requester_uid=? AND status='pending') < "+limitSQL('member_space_limit')+" AND (SELECT COUNT(*) FROM yo_space_requests WHERE status='pending')<100 AND "+validCategory).bind(actor,title,description,kind,now(),category,actor,actor,category,category).run();
  if(result.meta.changes!==1)throw new GovernanceError(409,'Limit or pending queue full');
}
export async function reviewSpaceRequest(env:Env,adminUid:number,f:URLSearchParams){
  const actor=id(adminUid),request=id(f.get('request')),decision=f.get('decision');
  if(decision!=='approve'&&decision!=='reject')throw new GovernanceError(400,'Invalid decision');
  const guard="r.id=? AND r.status='pending' AND "+admin(String(actor));
  if(decision==='reject'){
    const r=await env.DB.prepare("UPDATE yo_space_requests AS r SET status='rejected',reviewer_uid=?,reviewed_at=? WHERE "+guard).bind(actor,now(),request).run();
    if(r.meta.changes!==1)throw new GovernanceError(409,'Unavailable');return;
  }
  const valid=guard+" AND "+active('r.requester_uid')+" AND "+ownerCapacity('r.requester_uid');
  const slug="('member-request-'||r.id)";
  const r=await env.DB.batch([
    env.DB.prepare("INSERT INTO yo_spaces(slug,title,description,kind,status,visibility,created_at,category_id) SELECT "+slug+",r.title,r.description,r.kind,'published','public',?,(SELECT id FROM yo_categories WHERE id=r.category_id AND enabled=1) FROM yo_space_requests r WHERE "+valid).bind(now(),request),
    env.DB.prepare("INSERT INTO yo_space_owners(space_id,uid,assigned_at) SELECT s.id,r.requester_uid,? FROM yo_space_requests r JOIN yo_spaces s ON s.slug="+slug+" WHERE "+valid).bind(now(),request),
    env.DB.prepare("INSERT INTO yo_topics(space_id,depth,title,status,is_general) SELECT s.id,1,'Ընդհանուր','published',1 FROM yo_spaces s JOIN yo_space_requests r ON s.slug="+slug+" WHERE r.id=? AND s.kind='topic_chat' AND r.status='pending'").bind(request),
    env.DB.prepare("UPDATE yo_space_requests AS r SET status='approved',space_id=(SELECT s.id FROM yo_spaces s WHERE s.slug="+slug+"),reviewer_uid=?,reviewed_at=? WHERE "+guard+" AND EXISTS(SELECT 1 FROM yo_space_owners o JOIN yo_spaces s ON s.id=o.space_id WHERE s.slug="+slug+" AND o.uid=r.requester_uid)").bind(actor,now(),request),
  ]);
  if(r[0]?.meta.changes!==1||r[1]?.meta.changes!==1||r[3]?.meta.changes!==1)throw new GovernanceError(409,'Unavailable or owner limit reached');
}
export async function spaceRequestPanel(env:Env,nonce:string,url:URL){
  const before=url.searchParams.get('before')?id(url.searchParams.get('before')):Number.MAX_SAFE_INTEGER;
  const rows=(await env.DB.prepare("SELECT r.id,r.title,r.description,r.kind,r.status,r.space_id,a.handle,(SELECT name FROM yo_categories WHERE id=r.category_id) category_name FROM yo_space_requests r JOIN yo_member_accounts a ON a.uid=r.requester_uid WHERE r.status='pending' AND r.id<? ORDER BY r.id DESC LIMIT 51").bind(before).all<SpaceRequest>()).results;
  const total=await env.DB.prepare("SELECT COUNT(*) n FROM yo_space_requests WHERE status='pending'").first<{n:number}>();
  return '<h2>Համայնք ստեղծելու հայտեր · '+Number(total?.n??0)+'</h2><p>Հաստատելուց առաջ ստուգիր անվանումը, նկարագրությունը և համայնքի նպատակը։ Հաստատումը կստեղծի հանրային տարածք և անդամին կդարձնի սեփականատեր։</p>'+
    (rows.length?rows.slice(0,50).map(r=>'<details><summary>'+esc(r.title)+' · '+esc(r.handle)+'</summary><p>'+esc(kinds[r.kind])+(r.category_name?' · '+esc(r.category_name):'')+'</p><p class="message">'+esc(r.description)+'</p>'+form('/yo-admin',nonce,'reviewSpaceRequest',hidden('request',r.id)+hidden('decision','approve'),'Հաստատել և ստեղծել')+form('/yo-admin',nonce,'reviewSpaceRequest',hidden('request',r.id)+hidden('decision','reject'),'Մերժել հայտը')+'</details>').join(''):'<p>Սպասող հայտեր չկան։</p>')+
    (rows.length>50?'<a href="/yo-admin?panel=spaceRequests&amp;before='+rows[49]!.id+'">Ավելի հին հայտեր</a>':'');
}
const localCapacity=(space:string)=>"(SELECT COUNT(*) FROM yo_space_roles r WHERE r.space_id="+space+" AND r.can_moderate=1)<"+limitSQL('community_moderator_limit');
export async function inviteLocalModerator(env:Env,uid:number,f:URLSearchParams){
  const actor=id(uid),space=id(f.get('space')),handle=(f.get('handle')??'').normalize('NFKC').trim().toLowerCase();
  if(!handle||[...handle].length>24)throw new GovernanceError(400,'Invalid member');
  const t=now();
  const r=await env.DB.prepare("INSERT INTO yo_role_invites(space_id,inviter_uid,invitee_uid,created_at,expires_at) SELECT s.id,?,a.uid,?,? FROM yo_spaces s JOIN yo_member_accounts a ON a.handle=? WHERE s.id=? AND s.status<>'archived' AND a.uid<>? AND "+active(String(actor))+" AND "+ownerGrant('s.id',String(actor))+" AND "+active('a.uid')+" AND NOT "+localGrant('s.id','a.uid')+" AND "+localCapacity('s.id')+" AND NOT EXISTS(SELECT 1 FROM yo_role_invites i WHERE i.space_id=s.id AND i.invitee_uid=a.uid AND i.state='pending' AND i.expires_at>?) AND (SELECT COUNT(*) FROM yo_role_invites i WHERE i.inviter_uid=? AND i.state='pending' AND i.expires_at>?)<20").bind(actor,t,t+7*86400,handle,space,actor,t,actor,t).run();
  if(r.meta.changes!==1)throw new GovernanceError(409,'Invitation unavailable');
}
export async function respondLocalInvite(env:Env,uid:number,f:URLSearchParams){
  const actor=id(uid),invite=id(f.get('invite')),decision=f.get('decision'),t=now();
  if(decision!=='accept'&&decision!=='decline')throw new GovernanceError(400,'Invalid decision');
  const base="i.id=? AND i.invitee_uid=? AND i.state='pending' AND i.expires_at>? AND "+active(String(actor));
  if(decision==='decline'){
    const r=await env.DB.prepare("UPDATE yo_role_invites AS i SET state='declined' WHERE "+base).bind(invite,actor,t).run();if(r.meta.changes!==1)throw new GovernanceError(409,'Invitation unavailable');return;
  }
  const valid=base+" AND "+active('i.inviter_uid')+" AND "+ownerGrant('i.space_id','i.inviter_uid')+" AND EXISTS(SELECT 1 FROM yo_spaces s WHERE s.id=i.space_id AND s.status<>'archived') AND NOT "+localGrant('i.space_id','i.invitee_uid')+" AND "+localCapacity('i.space_id');
  const token=crypto.randomUUID();
  const r=await env.DB.batch([
    env.DB.prepare("UPDATE yo_role_invites AS i SET state='accepted',accept_token=? WHERE "+valid).bind(token,invite,actor,t),
    env.DB.prepare("INSERT INTO yo_space_roles(space_id,uid,can_moderate,can_publish) SELECT i.space_id,i.invitee_uid,1,0 FROM yo_role_invites i WHERE i.id=? AND i.accept_token=? AND i.state='accepted' ON CONFLICT(space_id,uid) DO UPDATE SET can_moderate=1").bind(invite,token),
    env.DB.prepare("INSERT INTO yo_owner_appointments(space_id,uid,appointed_by) SELECT i.space_id,i.invitee_uid,i.inviter_uid FROM yo_role_invites i WHERE i.id=? AND i.accept_token=? AND i.state='accepted'").bind(invite,token)
  ]);
  if(r.some(x=>x.meta.changes!==1))throw new GovernanceError(409,'Invitation unavailable or limit reached');
}
export async function removeOwnerModerator(env:Env,uid:number,f:URLSearchParams){
  const actor=id(uid),space=id(f.get('space')),member=id(f.get('uid'));
  const r=await env.DB.prepare('DELETE FROM yo_space_roles WHERE space_id=? AND uid=? AND '+active(String(actor))+' AND '+ownerGrant('yo_space_roles.space_id',String(actor))+' AND EXISTS(SELECT 1 FROM yo_owner_appointments a WHERE a.space_id=yo_space_roles.space_id AND a.uid=yo_space_roles.uid AND a.appointed_by=?)').bind(space,member,actor).run();
  if(r.meta.changes!==1)throw new GovernanceError(409,'No owner appointment');
}
export async function revokeLocalInvite(env:Env,uid:number,f:URLSearchParams){
  const actor=id(uid),invite=id(f.get('invite'));
  const r=await env.DB.prepare("UPDATE yo_role_invites AS i SET state='revoked' WHERE i.id=? AND i.inviter_uid=? AND i.state='pending' AND "+active(String(actor))+" AND "+ownerGrant('i.space_id',String(actor))).bind(invite,actor).run();
  if(r.meta.changes!==1)throw new GovernanceError(409,'Invitation unavailable');
}
export async function memberSpaceLists(env:Env,uid:number){
  const actor=id(uid);
  const owned=(await env.DB.prepare("SELECT s.id,s.title,s.kind,s.status,s.visibility FROM yo_spaces s JOIN yo_space_owners o ON o.space_id=s.id WHERE o.uid=? ORDER BY s.id DESC LIMIT 101").bind(actor).all<Space>()).results;
  const scoped=(await env.DB.prepare("SELECT s.id,s.title,s.kind,s.status,s.visibility FROM yo_spaces s JOIN yo_space_roles r ON r.space_id=s.id WHERE r.uid=? AND r.can_moderate=1 ORDER BY s.id DESC LIMIT 101").bind(actor).all<Space>()).results;
  const isGlobal=!!await env.DB.prepare('SELECT uid FROM yo_global_moderators WHERE uid=?').bind(actor).first();
  const globalSpaces=isGlobal?(await env.DB.prepare("SELECT id,title,kind,status,visibility FROM yo_spaces ORDER BY id DESC LIMIT 101").all<Space>()).results:[];
  const link=(s:Space,canManagePhoto:boolean)=>'<div class="member-space"><p><strong>'+esc(s.title)+'</strong><small>'+esc(kinds[s.kind])+' · '+esc(states[s.status])+'</small><a href="/yo-member?view=moderation&amp;space='+s.id+'">Մոդերացիա</a>'+(s.status==='published'&&s.visibility==='public'?' · <a href="/?space='+s.id+'">Բացել</a>'+(s.kind!=='topic_chat'?' · <a href="/yo-member?view=compose&amp;space='+s.id+'">'+(s.kind==='channel'?'Ուղարկել հրապարակում':'Գրել հաղորդագրություն')+'</a>':''):'')+'</p>'+(canManagePhoto&&s.status!=='archived'?'<details><summary>Գլխավոր նկար</summary>'+mediaPlaceholder('community-photo')+'</details>':'')+'</div>';
  const section=(title:string,rows:Space[],canManagePhoto=false)=>'<details class="account-group"><summary>'+title+' · '+Math.min(rows.length,100)+(rows.length>100?'+':'')+'</summary>'+(rows.length?rows.slice(0,100).map(s=>link(s,canManagePhoto)).join(''):'<p>Դեռ չկան։</p>')+(rows.length>100?'<p>Ցուցադրված են վերջին 100 տարածքները։</p>':'')+'</details>';
  return '<h2>Իմ համայնքները և ալիքները</h2><a class="quick-link" href="/yo-member?view=spaces">Ստեղծել համայնք / կառավարել հայտերն ու հրավերները</a>'+section('Սեփական համայնքներ',owned,true)+(scoped.length?section('Իմ մոդերացիայի տարածքները',scoped):'')+(isGlobal?section('Համահարթակային մոդերատոր · բոլոր տարածքները',globalSpaces,true):'');
}
export async function memberSpacesPanel(env:Env,uid:number,nonce:string){
  const actor=id(uid),t=now();
  const categoryRows=await categories(env);
  const requests=(await env.DB.prepare("SELECT id,title,kind,description,status,space_id FROM yo_space_requests WHERE requester_uid=? ORDER BY id DESC LIMIT 50").bind(actor).all<SpaceRequest>()).results;
  const owned=(await env.DB.prepare("SELECT s.id,s.title,s.kind,s.status,s.visibility,s.category_id,s.owner_closed owner_reopen FROM yo_spaces s JOIN yo_space_owners o ON o.space_id=s.id WHERE o.uid=? ORDER BY s.id DESC LIMIT 100").bind(actor).all<Space>()).results;
  const inbox=(await env.DB.prepare("SELECT i.id,s.title FROM yo_role_invites i JOIN yo_spaces s ON s.id=i.space_id WHERE i.invitee_uid=? AND i.state='pending' AND i.expires_at>? AND "+active('i.inviter_uid')+" AND "+ownerGrant('i.space_id','i.inviter_uid')+" ORDER BY i.id DESC LIMIT 50").bind(actor,t).all<{id:number;title:string}>()).results;
  const outbound=(await env.DB.prepare("SELECT i.id,i.space_id,s.title,a.handle FROM yo_role_invites i JOIN yo_spaces s ON s.id=i.space_id JOIN yo_member_accounts a ON a.uid=i.invitee_uid WHERE i.inviter_uid=? AND i.state='pending' AND i.expires_at>? ORDER BY i.id DESC LIMIT 50").bind(actor,t).all<{id:number;space_id:number;title:string;handle:string}>()).results;
  const mods=(await env.DB.prepare("SELECT a.space_id,a.uid,m.handle,s.title FROM yo_owner_appointments a JOIN yo_member_accounts m ON m.uid=a.uid JOIN yo_spaces s ON s.id=a.space_id WHERE a.appointed_by=? AND "+ownerGrant('a.space_id',String(actor))+" ORDER BY a.space_id,a.uid LIMIT 100").bind(actor).all<{space_id:number;uid:number;handle:string;title:string}>()).results;
  const limit=await env.DB.prepare('SELECT member_space_limit n FROM yo_governance_settings WHERE id=1').first<{n:number}>();
  return '<h1>Իմ համայնքները և ալիքները</h1><p>Սահմանաչափ՝ '+Number(limit?.n??0)+'։ Ստեղծումը պահանջում է գլխավոր ադմինի հաստատումը։ Անվան կամ նկարագրության մեջ մի ավելացրու անձնական և կապի տվյալներ։</p>'+
    form('/yo-member',nonce,'requestSpace','<label>Անվանում<input name="title" required maxlength="120"></label><label>Տեսակ<select name="kind">'+kindOptions+'</select></label>'+creationVisibilitySelect+categorySelect(categoryRows)+'<label>Նկարագրություն<textarea name="description" rows="5" maxlength="2000"></textarea></label>'+mediaPlaceholder('community-photo'),'Ուղարկել ստեղծման հայտը')+
    '<h2>Իմ հայտերը</h2>'+(requests.length?requests.map(r=>'<p>'+esc(r.title)+' · '+esc(kinds[r.kind])+' · '+esc(states[r.status])+'</p>').join(''):'<p>Հայտեր չկան։</p>')+
    (owned.some(s=>s.status!=='archived')?'<h2>Իմ համայնքների կարգավորումները</h2>'+owned.filter(s=>s.status!=='archived').map(s=>'<details><summary>'+esc(s.title)+'</summary>'+form('/yo-member',nonce,'setOwnCategory',hidden('space',s.id)+categorySelect(categoryRows,s.category_id??null),'Պահպանել կատեգորիան')+(s.status==='published'?(s.visibility==='public'||s.owner_reopen===1?form('/yo-member',nonce,'setOwnVisibility',hidden('space',s.id)+'<label>Հասանելիություն<select name="visibility"><option value="public"'+(s.visibility==='public'?' selected':'')+'>Հանրային</option><option value="private"'+(s.visibility==='private'?' selected':'')+'>Փակ</option></select></label><p>Փակ համայնքը չի երևա և հասանելի չի լինի բաժանորդներին մինչև այն նորից բացելը։</p>','Պահպանել հասանելիությունը'):'<p>Հասանելիությունը սահմանափակված է ադմինի կողմից։</p>'):'')+mediaPlaceholder('community-photo')+'</details>').join(''):'')+
    '<h2>Համայնքային մոդերատորների հրավերներ</h2><p>Հրավերը միայն տվյալ համայնքի համար է։ Նշված անդամը պետք է ընդունի այն իր էջից։</p>'+
    (owned.filter(s=>s.status!=='archived').length?form('/yo-member',nonce,'inviteLocalModerator','<label>Իմ համայնքը<select name="space">'+owned.filter(s=>s.status!=='archived').map(s=>'<option value="'+s.id+'">'+esc(s.title)+'</option>').join('')+'</select></label><label>Անդամի օգտանունը<input name="handle" required maxlength="24"></label>','Հրավիրել մոդերատոր'):'')+
    '<h3>Ինձ ուղարկված հրավերները</h3>'+(inbox.length?inbox.map(i=>'<details><summary>'+esc(i.title)+'</summary>'+form('/yo-member',nonce,'respondLocalInvite',hidden('invite',i.id)+hidden('decision','accept'),'Ընդունել')+form('/yo-member',nonce,'respondLocalInvite',hidden('invite',i.id)+hidden('decision','decline'),'Մերժել')+'</details>').join(''):'<p>Հրավերներ չկան։</p>')+
    '<h3>Իմ ուղարկած հրավերները</h3>'+(outbound.length?outbound.map(i=>'<details><summary>'+esc(i.title)+' · '+esc(i.handle)+'</summary>'+form('/yo-member',nonce,'revokeLocalInvite',hidden('invite',i.id),'Չեղարկել հրավերը')+'</details>').join(''):'<p>Սպասող հրավերներ չկան։</p>')+
    '<h3>Իմ կողմից նշանակված մոդերատորները</h3>'+(mods.length?mods.map(i=>'<details><summary>'+esc(i.title)+' · '+esc(i.handle)+'</summary>'+form('/yo-member',nonce,'removeOwnerModerator',hidden('space',i.space_id)+hidden('uid',i.uid),'Հեռացնել իրավունքը')+'</details>').join(''):'<p>Չկան։</p>');
}
