import type { Env } from './types/env';

type AdminProfileRow = {
  registrationOpen:number;
  postingOpen:number;
  pendingMembers:number;
  activeMembers:number;
  pendingPosts:number;
  openReports:number;
  pendingSpaceRequests:number;
  pendingTopicRequests:number;
  publicSpaces:number;
  privateSpaces:number;
  draftSpaces:number;
};

// Internal counters; this query also verifies the dedicated administrator account.
export async function adminProfileSummary(env:Env,uid:number){
  const row=await env.DB.prepare(`SELECT registration_open AS registrationOpen, posting_open AS postingOpen,
    (SELECT COUNT(*) FROM yo_member_accounts WHERE state='pending') pendingMembers,
    (SELECT COUNT(*) FROM yo_member_accounts a JOIN bbs_user u ON u.uid=a.uid WHERE a.state='active' AND u.gid=6 AND u.ban_scope=0) activeMembers,
    (SELECT COUNT(*) FROM yo_messages m JOIN yo_member_accounts a ON a.uid=m.author_uid WHERE m.status='draft') pendingPosts,
    (SELECT COUNT(*) FROM yo_message_reports WHERE state='open') openReports,
    (SELECT COUNT(*) FROM yo_space_requests WHERE status='pending') pendingSpaceRequests,
    (SELECT COUNT(*) FROM yo_topic_requests r JOIN yo_spaces s ON s.id=r.space_id WHERE r.status='pending' AND s.status='published' AND s.visibility='public') pendingTopicRequests,
    (SELECT COUNT(*) FROM yo_spaces WHERE status='published' AND visibility='public') publicSpaces,
    (SELECT COUNT(*) FROM yo_spaces WHERE status='published' AND visibility='private') privateSpaces,
    (SELECT COUNT(*) FROM yo_spaces WHERE status='draft') draftSpaces
    FROM yo_member_settings WHERE id=1 AND EXISTS(SELECT 1 FROM bbs_user WHERE uid=? AND gid=1 AND ban_scope=0 AND username='YOAdmin' AND email='yo-admin@local.invalid')`).bind(uid).first<AdminProfileRow>();
  if(!row)throw Error('Admin summary unavailable');
  for(const value of Object.values(row))if(!Number.isSafeInteger(value)||value<0)throw Error('Invalid summary');
  return {...row,registrationOpen:row.registrationOpen===1,postingOpen:row.postingOpen===1};
}
