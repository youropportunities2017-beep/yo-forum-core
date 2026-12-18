import { it } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { Env } from '../src/types/env';
import { composePanel, submitMessage, submitReport, moderateAction, ModerationError,communityMessageRights,parseMessageIds } from '../src/yo-moderation';
import { memberSpaceLists, memberSpacesPanel, requestSpace, reviewSpaceRequest,assertPublicCreation,adminCreationPublish,changeOwnVisibility } from '../src/yo-ownership';
import { assignCategory, categories, categoryAdminAction, changeSubscription, subscriptionPanel, subscriptionsPanel } from '../src/yo-directory';
import { mediaPlaceholder } from '../src/yo-media-placeholder';
import { memberCommunityState,memberInteraction } from '../src/yo-interactions';
import { liveAdminAction } from '../src/yo-live-admin';
import { adminProfileSummary } from '../src/yo-admin-profile';
import { YoWrite, YoWriteError } from '../src/yo-write';
import { yoRead } from '../src/yo-read';
import { yoStats } from '../src/yo-stats';

type Binding = string | number | null;
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE bbs_user(uid INTEGER PRIMARY KEY,gid INTEGER,ban_scope INTEGER DEFAULT 0,username TEXT,email TEXT); INSERT INTO bbs_user VALUES(1,1,0,'YOAdmin','yo-admin@local.invalid'),(2,6,0,'member2',''),(3,6,0,'member3',''),(4,6,0,'pending',''),(5,6,1,'banned','')");
  for (const migration of ['1000_yo_community','1001_yo_members','1002_yo_moderation','1003_yo_governance','1004_yo_community_controls','1005_yo_categories_subscriptions','1006_yo_chat_interactions','1007_yo_community_author']) {
    db.exec(readFileSync(new URL('../migrations/'+migration+'.sql', import.meta.url),'utf8'));
  }
  for (const uid of [2,3,4,5]) {
    db.prepare("INSERT INTO yo_member_accounts(uid,handle,password_hash,recovery_hash,state,created_at,updated_at) VALUES(?,?, 'test',?,?,0,0)").run(uid,'member'+uid,String(uid).repeat(64),uid===4?'pending':'active');
  }
  db.exec("INSERT INTO yo_spaces(id,slug,title,kind,status,visibility,created_at) VALUES (1,'chat','Chat','chat','published','public',0),(2,'topics','Topics','topic_chat','published','public',0),(3,'channel','Channel','channel','published','public',0),(4,'private','Private','chat','published','private',0),(5,'archived','Archived','chat','archived','private',0); INSERT INTO yo_topics(id,space_id,depth,title,status) VALUES(1,2,1,'visible','published'),(2,2,1,'draft','draft'); INSERT INTO yo_topics(id,space_id,parent_id,parent_depth,depth,title,status) VALUES(3,2,2,1,2,'hidden ancestor','published'); INSERT INTO yo_space_owners VALUES(1,2,0),(3,2,0); UPDATE yo_member_settings SET posting_open=1");
  db.exec(readFileSync(new URL('../migrations/1008_yo_topic_chat.sql', import.meta.url),'utf8'));
  function prepare(sql: string) {
    const statement = db.prepare(sql);
    let values: Binding[] = [];
    return {
      bind(...args: Binding[]) { values=args; return this; },
      async first() { return statement.get(...values)??null; },
      async all() { return {results:statement.all(...values)}; },
      async run() { return {meta:{changes:Number(statement.run(...values).changes)}}; },
    };
  }
  const env = {DB:{prepare,async batch(statements: ReturnType<typeof prepare>[]) {
    db.exec('BEGIN');
    try {const results=[];for(const s of statements)results.push(await s.run());db.exec('COMMIT');return results;}
    catch(error){db.exec('ROLLBACK');throw error;}
  }}} as unknown as Env;
  const post = (uid:number,space:number,topic?:number,body='Test message') => {
    const f = new URLSearchParams({space:String(space),body});
    if(topic!==undefined)f.set('topic',String(topic));
    return submitMessage(env,uid,f);
  };
  const states=()=>db.prepare('SELECT status FROM yo_messages ORDER BY id').all().map(row=>row.status);
  return {db,env,post,states};
}

it('publishes active owners and members directly in visible chats and topics; channels still require review',async()=>{
  const {db,env:fixtureEnv,post,states}=fixture();
  try{
    await post(2,1);
    await changeSubscription(fixtureEnv,3,new URLSearchParams({space:'1',operation:'join'}));
    await changeSubscription(fixtureEnv,3,new URLSearchParams({space:'2',operation:'join'}));
    await post(3,1);
    await post(3,2,1);
    await post(2,3);
    assert.deepEqual(states(),['published','published','published','draft']);
    await assert.rejects(post(3,3),ModerationError);
  }finally{db.close();}
});

it('rejects private/archived chats, hidden topic ancestors, invalid topics, pending and banned accounts, and a closed posting switch',async()=>{
  const {db,post,states}=fixture();
  try{
    for(const [uid,space,topic] of [[2,4,undefined],[2,5,undefined],[2,2,3],[2,2,99],[2,2,undefined],[2,1,1],[4,1,undefined],[5,1,undefined]] as const){
      await assert.rejects(post(uid,space,topic),ModerationError);
    }
    db.exec('UPDATE yo_member_settings SET posting_open=0');
    await assert.rejects(post(2,1),ModerationError);
    assert.deepEqual(states(),[]);
  }finally{db.close();}
});

