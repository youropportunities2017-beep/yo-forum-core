import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { readAdminToken } from './core/auth/admin';
import { adminGuard } from './middleware/admin';
import { csrf } from './middleware/csrf';
import type { ReadEnv } from './modules/shared';
import { YoWrite, YoWriteError } from './yo-write';
import { YoContent } from './yo-content';

// Unmounted until integration tests and admin provisioning pass.
// Parent app must initialize db, cache, runlevel and translator.
export function yoAdminRoutes(): Hono<ReadEnv> {
  const app = new Hono<ReadEnv>();
  app.use('*', async (c,next) => {
    c.header('Cache-Control','no-store');
    await next();
  });
  app.use('*', csrf);
  app.use('*', adminGuard());
  // Administrative inventory, including private drafts. Never expose via public routes.
  app.get('/api/admin/yo/spaces', async c => {
    const token = await readAdminToken(getCookie(c,'admin_at'),c.env.ADMIN_JWT_SECRET ?? c.env.JWT_SECRET ?? '');
    if (!token) return c.json({error:'Forbidden'},403);
    const u = await c.env.DB.prepare('SELECT gid,token_version,ban_scope FROM bbs_user WHERE uid=?').bind(token.uid).first<{gid:number;token_version:number;ban_scope:number}>();
    if (!u || u.gid!==1 || u.token_version!==token.tv || u.ban_scope!==0) return c.json({error:'Forbidden'},403);
    const after = Number(c.req.query('after') ?? '0');
    if (!Number.isSafeInteger(after) || after < 0) return c.json({error:'Invalid cursor'},400);
    const result = await c.env.DB.prepare('SELECT id,slug,title,description,kind,status,visibility,sort_order,created_at FROM yo_spaces WHERE id>? ORDER BY id ASC LIMIT 51').bind(after).all<{id:number}>();
    const items = result.results.slice(0,50);
    return c.json({items,nextAfter:result.results.length>50 ? (items.at(-1)?.id ?? null) : null});
  });
  app.post('/api/admin/yo/action', async c => {
    if (c.req.header('Origin') !== new URL(c.req.url).origin) return c.json({error:'Forbidden'},403);
    if (!(c.req.header('Content-Type') ?? '').startsWith('application/json')) return c.json({error:'Invalid request'},400);
    const token = await readAdminToken(getCookie(c,'admin_at'),c.env.ADMIN_JWT_SECRET ?? c.env.JWT_SECRET ?? '');
    if (!token) return c.json({error:'Forbidden'},403);
    const u = await c.env.DB.prepare('SELECT uid,gid,token_version,ban_scope FROM bbs_user WHERE uid=?').bind(token.uid).first<{uid:number;gid:number;token_version:number;ban_scope:number}>();
    // Conservative alpha: any recorded ban scope blocks administration.
    if (!u || u.gid!==1 || u.token_version!==token.tv || u.ban_scope!==0) return c.json({error:'Forbidden'},403);
    const reader = c.req.raw.body?.getReader();
    if (!reader) return c.json({error:'Invalid request'},400);
    let total=0; const chunks: Uint8Array[]=[];
    while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>65536){await reader.cancel();return c.json({error:'Request too large'},413);}chunks.push(value);}
    const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    let b:Record<string,unknown>;
    try { const v:unknown=JSON.parse(new TextDecoder().decode(bytes));if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v as Record<string,unknown>; } catch {return c.json({error:'Invalid JSON'},400);}
    const actor={uid:u.uid,gid:u.gid,banned:false};
    const write=new YoWrite(c.env.DB,actor),content=new YoContent(c.env.DB,actor);
    function str(v:unknown):string{if(typeof v!=='string')throw new YoWriteError(400,'Invalid text');return v;}
    function id(v:unknown):number{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<=0)throw new YoWriteError(400,'Invalid ID');return v;}
    function one<T extends string>(v:unknown,values:readonly T[]):T{if(typeof v!=='string'||!values.includes(v as T))throw new YoWriteError(400,'Invalid option');return v as T;}
    try {
      switch(b.action){
        case 'createSpace': return c.json({id:await write.createSpace({slug:str(b.slug),title:str(b.title),description:b.description===undefined?'':str(b.description),kind:one(b.kind,['chat','topic_chat','channel'] as const)})},201);
        case 'createTopic': return c.json({id:await write.createTopic(id(b.spaceId),str(b.title),b.parentId==null?null:id(b.parentId))},201);
        case 'createMessage': return c.json({id:await write.createMessage(id(b.spaceId),str(b.body),b.topicId==null?null:id(b.topicId))},201);
        case 'setSpaceState': await content.setSpaceState(id(b.spaceId),one(b.status,['draft','published','archived'] as const),one(b.visibility,['public','private'] as const));break;
        case 'setTopicState': await content.setTopicState(id(b.spaceId),id(b.topicId),one(b.status,['draft','published','archived'] as const));break;
        case 'editMessage': {
          const input:{body?:string;status?:'draft'|'published'|'hidden'|'archived';pinned?:boolean}={};
          if(b.body!==undefined)input.body=str(b.body);
          if(b.status!==undefined)input.status=one(b.status,['draft','published','hidden','archived'] as const);
          if(b.pinned!==undefined){if(typeof b.pinned!=='boolean')throw new YoWriteError(400,'Invalid pin');input.pinned=b.pinned;}
          await content.editMessage(id(b.spaceId),id(b.messageId),input);break;
        }
        default:return c.json({error:'Unknown action'},400);
      }
      return c.json({ok:true});
    } catch(e) {
      if(e instanceof YoWriteError)return new Response(JSON.stringify({error:e.message}),{status:e.status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
      return c.json({error:'Operation failed'},503);
    }
  });
  return app;
}
