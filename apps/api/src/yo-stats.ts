import type { Env } from './types/env';

// Public aggregates only. Never expose private space counts, pending registrations,
// moderation records, account identifiers or technical activity.
export const publicStatLabels={
  members:'Հաստատված անդամներ',
  globalModerators:'Համահարթակային մոդերատորներ',
  owners:'Համայնքների սեփականատերեր',
  communityModerators:'Համայնքային մոդերատորներ',
  chats:'Ընդհանուր չատեր',
  communities:'Թեմատիկ համայնքներ',
  channels:'Տեղեկատվական ալիքներ',
  topics:'Թեմաներ',
  subtopics:'Նախկին ենթաթեմաներ',
  messages:'Հրապարակված հաղորդագրություններ',
} as const;
type StatKey=keyof typeof publicStatLabels;
export async function publicStats(env:Env){
  const r=await env.DB.prepare(`WITH RECURSIVE
    public_spaces(id,kind) AS (SELECT id,kind FROM yo_spaces WHERE status='published' AND visibility='public'),
    visible_topics(id,space_id,depth) AS (
      SELECT t.id,t.space_id,t.depth FROM yo_topics t JOIN public_spaces s ON s.id=t.space_id
        WHERE t.status='published' AND t.parent_id IS NULL AND t.depth=1
      UNION ALL
      SELECT t.id,t.space_id,t.depth FROM yo_topics t JOIN visible_topics v ON v.id=t.parent_id AND v.space_id=t.space_id AND t.depth=v.depth+1
        WHERE t.status='published' AND t.depth<=3
    ),
    active_members(uid) AS (
      SELECT a.uid FROM yo_member_accounts a JOIN bbs_user u ON u.uid=a.uid
      WHERE a.state='active' AND u.gid=6 AND u.ban_scope=0
    )
    SELECT
      (SELECT COUNT(*) FROM active_members) members,
      (SELECT COUNT(*) FROM yo_global_moderators g JOIN active_members a ON a.uid=g.uid) globalModerators,
      (SELECT COUNT(DISTINCT o.uid) FROM yo_space_owners o JOIN active_members a ON a.uid=o.uid JOIN public_spaces s ON s.id=o.space_id) owners,
      (SELECT COUNT(DISTINCT r.uid) FROM yo_space_roles r JOIN active_members a ON a.uid=r.uid JOIN public_spaces s ON s.id=r.space_id WHERE r.can_moderate=1) communityModerators,
      (SELECT COUNT(*) FROM public_spaces WHERE kind='chat') chats,
      (SELECT COUNT(*) FROM public_spaces WHERE kind='topic_chat') communities,
      (SELECT COUNT(*) FROM public_spaces WHERE kind='channel') channels,
      (SELECT COUNT(*) FROM visible_topics WHERE depth=1) topics,
      (SELECT COUNT(*) FROM visible_topics WHERE depth>1) subtopics,
      (SELECT COUNT(*) FROM yo_messages m JOIN public_spaces s ON s.id=m.space_id JOIN bbs_user u ON u.uid=m.author_uid
        WHERE m.status='published' AND u.ban_scope=0
          AND (u.gid=1 OR EXISTS(SELECT 1 FROM active_members a WHERE a.uid=u.uid))
          AND ((s.kind IN ('chat','channel') AND m.topic_id IS NULL)
            OR (s.kind='topic_chat' AND EXISTS(SELECT 1 FROM visible_topics v WHERE v.id=m.topic_id AND v.space_id=s.id)))) messages
  `).first<Record<StatKey,number>>();
  if(!r)throw Error('Statistics unavailable');
  const result={} as Record<StatKey,number>;
  for(const key of Object.keys(publicStatLabels) as StatKey[]){
    const v=r[key];if(!Number.isSafeInteger(v)||v<0)throw Error('Invalid statistics');
    result[key]=v;
  }
  return result;
}
export async function yoStats(request:Request,env:Env):Promise<Response>{
  const headers={'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Cache-Control':'no-store'};
  if(request.method!=='GET')return new Response(JSON.stringify({error:'Method not allowed'}),{status:405,headers});
  try{return new Response(JSON.stringify({counts:await publicStats(env)}),{headers:{...headers,'Cache-Control':'public, max-age=60'}})}
  catch{return new Response(JSON.stringify({error:'Statistics unavailable'}),{status:503,headers})}
}
export async function adminStatsPanel(env:Env){
  const counts=await publicStats(env);
  const privateCounts=await env.DB.prepare(`SELECT
    (SELECT COUNT(*) FROM yo_member_accounts WHERE state='pending') pending,
    (SELECT COUNT(*) FROM yo_member_accounts WHERE state='suspended') suspended,
    (SELECT COUNT(*) FROM yo_spaces WHERE status='draft') draftSpaces,
    (SELECT COUNT(*) FROM yo_spaces WHERE status='archived') archivedSpaces,
    (SELECT COUNT(*) FROM yo_messages m JOIN yo_member_accounts a ON a.uid=m.author_uid WHERE m.status='draft') pendingPosts,
    (SELECT COUNT(*) FROM yo_message_reports WHERE state='open') openReports,
    (SELECT COUNT(*) FROM yo_space_requests WHERE status='pending') pendingSpaceRequests`).first<Record<string,number>>();
  const privateLabels={pending:'Սպասող գրանցումներ',suspended:'Կասեցված հաշիվներ',draftSpaces:'Սևագիր տարածքներ',archivedSpaces:'Արխիվացված տարածքներ',pendingPosts:'Սպասող անդամային հրապարակումներ',openReports:'Բաց բողոքներ',pendingSpaceRequests:'Համայնք ստեղծելու սպասող հայտեր'};
  if(!privateCounts)throw Error('Statistics unavailable');
  const cells=(labels:Record<string,string>,values:Record<string,number>)=>Object.entries(labels).map(([key,label])=>'<div class="stat"><strong>'+Number(values[key]??0)+'</strong><small>'+label+'</small></div>').join('');
  return '<style>.stat-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.stat{padding:12px;background:#eef3f9;border:1px solid #dce5ef;border-radius:10px}.stat strong{display:block;font-size:24px}.stat small{color:#526781;overflow-wrap:anywhere}</style><h2>📊 Համայնքը թվերով</h2><p>Հանրային ցուցանիշներ · միայն հաստատված հաշիվներ և տեսանելի բովանդակություն</p><div class="stat-grid">'+cells(publicStatLabels,counts)+'</div><h2>Ներքին վիճակագրություն</h2><p>Միայն գլխավոր ադմինի համար</p><div class="stat-grid">'+cells(privateLabels,privateCounts)+'</div>';
}