it('keeps old drafts private and chat posts usable when the per-user channel draft queue is full',async()=>{
  const {db,post,states}=fixture();
  try{
    for(let i=0;i<10;i++)await post(2,3);
    await assert.rejects(post(2,3),ModerationError);
    await post(2,1);
    assert.equal(states().filter(s=>s==='draft').length,10);
    assert.equal(states().filter(s=>s==='published').length,1);
  }finally{db.close();}
});

it('keeps reports and scoped moderation working for directly published chats',async()=>{
  const {db,env,post,states}=fixture();
  try{
    await changeSubscription(env,3,new URLSearchParams({space:'1',operation:'join'}));
    await post(3,1);
    const before=await yoRead(new Request('https://example.invalid/api/yo/spaces/1/messages'),env);
    assert.equal(before.status,200);
    assert.equal((await before.json() as {items:unknown[]}).items.length,1);
    await submitReport(env,2,new URLSearchParams({message:'1',space:'1',reason:'spam'}));
    assert.equal(db.prepare('SELECT count(*) n FROM yo_message_reports').get()?.n,1);
    await moderateAction(env,{uid:2,admin:false},new URLSearchParams({action:'reviewMessage',message:'1',decision:'hide'}));
    assert.deepEqual(states(),['hidden']);
    const after=await yoRead(new Request('https://example.invalid/api/yo/spaces/1/messages'),env);
    assert.equal((await after.json() as {items:unknown[]}).items.length,0);
  }finally{db.close();}
});

it('admin posts directly only to public chats and visible topics; keeps other admin content as drafts',async()=>{
  const {db,env,states}=fixture();
  try{
    const writer=new YoWrite(env.DB,{uid:1,gid:1,banned:false});
    await writer.createMessage(1,'Admin chat');
    await writer.createMessage(2,'Admin visible topic',1);
    await writer.createMessage(2,'Admin hidden ancestor',3);
    await writer.createMessage(3,'Admin channel');
    await writer.createMessage(4,'Admin private chat');
    assert.deepEqual(states(),['published','published','draft','draft','draft']);
  }finally{db.close();}
});

it('exposes disabled media controls only, without file inputs or upload actions',async()=>{
  const {db,env}=fixture();
  try{
    for(const kind of ['attachments','community-photo'] as const){
      const html=mediaPlaceholder(kind);
      assert.match(html,/type="button" class="secondary" disabled/);
      assert.match(html,/Ֆայլերի և նկարների բեռնումը առայժմ չի սպասարկվում/);
      assert.doesNotMatch(html,/<input|<form|type="file"|name=|multipart/);
    }
    const compose=await composePanel(env,new URL('https://example.invalid/yo-member?view=compose&space=1'),'',2);
    assert.match(compose,/Կցել ֆայլ/);
    assert.match(compose,/Կցել նկար/);
    assert.match(compose,/Հրապարակել հաղորդագրությունը/);
    const ownerCreate=await memberSpacesPanel(env,2,'');
    assert.match(ownerCreate,/Ավելացնել գլխավոր նկար/);
  }finally{db.close();}
});

it('reserves community photos for owners and global moderators, not local moderators alone',async()=>{
  const {db,env}=fixture();
  try{
    db.exec('INSERT INTO yo_space_roles(space_id,uid,can_moderate) VALUES(1,3,1)');
    const local=await memberSpaceLists(env,3);
    assert.doesNotMatch(local,/Ավելացնել գլխավոր նկար/);
    const owner=await memberSpaceLists(env,2);
    assert.match(owner,/Ավելացնել գլխավոր նկար/);
    db.exec('INSERT INTO yo_global_moderators(uid,assigned_by,assigned_at) VALUES(3,1,0)');
    const global=await memberSpaceLists(env,3);
    assert.match(global,/Ավելացնել գլխավոր նկար/);
  }finally{db.close();}
});

it('category management is admin-only, while owners can assign existing categories only to their own spaces',async()=>{
  const {db,env}=fixture();
  try{
    const initial=await categories(env);
    assert.equal(initial.length,12);
    await assert.rejects(categoryAdminAction(env,2,new URLSearchParams({action:'addCategory',name:'Test'})));
    await categoryAdminAction(env,1,new URLSearchParams({action:'addCategory',name:'Test'}));
    const category=(await categories(env)).find(c=>c.name==='Test')!;
    const f=new URLSearchParams({space:'1',category:String(category.id)});
    await assert.rejects(assignCategory(env,3,false,f));
    await assignCategory(env,2,false,f);
    assert.equal(db.prepare('SELECT category_id FROM yo_spaces WHERE id=1').get()?.category_id,category.id);
    await categoryAdminAction(env,1,new URLSearchParams({action:'renameCategory',category:String(category.id),name:'Renamed'}));
    let response=await yoRead(new Request('https://example.invalid/api/yo/spaces'),env);
    let data=await response.json() as {items:{id:number;category_name:string|null}[]};
    assert.equal(data.items.find(s=>s.id===1)?.category_name,'Renamed');
    await categoryAdminAction(env,1,new URLSearchParams({action:'toggleCategory',category:String(category.id),enabled:'0'}));
    await assert.rejects(assignCategory(env,2,false,f));
    response=await yoRead(new Request('https://example.invalid/api/yo/spaces'),env);
    data=await response.json() as typeof data;
    assert.equal(data.items.find(s=>s.id===1)?.category_name,null);
    assert.equal(db.prepare('SELECT category_id FROM yo_spaces WHERE id=1').get()?.category_id,category.id);
  }finally{db.close();}
});

