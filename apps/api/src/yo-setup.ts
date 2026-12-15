import type { Env } from './types/env';
import { md5Hex } from '@freeidx/shared';
import { hashPassword } from './core/auth';
import { isEmail, isUsername } from './core/auth/validate';

const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8', 'Referrer-Policy': 'same-origin' };
const reply = (s: string, status = 200) => new Response(s, { status, headers });

async function equal(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const x = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(a)));
  const y = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(b)));
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i]! ^ y[i]!;
  return d === 0;
}

export async function yoSetup(request: Request, env: Env): Promise<Response> {
  const key = env.YO_SETUP_SECRET;
  if (!key || key.length < 32 || !env.JWT_SECRET) {
    console.warn('[YO setup] Configuration unavailable', {
      setupSecretPresent: Boolean(key),
      setupSecretMeetsMinimum: Boolean(key && key.length >= 32),
      jwtSecretPresent: Boolean(env.JWT_SECRET),
    });
    return reply('Not found', 404);
  }
  const exists = await env.DB.prepare('SELECT uid FROM bbs_user LIMIT 1').first();
  if (exists) return reply('Setup closed', 404);
  if (request.method === 'GET') return new Response(`<!doctype html><html lang="hy"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>YO Community Setup</title><body style="font:16px system-ui;max-width:420px;margin:3rem auto;padding:1rem"><h1>YO Community Setup</h1><form method="post" action="/yo-setup"><p><label>Setup բանալի<br><input name="key" type="password" required autocomplete="off"></label></p><p><label>Օգտանուն<br><input name="username" value="YOAdmin" required maxlength="16"></label></p><p><label>Էլ. հասցե<br><input type="email" name="email" required></label></p><p><label>Գաղտնաբառ<br><input type="password" name="password" required minlength="16" maxlength="128" autocomplete="new-password"></label></p><button>Ստեղծել ադմինի հաշիվը</button></form></body></html>`, { headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" } });
  if (request.method !== 'POST') return reply('Method not allowed', 405);
  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    console.warn('[YO setup] Origin verification failed', { originPresent: request.headers.has('Origin'), originOpaque: request.headers.get('Origin') === 'null' });
    return reply('Forbidden', 403);
  }
  if (!(request.headers.get('Content-Type') ?? '').startsWith('application/x-www-form-urlencoded')) return reply('Invalid request', 400);
  const reader = request.body?.getReader();
  if (!reader) return reply('Invalid request', 400);
  const decoder = new TextDecoder();
  let raw = '', size = 0;
  while (true) {
    const {done,value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 4096) { await reader.cancel(); return reply('Invalid request', 400); }
    raw += decoder.decode(value,{stream:true});
  }
  raw += decoder.decode();
  const f = new URLSearchParams(raw);
  if (!(await equal(f.get('key') ?? '', key))) {
    console.warn('[YO setup] Setup key verification failed');
    return reply('Forbidden', 403);
  }
  const username = (f.get('username') ?? '').trim();
  const email = (f.get('email') ?? '').trim().toLowerCase();
  const password = f.get('password') ?? '';
  if (isEmail(email) || isUsername(username) || password.length < 16 || password.length > 128) return reply('Invalid account details', 400);
  const stored = await hashPassword(md5Hex(password));
  const result = await env.DB.prepare("INSERT INTO bbs_user (gid,email,username,password,salt,create_date) SELECT 1,?,?,?,'',? WHERE NOT EXISTS (SELECT 1 FROM bbs_user)").bind(email,username,stored,Math.floor(Date.now()/1000)).run();
  if (result.meta.changes !== 1) return reply('Setup closed', 409);
  return reply('YO Community administrator created. Setup is closed. Remove YO_SETUP_SECRET in Cloudflare.');
}
