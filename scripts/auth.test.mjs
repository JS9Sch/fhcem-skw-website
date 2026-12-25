import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import {sessionCookie,authenticated,revokeSession,passwordMatches,configured,COOKIE} from '../src/auth.js';
function environment() {
 const records=new Map();
 return {PREVIEW_PASSWORD_HASH:createHash('sha256').update('test-only-not-a-deployed-password').digest('hex'),PREVIEW_SESSION_SECRET:randomBytes(32).toString('hex'),SESSIONS:{idFromName:id=>id,get:id=>({create:async expires=>records.set(id,expires),active:async expires=>records.get(id)===expires,revoke:async()=>records.delete(id)})}};
}
const env=environment();
const request=token=>new Request('https://preview.example/members/',{headers:{Cookie:token.split(';')[0]}});
test('correct password succeeds; wrong and malformed inputs fail',async()=>{assert(await passwordMatches('test-only-not-a-deployed-password',env));assert(!await passwordMatches('wrong',env));assert(!await passwordMatches(null,env));assert(!await passwordMatches('x'.repeat(129),env));assert(!configured({}))});
test('session is HttpOnly/Secure/Strict, authenticates only with valid signature',async()=>{const cookie=await sessionCookie(env);assert(cookie.startsWith(COOKIE+'='));for(const flag of ['HttpOnly','Secure','SameSite=Strict'])assert(cookie.includes(flag));assert(await authenticated(request(cookie),env));const modified=cookie.replace(/=member\.0\.\d/, '=member.0.9');assert.notEqual(modified,cookie);assert(!await authenticated(request(modified),env));assert(!await authenticated(request(cookie.replace('=member.','=admin.')),env));assert(!await authenticated(request(cookie),{...env,PREVIEW_SESSION_SECRET:'different-secret'.repeat(4)}));assert(!await authenticated(new Request('https://preview.example'),env))});
test('expiry and password rotation invalidate sessions',async()=>{const now=Date.now(),cookie=await sessionCookie(env,now);assert.match(cookie,/Max-Age=28800/);assert(!await authenticated(request(cookie),env,now+8*3600*1000));assert(!await authenticated(request(cookie),{...env,PREVIEW_PASSWORD_HASH:'b'.repeat(64)},now));assert(!await authenticated(request(cookie),{},now))});
test('logout revokes copied cookie across origins but keeps independent login valid',async()=>{
 const e=environment(),first=await sessionCookie(e),second=await sessionCookie(e);
 await revokeSession(request(first),e);
 assert(!await authenticated(request(first),e));
 assert(!await authenticated(new Request('https://other-preview.example/api/session',{headers:{Cookie:first.split(';')[0]}}),e));
 assert(await authenticated(request(second),e));
 await revokeSession(request(first),e);
 assert(await authenticated(request(second),e));
});
test('valid signature without active server record is denied, including old stateless cookies',async()=>{
 const e=environment(),cookie=await sessionCookie(e),empty=environment();
 assert(!await authenticated(request(cookie),{...e,SESSIONS:empty.SESSIONS}));
});
test('storage outage fails closed for issuance, validation and logout',async()=>{
 const e=environment(),cookie=await sessionCookie(e);
 const unavailable={...e,SESSIONS:{idFromName:id=>id,get:()=>{throw new Error('unavailable')}}};
 await assert.rejects(sessionCookie(unavailable),/Session storage unavailable/);
 await assert.rejects(authenticated(request(cookie),unavailable),/Session storage unavailable/);
 await assert.rejects(revokeSession(request(cookie),unavailable),/Session storage unavailable/);
 await assert.rejects(revokeSession(request(cookie),{}),/Session storage unavailable/);
 await assert.rejects(sessionCookie({...e,SESSIONS:undefined}),/Session storage unavailable/);
});
test('login limits: many people on one address may log in; wrong passwords stop at 8 a minute, and then the right one waits too',async()=>{
 const {respond}=await import('../src/router.js'),counter=max=>{const n=new Map();return {limit:async({key})=>{n.set(key,(n.get(key)||0)+1);return {success:n.get(key)<=max}}}};
 const env={...environment(),LOGIN_LIMITER:counter(8),LOGIN_BURST:counter(30)};
 const login=async(ip,password)=>(await respond(new Request('https://preview.example/api/login',{method:'POST',headers:{Origin:'https://preview.example','Content-Type':'application/json','CF-Connecting-IP':ip},body:JSON.stringify({password})}),env,{})).status,right='test-only-not-a-deployed-password';
 for(let i=0;i<30;i++)assert.equal(await login('192.0.2.1',right),200);assert.equal(await login('192.0.2.1',right),429);
 for(let i=0;i<8;i++)assert.equal(await login('192.0.2.2','wrong'+i),401);assert.equal(await login('192.0.2.2','wrong'),429);assert.equal(await login('192.0.2.2',right),429);
 assert.equal(await login('192.0.2.3',right),200);
 assert.equal((await respond(new Request('https://preview.example/api/login',{method:'POST',headers:{Origin:'https://preview.example'}}),{...env,LOGIN_BURST:undefined},{})).status,503);
});
test('/assets/* is sent without the Worker, with the safety headers from public/_headers',()=>{
 const config=readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'),headers=readFileSync(new URL('../public/_headers',import.meta.url),'utf8');
 assert(config.includes('"run_worker_first": ["/*", "!/assets/*"]'));assert.match(headers,/^\/assets\/\*$/m);
 for(const h of ['X-Content-Type-Options: nosniff','Referrer-Policy: no-referrer',"frame-ancestors 'none'"])assert(headers.includes(h));
 // Only files anyone may see: nothing under /assets/ may need a login.
 assert(!/\/members|\/api|\/files/.test(headers));
});