it('carries selected categories from admin creation and approved member requests',async()=>{
  const {db,env}=fixture();
  try{
    const admin=new YoWrite(env.DB,{uid:1,gid:1,banned:false});
    const created=await admin.createSpace({slug:'cat-test',title:'Admin category',kind:'chat',categoryId:2});
    assert.equal(db.prepare('SELECT category_id FROM yo_spaces WHERE id=?').get(created)?.category_id,2);
    await requestSpace(env,3,new URLSearchParams({title:'Requested',kind:'chat',category:'3'}));
    await reviewSpaceRequest(env,1,new URLSearchParams({request:'1',decision:'approve'}));
    assert.equal(db.prepare("SELECT category_id FROM yo_spaces WHERE slug='member-request-1'").get()?.category_id,3);
    await assert.rejects(requestSpace(env,3,new URLSearchParams({title:'Invalid',kind:'chat',category:'99999'})));
  }finally{db.close();}
});

it('counts only actual unique active subscriptions and does not expose member identities',async()=>{
  const {db,env}=fixture();
  try{
    const action=(space:number,operation:string)=>new URLSearchParams({space:String(space),operation});
    const count=async()=>{
      const response=await yoRead(new Request('https://example.invalid/api/yo/spaces'),env);
      assert.equal(response.status,200);
      const body=await response.json() as {items:{id:number;subscriber_count:number}[]};
      assert.equal(body.items.some(s=>s.id===4),false);
      return body.items.find(s=>s.id===1)?.subscriber_count;
    };
    assert.equal(await count(),0);
    await changeSubscription(env,2,action(1,'join'));
    await changeSubscription(env,2,action(1,'join'));
    await changeSubscription(env,3,action(1,'join'));
    assert.equal(await count(),2);
    await assert.rejects(changeSubscription(env,4,action(1,'join')));
    await assert.rejects(changeSubscription(env,5,action(1,'join')));
    await assert.rejects(changeSubscription(env,2,action(4,'join')));
    assert.match(await subscriptionPanel(env,2,new URL('https://example.invalid/yo-member?space=1'),''),/Չեղարկել բաժանորդագրությունը/);
    assert.match(await subscriptionsPanel(env,2,''),/Chat/);
    await changeSubscription(env,2,action(1,'leave'));
    await changeSubscription(env,2,action(1,'leave'));
    assert.equal(await count(),1);
    db.exec("UPDATE yo_member_accounts SET state='suspended' WHERE uid=3");
    assert.equal(await count(),0);
    db.exec("UPDATE yo_member_accounts SET state='active' WHERE uid=3; UPDATE yo_spaces SET visibility='private' WHERE id=1");
    const list=await subscriptionsPanel(env,3,'');
    assert.match(list,/Անհասանելի համայնք/);
    assert.doesNotMatch(list,/Chat/);
    await changeSubscription(env,3,action(1,'leave'));
    assert.equal(db.prepare('SELECT COUNT(*) n FROM yo_subscriptions').get()?.n,0);
  }finally{db.close();}
});

it('allows ordinary approved members to post only in joined chats and removes writing access immediately on leave',async()=>{
  const {db,env,post,states}=fixture();
  try{
    const url=new URL('https://example.invalid/yo-member?view=compose&space=1');
    assert.match(await composePanel(env,url,'',3),/Միանալ \/ Բաժանորդագրվել/);
    await assert.rejects(post(3,1),ModerationError);
    await assert.rejects(post(3,2,1),ModerationError);
    await changeSubscription(env,3,new URLSearchParams({space:'1',operation:'join'}));
    assert.match(await composePanel(env,url,'',3),/Հրապարակել հաղորդագրությունը/);
    await post(3,1);
    await assert.rejects(post(3,2,1),ModerationError);
    await changeSubscription(env,3,new URLSearchParams({space:'2',operation:'join'}));
    await post(3,2,1);
    await assert.rejects(post(3,2,3),ModerationError);
    await changeSubscription(env,3,new URLSearchParams({space:'1',operation:'leave'}));
    await assert.rejects(post(3,1),ModerationError);
    await post(2,1); // owner exception
    await assert.rejects(post(3,3),ModerationError);
    assert.deepEqual(states(),['published','published','published']);
  }finally{db.close();}
});

