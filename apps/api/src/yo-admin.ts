import { protectedPageCSS } from './yo-protected-ui';
import { topicRequestState } from './yo-topic-chat';
import { adminProfileSummary } from './yo-admin-profile';
import { liveAdminAction } from './yo-live-admin';
import { categories,categorySelect,categoryValue,categoryAdminPanel,categoryAdminAction,assignCategory } from './yo-directory';
import { mediaPlaceholder } from './yo-media-placeholder';
import type { Env } from './types/env';
import { issueAdminToken, readAdminToken } from './core/auth/admin';
import { hashPassword } from './core/auth';
import { YoWrite, YoWriteError } from './yo-write';
import { YoContent } from './yo-content';
import { memberAdminPanel, memberAdminAction } from './yo-members';
import { infoAdminPanel, infoAdminAction } from './yo-info';
import { moderationPanel, moderateAction, rolePanel, roleAction, parseMessageIds,communityMessageRights,ModerationError } from './yo-moderation';
import { governancePanel, saveLimits, globalModeratorPanel, globalModeratorAction, GovernanceError } from './yo-governance';
import { spaceRequestPanel,reviewSpaceRequest,adminCreationVisibilitySelect,adminCreationPublish } from './yo-ownership';
import { adminStatsPanel } from './yo-stats';
import type { SpaceKind, SpaceStatus } from './yo-permissions';

