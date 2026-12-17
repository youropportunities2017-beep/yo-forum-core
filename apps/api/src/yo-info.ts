import type { Env } from './types/env';

const sections=[
  {id:'about',title:'Your Opportunities-ի մասին',body:'Your Opportunities (YO) երիտասարդական տեղեկատվական նախաձեռնությունը գործում է 2017 թվականից։ Նախաձեռնության նպատակն է երիտասարդներին իրազեկել կրթական, երիտասարդական և մասնագիտական զարգացման տեղական ու միջազգային հնարավորությունների մասին՝ կրթաթոշակներ, դասընթացներ, փոխանակման ծրագրեր, ճամբարներ, կամավորություն, մրցույթներ և դրամաշնորհներ։\n\nYO Community-ն նախաձեռնության համայնքային հաղորդակցման հարթակն է՝ ստեղծված տեղեկատվության փոխանակման, քննարկումների և համագործակցության համար։\n\nՍովորիր, գործիր, ստեղծիր ապագան։\n\nℹ️ Մանրամասները https://youropportunities2017.blogspot.com/'},
  {id:'guide',title:'Համայնքից օգտվելու ուղեցույց',body:'Բացիր համապատասխան բաժինը, ընտրիր չատը կամ ալիքը։ Թեմատիկ համայնքներում ընտրիր «Ընդհանուր» կամ անհրաժեշտ թեման։ Որոնմամբ և կատեգորիաներով գտիր քեզ հետաքրքրող համայնքը։ Հաստատված անդամը կարող է միանալ հանրային համայնքին և գրել բաց չատերում, եթե հրապարակումները միացված են։ Չատերի հաղորդագրությունները հրապարակվում են անմիջապես և կարող են մոդերացվել հետո։ Ալիքներում սովորական անդամները չեն հրապարակում, իսկ լիազորված անդամների հրապարակումները ենթակա են հաստատման։ Խնդրահարույց հաղորդագրությունը հաղորդիր մոդերացիայի՝ օգտագործելով հաղորդագրության գործողությունների մենյուն։ «Իմ էջը» բաժնում կարող ես մուտք գործել կամ, եթե գրանցումը բաց է, ուղարկել գրանցման հայտ։'},
  {id:'rules',title:'Համայնքի կանոնները',body:'Հարգիր մյուս մասնակիցներին։ Մի տարածիր վիրավորանքներ, խտրականություն, սպառնալիքներ, սպամ կամ ապատեղեկատվություն։ Մի հրապարակիր կամ ուրիշներից մի պահանջիր անձնական կամ կապի տվյալներ, գտնվելու վայր, գաղտնաբառեր կամ մասնավոր հաղորդագրություններ։ Մի ճնշիր որևէ մեկին՝ կապը հարթակից դուրս շարունակելու համար։ Անցանկալի շփման կամ վտանգավոր բովանդակության դեպքում հաղորդիր հրապարակումը մոդերացիայի համար։ Պահպանիր թեմայի սահմանները։ Անչափահասների անվտանգությունը պարտադիր առաջնահերթություն է։ Խախտումների դեպքում ադմինիստրացիան կարող է հեռացնել բովանդակությունը կամ սահմանափակել մասնակցությունը։'}
] as const;
const prefix='yo_public_info:';
function esc(v:string){return v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c));}
export async function publicInfo(env:Env){
  const rows=(await env.DB.prepare('SELECT k,v FROM bbs_kv WHERE k IN (?,?,?)').bind(...sections.map(x=>prefix+x.id)).all<{k:string;v:string}>()).results;
  return sections.map(x=>{const saved=rows.find(r=>r.k===prefix+x.id)?.v;return{id:x.id,title:x.title,body:typeof saved==='string'&&saved.trim()&&[...saved].length<=6000?saved:x.body}});
}
export async function yoInfo(request:Request,env:Env):Promise<Response>{
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
  if(request.method!=='GET')return new Response(JSON.stringify({error:'Method not allowed'}),{status:405,headers});
  try{return new Response(JSON.stringify({items:await publicInfo(env)}),{headers});}
  catch{return new Response(JSON.stringify({error:'Service unavailable'}),{status:503,headers});}
}
export async function infoAdminPanel(env:Env,nonce:string):Promise<string>{
  const items=await publicInfo(env);
  return '<h2>Համայնքի մասին և կանոններ</h2><p>Յուրաքանչյուր հատվածը պահպանումից հետո կերևա հանրային էջի «Համայնքի մասին» բաժնում։ Տեքստն ու հղումները հրապարակային են․ անձնական տվյալներ կամ գաղտնիքներ մի ավելացրեք։</p><a href="/#about">Բացել հանրային բաժինը</a>'+items.map(x=>'<details><summary>'+esc(x.title)+'</summary><form method="post" action="/yo-admin">'+nonce+'<input type="hidden" name="action" value="editInfo"><input type="hidden" name="section" value="'+x.id+'"><label>Տեքստ<textarea name="body" rows="9" required maxlength="6000">'+esc(x.body)+'</textarea></label><button>Պահպանել հատվածը</button></form></details>').join('');
}
export async function infoAdminAction(env:Env,form:URLSearchParams):Promise<string>{
  const id=form.get('section'),body=(form.get('body')??'').trim();
  if(!sections.some(x=>x.id===id)||!body||[...body].length>6000)throw new Error('Invalid section or body');
  await env.DB.prepare('INSERT INTO bbs_kv(k,v,expiry) VALUES (?,?,0) ON CONFLICT(k) DO UPDATE SET v=excluded.v,expiry=0').bind(prefix+id,body).run();
  return '/yo-admin?panel=info';
}