it('live admin posts publicly as YOAdmin in public chats, channels and visible topics only',async()=>{
  const {db,env,states}=fixture();
  const action=(uid:number,space:number,topic?:number)=>liveAdminAction(env,uid,new URLSearchParams({action:'publish',space:String(space),body:'Admin message',...(topic?{topic:String(topic)}:{})}));
  try{
    for(const [uid,space,topic] of [[2,1,undefined],[3,1,undefined],[1,4,undefined],[1,5,undefined],[1,2,3],[1,2,99],[1,2,undefined],[1,1,1]] as const)await assert.rejects(action(uid,space,topic),YoWriteError);
    await action(1,1);await action(1,3);await action(1,2,1);
    assert.deepEqual(states(),['published','published','published']);
    const response=await yoRead(new Request('https://example.invalid/api/yo/spaces/1/messages'),env);
    const data=await response.json() as {items:{author:string;is_admin:number}[]};
    assert.equal(data.items[0]?.author,'Ադմին (YOAdmin)');
    assert.equal(data.items[0]?.is_admin,1);
    db.exec('UPDATE bbs_user SET ban_scope=1 WHERE uid=1');
    await assert.rejects(action(1,1),YoWriteError);
  }finally{db.close();}
});

it('live admin moderation is scoped and cannot rewrite another author',async()=>{
  const {db,env,post}=fixture();
  const action=(name:string,space:number,extra:Record<string,string>={})=>liveAdminAction(env,1,new URLSearchParams({action:name,space:String(space),...extra}));
  try{
    await post(2,1);
    await action('publish',1,{body:'Admin message'});
    await assert.rejects(action('editMessage',1,{message:'1',body:'forged'}),YoWriteError);
    await assert.rejects(action('hideMessage',3,{message:'1'}),YoWriteError);
    await action('pinMessage',1,{message:'1',pinned:'1'});
    assert.equal(db.prepare('SELECT pinned FROM yo_messages WHERE id=1').get()?.pinned,1);
    await action('editMessage',1,{message:'2',body:'Updated'});
    assert.equal(db.prepare('SELECT body FROM yo_messages WHERE id=2').get()?.body,'Updated');
    await action('hideMessage',1,{message:'1'});
    assert.equal(db.prepare('SELECT status FROM yo_messages WHERE id=1').get()?.status,'hidden');
  }finally{db.close();}
});

it('live admin can set category, edit and hide a community, and manage visible topics',async()=>{
  const {db,env}=fixture();
  const action=(name:string,space:number,extra:Record<string,string>={})=>liveAdminAction(env,1,new URLSearchParams({action:name,space:String(space),...extra}));
  try{
    const root=await action('createTopic',2,{title:'New topic'});
    assert.ok(root.topic);
    await assert.rejects(action('createTopic',2,{title:'New child',topic:String(root.topic)}));
    assert.equal(db.prepare('SELECT parent_id FROM yo_topics WHERE id=?').get(root.topic)?.parent_id,null);
    await action('hideTopic',2,{topic:String(root.topic)});
    await assert.rejects(action('publish',2,{topic:String(root.topic),body:'Not visible'}),YoWriteError);
    await action('editCommunity',1,{title:'New title',description:'Description'});
    await action('category',1,{category:'2'});
    assert.equal(db.prepare('SELECT title FROM yo_spaces WHERE id=1').get()?.title,'New title');
    assert.equal(db.prepare('SELECT category_id FROM yo_spaces WHERE id=1').get()?.category_id,2);
    await action('hideCommunity',1);
    assert.equal(db.prepare('SELECT visibility FROM yo_spaces WHERE id=1').get()?.visibility,'private');
    await assert.rejects(action('publish',1,{body:'Hidden'}),YoWriteError);
  }finally{db.close();}
});

it('live member control uses real joining, visibility and authorization; channels remain reviewed',async()=>{
  const {db,env}=fixture();
  const act=(uid:number,space:number,action:string,fields:Record<string,string>={})=>memberInteraction(env,uid,new URLSearchParams({space:String(space),action,...fields}));
  try{
    assert.equal((await memberCommunityState(env,3,1,null)).canWrite,false);
    assert.equal((await memberCommunityState(env,2,1,null)).owner,true);
    await assert.rejects(act(4,1,'subscription',{operation:'join'}));
    await assert.rejects(act(3,4,'subscription',{operation:'join'}));
    await assert.rejects(act(3,2,'publish',{topic:'3',body:'Hidden topic'}));
    await act(3,1,'subscription',{operation:'join'});
    assert.equal((await memberCommunityState(env,3,1,null)).canWrite,true);
    const sent=await act(3,1,'publish',{body:'Hello'});
    assert.equal('published' in sent&&sent.published,true);
    await act(3,1,'subscription',{operation:'leave'});
    await assert.rejects(act(3,1,'publish',{body:'No longer joined'}));
    await act(2,3,'publish',{body:'Channel draft'});
    assert.equal(db.prepare("SELECT status FROM yo_messages WHERE space_id=3").get()?.status,'draft');
    await act(3,3,'subscription',{operation:'join'});
    await assert.rejects(act(3,3,'publish',{body:'Unauthorized'}));
  }finally{db.close();}
});