const ACCOUNT = 'YOAdmin';
const INTERNAL_EMAIL = 'yo-admin@local.invalid';
const TTL = 3600;
const enc = new TextEncoder();
const safeHeaders = {
  'Cache-Control': 'no-store',
  'Content-Type': 'text/html; charset=utf-8',
  'Referrer-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};
type Admin = { uid: number; token_version: number; gid: number; ban_scope: number };
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
const randomHex = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const stamp = () => Math.floor(Date.now() / 1000);
const cookie = (value: string, age: number) => `admin_at=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
function getCookie(req: Request, name='admin_at'): string | undefined {
  return (req.headers.get('Cookie') ?? '').split(';').map(x => x.trim()).find(x => x.startsWith(name+'='))?.slice(name.length+1);
}
const CSRF_COOKIE='__Host-yo_admin_csrf';
function formNonce(): {field:string; header:Record<string,string>} {
  const value=randomHex();
  return {field:`<input type="hidden" name="csrf" value="${value}">`,header:{
    'Set-Cookie': `${CSRF_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=600`
  }};
}
function reply(body: string, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { ...safeHeaders, ...extra } });
}
function redirect(value: string, age: number, returnProfile=false): Response {
  return reply('', 303, { Location: returnProfile?'/?view=admin':'/yo-admin', 'Set-Cookie': cookie(value, age) });
}
function page(content: string, status = 200, extra: Record<string,string> = {}): Response {
  return reply(`<!doctype html><html lang="hy"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>YO Community · Admin</title><style>*{box-sizing:border-box}body{margin:0;background:#eef3f9;color:#182b43;font:16px/1.55 system-ui,sans-serif}header{background:#173d75;color:#fff;padding:20px;font-weight:700}main{max-width:720px;margin:24px auto;padding:0 16px}.card{background:#fff;border:1px solid #dce5ef;border-radius:16px;padding:20px}h1{font-size:22px;margin:0 0 12px}p{margin:8px 0;color:#526781}input,button,select,textarea{font:inherit;width:100%;padding:12px;border:1px solid #c6d4e5;border-radius:10px;margin:6px 0}button{background:#2459a6;color:white;font-weight:650;cursor:pointer}a{color:#2459a6}h2{font-size:18px;margin:20px 0 10px}nav{display:flex;gap:16px;border-bottom:1px solid #dce5ef;padding:12px 0;flex-wrap:wrap}label{display:block;margin:10px 0}textarea{resize:vertical}details{border:1px solid #dce5ef;border-radius:12px;padding:12px;margin:12px 0}summary{font-weight:700;cursor:pointer;overflow-wrap:anywhere}.item{display:block;text-decoration:none;border-bottom:1px solid #dce5ef;padding:12px 4px;overflow-wrap:anywhere}.item small{display:block;color:#526781}.secondary{background:#fff;color:#2459a6}.note{font-size:13px;margin-top:24px}.message{white-space:pre-wrap;overflow-wrap:anywhere}.link{display:block;padding:10px 0}button:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid #2459a6;outline-offset:3px}.ok{color:#08764d}.error{color:#a43434}${protectedPageCSS}</style><body><header><a href="/">YO Community</a><span>Ադմինի կառավարման կենտրոն</span></header><main><section class="card">${content}</section></main></body></html>`, status, extra);
}
function login(message = '', status = 200, returnProfile=false): Response {
  const nonce=formNonce();
  return page(`<h1>Ադմինիստրատորի մուտք</h1><p>Մուտք գործեք պաշտպանված գաղտնաբառով։</p>${message ? '<p class="error">'+message+'</p>' : ''}<form method="post" action="/yo-admin">${nonce.field}${returnProfile?'<input type="hidden" name="returnProfile" value="1">':''}<label>Գաղտնաբառ<input name="password" type="password" required maxlength="512" autocomplete="current-password"></label><button type="submit">Մուտք</button></form>`, status, nonce.header);
}
async function equal(a: string, b: string): Promise<boolean> {
  const [x,y] = await Promise.all([a,b].map(s => crypto.subtle.digest('SHA-256', enc.encode(s)).then(h => new Uint8Array(h))));
  let diff = 0;
  for (let i=0; i<x!.length; i++) diff |= x![i]! ^ y![i]!;
  return diff === 0;
}
async function readForm(req: Request): Promise<URLSearchParams | null> {
  if (!(req.headers.get('Content-Type') ?? '').startsWith('application/x-www-form-urlencoded')) return null;
  const r = req.body?.getReader();
  if (!r) return null;
  let size=0, body='';
  const decoder=new TextDecoder();
  while (true) {
    const {done,value}=await r.read();
    if(done) break;
    size+=value.byteLength;
    if(size>131072){await r.cancel();return null;}
    body+=decoder.decode(value,{stream:true});
  }
  return new URLSearchParams(body+decoder.decode());
}
async function budget(req: Request, env: Env, secret: string): Promise<string | null> {
  const slot=Math.floor(stamp()/900);
  const ip=req.headers.get('CF-Connecting-IP') ?? 'unknown';
  const hmac=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const hash=hex(new Uint8Array(await crypto.subtle.sign('HMAC',hmac,enc.encode('yo-admin:'+slot+':'+ip))));
  const key='yo_admin_fail:'+hash;
  // Atomic per-window counter in the existing D1 cache table; no raw IP is stored.
  const row=await env.DB.prepare("INSERT INTO bbs_cache(k,v,expiry) VALUES (?,'1',?) ON CONFLICT(k) DO UPDATE SET v=CAST(CAST(v AS INTEGER)+1 AS TEXT) RETURNING v").bind(key,(slot+1)*900).first<{v:string}>();
  return row && Number(row.v)<=8 ? key : null;
}
async function account(env: Env): Promise<Admin | null> {
  return env.DB.prepare('SELECT uid,gid,token_version,ban_scope FROM bbs_user WHERE username=? AND email=?').bind(ACCOUNT,INTERNAL_EMAIL).first<Admin>();
}
function validAdmin(a: Admin | null): a is Admin {
  return !!a && Number(a.gid)===1 && Number(a.ban_scope)===0 && Number.isSafeInteger(Number(a.uid)) && Number(a.uid)>0;
}
async function authenticated(req: Request, env: Env, signing: string): Promise<Admin | null> {
  const token=await readAdminToken(getCookie(req),signing);
  if(!token) return null;
  const admin=await account(env);
  return validAdmin(admin) && Number(admin.uid)===token.uid && Number(admin.token_version)===token.tv ? admin : null;
}
type SpaceRow = {id:number; title:string; description:string; kind:SpaceKind; status:SpaceStatus; visibility:'public'|'private'; category_id:number|null};
type TopicRow = {id:number; title:string; depth:number; parent_id:number|null; status:SpaceStatus; is_general:number; topic_closed:number};
type MessageRow = {id:number; author_uid:number|null; author_mode:string; author_handle:string|null; body:string; status:'draft'|'published'|'hidden'|'archived'; pinned:number};
const kindLabels:Record<SpaceKind,string>={chat:'Ընդհանուր չատ',topic_chat:'Թեմատիկ չատ',channel:'Տեղեկատվական ալիք'};
const stateLabels:Record<string,string>={draft:'Սևագիր',published:'Հրապարակված',archived:'Արխիվացված',hidden:'Թաքցված',public:'Հանրային',private:'Փակ'};
function esc(v:unknown):string {
  return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c));
}
function hidden(name:string,value:unknown):string {return '<input type="hidden" name="'+esc(name)+'" value="'+esc(value)+'">';}
function select(name:string,values:readonly string[],labels:Record<string,string>,current?:string):string {
  return '<select name="'+esc(name)+'">'+values.map(v=>'<option value="'+esc(v)+'"'+(v===current?' selected':'')+'>'+esc(labels[v]??v)+'</option>').join('')+'</select>';
}
function form(nonce:string,action:string,inner:string,space?:number,topic?:number):string {
  return '<form action="/yo-admin" method="post">'+nonce+hidden('action',action)+(space?hidden('space',space):'')+(topic?hidden('topic',topic):'')+inner+'</form>';
}
function pos(v:string|null):number|null {if(!v||!/^[1-9][0-9]*$/.test(v))return null;const n=Number(v);return Number.isSafeInteger(n)?n:null;}
function requiredId(f:URLSearchParams,k:string):number {const id=pos(f.get(k));if(!id)throw new YoWriteError(400,'Invalid ID');return id;}
function option<T extends string>(v:string|null,choices:readonly T[]):T {
  if(!choices.includes(v as T))throw new YoWriteError(400,'Invalid option');return v as T;
}
const states=['draft','published','archived'] as const;
const messageStates=['draft','published','hidden','archived'] as const;
const privacy=['private','public'] as const;
const kinds=['chat','topic_chat','channel'] as const;
function spaceLink(id:number,topic?:number):string {return '/yo-admin?space='+id+(topic?'&amp;topic='+topic:'');}
function older(rows:{id:number}[],base:string,key:string):string {
  return rows.length>50?'<a class="link" href="'+base+(base.includes('?')?'&amp;':'?')+key+'='+Number(rows[49]!.id)+'">Ավելի հին →</a>':'';
}
async function dashboard(env:Env,admin:Admin,url:URL,notice='',status=200):Promise<Response> {
  const n=formNonce();
  const logout=form(n.field,'logout','<button class="secondary">Ելք</button>');
  const currentPanel=url.searchParams.get('panel')??'';
  const navLink=(label:string,panel:string)=>'<a href="/yo-admin'+(panel?'?panel='+panel:'')+'"'+(panel===currentPanel?' aria-current="page"':'')+'>'+label+'</a>';
  const panels:Array<[string,Array<[string,string]>]>=[
    ['Համայնքներ և բովանդակություն',[['Տարածքներ',''],['Կատեգորիաներ','categories'],['Համայնքի մասին','info'],['Համայնք ստեղծելու հայտեր','spaceRequests'],['Թեմաների հայտեր','topicRequests']]],
    ['Անդամներ և մոդերացիա',[['Անդամներ','members'],['Մոդերացիա','moderation'],['Համայնքային մոդերատորներ','roles'],['Համահարթակային մոդերատորներ','globalModerators']]],
    ['Հարթակի կարգավորումներ',[['Սահմանաչափեր','limits'],['Վիճակագրություն','stats']]]
  ];
  const navigation='<nav class="panel-nav"><a href="/?view=admin">Իմ ադմին էջը</a><a href="/">Բացել համայնքը</a></nav><div class="admin-nav-groups">'+panels.map(([label,links])=>'<details'+(links.some(x=>x[1]===currentPanel)?' open':'')+'><summary>'+label+'</summary><nav>'+links.map(([name,panel])=>navLink(name,panel)).join('')+'</nav></details>').join('')+'</div>';
  const heading='<h1>Կառավարման կենտրոն</h1><p class="ok">YOAdmin · Հաստատված ադմին</p>'+ (notice?'<p class="'+(status>=400?'error':'ok')+'">'+esc(notice)+'</p>':'')+navigation;
  if(url.searchParams.get('panel')==='categories')return page(heading+await categoryAdminPanel(env,n.field)+logout,status,n.header);
  if(url.searchParams.get('panel')==='spaceRequests')return page(heading+await spaceRequestPanel(env,n.field,url)+logout,status,n.header);
  if(url.searchParams.get('panel')==='topicRequests'){
    const rows=(await env.DB.prepare("SELECT s.id,s.title,COUNT(r.id) n FROM yo_topic_requests r JOIN yo_spaces s ON s.id=r.space_id WHERE r.status='pending' AND s.status='published' AND s.visibility='public' GROUP BY s.id,s.title ORDER BY n DESC,s.id LIMIT 100").all<{id:number;title:string;n:number}>()).results;
    return page(heading+'<h2>Սպասող թեմաների հայտերը</h2>'+(rows.length?rows.map(r=>'<a class="item" href="/?space='+Number(r.id)+'&amp;manage=topics"><strong>'+esc(r.title)+'</strong><small>'+Number(r.n)+' սպասող հայտ · Բացել թեմաների կառավարումը</small></a>').join(''):'<p>Սպասող թեմաների հայտեր չկան։</p>')+logout,status,n.header);
  }
  if(url.searchParams.get('panel')==='stats')return page(heading+await adminStatsPanel(env)+logout,status,n.header);
  if(url.searchParams.get('panel')==='limits')return page(heading+await governancePanel(env,n.field)+logout,status,n.header);
  if(url.searchParams.get('panel')==='globalModerators')return page(heading+await globalModeratorPanel(env,n.field,url)+logout,status,n.header);
  if(url.searchParams.get('panel')==='moderation')return page(heading+await moderationPanel(env,{uid:admin.uid,admin:true},n.field,url)+logout,status,n.header);
  if(url.searchParams.get('panel')==='roles')return page(heading+await rolePanel(env,n.field)+logout,status,n.header);
  if(url.searchParams.get('panel')==='info')return page(heading+await infoAdminPanel(env,n.field)+logout,status,n.header);
  if(url.searchParams.get('panel')==='members')return page(heading+await memberAdminPanel(env,n.field,url)+logout,status,n.header);
  const categoryRows=await categories(env);
  const id=pos(url.searchParams.get('space'));
  const counts=await env.DB.prepare('SELECT COUNT(*) AS n FROM yo_spaces').first<{n:number}>();
  let content='';
  if(!id){
    const before=pos(url.searchParams.get('before'))??Number.MAX_SAFE_INTEGER;
    const spaces=(await env.DB.prepare('SELECT id,title,description,kind,status,visibility,category_id FROM yo_spaces WHERE id<? ORDER BY id DESC LIMIT 51').bind(before).all<SpaceRow>()).results;
    content='<h2>Համայնքի տարածքներ · '+Number(counts?.n??0)+'</h2>'+
      (spaces.length?spaces.slice(0,50).map(s=>'<a class="item" href="'+spaceLink(s.id)+'"><strong>'+esc(s.title)+'</strong><small>'+esc(kindLabels[s.kind])+' · '+esc(stateLabels[s.status])+' · '+esc(stateLabels[s.visibility])+(categoryRows.some(c=>c.id===s.category_id)?' · '+esc(categoryRows.find(c=>c.id===s.category_id)?.name):'')+'</small></a>').join(''):'<p>Դեռ տարածքներ չկան։ Ստեղծեք առաջինը ստորև։</p>')+
      older(spaces,'/yo-admin','before')+
      '<details open><summary>+ Նոր տարածք</summary>'+form(n.field,'createSpace','<label>Անվանում<input name="title" required maxlength="120" placeholder="Օրինակ՝ Համայնքի մասին"></label><label>Տեսակ'+select('kind',kinds,kindLabels,'channel')+'</label>' +adminCreationVisibilitySelect+categorySelect(categoryRows)+'<label>Նկարագրություն<textarea name="description" maxlength="2000" rows="3"></textarea></label>'+mediaPlaceholder('community-photo')+'<button>Ստեղծել որպես սևագիր</button>')+'</details>';
  }else{
    const s=await env.DB.prepare('SELECT id,title,description,kind,status,visibility,category_id FROM yo_spaces WHERE id=?').bind(id).first<SpaceRow>();
    if(!s)return page(heading+'<p class="error">Տարածքը չի գտնվել։</p>'+logout,404,n.header);
    content='<h2>'+esc(s.title)+'</h2><p>'+esc(kindLabels[s.kind])+' · #'+id+'</p>'+(s.status==='published'&&s.visibility==='public'?'<p><a href="/?space='+id+'">Բացել համայնքը որպես ադմին</a></p>':'')+
      '<details><summary>Կարգավորումներ</summary>'+form(n.field,'editSpace','<label>Անվանում<input name="title" required maxlength="120" value="'+esc(s.title)+'"></label><label>Նկարագրություն<textarea name="description" maxlength="2000" rows="3">'+esc(s.description)+'</textarea></label>'+mediaPlaceholder('community-photo')+'<button>Պահպանել</button>',id)+
      (s.status!=='archived'?form(n.field,'setSpaceCategory',categorySelect(categoryRows,s.category_id)+'<button>Պահպանել կատեգորիան</button>',id):'')+form(n.field,'setSpaceState','<label>Կարգավիճակ'+select('status',states,stateLabels,s.status)+'</label><label>Տեսանելիություն'+select('visibility',privacy,stateLabels,s.visibility)+'</label><button>Թարմացնել կարգավիճակը</button>',id)+'</details>';
    let topic:number|null=null,topicArchived=false;
    if(s.kind==='topic_chat'){
      const cursor=pos(url.searchParams.get('topicBefore'))??Number.MAX_SAFE_INTEGER;
      const topics=(await env.DB.prepare('SELECT id,title,depth,parent_id,status,is_general,topic_closed FROM yo_topics WHERE space_id=? AND id<? ORDER BY id DESC LIMIT 51').bind(id,cursor).all<TopicRow>()).results;
      const requested=pos(url.searchParams.get('topic'));
      const selected=requested?await env.DB.prepare('SELECT id,title,depth,parent_id,status,is_general,topic_closed FROM yo_topics WHERE space_id=? AND id=?').bind(id,requested).first<TopicRow>():null;
      topic=selected?.id??null;topicArchived=selected?.status==='archived'||selected?.topic_closed===1;
      content+='<h2>Թեմաներ</h2><a class="link" href="/?space='+id+'">Բացել թեմաների ցանկը և կառավարել հայտերը</a>'+(topics.length?topics.slice(0,50).map(t=>'<a class="item" href="'+spaceLink(id,t.id)+'"><strong>'+esc(t.title)+'</strong><small>#'+Number(t.id)+' · '+esc(stateLabels[t.status])+(t.is_general?' · Ընդհանուր':'')+(t.topic_closed?' · Փակ քննարկում':'')+'</small></a>').join(''):'<p>Թեմաներ դեռ չկան։</p>')+older(topics,spaceLink(id),'topicBefore');
      if(s.status!=='archived'){
        content+='<details><summary>+ Նոր թեմա</summary>'+form(n.field,'createTopic','<label>Անվանում<input name="title" required maxlength="120"></label><button>Ստեղծել թեմա</button>',id)+'</details>';
        if(selected)content+='<h2>'+esc(selected.title)+'</h2>'+(selected.is_general===1?'<p>Հիմնական թեմա · չի թաքցվում։</p>':form(n.field,'setTopicState','<label>Թեմայի կարգավիճակ'+select('status',states,stateLabels,selected.status)+'</label><button class="secondary">Պահպանել կարգավիճակը</button>',id,selected.id))+'<a class="link" href="/?space='+id+'&amp;topic='+selected.id+'">Բացել թեմայի ինտերակտիվ կարգավորումները</a>';

      }
      if(!selected)content+='<p>Հաղորդագրությունները կառավարելու համար ընտրեք թեման։</p>';
    }
    if(s.kind!=='topic_chat'||topic){
      const cursor=pos(url.searchParams.get('messageBefore'))??Number.MAX_SAFE_INTEGER;
      const messages=(await env.DB.prepare('SELECT m.id,m.author_uid,m.author_mode,a.handle author_handle,m.body,m.status,m.pinned FROM yo_messages m LEFT JOIN yo_member_accounts a ON a.uid=m.author_uid WHERE m.space_id=? AND ((? IS NULL AND m.topic_id IS NULL) OR m.topic_id=?) AND m.id<? ORDER BY m.id DESC LIMIT 51').bind(id,topic,topic,cursor).all<MessageRow>()).results;
      content+='<h2>Հրապարակումներ</h2>';
      if(s.status!=='archived'&&!topicArchived)content+='<details open><summary>+ Նոր հրապարակում</summary>'+form(n.field,'createMessage','<label>Հրապարակել որպես<select name="authorMode"><option value="personal">Ադմին (YOAdmin)</option><option value="community">'+esc(s.title)+' (համայնք)</option></select></label><label>Տեքստ<textarea name="body" required maxlength="10000" rows="5"></textarea></label>'+mediaPlaceholder('attachments')+'<button>'+(s.kind==='channel'?'Պահպանել որպես սևագիր':'Ավելացնել հաղորդագրություն')+'</button>',id,topic??undefined)+'</details>';
      content+=messages.length?messages.slice(0,50).map(m=>'<details><summary>#'+Number(m.id)+' · '+esc(stateLabels[m.status])+(m.pinned?' · Ամրացված':'')+' · '+esc([...m.body].slice(0,65).join(''))+'</summary><p>Հրապարակել է՝ '+esc(m.author_uid===admin.uid?'Ադմին (YOAdmin)':m.author_handle??'Անհայտ հեղինակ')+(m.author_mode==='community'?' · Համայնքի անունից':' · Անձնական անունից')+'</p>'+(m.author_uid!==admin.uid?'<p class="message">'+esc(m.body)+'</p>'+(m.status==='published'?form(n.field,'reviewMessage',hidden('message',m.id)+hidden('decision','hide')+'<button class="secondary">Թաքցնել հաղորդագրությունը</button>'):'<a href="/yo-admin?panel=moderation">Մոդերացիա</a>'):s.status==='archived'?'<p class="message">'+esc(m.body)+'</p>':form(n.field,'editMessage',hidden('message',m.id)+'<label>Տեքստ<textarea name="body" required maxlength="10000" rows="5">'+esc(m.body)+'</textarea></label>'+mediaPlaceholder('attachments')+'<label>Կարգավիճակ'+select('status',messageStates,stateLabels,m.status)+'</label><label>Ամրացնել'+select('pinned',['0','1'],{'0':'Ոչ','1':'Այո'},String(m.pinned))+'</label><button>Պահպանել փոփոխությունները</button>',id,topic??undefined))+'</details>').join(''):'<p>Հրապարակումներ դեռ չկան։</p>';
      content+=older(messages,spaceLink(id,topic??undefined),'messageBefore');
    }
  }
  return page(heading+content+'<p class="note">Հանրային են միայն հրապարակված և հանրային տարածքների նյութերը։ Գրանցման ու անդամների հրապարակումների հասանելիությունը կառավարեք համապատասխան բաժիններից։</p>'+logout,status,n.header);
}
async function adminAction(env:Env,admin:Admin,f:URLSearchParams):Promise<string> {
  const a={uid:Number(admin.uid),gid:Number(admin.gid),banned:false};
  const write=new YoWrite(env.DB,a), content=new YoContent(env.DB,a);
  const action=f.get('action'), status=f.get('status');
  if(action==='addCategory'||action==='renameCategory'||action==='toggleCategory'){await categoryAdminAction(env,a.uid,f);return '/yo-admin?panel=categories';}
  if(action==='reviewSpaceRequest'){await reviewSpaceRequest(env,a.uid,f);return '/yo-admin?panel=spaceRequests';}
  if(action==='saveLimits'){await saveLimits(env,a.uid,f);return '/yo-admin?panel=limits';}
  if(action==='assignGlobalModerator'||action==='removeGlobalModerator'){await globalModeratorAction(env,a.uid,f);return '/yo-admin?panel=globalModerators';}
  if(action==='postingSwitch'||action==='reviewMessage'||action==='reviewReport'){await moderateAction(env,{uid:a.uid,admin:true},f);return '/yo-admin?panel=moderation';}
  if(action==='assignModerator'||action==='removeModerator'){await roleAction(env,{uid:a.uid,admin:true},f);return '/yo-admin?panel=roles';}
  if(action==='editInfo')return infoAdminAction(env,f);
  if(action==='memberRegistration'||action==='memberState')return memberAdminAction(env,f);
  if(action==='createSpace'){
    adminCreationPublish(f); // Always save this console's creation as a draft.
    const id=await write.createSpace({slug:'space-'+randomHex(),title:f.get('title')??'',description:f.get('description')??'',kind:option(f.get('kind'),kinds),categoryId:categoryValue(f.get('category'))});
    return '/yo-admin?space='+id;
  }
  const id=requiredId(f,'space');
  const topic=f.has('topic')?requiredId(f,'topic'):null;
  switch(action){
    case 'editSpace': {
      const title=(f.get('title')??'').trim(),description=f.get('description')??'';
      if(!title||[...title].length>120||[...description].length>2000)throw new YoWriteError(400,'Invalid text');
      const existing=await env.DB.prepare('SELECT id FROM yo_spaces WHERE id=?').bind(id).first();
      if(!existing)throw new YoWriteError(404,'Space not found');
      await env.DB.batch([env.DB.prepare('UPDATE yo_spaces SET title=?,description=? WHERE id=?').bind(title,description,id),env.DB.prepare('INSERT INTO yo_moderation_log(space_id,actor_uid,action,target_id,created_at) VALUES (?,?,?,?,?)').bind(id,a.uid,'space:edit',id,stamp())]);break;
    }
    case 'setSpaceCategory': await assignCategory(env,a.uid,true,f);break;
    case 'setSpaceState': await content.setSpaceState(id,option(status,states),option(f.get('visibility'),privacy));break;
    case 'createTopic': {const parent=f.get('parent')?requiredId(f,'parent'):null;const created=await write.createTopic(id,f.get('title')??'',parent);return '/yo-admin?space='+id+'&topic='+created;}
    case 'setTopicState': await content.setTopicState(id,requiredId(f,'topic'),option(status,states));break;
    case 'createMessage': await write.createMessage(id,f.get('body')??'',topic,f.get('authorMode')??'personal');break;
    case 'editMessage': {
      const messageId=requiredId(f,'message');
      const actual=await env.DB.prepare('SELECT id FROM yo_messages WHERE id=? AND space_id=? AND author_uid=? AND ((? IS NULL AND topic_id IS NULL) OR topic_id=?)').bind(messageId,id,a.uid,topic,topic).first();
      if(!actual)throw new YoWriteError(404,'Message not found');
      await content.editMessage(id,messageId,{body:f.get('body')??'',status:option(status,messageStates),pinned:option(f.get('pinned'),['0','1'] as const)==='1'});break;
    }
    default: throw new YoWriteError(400,'Unknown action');
  }
  return '/yo-admin?space='+id+(topic?'&topic='+topic:'');
}

