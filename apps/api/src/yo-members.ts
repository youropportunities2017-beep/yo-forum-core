import { protectedPageCSS } from './yo-protected-ui';
import { memberCommunityState, memberInteraction } from './yo-interactions';
import { categories,assignCategory,changeSubscription,subscriptionPanel,subscriptionsPanel } from './yo-directory';
import type { Env } from './types/env';
import { hashPassword, verifyClientPassword } from './core/auth';
import { memberSpaceLists,memberSpacesPanel,requestSpace,changeOwnVisibility,inviteLocalModerator,respondLocalInvite,removeOwnerModerator,revokeLocalInvite } from './yo-ownership';
import { GovernanceError } from './yo-governance';
import { hasModeratorRole, composePanel, reportPanel, moderationPanel, submitMessage, submitReport, moderateAction, ModerationError,parseMessageIds,communityMessageRights } from './yo-moderation';

const path='/yo-member';
const TOKEN='__Host-yo_member_session';
const NONCE='__Host-yo_member_csrf';
// workerd supports at most 100k native PBKDF2 iterations. Pre-hash with a
// domain-separated server secret to protect against database-only compromise.
const ITERATIONS=100_000;
const PASSWORD_PREFIX='yo2$';
const MEMBER_FORMAT=/^yo2\$pbkdf2\$sha256\$100000\$[a-f0-9]{32}\$[a-f0-9]{64}$/;