it('supports scoped replies, own edits/removal and moderator actions without hidden content leakage',async()=>{
  const {db,env,post}=fixture();
  const act=(uid:number,space:number,action:string,fields:Record<string,string>={})=>memberInteraction(env,uid,new URLSearchParams({space:String(space),action,...fields}));
  try{
    await act(3,1,'subscription',{operation:'join'});
    await post(2,1,undefined,'First message');
    await act(3,1,'publish',{body:'Reply message',reply:'1'});
    await act(3,2,'subscription',{operation:'join'});
    await assert.rejects(act(3,2,'publish',{topic:'1',body:'Cross-topic reply',reply:'1'}));
    await assert.rejects(act(3,1,'editOwn',{message:'1',body:'forged'}));
    await act(3,1,'editOwn',{message:'2',body:'Edited reply'});
    assert.equal(db.prepare('SELECT edited_at IS NOT NULL AS edited FROM yo_messages WHERE id=2').get()?.edited,1);
    let res=await yoRead(new Request('https://example.invalid/api/yo/spaces/1/messages?message=2'),env);
    let data=await res.json() as {items:{body:string;reply_to:number|null;reply_excerpt:string|null}[]};
    assert.equal(data.items[0]?.reply_to,1);
    assert.equal(data.items[0]?.reply_excerpt,'First message');
    await assert.rejects(act(3,1,'moderatorHide',{message:'1'}));
    await act(2,1,'hideOwn',{message:'1'});
    res=await yoRead(new Request('https://example.invalid/api/yo/spaces/1/messages?message=2'),env);
    data=await res.json() as typeof data;
    assert.equal(data.items[0]?.reply_to,null);assert.equal(data.items[0]?.reply_excerpt,null);
    await assert.rejects(act(3,1,'publish',{body:'Hidden reply',reply:'1'}));
    await act(3,1,'subscription',{operation:'leave'});
    await assert.rejects(act(3,1,'editOwn',{message:'2',body:'Cannot edit after leaving'}));
    await act(3,1,'hideOwn',{message:'2'});
    assert.equal(db.prepare('SELECT status FROM yo_messages WHERE id=2').get()?.status,'hidden');
    await act(3,1,'subscription',{operation:'join'});
    await act(3,1,'publish',{body:'Moderation target'});
    await act(2,1,'moderatorHide',{message:'3'});
    assert.equal(db.prepare('SELECT status FROM yo_messages WHERE id=3').get()?.status,'hidden');
  }finally{db.close();}
});

it('reactions are anonymous counts, one per active account and scoped to joined space',async()=>{
  const {db,env,post}=fixture();
  const act=(uid:number,space:number,action:string,fields:Record<string,string>={})=>memberInteraction(env,uid,new URLSearchParams({space:String(space),action,...fields}));
  const count=async()=>{const response=await yoRead(new Request('https://example.invalid/api/yo/spaces/1/messages'),env);const data=await response.json() as {items:{likes:number;hearts:number}[]};return data.items[0]!};
  try{
    await post(2,1);
    await assert.rejects(act(3,1,'reaction',{message:'1',reaction:'like'}));
    await act(3,1,'subscription',{operation:'join'});
    await act(3,1,'reaction',{message:'1',reaction:'like'});
    await act(3,1,'reaction',{message:'1',reaction:'like'});
    assert.equal((await count()).likes,1);
    await act(3,1,'reaction',{message:'1',reaction:'heart'});
    assert.equal((await count()).likes,0);assert.equal((await count()).hearts,1);
    await act(3,1,'reaction',{message:'1',reaction:'none'});
    assert.equal((await count()).hearts,0);
    await assert.rejects(act(3,1,'reaction',{message:'1',reaction:'bad'}));
    await act(3,1,'reaction',{message:'1',reaction:'heart'});
    db.exec("UPDATE yo_member_accounts SET state='suspended' WHERE uid=3");
    assert.equal((await count()).hearts,0);
  }finally{db.close();}
});

it('message search, exact links, pinned and link filters never reveal private messages',async()=>{
  const {db,env,post}=fixture();
  const read=async(q:string)=>{const r=await yoRead(new Request('https://example.invalid/api/yo/spaces/1/messages?'+q),env);return (await r.json() as {items:{id:number}[]}).items.map(x=>x.id)};
  try{
    await post(2,1,undefined,'Needle');
    await post(2,1,undefined,'Link https://example.invalid/123');
    await post(2,1,undefined,'Private needle');
    db.exec("UPDATE yo_messages SET pinned=1 WHERE id=1;UPDATE yo_messages SET status='hidden' WHERE id=3");
    assert.deepEqual(await read('q=needle'),[1]);
    assert.deepEqual(await read('mode=pinned'),[1]);
    assert.deepEqual(await read('mode=links'),[2]);
    assert.deepEqual(await read('message=2'),[2]);
    assert.deepEqual(await read('message=3'),[]);
    assert.deepEqual(await read('q=%25'),[]);
  }finally{db.close();}
});

it('public category directory includes enabled empty categories, counts only public communities and excludes disabled categories',async()=>{
  const {db,env}=fixture();
  try{
    db.exec("UPDATE yo_spaces SET category_id=1 WHERE id IN (1,4,5); UPDATE yo_categories SET enabled=0 WHERE id=12");
    const r=await yoRead(new Request('https://example.invalid/api/yo/spaces'),env);
    const d=await r.json() as {categories:{id:number;community_count:number}[]};
    assert.equal(d.categories.length,11);
    assert.equal(d.categories.find(c=>c.id===1)?.community_count,1);
    assert.equal(d.categories.find(c=>c.id===2)?.community_count,0);
  }finally{db.close();}
});