export async function yoAdmin(req: Request, env: Env): Promise<Response> {
  const password=env.YO_ADMIN_PASSWORD;
  const signing=env.ADMIN_JWT_SECRET ?? env.JWT_SECRET;
  if(!password || password.length<16 || !signing || signing.length<32) return reply('Not found',404);
  // Refuse insecure access; secrets and session cookies are HTTPS only.
  const url=new URL(req.url);
  if(url.protocol!=='https:') return reply('HTTPS required',403);
  try {
    if(req.method==='GET'){
      const existing=await authenticated(req,env,signing);
      const profile=url.searchParams.get('return')==='profile';
      return existing ? (profile?reply('',303,{Location:'/?view=admin'}):dashboard(env,existing,url,url.searchParams.get('saved')==='1'?'Փոփոխությունները պահպանվել են։':'')) : login('',200,profile);
    }
    if(req.method!=='POST') return reply('Method not allowed',405);
    // Some mobile webviews omit Origin or send null. A cross-origin request
    // with an explicit origin is still rejected, and every POST must prove
    // possession of the fresh same-site, host-only form nonce.
    const origin=req.headers.get('Origin');
    const fetchSite=req.headers.get('Sec-Fetch-Site');
    if((origin && origin!=='null' && origin!==url.origin) || fetchSite==='cross-site' || fetchSite==='same-site') return reply('Forbidden',403);
    const f=await readForm(req);if(!f) return reply('Invalid request',400);
    const nonce=getCookie(req,CSRF_COOKIE)??'', offered=f.get('csrf')??'';
    if(!/^[a-f0-9]{32}$/.test(nonce)||offered.length!==32||!await equal(nonce,offered))return page('<p class="error">Թարմացրեք էջը և նորից փորձեք։</p><a href="/yo-admin">Վերադառնալ կառավարման կենտրոն</a>',403);
    if(f.get('action')==='logout'){
      const existing=await authenticated(req,env,signing);
      if(existing) await env.DB.prepare('UPDATE bbs_user SET token_version=token_version+1 WHERE uid=? AND token_version=?').bind(existing.uid,existing.token_version).run();
      return redirect('',0);
    }
    if(f.has('action')){
      const existing=await authenticated(req,env,signing);
      if(!existing)return login('Մուտք գործեք՝ շարունակելու համար։',403);
      try{
        const dest=await adminAction(env,existing,f);
        return reply('',303,{Location:dest+'&saved=1'});
      }catch(e){
        const returnUrl=new URL('/yo-admin',url);
        if(['addCategory','renameCategory','toggleCategory'].includes(f.get('action')??''))returnUrl.searchParams.set('panel','categories');
        if(f.get('action')==='reviewSpaceRequest')returnUrl.searchParams.set('panel','spaceRequests');
        if(f.get('action')==='saveLimits')returnUrl.searchParams.set('panel','limits');
        if(['assignGlobalModerator','removeGlobalModerator'].includes(f.get('action')??''))returnUrl.searchParams.set('panel','globalModerators');
        if(['postingSwitch','reviewMessage','reviewReport'].includes(f.get('action')??''))returnUrl.searchParams.set('panel','moderation');
        if(['assignModerator','removeModerator'].includes(f.get('action')??''))returnUrl.searchParams.set('panel','roles');
        if(f.get('action')==='editInfo')returnUrl.searchParams.set('panel','info');
        if(f.get('action')==='memberRegistration'||f.get('action')==='memberState')returnUrl.searchParams.set('panel','members');
        const id=pos(f.get('space')),topic=pos(f.get('topic'));
        if(id)returnUrl.searchParams.set('space',String(id));
        if(topic)returnUrl.searchParams.set('topic',String(topic));
        const status=e instanceof YoWriteError||e instanceof GovernanceError?e.status:503;
        return dashboard(env,existing,returnUrl,status===409?'Սահմանաչափը լրացել է կամ գործողությունն արդեն կատարվել է։':status===400?'Ստուգեք լրացված տվյալները և նորից փորձեք։':status===404?'Տվյալները չեն գտնվել։':'Գործողությունը չհաջողվեց։ Փորձեք կրկին կամ ստուգեք բազան։',status);
      }
    }
    const returnProfile=f.get('returnProfile')==='1';
    const key=await budget(req,env,signing);
    if(!key)return login('Չափազանց շատ փորձեր։ Փորձեք ավելի ուշ։',429,returnProfile);
    const supplied=f.get('password')??'';
    if(supplied.length>512 || !await equal(supplied,password)) return login('Սխալ գաղտնաբառ։',401,returnProfile);
    let admin=await account(env);
    if(!admin){
      // First-admin provisioning is atomic and can happen only in an entirely empty user table.
      // The internal .invalid address is not a real email; the legacy password is unknown/random.
      const stored=await hashPassword(randomHex());
      await env.DB.prepare("INSERT INTO bbs_user(gid,email,username,password,salt,create_date) SELECT 1,?,?,?,'',? WHERE NOT EXISTS (SELECT 1 FROM bbs_user)").bind(INTERNAL_EMAIL,ACCOUNT,stored,stamp()).run();
      admin=await account(env);
    }
    if(!validAdmin(admin))return login('Ադմին հաշվի ստեղծումը կամ մուտքը փակ է։',403,returnProfile);
    const token=await issueAdminToken(signing,Number(admin.uid),Number(admin.token_version));
    await env.DB.prepare('DELETE FROM bbs_cache WHERE k=?').bind(key).run();
    return redirect(token,TTL,returnProfile);
  } catch {
    return login('Տեխնիկական սխալ։ Ստուգեք տվյալների բազայի կարգավորումները։',503);
  }
}

