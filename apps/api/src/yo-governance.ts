import type { Env } from './types/env';
const fields=[
  ['global_moderator_limit','Համահարթակային մոդերատորների ընդհանուր թիվը',10],
  ['community_moderator_limit','Մեկ համայնքի մոդերատորների թիվը',5],
  ['member_space_limit','Մեկ անդամի ստեղծած համայնքների և սպասող հայտերի ընդհանուր թիվը',3],
  ['root_topic_limit','Լրացուցիչ թեմաների առավելագույն թիվը',50],
  ['child_topic_limit','Հին ենթաթեմաների սահմանաչափ (նորերը չեն ստեղծվում)',20],
] as const;
type LimitKey=typeof fields[number][0];
const adminGuard="EXISTS(SELECT 1 FROM bbs_user admin WHERE admin.uid=? AND admin.gid=1 AND admin.ban_scope=0 AND admin.username='YOAdmin' AND admin.email='yo-admin@local.invalid')";
export class GovernanceError extends Error {
  constructor(public readonly status:number,message:string){super(message);}
}
export function limitSQL(key:LimitKey){
  // The identifier is selected only by application code, never by a request.
  return '(SELECT '+key+' FROM yo_governance_settings WHERE id=1)';
}
export function topicCapacity(space:string,parent:string){
  return '(SELECT COUNT(*) FROM yo_topics existing WHERE existing.space_id='+space+' AND existing.parent_id IS '+parent+" AND existing.status<>'archived' AND existing.is_general=0) < CASE WHEN "+parent+' IS NULL THEN '+limitSQL('root_topic_limit')+' ELSE '+limitSQL('child_topic_limit')+' END';
}
function esc(v:unknown){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c))}
function id(v:string|null){if(!v||!/^[1-9][0-9]*$/.test(v)||!Number.isSafeInteger(Number(v)))throw new GovernanceError(400,'Invalid member');return Number(v)}
export async function governancePanel(env:Env,nonce:string){
  const values=await env.DB.prepare('SELECT * FROM yo_governance_settings WHERE id=1').first<Record<string,number>>();
  if(!values)throw new GovernanceError(503,'Migration required');
  return '<h2>Սահմանաչափեր</h2><p>Սահմանները նվազեցնելը չի ջնջում առկա տվյալները։ 0 արժեքը փակում է տվյալ տեսակի նոր ավելացումները։ Արխիվացված թեմաները չեն հաշվվում։ Սեփականատիրոջ սահմանում հաշվվում են նաև արխիվացված տարածքները և սպասող հայտերը։</p><form method="post" action="/yo-admin">'+nonce+'<input type="hidden" name="action" value="saveLimits">'+fields.map(([key,label,initial])=>'<label>'+esc(label)+'<input type="number" name="'+key+'" min="0" max="1000" step="1" required value="'+esc(values[key]??initial)+'"></label>').join('')+'<button>Պահպանել սահմանաչափերը</button></form>';
}
export async function saveLimits(env:Env,adminUid:number,f:URLSearchParams){
  const values=fields.map(([key])=>{const v=f.get(key);if(v===null||! /^(0|[1-9][0-9]{0,3})$/.test(v)||Number(v)>1000)throw new GovernanceError(400,'Invalid limits');return Number(v)});
  const r=await env.DB.prepare('UPDATE yo_governance_settings SET '+fields.map(([key])=>key+'=?').join(',')+' WHERE id=1 AND '+adminGuard).bind(...values,adminUid).run();
  if(r.meta.changes!==1)throw new GovernanceError(403,'Forbidden');
}
export async function globalModeratorPanel(env:Env,nonce:string,url:URL){
  const before=url.searchParams.get('memberBefore')?id(url.searchParams.get('memberBefore')):Number.MAX_SAFE_INTEGER;
  const candidates=(await env.DB.prepare("SELECT a.uid,a.handle FROM yo_member_accounts a JOIN bbs_user u ON u.uid=a.uid LEFT JOIN yo_global_moderators g ON g.uid=a.uid WHERE a.state='active' AND u.gid=6 AND u.ban_scope=0 AND g.uid IS NULL AND a.uid<? ORDER BY a.uid DESC LIMIT 51").bind(before).all<{uid:number;handle:string}>()).results;
  const grants=(await env.DB.prepare('SELECT g.uid,a.handle,a.state FROM yo_global_moderators g JOIN yo_member_accounts a ON a.uid=g.uid ORDER BY g.uid DESC').all<{uid:number;handle:string;state:string}>()).results;
  const limit=await env.DB.prepare('SELECT global_moderator_limit AS n FROM yo_governance_settings WHERE id=1').first<{n:number}>();
  return '<h2>Համահարթակային մոդերատորներ · '+grants.length+'/'+Number(limit?.n??0)+'</h2><p>Միայն հաստատված անդամների համար։ Այս փուլում նրանք կարող են կառավարել անդամների հրապարակումների և բողոքների հերթը բոլոր համայնքներում։ Չեն ստանում ադմին մուտք և չեն կարող հաստատել սեփական հրապարակումները։</p>'+
    (candidates.length?'<form method="post" action="/yo-admin">'+nonce+'<input type="hidden" name="action" value="assignGlobalModerator"><label>Հաստատված անդամ<select name="uid">'+candidates.slice(0,50).map(m=>'<option value="'+m.uid+'">'+esc(m.handle)+'</option>').join('')+'</select></label><button>Նշանակել համահարթակային մոդերատոր</button></form>':'<p>Նշանակման համար հասանելի անդամներ չկան։</p>')+
    (candidates.length>50?'<a href="/yo-admin?panel=globalModerators&amp;memberBefore='+candidates[49]!.uid+'">Ավելի հին անդամներ</a>':'')+
    (grants.length?grants.map(m=>'<details><summary>'+esc(m.handle)+' · '+esc(m.state)+'</summary><form method="post" action="/yo-admin">'+nonce+'<input type="hidden" name="action" value="removeGlobalModerator"><input type="hidden" name="uid" value="'+m.uid+'"><button class="secondary">Հեռացնել համահարթակային իրավունքը</button></form></details>').join(''):'<p>Դեռ նշանակված մոդերատորներ չկան։</p>');
}
export async function globalModeratorAction(env:Env,adminUid:number,f:URLSearchParams){
  const uid=id(f.get('uid')),action=f.get('action');
  if(action==='assignGlobalModerator'){
    const result=await env.DB.prepare("INSERT INTO yo_global_moderators(uid,assigned_by,assigned_at) SELECT a.uid,?,? FROM yo_member_accounts a JOIN bbs_user u ON u.uid=a.uid WHERE a.uid=? AND a.state='active' AND u.gid=6 AND u.ban_scope=0 AND "+adminGuard+" AND (SELECT COUNT(*) FROM yo_global_moderators)<"+limitSQL('global_moderator_limit')+" AND NOT EXISTS(SELECT 1 FROM yo_global_moderators g WHERE g.uid=a.uid)").bind(adminUid,Math.floor(Date.now()/1000),uid,adminUid).run();
    if(result.meta.changes!==1)throw new GovernanceError(409,'Limit or invalid assignment');
  }else if(action==='removeGlobalModerator'){
    const result=await env.DB.prepare('DELETE FROM yo_global_moderators WHERE uid=? AND '+adminGuard).bind(uid,adminUid).run();if(result.meta.changes!==1)throw new GovernanceError(404,'Not found');
  }else throw new GovernanceError(400,'Invalid action');
}