it('only the actual admin, community owner, scoped local moderator or global moderator may post as community',async()=>{
  const {db,env,post}=fixture();
  const act=(uid:number,space:number,mode:string,topic?:number)=>memberInteraction(env,uid,new URLSearchParams({space:String(space),action:'publish',authorMode:mode,body:'Test',...(topic?{topic:String(topic)}:{})}));
  try{
    assert.equal((await memberCommunityState(env,3,1,null)).canPostAsCommunity,false);
    await changeSubscription(env,3,new URLSearchParams({space:'1',operation:'join'}));
    await assert.rejects(act(3,1,'community'));
    await post(3,1);
    assert.equal(db.prepare('SELECT author_mode FROM yo_messages WHERE id=1').get()?.author_mode,'personal');
    await act(2,1,'community'); // owner
    db.exec("INSERT INTO yo_space_roles(space_id,uid,can_moderate,can_publish) VALUES(2,3,1,0)");
    assert.equal((await memberCommunityState(env,3,2,1)).canPostAsCommunity,true);
    await act(3,2,'community',1);
    await assert.rejects(act(3,1,'community')); // scope is not global
    await assert.rejects(act(3,2,'fake',1));
    db.exec("DELETE FROM yo_space_roles WHERE space_id=2 AND uid=3");
    await assert.rejects(act(3,2,'community',1)); // revoked
    db.exec("INSERT INTO yo_global_moderators(uid,assigned_by,assigned_at) VALUES(3,1,0)");
    await act(3,1,'community');
    await act(3,3,'community'); // channel still draft
    assert.equal(db.prepare("SELECT status FROM yo_messages WHERE space_id=3").get()?.status,'draft');
    await assert.rejects(act(4,1,'community'));
    await assert.rejects(act(5,1,'community'));
    await liveAdminAction(env,1,new URLSearchParams({action:'publish',space:'1',authorMode:'community',body:'Admin as community'}));
    const rows=db.prepare('SELECT author_uid,author_mode FROM yo_messages ORDER BY id').all();
    assert.deepEqual(rows.map(r=>[r.author_uid,r.author_mode]),[[3,'personal'],[2,'community'],[3,'community'],[3,'community'],[3,'community'],[1,'community']]);
  }finally{db.close();}
});

it('community-named messages expose the community title, never the acting account; private capabilities remain scoped',async()=>{
  const {db,env}=fixture();
  try{
    const first=await submitMessage(env,2,new URLSearchParams({space:'1',body:'Owner post',authorMode:'community'}));
    await liveAdminAction(env,1,new URLSearchParams({space:'1',action:'publish',body:'Admin post',authorMode:'community'}));
    let response=await yoRead(new Request('https://test.invalid/api/yo/spaces/1/messages'),env);
    const output=await response.json() as {items:{id:number;author:string;is_admin:number;author_mode:string}[]};
    assert.equal(output.items.length,2);
    assert.ok(output.items.every(m=>m.author==='Chat'&&m.is_admin===0&&m.author_mode==='community'));
    assert.doesNotMatch(JSON.stringify(output),/member2|YOAdmin|author_uid/);
    const ids=output.items.map(m=>m.id);
    const owner=await communityMessageRights(env,{uid:2,admin:false},1,null,ids);
    assert.equal(owner.find(r=>r.id===first.id)?.own,1);
    assert.ok(owner.every(r=>r.can_moderate===0)); // own post and protected administrator post
    const guest=await communityMessageRights(env,{uid:3,admin:false},1,null,ids);
    assert.ok(guest.every(r=>r.own===0&&r.can_moderate===0));
    const admin=await communityMessageRights(env,{uid:1,admin:true},1,null,ids);
    assert.equal(admin.find(r=>r.id!==first.id)?.own,1);
    assert.equal((await communityMessageRights(env,{uid:2,admin:false},2,1,ids)).length,0);
    assert.equal((await communityMessageRights(env,{uid:4,admin:false},1,null,ids)).length,0);
    assert.deepEqual(parseMessageIds('1,2,1'),[1,2]);
    assert.throws(()=>parseMessageIds('1,abc'));
    await memberInteraction(env,2,new URLSearchParams({space:'1',action:'editOwn',message:String(first.id),body:'Edited community post'}));
    assert.equal(db.prepare('SELECT author_mode FROM yo_messages WHERE id=?').get(first.id)?.author_mode,'community');
    db.exec("UPDATE yo_spaces SET title='Renamed chat' WHERE id=1");
    response=await yoRead(new Request('https://test.invalid/api/yo/spaces/1/messages'),env);
    assert.match(JSON.stringify(await response.json()),/Renamed chat/);
  }finally{db.close();}
});

it('creation form offers only public access and rejects an attempted closed-community request',async()=>{
  const {db,env}=fixture();
  try{
    const html=await memberSpacesPanel(env,3,'');
    assert.match(html,/name="visibility"/);
    assert.match(html,/value="private" disabled/);
    assert.throws(()=>assertPublicCreation(new URLSearchParams({visibility:'private'})));
    await assert.rejects(requestSpace(env,3,new URLSearchParams({title:'Closed test',kind:'chat',visibility:'private'})));
    assert.equal(db.prepare('SELECT COUNT(*) n FROM yo_space_requests').get()?.n,0);
    await requestSpace(env,3,new URLSearchParams({title:'Public test',kind:'chat',visibility:'public'}));
    assert.equal(db.prepare('SELECT COUNT(*) n FROM yo_space_requests').get()?.n,1);
  }finally{db.close();}
});

