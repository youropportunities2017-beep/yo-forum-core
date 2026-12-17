import type { Env } from './types/env';
import { GovernanceError } from './yo-governance';

export type Category={id:number;name:string;enabled:number};
const active=(uid:string)=>"EXISTS(SELECT 1 FROM yo_member_accounts a JOIN bbs_user u ON u.uid=a.uid WHERE a.uid="+uid+" AND a.state='active' AND u.gid=6 AND u.ban_scope=0)";
const admin="EXISTS(SELECT 1 FROM bbs_user a WHERE a.uid=? AND a.gid=1 AND a.ban_scope=0 AND a.username='YOAdmin' AND a.email='yo-admin@local.invalid')";
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c));
const hidden=(k:string,v:unknown)=>'<input type="hidden" name="'+esc(k)+'" value="'+esc(v)+'">';
const now=()=>Math.floor(Date.now()/1000);
export function categoryValue(v:string|null):number|null {
  if(v===null||v==='')return null;
  if(!/^[1-9][0-9]*$/.test(v)||!Number.isSafeInteger(Number(v)))throw new GovernanceError(400,'Invalid category');
  return Number(v);
}
function required(v:string|null):number {const id=categoryValue(v);if(id===null)throw new GovernanceError(400,'Required ID');return id;}
export async function categories(env:Env):Promise<Category[]> {
  return (await env.DB.prepare('SELECT id,name,enabled FROM yo_categories ORDER BY id LIMIT 101').all<Category>()).results;
}
export function categorySelect(rows:Category[],current:number|null=null) {
  return '<label>Կատեգորիա<select name="category"><option value=""'+(current===null?' selected':'')+'>Առանց կատեգորիայի</option>'+rows.filter(r=>r.enabled===1||r.id===current).map(r=>'<option value="'+r.id+'"'+(r.id===current?' selected':'')+(r.enabled!==1?' disabled':'')+'>'+esc(r.name)+(r.enabled!==1?' (անջատված)':'')+'</option>').join('')+'</select></label>';
}
export const validCategory="(? IS NULL OR EXISTS(SELECT 1 FROM yo_categories c WHERE c.id=? AND c.enabled=1))";
export async function assignCategory(env:Env,actor:number,isAdmin:boolean,f:URLSearchParams) {
  const space=required(f.get('space')),category=categoryValue(f.get('category'));
  const scope=isAdmin?admin:active('?')+" AND EXISTS(SELECT 1 FROM yo_space_owners o WHERE o.space_id=s.id AND o.uid=?)";
  const params=isAdmin?[actor]:[actor,actor];
  const r=await env.DB.prepare("UPDATE yo_spaces AS s SET category_id=? WHERE s.id=? AND s.status<>'archived' AND "+validCategory+" AND "+scope).bind(category,space,category,category,...params).run();
  if(r.meta.changes!==1)throw new GovernanceError(403,'Invalid category or permission');
}
export async function categoryAdminPanel(env:Env,nonce:string) {
  const rows=await categories(env);
  const form=(action:string,inner:string,label:string)=>'<form method="post" action="/yo-admin">'+nonce+hidden('action',action)+inner+'<button>'+label+'</button></form>';
  return '<h2>Համայնքների կատեգորիաներ</h2><p>Անջատված կատեգորիան չի ցուցադրվում հանրային ցանկում, սակայն նախկին նշանակումները չեն ջնջվում։</p>'+
    form('addCategory','<label>Անվանում<input name="name" maxlength="80" required></label>','+ Ավելացնել կատեգորիա')+
    rows.map(r=>'<details><summary>'+esc(r.name)+(r.enabled?'':' · Անջատված')+'</summary>'+
    form('renameCategory',hidden('category',r.id)+'<label>Անվանում<input name="name" maxlength="80" required value="'+esc(r.name)+'"></label>','Պահպանել անվանումը')+
    form('toggleCategory',hidden('category',r.id)+hidden('enabled',r.enabled?'0':'1'),r.enabled?'Անջատել':'Միացնել')+'</details>').join('');
}
export async function categoryAdminAction(env:Env,uid:number,f:URLSearchParams) {
  const action=f.get('action');
  if(action==='toggleCategory'){
    const value=f.get('enabled');if(value!=='0'&&value!=='1')throw new GovernanceError(400,'Invalid setting');
    const r=await env.DB.prepare('UPDATE yo_categories SET enabled=? WHERE id=? AND '+admin).bind(Number(value),required(f.get('category')),uid).run();
    if(r.meta.changes!==1)throw new GovernanceError(403,'Unavailable');
    return;
  }
  const name=(f.get('name')??'').normalize('NFKC').trim(),key=name.toLocaleLowerCase('hy');
  if(!name||[...name].length>80||/[\p{Cc}\p{Cf}]/u.test(name))throw new GovernanceError(400,'Invalid name');
  let r;
  if(action==='addCategory')r=await env.DB.prepare('INSERT OR IGNORE INTO yo_categories(name,name_key) SELECT ?,? WHERE '+admin+' AND (SELECT COUNT(*) FROM yo_categories)<100').bind(name,key,uid).run();
  else if(action==='renameCategory')r=await env.DB.prepare('UPDATE OR IGNORE yo_categories SET name=?,name_key=? WHERE id=? AND '+admin).bind(name,key,required(f.get('category')),uid).run();
  else throw new GovernanceError(400,'Unknown action');
  if(r.meta.changes!==1)throw new GovernanceError(409,'Duplicate or unavailable category');
}
// Counts exclude suspended and banned accounts. No subscriber identities are public.
export const subscriberCount=(space:string)=>"(SELECT COUNT(*) FROM yo_subscriptions sub JOIN yo_member_accounts a ON a.uid=sub.uid JOIN bbs_user u ON u.uid=a.uid WHERE sub.space_id="+space+" AND a.state='active' AND u.gid=6 AND u.ban_scope=0)";
export async function changeSubscription(env:Env,uid:number,f:URLSearchParams) {
  const space=required(f.get('space')),operation=f.get('operation');
  if(operation==='join'){
    // Idempotent; a single unique row per account/space. Write-time active/public checks.
    const r=await env.DB.prepare("INSERT OR IGNORE INTO yo_subscriptions(space_id,uid,created_at) SELECT s.id,?,? FROM yo_spaces s WHERE s.id=? AND s.status='published' AND s.visibility='public' AND "+active('?')+" AND (SELECT COUNT(*) FROM yo_subscriptions WHERE uid=?)<500").bind(uid,now(),space,uid,uid).run();
    if(r.meta.changes!==1&&!await env.DB.prepare("SELECT 1 FROM yo_subscriptions sub JOIN yo_spaces s ON s.id=sub.space_id WHERE sub.uid=? AND sub.space_id=? AND s.status='published' AND s.visibility='public' AND "+active('?')).bind(uid,space,uid).first())throw new GovernanceError(409,'Unavailable or limit reached');
  }else if(operation==='leave'){
    await env.DB.prepare('DELETE FROM yo_subscriptions WHERE uid=? AND space_id=? AND '+active('?')).bind(uid,space,uid).run();
  }else throw new GovernanceError(400,'Invalid operation');
  return space;
}
export async function subscriptionPanel(env:Env,uid:number,url:URL,nonce:string) {
  const space=required(url.searchParams.get('space'));
  const row=await env.DB.prepare("SELECT s.id,s.title,"+subscriberCount('s.id')+" subscriber_count,EXISTS(SELECT 1 FROM yo_subscriptions sub WHERE sub.space_id=s.id AND sub.uid=?) joined FROM yo_spaces s WHERE s.id=? AND s.status='published' AND s.visibility='public' AND "+active('?')).bind(uid,space,uid).first<{id:number;title:string;subscriber_count:number;joined:number}>();
  if(!row)return '<h1>Համայնքն անհասանելի է։</h1><a href="/">Վերադառնալ</a>';
  return '<h1>'+esc(row.title)+'</h1><p>'+Number(row.subscriber_count)+' բաժանորդ · '+(row.joined?'Դու բաժանորդագրված ես։':'Դու դեռ բաժանորդագրված չես։')+'</p><form method="post" action="/yo-member">'+nonce+hidden('action','subscription')+hidden('space',row.id)+hidden('operation',row.joined?'leave':'join')+'<button>'+(row.joined?'Դուրս գալ / Չեղարկել բաժանորդագրությունը':'Միանալ / Բաժանորդագրվել')+'</button></form><a href="/?space='+row.id+'">Վերադառնալ համայնք</a>';
}
export async function subscriptionsPanel(env:Env,uid:number,nonce:string) {
  const rows=(await env.DB.prepare("SELECT s.id,CASE WHEN s.status='published' AND s.visibility='public' THEN s.title ELSE NULL END title,CASE WHEN s.status='published' AND s.visibility='public' THEN "+subscriberCount('s.id')+" ELSE NULL END subscriber_count FROM yo_subscriptions sub JOIN yo_spaces s ON s.id=sub.space_id WHERE sub.uid=? AND "+active('?')+" ORDER BY sub.created_at DESC,s.id DESC LIMIT 500").bind(uid,uid).all<{id:number;title:string|null;subscriber_count:number|null}>()).results;
  return '<h1>Իմ բաժանորդագրությունները</h1>'+(rows.length?rows.map(r=>'<details><summary>'+(r.title===null?'Անհասանելի համայնք':esc(r.title)+' · '+Number(r.subscriber_count)+' բաժանորդ')+'</summary>'+(r.title===null?'':'<a href="/?space='+r.id+'">Բացել</a>')+'<form method="post" action="/yo-member">'+nonce+hidden('action','subscription')+hidden('space',r.id)+hidden('operation','leave')+hidden('returnList','1')+'<button class="secondary">Չեղարկել բաժանորդագրությունը</button></form></details>').join(''):'<p>Դեռ բաժանորդագրություններ չունես։</p>')+'<a href="/">Բացահայտել համայնքները</a>';
}
