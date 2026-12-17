import type { Env } from './types/env';
import { issueAdminToken, readAdminToken } from './core/auth/admin';
import { hashPassword } from './core/auth';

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
function redirect(value: string, age: number): Response {
  return reply('', 303, { Location: '/yo-admin', 'Set-Cookie': cookie(value, age) });
}
function page(content: string, status = 200, extra: Record<string,string> = {}): Response {
  return reply(`<!doctype html><html lang="hy"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>YO Community · Admin</title><style>*{box-sizing:border-box}body{margin:0;background:#eef3f9;color:#182b43;font:16px/1.55 system-ui,sans-serif}header{background:#173d75;color:#fff;padding:20px;font-weight:700}main{max-width:560px;margin:24px auto;padding:0 16px}.card{background:#fff;border:1px solid #dce5ef;border-radius:16px;padding:20px}h1{font-size:22px;margin:0 0 12px}p{margin:8px 0;color:#526781}input,button{font:inherit;width:100%;padding:12px;border:1px solid #c6d4e5;border-radius:10px;margin:6px 0}button{background:#2459a6;color:white;font-weight:650;cursor:pointer}a{color:#2459a6}.ok{color:#08764d}.error{color:#a43434}</style><body><header>YO Community · Admin</header><main><section class="card">${content}</section></main></body></html>`, status, extra);
}
function login(message = '', status = 200): Response {
  const nonce=formNonce();
  return page(`<h1>Ադմինիստրատորի մուտք</h1><p>Մուտք գործեք պաշտպանված գաղտնաբառով։</p>${message ? '<p class="error">'+message+'</p>' : ''}<form method="post" action="/yo-admin">${nonce.field}<label>Գաղտնաբառ<input name="password" type="password" required maxlength="512" autocomplete="current-password"></label><button type="submit">Մուտք</button></form>`, status, nonce.header);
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
    if(size>4096){await r.cancel();return null;}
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
async function dashboard(env: Env, admin: Admin): Promise<Response> {
  const nonce=formNonce();
  let counts='Համայնքի բովանդակության կառավարումը դեռ չի միացվել։';
  try {
    const r=await env.DB.prepare('SELECT COUNT(*) AS n FROM yo_spaces').first<{n:number}>();
    if(r) counts='Համայնքի տարածքներ՝ '+Number(r.n);
  }catch { /* No public/API opening while schema is under review. */ }
  return page(`<h1>Կառավարման կենտրոն</h1><p class="ok">Մուտքը հաջողվեց։</p><p>YOAdmin · Հաշիվ #${Number(admin.uid)}</p><p>${counts}</p><p>Այս փուլում ակտիվ է միայն պաշտպանված ադմին մուտքը։</p><a href="/">Բացել համայնքի նախադիտումը</a><form method="post" action="/yo-admin">${nonce.field}<input type="hidden" name="action" value="logout"><button>Ելք</button></form>`,200,nonce.header);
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
      return existing ? dashboard(env,existing) : login();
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
    if(!/^[a-f0-9]{32}$/.test(nonce)||offered.length!==32||!await equal(nonce,offered))return login('Թարմացրեք մուտքի էջը և նորից փորձեք։',403);
    if(f.get('action')==='logout'){
      const existing=await authenticated(req,env,signing);
      if(existing) await env.DB.prepare('UPDATE bbs_user SET token_version=token_version+1 WHERE uid=? AND token_version=?').bind(existing.uid,existing.token_version).run();
      return redirect('',0);
    }
    const key=await budget(req,env,signing);
    if(!key)return login('Չափազանց շատ փորձեր։ Փորձեք ավելի ուշ։',429);
    const supplied=f.get('password')??'';
    if(supplied.length>512 || !await equal(supplied,password)) return login('Սխալ գաղտնաբառ։',401);
    let admin=await account(env);
    if(!admin){
      // First-admin provisioning is atomic and can happen only in an entirely empty user table.
      // The internal .invalid address is not a real email; the legacy password is unknown/random.
      const stored=await hashPassword(randomHex());
      await env.DB.prepare("INSERT INTO bbs_user(gid,email,username,password,salt,create_date) SELECT 1,?,?,?,'',? WHERE NOT EXISTS (SELECT 1 FROM bbs_user)").bind(INTERNAL_EMAIL,ACCOUNT,stored,stamp()).run();
      admin=await account(env);
    }
    if(!validAdmin(admin))return login('Ադմին հաշվի ստեղծումը կամ մուտքը փակ է։',403);
    const token=await issueAdminToken(signing,Number(admin.uid),Number(admin.token_version));
    await env.DB.prepare('DELETE FROM bbs_cache WHERE k=?').bind(key).run();
    return redirect(token,TTL);
  } catch {
    return login('Տեխնիկական սխալ։ Ստուգեք տվյալների բազայի կարգավորումները։',503);
  }
}