it('owners can hide and restore their own published communities but cannot bypass an administrator hold',async()=>{
  const {db,env,post}=fixture();
  const change=(uid:number,space:number,visibility:string)=>changeOwnVisibility(env,uid,new URLSearchParams({space:String(space),visibility}));
  try{
    await post(2,1);
    db.exec("INSERT INTO yo_space_roles(space_id,uid,can_moderate,can_publish) VALUES(1,3,1,0)");
    await assert.rejects(change(3,1,'private'));
    await memberInteraction(env,2,new URLSearchParams({space:'1',action:'setVisibility',visibility:'private'}));
    assert.equal(db.prepare('SELECT visibility FROM yo_spaces WHERE id=1').get()?.visibility,'private');
    assert.equal(db.prepare('SELECT owner_closed FROM yo_spaces WHERE id=1').get()?.owner_closed,1);
    assert.equal((await yoRead(new Request('https://test.invalid/api/yo/spaces/1/messages'),env)).status,404);
    await change(2,1,'public');
    assert.equal((await yoRead(new Request('https://test.invalid/api/yo/spaces/1/messages'),env)).status,200);
    await liveAdminAction(env,1,new URLSearchParams({action:'hideCommunity',space:'1'}));
    assert.equal(db.prepare('SELECT owner_closed FROM yo_spaces WHERE id=1').get()?.owner_closed,0);
    await assert.rejects(change(2,1,'public'));
    assert.match(await memberSpacesPanel(env,2,''),/Հասանելիությունը սահմանափակված է ադմինի կողմից/);
    assert.deepEqual(db.prepare("SELECT action FROM yo_moderation_log WHERE space_id=1 ORDER BY id").all().map(r=>r.action),['owner:visibility:private','owner:visibility:public','space:published:private']);
  }finally{db.close();}
});

it('returns real private dashboard counts only for the dedicated unbanned administrator',async()=>{
  const {db,env}=fixture();
  try{
    const initial=await adminProfileSummary(env,1);
    assert.equal(initial.pendingMembers,1);
    assert.equal(initial.activeMembers,2);
    assert.equal(initial.publicSpaces,3);
    assert.equal(initial.privateSpaces,1);
    assert.equal(initial.pendingPosts,0);
    assert.equal(initial.postingOpen,true);
    await moderateAction(env,{uid:1,admin:true},new URLSearchParams({action:'postingSwitch',open:'0'}));
    assert.equal((await adminProfileSummary(env,1)).postingOpen,false);
    await assert.rejects(adminProfileSummary(env,2));
    db.exec("UPDATE bbs_user SET ban_scope=1 WHERE uid=1");
    await assert.rejects(adminProfileSummary(env,1));
    db.exec("UPDATE bbs_user SET ban_scope=0,username='Other admin' WHERE uid=1");
    await assert.rejects(adminProfileSummary(env,1));
  }finally{db.close()}
});

it('creates a unique General topic by migration and when admins or approved members create a topic chat',async()=>{
  const {db,env}=fixture();
  try{
    const general=db.prepare("SELECT * FROM yo_topics WHERE space_id=2 AND is_general=1").get();
    assert.ok(general);assert.equal(general.title,'Ընդհանուր');assert.equal(general.status,'published');
    assert.equal(db.prepare('SELECT title FROM yo_topics WHERE id=3').get()?.title,'hidden ancestor');
    const write=new YoWrite(env.DB,{uid:1,gid:1,banned:false});
    const sid=await write.createSpace({slug:'new-topic-chat',title:'New forum',kind:'topic_chat'});
    assert.equal(db.prepare('SELECT COUNT(*) n FROM yo_topics WHERE space_id=? AND is_general=1').get(sid)?.n,1);
    await requestSpace(env,3,new URLSearchParams({title:'Member forum',kind:'topic_chat',visibility:'public'}));
    const request=db.prepare("SELECT id FROM yo_space_requests WHERE requester_uid=3").get()?.id;
    await reviewSpaceRequest(env,1,new URLSearchParams({request:String(request),decision:'approve'}));
    assert.equal(db.prepare("SELECT COUNT(*) n FROM yo_topics t JOIN yo_spaces s ON s.id=t.space_id WHERE s.title='Member forum' AND t.is_general=1").get()?.n,1);
    await assert.rejects(liveAdminAction(env,1,new URLSearchParams({action:'hideTopic',space:'2',topic:String(general.id)})),YoWriteError);
    await assert.rejects(write.createTopic(sid,'Nested',Number(general.id)),YoWriteError);
  }finally{db.close()}
});

