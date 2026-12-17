import { it } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { Env } from '../src/types/env';
import { composePanel, submitMessage, submitReport, moderateAction, ModerationError } from '../src/yo-moderation';
import { memberSpaceLists, memberSpacesPanel, requestSpace, reviewSpaceRequest } from '../src/yo-ownership';
import { assignCategory, categories, categoryAdminAction, changeSubscription, subscriptionPanel, subscriptionsPanel } from '../src/yo-directory';
import { mediaPlaceholder } from '../src/yo-media-placeholder';
import { YoWrite } from '../src/yo-write';
import { yoRead } from '../src/yo-read';

type Binding = string | number | null;
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE bbs_user(uid INTEGER PRIMARY KEY,gid INTEGER,ban_scope INTEGER DEFAULT 0,username TEXT,email TEXT); INSERT INTO bbs_user VALUES(1,1,0,'YOAdmin','yo-admin@local.invalid'),(2,6,0,'member2',''),(3,6,0,'member3',''),(4,6,0,'pending',''),(5,6,1,'banned','')");
  for (const migration of ['1000_yo_community','1001_yo_members','1002_yo_moderation','1003_yo_governance','1004_yo_community_controls','1005_yo_categories_subscriptions']) {
    db.exec(readFileSync(new URL('../migrations/'+migration+'.sql', import.meta.url),'utf8'));
  }
  for (const uid of [2,3,4,5]) {
    db.prepare("INSERT INTO yo_member_accounts(uid,handle,password_hash,recovery_hash,state,created_at,updated_at) VALUES(?,?, 'test',?,?,0,0)").run(uid,'member'+uid,String(uid).repeat(64),uid===4?'pending':'active');
  }
  db.exec("INSERT INTO yo_spaces(id,slug,title,kind,status,visibility,created_at) VALUES (1,'chat','Chat','chat','published','public',0),(2,'topics','Topics','topic_chat','published','public',0),(3,'channel','Channel','channel','published','public',0),(4,'private','Private','chat','published','private',0),(5,'archived','Archived','chat','archived','private',0); INSERT INTO yo_topics(id,space_id,depth,title,status) VALUES(1,2,1,'visible','published'),(2,2,1,'draft','draft'); INSERT INTO yo_topics(id,space_id,parent_id,parent_depth,depth,title,status) VALUES(3,2,2,1,2,'hidden ancestor','published'); INSERT INTO yo_space_owners VALUES(1,2,0),(3,2,0); UPDATE yo_member_settings SET posting_open=1");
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
  const {db,post,states}=fixture();
  try{
    await post(2,1);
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