// Account entry always resolves the real role server-side, even before the
// browser's asynchronous admin-context check has completed.
export async function yoAccount(req:Request,env:Env):Promise<Response>{
  if(req.method!=='GET')return reply('Method not allowed',405);
  if(new URL(req.url).protocol!=='https:')return reply('HTTPS required',403);
  const signing=env.ADMIN_JWT_SECRET??env.JWT_SECRET;
  try{
    const admin=env.YO_ADMIN_PASSWORD&&env.YO_ADMIN_PASSWORD.length>=16&&signing&&signing.length>=32
      ?await authenticated(req,env,signing):null;
    return reply('',303,{Location:admin?'/?view=admin':'/yo-member',Vary:'Cookie'});
  }catch{return reply('Account temporarily unavailable',503);}
}

// Separate authenticated context for the normal-looking community view. The
// existing admin dashboard nonce is not rotated by browsing public pages.
const LIVE_CSRF='__Host-yo_inline_csrf';
export async function yoAdminContext(req:Request,env:Env):Promise<Response>{
  const json=(data:unknown,status=200,extra:Record<string,string>={})=>new Response(JSON.stringify(data),{status,headers:{
    ...safeHeaders,'Content-Type':'application/json; charset=utf-8','Vary':'Cookie',...extra
  }});
  const url=new URL(req.url),secret=env.ADMIN_JWT_SECRET??env.JWT_SECRET;
  if(url.protocol!=='https:'||!env.YO_ADMIN_PASSWORD||env.YO_ADMIN_PASSWORD.length<16||!secret||secret.length<32)return json({error:'Unavailable'},404);
  try{
    if(req.method!=='GET'&&req.method!=='POST')return json({error:'Method not allowed'},405);
    const origin=req.headers.get('Origin'),site=req.headers.get('Sec-Fetch-Site');
    if((origin&&origin!==url.origin)||(req.method==='POST'&&origin!==url.origin)||site==='cross-site'||site==='same-site')return json({error:'Forbidden'},403);
    const a=await authenticated(req,env,secret);
    if(!a)return json({error:'Authentication required'},401);
    if(req.method==='GET'){
      if(url.searchParams.get('topicRequests')==='1'){const space=pos(url.searchParams.get('space'));if(!space)return json({error:'Invalid space'},400);return json(await topicRequestState(env,{uid:Number(a.uid),admin:true},space));}
      const ids=url.searchParams.get('messageIds');
      if(ids!==null){
        const space=pos(url.searchParams.get('space')),rawTopic=url.searchParams.get('topic'),topic=pos(rawTopic);
        if(!space||(rawTopic!==null&&!topic))return json({error:'Invalid context'},400);
        return json({rights:await communityMessageRights(env,{uid:Number(a.uid),admin:true},space,topic,parseMessageIds(ids))});
      }
      const previous=getCookie(req,LIVE_CSRF)??'';
      const nonce=/^[a-f0-9]{32}$/.test(previous)?previous:randomHex();
      const profile=url.searchParams.get('profile')==='1'?await adminProfileSummary(env,Number(a.uid)):undefined;
      return json({username:ACCOUNT,csrf:nonce,categories:(await categories(env)).filter(c=>c.enabled===1),...(profile?{profile}:{})},200,{'Set-Cookie':LIVE_CSRF+'='+nonce+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=600'});
    }
    const f=await readForm(req);if(!f)return json({error:'Invalid request'},400);
    const nonce=getCookie(req,LIVE_CSRF)??'',offered=f.get('csrf')??'';
    if(!/^[a-f0-9]{32}$/.test(nonce)||!await equal(nonce,offered))return json({error:'Refresh required'},403);
    if(f.get('action')==='logout'){
      await env.DB.prepare('UPDATE bbs_user SET token_version=token_version+1 WHERE uid=? AND token_version=?').bind(a.uid,a.token_version).run();
      return json({ok:true},200,{'Set-Cookie':cookie('',0)});
    }
    if(f.get('action')==='postingSwitch'){
      await moderateAction(env,{uid:Number(a.uid),admin:true},f);
      return json({ok:true});
    }
    if(f.get('action')==='memberRegistration'){
      await memberAdminAction(env,f);
      return json({ok:true});
    }
    if(f.get('action')==='createCommunity'){
      const publish=adminCreationPublish(f);
      const actor={uid:Number(a.uid),gid:1,banned:false};
      const write=new YoWrite(env.DB,actor);
      const space=await write.createSpace({slug:'space-'+randomHex(),title:f.get('title')??'',description:f.get('description')??'',kind:option(f.get('kind'),kinds),categoryId:categoryValue(f.get('category'))});
      if(publish)await new YoContent(env.DB,actor).setSpaceState(space,'published','public');
      return json({ok:true,space,published:publish});
    }
    return json({ok:true,...await liveAdminAction(env,Number(a.uid),f)});
  }catch(e){
    const status=e instanceof YoWriteError||e instanceof GovernanceError?e.status:e instanceof ModerationError?400:503;
    return json({error:'Operation unavailable'},status);
  }
}