it('lists real public latest previews, closes every posting path and reopens without removing old messages',async()=>{
  const {db,env,post}=fixture();
  try{
    await changeSubscription(env,3,new URLSearchParams({space:'2',operation:'join'}));
    await post(3,2,1,'Visible topic post');
    db.exec("INSERT INTO yo_spaces(id,slug,title,kind,status,visibility,created_at) VALUES (30,'other','Other','chat','published','public',0)");
    db.exec("INSERT INTO yo_messages(space_id,space_kind,topic_id,author_uid,body,created_at,status) VALUES(2,'topic_chat',1,3,'Hidden secret',1,'hidden'),(2,'topic_chat',1,5,'Banned secret',2,'published')");
    const read=()=>yoRead(new Request('https://test.example/api/yo/spaces/2/topics'),env);
    const result=await read();assert.equal(result.status,200);
    const payload=await result.json() as {items:{id:number;last_message:string;message_count:number;topic_closed:number}[]};
    const visible=payload.items.find(r=>r.id===1)!;assert.equal(visible.message_count,1);assert.equal(visible.last_message,'Visible topic post');assert.ok(!payload.items.some(r=>r.id===2||r.id===3));
    const action=(name:string,value:string)=>liveAdminAction(env,1,new URLSearchParams({action:name,space:'2',topic:'1',value}));
    await action('pinTopic','1');await action('closeTopic','1');
    assert.equal((await memberCommunityState(env,3,2,1)).canWrite,false);
    await assert.rejects(post(3,2,1,'Blocked'));
    await assert.rejects(liveAdminAction(env,1,new URLSearchParams({action:'publish',space:'2',topic:'1',body:'Blocked'})));
    await assert.rejects(new YoWrite(env.DB,{uid:1,gid:1,banned:false}).createMessage(2,'Blocked',1));
    const still=await yoRead(new Request('https://test.example/api/yo/spaces/2/messages?topic=1'),env);
    assert.equal(still.status,200);
    await action('closeTopic','0');await post(3,2,1,'Reopened');
    assert.equal(db.prepare('SELECT topic_pinned FROM yo_topics WHERE id=1').get()?.topic_pinned,1);
  }finally{db.close()}
});

it('accepts member topic requests only when enabled and joined, and scopes review to actual staff',async()=>{
  const {db,env}=fixture();
  try{
    db.exec('INSERT INTO yo_space_owners VALUES(2,2,0)');
    await changeSubscription(env,3,new URLSearchParams({space:'2',operation:'join'}));
    const member=(uid:number,action:string,extra:Record<string,string>={})=>memberInteraction(env,uid,new URLSearchParams({action,space:'2',...extra}));
    await assert.rejects(member(3,'requestTopic',{title:'Idea'}));
    await assert.rejects(member(3,'topicRequestSwitch',{value:'1'}));
    await assert.rejects(member(3,'createTopic',{title:'Unauthorized'}));
    await member(2,'topicRequestSwitch',{value:'1'});
    await member(3,'requestTopic',{title:'Idea'});
    const queue=(await memberCommunityState(env,2,2,null)).topicRequests;
    assert.equal(queue.length,1);
    assert.equal((await memberCommunityState(env,3,2,null)).topicRequests.length,0);
    const request=String(queue[0]!.id);
    await assert.rejects(member(3,'reviewTopicRequest',{request,decision:'approve'}));
    await member(2,'reviewTopicRequest',{request,decision:'approve'});
    assert.equal(db.prepare("SELECT COUNT(*) n FROM yo_topics WHERE title='Idea' AND depth=1").get()?.n,1);
    await assert.rejects(member(2,'reviewTopicRequest',{request,decision:'approve'}));
    await member(3,'requestTopic',{title:'Second'});
    const next=String((await memberCommunityState(env,2,2,null)).topicRequests[0]!.id);
    db.exec('INSERT INTO yo_space_roles(space_id,uid,can_moderate) VALUES(2,3,1)');
    await member(3,'reviewTopicRequest',{request:next,decision:'reject'});
    assert.equal(db.prepare('SELECT status FROM yo_topic_requests WHERE id=?').get(Number(next))?.status,'rejected');
  }finally{db.close()}
});

it('an administrator can prepare closed drafts without publishing or opening membership',async()=>{
  const {db,env}=fixture();
  try {
    assert.equal(adminCreationPublish(new URLSearchParams({visibility:'private'})),false);
    assert.equal(adminCreationPublish(new URLSearchParams({visibility:'public',publish:'1'})),true);
    assert.throws(()=>adminCreationPublish(new URLSearchParams({visibility:'private',publish:'1'})));
    assert.throws(()=>adminCreationPublish(new URLSearchParams({visibility:'invalid'})));
    assert.throws(()=>assertPublicCreation(new URLSearchParams({visibility:'private'})));
    const write=new YoWrite(env.DB,{uid:1,gid:1,banned:false});
    const id=await write.createSpace({slug:'closed-draft',title:'Closed draft',kind:'topic_chat'});
    const row=db.prepare('SELECT status,visibility FROM yo_spaces WHERE id=?').get(id);
    assert.equal(row?.status,'draft');assert.equal(row?.visibility,'private');
    let r=await yoRead(new Request('https://example.test/api/yo/spaces'),env);
    assert.equal(r.headers.get('cache-control'),'no-store');
    const directory=await r.json() as {items:{id:number}[]};
    assert.ok(!directory.items.some(s=>s.id===id));
    for(const end of ['topics','messages']) {
      r=await yoRead(new Request('https://example.test/api/yo/spaces/'+id+'/'+end),env);
      assert.equal(r.status,404);
    }
    const stats=await yoStats(new Request('https://example.test/api/yo/stats'),env);
    assert.equal(stats.status,200);assert.equal(stats.headers.get('cache-control'),'no-store');
  } finally {db.close();}
});