const SESSION_TTL=86_400;
const enc=new TextEncoder();
type State='pending'|'active'|'rejected'|'suspended';
type Member={uid:number;handle:string;state:State;session_version:number};
type SecretMember=Member & {password_hash:string;recovery_hash:string};
const labels:Record<State,string>={pending:'Սպասում է հաստատման',active:'Հաստատված',rejected:'Մերժված',suspended:'Կասեցված'};
const states:State[]=['pending','active','rejected','suspended'];
const now=()=>Math.floor(Date.now()/1000);
const hex=(b:Uint8Array)=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const random=(bytes:number)=>hex(crypto.getRandomValues(new Uint8Array(bytes)));
async function digest(v:string){return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(v))));}
async function pepperedPassword(secret:string,password:string):Promise<string>{
  // The prefix separates this HMAC use from tokens and the rate-limit HMAC.
  const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode('yo_member_password_v2\u0000'+password))));
}
async function hashMemberPassword(secret:string,password:string):Promise<string>{
  return PASSWORD_PREFIX+await hashPassword(await pepperedPassword(secret,password),ITERATIONS);
}
async function verifyMemberPassword(secret:string,password:string,stored:string|undefined):Promise<boolean>{
  const valid=typeof stored==='string'&&MEMBER_FORMAT.test(stored);
  const dummy='pbkdf2$sha256$100000$'+'0'.repeat(32)+'$'+'0'.repeat(64);
  const check=await verifyClientPassword(await pepperedPassword(secret,password),valid?stored!.slice(PASSWORD_PREFIX.length):dummy,'');
  return valid&&check.ok;
}
function esc(v:unknown):string{return String(v??'').replace(/[&<>"']/g,c=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]??c));}
function cookie(req:Request,name:string):string{return (req.headers.get('Cookie')??'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)??'';}
function setCookie(name:string,value:string,maxAge:number){return name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+maxAge;}
function hidden(name:string,value:unknown){return '<input type="hidden" name="'+esc(name)+'" value="'+esc(value)+'">';}
function positive(v:string|null):number|null{if(!v||!/^[1-9][0-9]*$/.test(v))return null;const n=Number(v);return Number.isSafeInteger(n)?n:null;}
function formatted(code:string){return code.toUpperCase().match(/.{4}/g)?.join('-')??code;}
function handle(v:string|null):string|null{
  const h=(v??'').normalize('NFKC').trim().toLowerCase();
  // Armenian OR Latin letters, optionally digits/underscore; don't allow mixed script identities or official staff prefixes.
  if(!/^(?:[a-z0-9_]{3,24}|[\u0531-\u0556\u0561-\u0587\d_]{3,24})$/u.test(h)||!/\p{L}/u.test(h)||/^(?:yo|admin|moderator|support|your_opportunities|ադմին|մոդերատոր|աջակցություն)/u.test(h))return null;
  return h;
}
function recovery(v:string|null):string|null{
  const n=(v??'').trim().replace(/[\s-]/g,'').toLowerCase();return /^[a-f0-9]{32}$/.test(n)?n:null;
}
function password(f:URLSearchParams):string|null{
  const p=f.get('password')??'';return p===f.get('repeat')&&[...p].length>=12&&[...p].length<=128?p:null;
}
function equal(a:string,b:string){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
const baseHeaders={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow'};
function raw(body:string,status=200,extra:Record<string,string>={}):Response{
  return new Response(body,{status,headers:{...baseHeaders,'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",...extra}});
}
function redirect(location:string,session?:string,age=SESSION_TTL){return raw('',303,{Location:location,...(session===undefined?{}:{'Set-Cookie':setCookie(TOKEN,session,age)})});}
function page(content:(field:string)=>string,status=200,script=false,providedNonce?:string):Response{
  const nonce=providedNonce??random(16), sn=random(16);
  const field=hidden('csrf',nonce);
  const css='*{box-sizing:border-box}body{margin:0;background:#eef3f9;color:#182b43;font:16px/1.55 system-ui,sans-serif}header{background:#173d75;color:#fff;padding:20px;font-weight:700}main{max-width:550px;margin:20px auto;padding:16px}section{padding:20px;background:white;border:1px solid #dce5ef;border-radius:16px}h1{font-size:22px;margin:0 0 12px}p{color:#526781}label{display:block;margin:12px 0}input:not([type=checkbox]),button,textarea,select{font:inherit;width:100%;min-height:44px;padding:10px;border:1px solid #c6d4e5;border-radius:10px;margin:6px 0}button{background:#2459a6;color:white;font-weight:650;cursor:pointer}button.secondary{background:#fff;color:#2459a6}a{color:#2459a6}nav{display:flex;gap:16px;flex-wrap:wrap;margin:16px 0}small{display:block;color:#536781}.error{color:#a43434}.ok{color:#08764d}.message{white-space:pre-wrap;overflow-wrap:anywhere}details{border:1px solid #dce5ef;border-radius:10px;padding:12px;margin:12px 0}summary{font-weight:650;cursor:pointer;overflow-wrap:anywhere}textarea{resize:vertical}.code{font-family:monospace;overflow-wrap:anywhere}input[readonly]{background:#f1f6fc}';
  const js=script?'<script nonce="'+sn+'">const el=document.getElementById("recovery-data");const u=document.getElementById("saved-user");const feedback=document.getElementById("copy-status");function data(){return "YO Community\\nՕգտանուն: "+u.value+"\\nՎերականգնման կոդ: "+el.value+"\\nՊահել անձնական և ապահով վայրում։\\n"}document.getElementById("copy").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(data());feedback.textContent="Պատճենվել է։"}catch{el.select();feedback.textContent="Ընտրեք և պատճենեք կոդը ձեռքով։"}});document.getElementById("save").addEventListener("click",()=>{const link=document.createElement("a");const url=URL.createObjectURL(new Blob([data()],{type:"text/plain;charset=utf-8"}));link.href=url;link.download="YO_Recovery.txt";document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)});</script>':'';
  return raw('<!doctype html><html lang="hy"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>YO Community · Անդամներ</title><style>'+css+protectedPageCSS+'</style><body><header><a href="/">YO Community</a><span>Անդամի հաշիվ</span></header><main><section>'+content(field)+'</section></main>'+js+'</body></html>',status,{
    'Set-Cookie':setCookie(NONCE,nonce,600),
    ...(script?{'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-"+sn+"'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}:{})
  });
}
function form(field:string,action:string,inner:string){return '<form method="post" action="'+path+'">'+field+hidden('action',action)+inner+'</form>';}
function menu(){return '<nav><a href="'+path+'">Մուտք</a><a href="'+path+'?view=register">Գրանցում</a><a href="'+path+'?view=recover">Վերականգնել մուտքը</a><a href="/yo-admin?return=profile">Ադմինի մուտք</a></nav>';}
function passwordFields(){return '<label>Գաղտնաբառ<input name="password" type="password" required minlength="12" maxlength="128" autocomplete="new-password"></label><label>Կրկնել գաղտնաբառը<input name="repeat" type="password" required minlength="12" maxlength="128" autocomplete="new-password"></label><small>Օգտագործեք եզակի գաղտնաբառ կամ երկար անցաբառ՝ առնվազն 12 նիշ։</small>';}
function login(message='',status=200,subscriptionSpace:number|null=null,liveSpace:number|null=null,liveTopic:number|null=null,liveReturn=false){return page(field=>'<h1>Անդամի մուտք</h1>'+(message?'<p class="error">'+esc(message)+'</p>':'')+form(field,'login',(subscriptionSpace?hidden('subscriptionSpace',subscriptionSpace):'')+(liveReturn?hidden('liveReturn','1')+(liveSpace?hidden('liveSpace',liveSpace):'')+(liveTopic?hidden('liveTopic',liveTopic):''):'')+'<label>Օգտանուն<input name="handle" required maxlength="24" autocomplete="username" autocapitalize="none"></label><label>Գաղտնաբառ<input name="password" type="password" required maxlength="128" autocomplete="current-password"></label><button>Մուտք</button>')+menu(),status);}
async function isOpen(env:Env){const row=await env.DB.prepare('SELECT registration_open FROM yo_member_settings WHERE id=1').first<{registration_open:number}>();return row?.registration_open===1;}
async function registration(env:Env,message='',status=200){
  const open=await isOpen(env);
  return page(field=>'<h1>Գրանցում</h1>'+(message?'<p class="error">'+esc(message)+'</p>':'')+(open?
    form(field,'register','<label>Օգտանուն (մականուն)<input name="handle" required minlength="3" maxlength="24" autocomplete="username" autocapitalize="none"></label><small>3–24 նիշ՝ հայերեն կամ լատինատառ անուն, թվեր և _։ Մի օգտագործեք իրական անուն կամ անձնական տվյալներ։</small>'+passwordFields()+'<p>Համայնքի կանոններ․ հարգալից շփում, առանց անձնական տվյալների տարածման, վիրավորանքի կամ վտանգավոր բովանդակության։ Հաստատված անդամների հաղորդագրությունները ենթակա են նախնական մոդերացիայի։ <a href="/#about" target="_blank" rel="noopener noreferrer">Կարդալ ամբողջական կանոնները</a>։</p><label><input type="checkbox" name="rules" value="yes" required> Ընդունում եմ կանոնները և հասկանում եմ, որ հայտը պետք է հաստատվի։</label><button>Գրանցվել</button>'):'<p>Գրանցումն առայժմ փակ է։</p>')+menu(),status);
}
function recoverPage(message='',status=200){return page(field=>'<h1>Վերականգնել մուտքը</h1>'+(message?'<p class="error">'+esc(message)+'</p>':'')+'<p>Մուտքագրեք գրանցման ընթացքում ստացած վերականգնման կոդը։ Նոր գաղտնաբառի հաստատումից հետո հին կոդը կչեղարկվի։</p>'+form(field,'recover','<label>Վերականգնման կոդ<input name="recovery" required maxlength="48" autocapitalize="characters" autocomplete="off"></label>'+passwordFields()+'<button>Վերականգնել</button>')+menu(),status);}
function saved(user:string,code:string,created:boolean){
  return page(()=>'<h1 class="ok">'+(created?'Հայտը հաջողությամբ ուղարկվեց։':'Մուտքի տվյալները վերականգնվել են։')+'</h1><p>'+(created?'Հաշիվը սպասում է ադմինի հաստատմանը։':'Նախորդ սեսիաները և վերականգնման կոդը չեղարկվել են։')+'</p><label>Օգտանուն<input id="saved-user" readonly value="'+esc(user)+'"></label><label>Վերականգնման կոդ<input class="code" id="recovery-data" readonly value="'+esc(formatted(code))+'"></label><p><strong>Պահեք կոդը գաղտնի։</strong> Այն չի ցուցադրվի կրկին և գաղտնաբառի նման պաշտպանում է հաշիվը։ Մի ուղարկեք այն ուրիշներին։</p><button type="button" id="copy" class="secondary">Պատճենել տվյալները</button><button type="button" id="save" class="secondary">Պահպանել տեքստային ֆայլ</button><p id="copy-status" role="status"></p><a href="'+path+'">Անցնել մուտքի էջ</a>',200,true);
}
async function readForm(req:Request):Promise<URLSearchParams|null>{
  if(!(req.headers.get('Content-Type')??'').startsWith('application/x-www-form-urlencoded'))return null;
  const reader=req.body?.getReader();if(!reader)return null;let size=0,body='';const decoder=new TextDecoder();
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();return null;}body+=decoder.decode(value,{stream:true});}
  return new URLSearchParams(body+decoder.decode());
}
async function throttle(env:Env,secret:string,label:string,value:string,window:number,max:number){
  const slot=Math.floor(now()/window);
  const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const hash=hex(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode('yo_member:'+label+':'+slot+':'+value))));
  const r=await env.DB.prepare("INSERT INTO bbs_cache(k,v,expiry) VALUES (?,'1',?) ON CONFLICT(k) DO UPDATE SET v=CAST(CAST(v AS INTEGER)+1 AS TEXT) RETURNING v").bind('yo_member_rate:'+hash,(slot+1)*window).first<{v:string}>();
  return !!r&&Number(r.v)<=max;
}
async function current(req:Request,env:Env):Promise<Member|null>{
  const token=cookie(req,TOKEN);if(!/^[a-f0-9]{64}$/.test(token))return null;
  return env.DB.prepare("SELECT a.uid,a.handle,a.state,a.session_version FROM yo_member_sessions s JOIN yo_member_accounts a ON a.uid=s.uid JOIN bbs_user u ON u.uid=a.uid WHERE s.token_hash=? AND s.expires_at>? AND s.version=a.session_version AND a.state IN ('pending','active') AND u.gid=6 AND u.ban_scope=0").bind(await digest(token),now()).first<Member>();
}
async function memberPage(env:Env,m:Member,notice=''){
  const mod=m.state==='active'&&await hasModeratorRole(env,m.uid);
  const mySpaces=m.state==='active'?await memberSpaceLists(env,m.uid):'';
  const recent=(await env.DB.prepare('SELECT m.id,m.body,m.status,s.title FROM yo_messages m JOIN yo_spaces s ON s.id=m.space_id WHERE m.author_uid=? ORDER BY m.id DESC LIMIT 20').bind(m.uid).all<{id:number;body:string;status:string;title:string}>()).results;
  const statusText:Record<string,string>={draft:'Սպասում է մոդերացիայի',published:'Հրապարակված',hidden:'Թաքցված',archived:'Մերժված / արխիվացված'};
  const active=m.state==='active';
  const quick='<nav class="panel-nav"><a href="/">Բացել համայնքը</a>'+(active?'<a href="/yo-member?view=subscriptions">Իմ բաժանորդագրությունները</a><a href="/yo-member?view=spaces">Իմ համայնքները և հայտերը</a>':'')+(mod?'<a href="/yo-member?view=moderation">Մոդերացիա</a>':'')+'</nav>';
  return page(field=>'<div class="account-head"><span class="account-avatar" aria-hidden="true">'+esc([...m.handle].slice(0,2).join('').toUpperCase())+'</span><div><h1>'+esc(m.handle)+'</h1><p class="ok">'+esc(labels[m.state])+'</p></div></div>'+(notice?'<p class="ok">'+esc(notice)+'</p>':'')+(!active?'<p>Մասնակցելու համար սպասեք հաշվի հաստատմանը։</p>':'')+quick+
    (active?'<details class="account-group"><summary>Մասնակցության պայմաններ</summary><p>Հաստատված անդամները կարող են գրել բաժանորդագրված չատերում, եթե հրապարակումները բաց են։ Ալիքների հրապարակումները պահանջում են նախնական հաստատում։</p></details>':'')+
    mySpaces+
    '<details class="account-group"><summary>Իմ հաղորդագրությունները · '+recent.length+'</summary>'+(recent.length?recent.map(r=>'<details><summary>'+esc(r.title)+' · '+esc(statusText[r.status]??r.status)+'</summary><p class="message">'+esc(r.body)+'</p></details>').join(''):'<p>Հաղորդագրություններ դեռ չկան։</p>')+'</details>'+
    '<div class="account-actions"><details><summary>Հաշվի գործողություններ</summary><a class="quick-link" href="/yo-admin?return=profile">Ադմինի առանձին մուտք</a>'+form(field,'logout','<button class="secondary">Ելք անդամի հաշվից</button>')+'</details></div>');

}
async function memberToolPage(env:Env,m:Member,url:URL,notice=''){
  const view=url.searchParams.get('view'),n=random(16),field=hidden('csrf',n);
  if(m.state!=='active')return memberPage(env,m,'Մասնակցությունը հասանելի է միայն ադմինի հաստատումից հետո։');
  try{
    let content='';
    if(view==='spaces')content=await memberSpacesPanel(env,m.uid,field);
    else if(view==='compose')content=await composePanel(env,url,field,m.uid);
    else if(view==='report')content=await reportPanel(env,url,field);
    else if(view==='subscription')content=await subscriptionPanel(env,m.uid,url,field);
    else if(view==='subscriptions')content=await subscriptionsPanel(env,m.uid,field);
    else if(view==='moderation'){
      if(!await hasModeratorRole(env,m.uid))return memberPage(env,m,'Մոդերացիայի իրավունք չկա։');
      content=await moderationPanel(env,{uid:m.uid,admin:false},field,url);
    }else return memberPage(env,m,notice);
    return page(()=> (notice?'<p class="ok">'+esc(notice)+'</p>':'')+content+'<nav><a href="/yo-member">Իմ էջը</a><a href="/">Համայնք</a></nav>',200,false,n);
  }catch{return memberPage(env,m,'Գործողությունն անհասանելի է։');}
}

export async function yoMember(req:Request,env:Env):Promise<Response>{
  const secret=env.ADMIN_JWT_SECRET??env.JWT_SECRET;
  if(!env.YO_ADMIN_PASSWORD||env.YO_ADMIN_PASSWORD.length<16||!secret||secret.length<32)return raw('Not found',404);
  const url=new URL(req.url);if(url.protocol!=='https:')return raw('HTTPS required',403);
  let diagnostic='initial';
  try{
    if(req.method==='GET'){
      const view=url.searchParams.get('view');
      if(view==='register')return await registration(env);
      if(view==='recover')return recoverPage();
      const m=await current(req,env);
      if(view==='live'){
        const space=positive(url.searchParams.get('space')),topic=space?positive(url.searchParams.get('topic')):null;
        if(m?.state==='active')return redirect('/'+(space?'?space='+space+(topic?'&topic='+topic:''):''));
        return m?await memberPage(env,m,'Հաշիվդ սպասում է հաստատման։'):login('',200,null,space,topic,true);
      }
      return m?await memberToolPage(env,m,url,url.searchParams.get('saved')==='1'?'Գործողությունը պահպանվել է։':''):login(view==='compose'||view==='report'||view==='moderation'||view==='spaces'||view==='subscription'||view==='subscriptions'?'Մուտք գործեք և բացեք համապատասխան գործիքը համայնքից։':'',200,view==='subscription'?positive(url.searchParams.get('space')):null);
    }
    if(req.method!=='POST')return raw('Method not allowed',405);
    const origin=req.headers.get('Origin'), site=req.headers.get('Sec-Fetch-Site');
    if((origin&&origin!=='null'&&origin!==url.origin)||site==='cross-site'||site==='same-site')return raw('Forbidden',403);
    const f=await readForm(req);if(!f)return raw('Invalid request',400);
    const nonce=cookie(req,NONCE);if(!/^[a-f0-9]{32}$/.test(nonce)||!equal(nonce,f.get('csrf')??''))return login('Թարմացրեք էջը և նորից փորձեք։',403);
    const ip=req.headers.get('CF-Connecting-IP')??'unknown';
    const action=f.get('action');
    diagnostic=action==='register'||action==='login'||action==='recover'||action==='logout'?'member:'+action:'member:other';
    if(action==='logout'){
      const token=cookie(req,TOKEN);if(/^[a-f0-9]{64}$/.test(token))await env.DB.prepare('DELETE FROM yo_member_sessions WHERE token_hash=?').bind(await digest(token)).run();
      return redirect(path,'',0);
    }
    if(action==='subscription'){
      const m=await current(req,env);if(!m||m.state!=='active')return login('Անհրաժեշտ է հաստատված անդամի մուտք։',403);
      if(!await throttle(env,secret,'subscription',String(m.uid),900,40))return await memberPage(env,m,'Չափազանց շատ փորձեր։ Փորձեք ավելի ուշ։');
      try{const sid=await changeSubscription(env,m.uid,f);return redirect(path+(f.get('returnList')==='1'?'?view=subscriptions&saved=1':'?view=subscription&space='+sid+'&saved=1'));}catch(e){if(e instanceof GovernanceError)return await memberPage(env,m,'Բաժանորդագրության գործողությունը չհաջողվեց։');throw e;}
    }
    if(action==='setOwnCategory'||action==='setOwnVisibility'||action==='requestSpace'||action==='inviteLocalModerator'||action==='respondLocalInvite'||action==='removeOwnerModerator'||action==='revokeLocalInvite'){
      const m=await current(req,env);
      if(!m||m.state!=='active')return login('Այս գործողության համար անհրաժեշտ է հաստատված անդամի մուտք։',403);
      if(!await throttle(env,secret,'space-governance',String(m.uid),900,12))return await memberPage(env,m,'Չափազանց շատ փորձեր։ Փորձեք ավելի ուշ։');
      try{
        if(action==='setOwnCategory')await assignCategory(env,m.uid,false,f);
        else if(action==='setOwnVisibility')await changeOwnVisibility(env,m.uid,f);
        else if(action==='requestSpace')await requestSpace(env,m.uid,f);
        else if(action==='inviteLocalModerator')await inviteLocalModerator(env,m.uid,f);
        else if(action==='respondLocalInvite')await respondLocalInvite(env,m.uid,f);
        else if(action==='removeOwnerModerator')await removeOwnerModerator(env,m.uid,f);
        else await revokeLocalInvite(env,m.uid,f);
        return redirect(path+'?view=spaces&saved=1');
      }catch(e){if(e instanceof GovernanceError)return await memberPage(env,m,'Հայտը կամ գործողությունը չի կատարվել։ Ստուգիր տվյալները, սահմանաչափը և իրավունքները։');throw e;}
    }
    if(action==='submitMessage'||action==='reportMessage'||action==='reviewMessage'||action==='reviewReport'){
      const m=await current(req,env);
      if(!m||m.state!=='active')return login('Այս գործողության համար անհրաժեշտ է հաստատված անդամի մուտք։',403);
      const label=action==='submitMessage'?'post':action==='reportMessage'?'report':'review';
      if(!await throttle(env,secret,label,String(m.uid),900,label==='post'?8:label==='report'?10:80))return await memberPage(env,m,'Չափազանց շատ փորձեր։ Փորձեք ավելի ուշ։');
      try{
        if(action==='submitMessage'){await submitMessage(env,m.uid,f);return redirect(path+'?saved=1');}
        if(action==='reportMessage'){await submitReport(env,m.uid,f);return redirect(path+'?saved=1');}
        await moderateAction(env,{uid:m.uid,admin:false},f);return redirect(path+'?view=moderation&saved=1');
      }catch(e){if(e instanceof ModerationError)return await memberPage(env,m,'Գործողությունը չհաջողվեց։ Ստուգեք տվյալները կամ ձեր իրավունքները։');throw e;}
    }
    if(action==='register'){
      if(!await isOpen(env))return await registration(env,'Գրանցումը փակ է։',403);
      if(!await throttle(env,secret,'register-ip',ip,3600,5))return await registration(env,'Չափազանց շատ փորձեր։ Փորձեք մեկ ժամ անց։',429);
      const h=handle(f.get('handle')),p=password(f);
      if(!h||!p||f.get('rules')!=='yes')return await registration(env,'Ստուգեք օգտանունը, գաղտնաբառերը և կանոնների ընդունումը։',400);
      const taken=await env.DB.prepare('SELECT uid FROM yo_member_accounts WHERE handle=?').bind(h).first();
      if(taken)return await registration(env,'Այս օգտանունը հասանելի չէ։ Ընտրեք այլ օգտանուն։',409);
      const pending=await env.DB.prepare("SELECT COUNT(*) n FROM yo_member_accounts WHERE state='pending'").first<{n:number}>();
      if(Number(pending?.n??50)>=50)return await registration(env,'Գրանցումն առայժմ անհասանելի է։ Փորձեք ավելի ուշ։',409);
      const code=random(16), hash=await hashMemberPassword(secret,p), rec=await digest(code), ts=now();
      // Internal upstream identity uses non-deliverable email and unusable upstream password.
      // D1 batch is transactional; pending cap and opening switch are rechecked inside the write.
      const internal='yo_member_'+random(16);
      const email=internal+'@local.invalid';
      const results=await env.DB.batch([
        env.DB.prepare("INSERT INTO bbs_user(gid,email,username,password,salt,create_date) SELECT 6,?,?,'!yo-member-auth-only!','',? WHERE (SELECT registration_open FROM yo_member_settings WHERE id=1)=1 AND (SELECT COUNT(*) FROM yo_member_accounts WHERE state='pending')<50").bind(email,internal,ts),
        env.DB.prepare('INSERT INTO yo_member_accounts(uid,handle,password_hash,recovery_hash,created_at,updated_at) SELECT uid,?,?,?,?,? FROM bbs_user WHERE email=? AND username=?').bind(h,hash,rec,ts,ts,email,internal)
      ]);
      if(results[0]?.meta.changes!==1||results[1]?.meta.changes!==1)return await registration(env,'Գրանցումն առայժմ անհասանելի է։ Փորձեք ավելի ուշ։',409);
      return saved(h,code,true);
    }
    if(action==='login'){
      const h=handle(f.get('handle')),p=f.get('password')??'';
      if(!await throttle(env,secret,'login-ip',ip,900,12))return login('Չափազանց շատ փորձեր։ Փորձեք ավելի ուշ։',429);
      if(!h||!p||p.length>256)return login('Մուտքի տվյալները սխալ են։',401);
      if(!await throttle(env,secret,'login-handle',h,900,8))return login('Չափազանց շատ փորձեր։ Փորձեք ավելի ուշ։',429);
      const m=await env.DB.prepare("SELECT a.uid,a.handle,a.state,a.session_version,a.password_hash,a.recovery_hash FROM yo_member_accounts a JOIN bbs_user u ON u.uid=a.uid WHERE a.handle=? AND a.state IN ('pending','active') AND u.gid=6 AND u.ban_scope=0").bind(h).first<SecretMember>();
      const verified=await verifyMemberPassword(secret,p,m?.password_hash);
      if(!m||!verified)return login('Մուտքի տվյալները սխալ են կամ հաշիվը հասանելի չէ։ Անհրաժեշտության դեպքում օգտագործեք վերականգնման կոդը։',401);
      const token=random(32), tokenHash=await digest(token), ts=now();
      const writes=await env.DB.batch([
        env.DB.prepare('DELETE FROM yo_member_sessions WHERE uid=? AND (expires_at<=? OR version<(SELECT session_version FROM yo_member_accounts WHERE uid=?))').bind(m.uid,ts,m.uid),
        env.DB.prepare("INSERT INTO yo_member_sessions(token_hash,uid,version,expires_at,created_at) SELECT ?,a.uid,a.session_version,?,? FROM yo_member_accounts a JOIN bbs_user u ON u.uid=a.uid WHERE a.uid=? AND a.session_version=? AND a.state IN ('pending','active') AND u.gid=6 AND u.ban_scope=0").bind(tokenHash,ts+SESSION_TTL,ts,m.uid,m.session_version),
        env.DB.prepare('DELETE FROM yo_member_sessions WHERE uid=? AND token_hash NOT IN (SELECT token_hash FROM yo_member_sessions WHERE uid=? ORDER BY CASE WHEN token_hash=? THEN 1 ELSE 0 END DESC, created_at DESC, token_hash DESC LIMIT 10)').bind(m.uid,m.uid,tokenHash)
      ]);
      if(writes[1]?.meta.changes!==1)return login('Մուտքի տվյալները սխալ են կամ հաշիվը հասանելի չէ։',401);
      const subscriptionSpace=positive(f.get('subscriptionSpace'));
      if(f.get('liveReturn')==='1'&&m.state==='active'){
        const liveSpace=positive(f.get('liveSpace')),liveTopic=liveSpace?positive(f.get('liveTopic')):null;
        return redirect('/'+(liveSpace?'?space='+liveSpace+(liveTopic?'&topic='+liveTopic:''):''),token);
      }
      return redirect(subscriptionSpace&&m.state==='active'?path+'?view=subscription&space='+subscriptionSpace:path,token);
    }
    if(action==='recover'){
      if(!await throttle(env,secret,'recover-ip',ip,3600,6))return recoverPage('Չափազանց շատ փորձեր։ Փորձեք ավելի ուշ։',429);
      const code=recovery(f.get('recovery')),p=password(f);
      if(!code||!p)return recoverPage('Ստուգեք կոդը և նոր գաղտնաբառերը։',400);
      const old=await digest(code);
      const m=await env.DB.prepare("SELECT a.uid,a.handle,a.state,a.session_version FROM yo_member_accounts a JOIN bbs_user u ON u.uid=a.uid WHERE a.recovery_hash=? AND a.state IN ('pending','active') AND u.gid=6 AND u.ban_scope=0").bind(old).first<Member>();
      if(!m)return recoverPage('Կոդը սխալ է կամ այլևս չի գործում։',400);
      const newCode=random(16), newHash=await digest(newCode), passHash=await hashMemberPassword(secret,p);
      const changes=await env.DB.batch([
        env.DB.prepare("UPDATE yo_member_accounts SET password_hash=?,recovery_hash=?,session_version=session_version+1,updated_at=? WHERE uid=? AND recovery_hash=? AND state IN ('pending','active') AND EXISTS(SELECT 1 FROM bbs_user WHERE uid=? AND gid=6 AND ban_scope=0)").bind(passHash,newHash,now(),m.uid,old,m.uid),
        env.DB.prepare('DELETE FROM yo_member_sessions WHERE uid=? AND EXISTS(SELECT 1 FROM yo_member_accounts WHERE uid=? AND recovery_hash=?)').bind(m.uid,m.uid,newHash)
      ]);
      if(changes[0]?.meta.changes!==1)return recoverPage('Կոդը սխալ է կամ այլևս չի գործում։',400);
      return saved(m.handle,newCode,false);
    }
    return raw('Invalid action',400);
  }catch(e){console.error('YO member operation failed',diagnostic,e instanceof Error?e.name:'UnknownError');return login('Տեխնիկական խնդիր։ Փորձեք ավելի ուշ։',503);}
}
export class MemberAdminError extends Error{}
function adminForm(nonce:string,action:string,inner:string){return '<form method="post" action="/yo-admin">'+nonce+hidden('action',action)+inner+'</form>';}
export async function memberAdminPanel(env:Env,nonce:string,url:URL):Promise<string>{
  try{
    const open=await isOpen(env);
    const rawState=url.searchParams.get('state')??'pending';
    const state=states.includes(rawState as State)?rawState as State:'pending';
    const before=positive(url.searchParams.get('before'))??Number.MAX_SAFE_INTEGER;
    const counts=(await env.DB.prepare('SELECT state,COUNT(*) n FROM yo_member_accounts GROUP BY state').all<{state:State;n:number}>()).results;
    const count=(s:State)=>Number(counts.find(r=>r.state===s)?.n??0);
    const rows=(await env.DB.prepare('SELECT uid,handle,state FROM yo_member_accounts WHERE state=? AND uid<? ORDER BY uid DESC LIMIT 51').bind(state,before).all<Member>()).results;
    const actions:Record<State,State[]>={pending:['active','rejected'],active:['suspended'],rejected:[],suspended:['active']};
    const verbs:Record<State,string>={pending:'Սպասեցնել',active:'Հաստատել / վերականգնել',rejected:'Մերժել',suspended:'Կասեցնել'};
    return '<h2>Անդամների կառավարում</h2><p>Գրանցումը՝ <strong>'+(open?'բաց':'փակ')+'</strong>։ Կարդալու և հրապարակելու ընդհանուր իրավունքները դեռ չեն փոխվել։</p><a href="/yo-member?view=register">Գրանցման էջ</a> · <a href="/yo-member">Անդամի մուտք</a>'+
      adminForm(nonce,'memberRegistration',hidden('open',open?'0':'1')+'<button class="secondary">'+(open?'Փակել գրանցումը':'Բացել գրանցումը')+'</button>')+
      '<nav>'+states.map(s=>'<a href="/yo-admin?panel=members&amp;state='+s+'">'+esc(labels[s])+' ('+count(s)+')</a>').join('')+'</nav>'+
      '<h2>'+esc(labels[state])+'</h2>'+(rows.length?rows.slice(0,50).map(m=>'<details><summary>'+esc(m.handle)+' · #'+Number(m.uid)+'</summary>'+actions[state].map(next=>adminForm(nonce,'memberState',hidden('uid',m.uid)+hidden('old',state)+hidden('next',next)+'<button class="secondary">'+esc(verbs[next])+'</button>')).join('')+'</details>').join(''):'<p>Այս կարգավիճակով հաշիվներ չկան։</p>')+(rows.length>50?'<a href="/yo-admin?panel=members&amp;state='+state+'&amp;before='+Number(rows[49]!.uid)+'">Ավելի հին →</a>':'');
  }catch{return '<h2>Անդամների կառավարում</h2><p class="error">Անդամների տվյալների բազան դեռ պատրաստ չէ։ Կիրառեք նոր միգրացիան։</p>';}
}
export async function memberAdminAction(env:Env,f:URLSearchParams):Promise<string>{
  if(f.get('action')==='memberRegistration'){
    const open=f.get('open');if(open!=='0'&&open!=='1')throw new MemberAdminError('Invalid state');
    const result=await env.DB.prepare('UPDATE yo_member_settings SET registration_open=? WHERE id=1').bind(Number(open)).run();
    if(result.meta.changes!==1)throw new MemberAdminError('Missing settings');
    return '/yo-admin?panel=members';
  }
  const uid=positive(f.get('uid')),old=f.get('old'),next=f.get('next');
  if(!uid||!((old==='pending'&&(next==='active'||next==='rejected'))||(old==='active'&&next==='suspended')||(old==='suspended'&&next==='active')))throw new MemberAdminError('Invalid state change');
  const revoke=next==='suspended'||next==='rejected';
  const r=await env.DB.batch([
    env.DB.prepare('UPDATE yo_member_accounts SET state=?,updated_at=?,session_version=session_version+? WHERE uid=? AND state=? AND EXISTS(SELECT 1 FROM bbs_user WHERE uid=? AND gid=6 AND ban_scope=0)').bind(next,now(),Number(revoke),uid,old,uid),
    env.DB.prepare("DELETE FROM yo_member_sessions WHERE uid=? AND EXISTS(SELECT 1 FROM yo_member_accounts WHERE uid=? AND state IN ('rejected','suspended'))").bind(uid,uid)
  ]);
  if(r[0]?.meta.changes!==1)throw new MemberAdminError('Account changed or not found');
  return '/yo-admin?panel=members&state='+next;
}


const LIVE_NONCE='__Host-yo_member_live_csrf';
export async function yoMemberContext(req:Request,env:Env):Promise<Response>{
  const json=(value:unknown,status=200,extra:Record<string,string>={})=>new Response(JSON.stringify(value),{status,headers:{...baseHeaders,'Content-Type':'application/json; charset=utf-8','Vary':'Cookie',...extra}});
  const secret=env.ADMIN_JWT_SECRET??env.JWT_SECRET,url=new URL(req.url);
  if(url.protocol!=='https:'||!env.YO_ADMIN_PASSWORD||env.YO_ADMIN_PASSWORD.length<16||!secret||secret.length<32)return json({error:'Unavailable'},404);
  const origin=req.headers.get('Origin'),site=req.headers.get('Sec-Fetch-Site');
  if((origin&&origin!==url.origin)||(req.method==='POST'&&origin!==url.origin)||site==='cross-site'||site==='same-site')return json({error:'Forbidden'},403);
  try{
    if(req.method!=='GET'&&req.method!=='POST')return json({error:'Method not allowed'},405);
    const member=await current(req,env);
    if(!member)return json({error:'Authentication required'},401);
    if(member.state!=='active')return json({error:'Approval required',pending:true},403);
    if(req.method==='GET'){
      const space=positive(url.searchParams.get('space')),rawTopic=url.searchParams.get('topic'),topic=positive(rawTopic);
      const existing=cookie(req,LIVE_NONCE),nonce=/^[a-f0-9]{32}$/.test(existing)?existing:random(16);
      if(url.searchParams.get('space')===null&&rawTopic===null){
        const limit=await env.DB.prepare('SELECT member_space_limit n FROM yo_governance_settings WHERE id=1').first<{n:number}>();
        return json({handle:member.handle,csrf:nonce,categories:(await categories(env)).filter(c=>c.enabled===1),spaceLimit:limit?.n??0},200,{'Set-Cookie':setCookie(LIVE_NONCE,nonce,600)});
      }
      if(!space||(rawTopic!==null&&!topic))return json({error:'Invalid context'},400);
      const ids=url.searchParams.get('messageIds');
      if(ids!==null)return json({rights:await communityMessageRights(env,{uid:member.uid,admin:false},space,topic,parseMessageIds(ids))});
      const state=await memberCommunityState(env,member.uid,space,topic);
      return json({handle:member.handle,csrf:nonce,...state,categories:state.owner?(await categories(env)).filter(c=>c.enabled===1):[]},200,{'Set-Cookie':setCookie(LIVE_NONCE,nonce,600)});
    }
    const f=await readForm(req);
    if(!f)return json({error:'Invalid request'},400);
    const nonce=cookie(req,LIVE_NONCE);
    if(!/^[a-f0-9]{32}$/.test(nonce)||!equal(nonce,f.get('csrf')??''))return json({error:'Refresh required'},403);
    const action=f.get('action'),bucket=action==='publish'?'post':action==='subscription'?'subscription':action==='requestSpace'?'space-governance':action==='report'?'report':'live-interaction';
    if(!await throttle(env,secret,bucket,String(member.uid),900,action==='publish'?8:action==='subscription'?40:action==='requestSpace'?12:action==='report'?10:100))return json({error:'Try again later'},429);
    if(action==='requestSpace'){await requestSpace(env,member.uid,f);return json({ok:true,pending:true});}
    return json(await memberInteraction(env,member.uid,f));
  }catch(e){return json({error:'Operation unavailable'},e instanceof ModerationError?403:e instanceof GovernanceError?e.status:503);}
}
