// Request routing for the Worker. src/worker.js passes in the two protected files
// (bundled as text), so this module also runs under node:test.
import { memberResources } from './member-resources.js';
import { attendanceApi } from './attendance.js';
import { songsApi, googleApi } from './songs.js';
import { libraryApi } from './library.js';
import { updatesApi } from './updates.js';
import { cmsApi, cmsAccess, cmsFile, withLive, unseenChanges, unreadLetters } from './cms.js';
import { sendLetter } from './letters.js';
import { googleLogin, googleLoginOn, loginButton } from './google-login.js';
import { COOKIE, configured, passwordMatches, sessionCookie, clearCookie, authenticated, revokeSession, SessionStorageUnavailable } from './auth.js';
import { identify, readLink } from './unit-access.js';
// Member views share one protected page; the script picks the view from the path.
const MEMBER_VIEWS = ['attendance', 'songs', 'rooms', 'ppt', 'resources', 'updates'];
const memberPagePath = path => path === '/members/' || MEMBER_VIEWS.some(v => path === `/members/${v}/`);
// A phone holding a fellowship's roll-call link (and no member login) may open only these.
const LINK_PATHS = ['/members/attendance/', '/members/app.js'];
function json(data, status=200, headers={}) {
 return new Response(JSON.stringify(data), {status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers}});
}
// Everyone on the church Wi-Fi has the same address, so 30 people a minute may log in from one
// address (LOGIN_BURST). Wrong passwords stay at 8 a minute (LOGIN_LIMITER); after that the address
// waits a minute, even with the right password, so that guessing does not get faster.
const waiting=new Map();
const tooMany=()=>json({error:'rate_limited'},429,{'Retry-After':'60'});
async function login(request, env) {
 if (!configured(env) || !env.LOGIN_LIMITER || !env.LOGIN_BURST || !env.SESSIONS) return json({error:'unavailable'},503);
 const key=request.headers.get('CF-Connecting-IP')||'local';
 if ((waiting.get(key)||0)>Date.now()||!(await env.LOGIN_BURST.limit({key})).success) return tooMany();
 if (!(request.headers.get('Content-Type')||'').startsWith('application/json')) return json({error:'content_type'},415);
 const reader=request.body?.getReader();if(!reader)return json({error:'invalid_request'},400);
 const chunks=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();return json({error:'too_large'},413)}chunks.push(value)}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
 let body;try{body=JSON.parse(new TextDecoder().decode(bytes))}catch{return json({error:'invalid_request'},400)}
 // One box: the member password (cheap SHA-256) first, then the 同工 / admin password.
 const who=await passwordMatches(body?.password,env)?{role:'member',version:0}:await identify(body?.password,env);
 if (!who) {
  if ((await env.LOGIN_LIMITER.limit({key})).success) return json({error:'invalid_password'},401);
  if (waiting.size>500) waiting.clear();
  waiting.set(key,Date.now()+60000);
  return tooMany();
 }
 return json({authenticated:true,role:who.role},200,{'Set-Cookie':await sessionCookie(env,Date.now(),who)});
}
// The church's own address. fhcem-skw.org (no www) and the old Wix page addresses
// redirect here; only this host lets search engines index the public pages.
export const CANONICAL_HOST = 'www.fhcem-skw.org';
const APEX_HOST = 'fhcem-skw.org';
const WIX_PATHS = {
 '/visit_us': '/contact/', '/about1': '/meetings/', '/about_us': '/about/',
 '/untitled-cdu5': '/about/history/', '/untitled-c1142': '/about/faith/', '/untitled-c1hcf': '/about/churches/',
 '/untitled-ceh6': '/notices/', '/services': '/activities/', '/brethren': '/members/',
};
export function siteRedirect(url) {
 const old = WIX_PATHS[url.pathname.replace(/\/+$/, '').toLowerCase()];
 if (url.hostname !== APEX_HOST && !old) return null;
 const target = new URL(url);
 if (url.hostname === APEX_HOST) target.hostname = CANONICAL_HOST;
 if (old) { target.pathname = old; target.search = ''; }
 return target.href;
}
const PRIVATE_PREFIXES = ['/members', '/api/', '/login', '/attendance', '/files/'];
export const indexable = url => url.hostname === CANONICAL_HOST && !PRIVATE_PREFIXES.some(p => url.pathname.startsWith(p));
// Who is logged in, as the browser is told. The 肢體專區 pages bring this answer with them, so opening
// one needs no second request; /api/session gives it again later.
async function sessionAnswer(request, env, session) {
 if(!session)return await readLink(request,env)?{authenticated:false,link:true}:{authenticated:false};
 // `types`: the kinds of content this person edits, for the 「編輯」 links on the public pages.
 const can=cmsAccess(session),[n,letters]=await Promise.all([can.admin?unseenChanges(env,session.editor?.name):null,can.letters?unreadLetters(env):null]);
 return {authenticated:true,role:session.role,edit:can.edit,...(can.edit?{types:can.types}:{}),...(n?{changes:n.content+n.people}:{}),...(letters===null?{}:{letters})};
}
// The scripts of 肢體專區 have a version in their address, so a browser keeps them until they change.
// They hold no member data (the same text is in the public repository).
const versions=new Map();
async function versionOf(text) {
 if(!versions.has(text))versions.set(text,Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))).slice(0,6),b=>b.toString(16).padStart(2,'0')).join(''));
 return versions.get(text);
}
async function memberScriptFile(request, text) {
 const kept=new URL(request.url).searchParams.get('v')===await versionOf(text);
 return new Response(request.method==='HEAD'?null:text,{headers:{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':kept?'private, max-age=31536000, immutable':'no-store'}});
}
async function memberPage(request, env, html, session, address='', script='') {
 const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'};
 if(request.method==='HEAD')return new Response(null,{headers});
 const answer=JSON.stringify(await sessionAnswer(request,env,session)).replace(/</g,'\\u003c'),version=script&&await versionOf(script);
 let text=html.replace('</head>',()=>`<script type="application/json" id="session">${answer}</script>\n</head>`);
 if(script)text=text.replace(`"${address}"`,`"${address}?v=${version}"`);
 return new Response(text,{headers});
}
async function handle(request, env, { memberScript, memberHTML, editScript, editHTML, newsHTML, waitUntil }) {
 const url=new URL(request.url), path=url.pathname;
 if (path==='/api/login'||path==='/api/logout') {
  if(request.method!=='POST')return json({error:'method_not_allowed'},405,{'Allow':'POST'});
  if(request.headers.get('Origin')!==url.origin)return json({error:'origin_not_allowed'},403);
  if(path==='/api/logout') {
   await revokeSession(request,env);
   return json({authenticated:false},200,{'Set-Cookie':clearCookie()});
  }
  return login(request,env);
 }
 // Attendance checks its own methods and, for writes, the Origin (same rule as login).
 if(path.startsWith('/api/attendance/'))return attendanceApi(request,env);
 // 詩歌庫 (same rule: methods, Origin for writes, then the 肢體專區 login) and its Google connection.
 if(path.startsWith('/api/songs/'))return songsApi(request,env,{waitUntil});
 if(path.startsWith('/api/google/'))return googleApi(request,env);
 // 講道, 週刊 and 月訊: same rule; the editors of 內容管理 upload (src/library.js).
 if(path.startsWith('/api/library/'))return libraryApi(request,env,{waitUntil});
 // 網站更新: same rule (methods, Origin for writes, then the 肢體專區 login; only 管理員 writes).
 if(path==='/api/updates')return updatesApi(request,env);
 // 內容管理: same rule; only the allow-list and 管理員 may use it.
 if(path==='/api/cms'||path.startsWith('/api/cms/'))return cmsApi(request,env,{newsHTML,waitUntil});
 // 寫信給我們: open to everyone (src/letters.js); only 內容管理 can read what was sent.
 if(path==='/api/letters')return sendLetter(request,env,{waitUntil});
 if(path.startsWith('/api/auth/google/'))return googleLogin(request,env);
 if(request.method!=='GET'&&request.method!=='HEAD')return json({error:'method_not_allowed'},405);
 if(path==='/api/session'){
  return json(await sessionAnswer(request,env,await authenticated(request,env)));
 }
 if(path==='/api/member-resources')return memberResources(request,env);
 if(path.startsWith('/api/'))return json({error:'not_found'},404);
 if(path.startsWith('/files/'))return cmsFile(request,env);
 if(['/members/news','/members/edit'].includes(path))return new Response(null,{status:301,headers:{Location:path+'/'}});
 if(path==='/members/news/'||path==='/members/edit/'||path==='/members/edit/app.js') {
  const session=await authenticated(request,env);
  if(!session)return path.endsWith('.js')?json({error:'authentication_required'},401):new Response(null,{status:302,headers:{Location:'/login/?next='+encodeURIComponent(path+url.search),'Cache-Control':'no-store'}});
  if(path!=='/members/news/'&&!cmsAccess(session).edit)return path.endsWith('.js')?json({error:'forbidden'},403):new Response(null,{status:302,headers:{Location:'/members/','Cache-Control':'no-store'}});
  if(path.endsWith('.js'))return memberScriptFile(request,editScript);
  return path==='/members/news/'?withLive(await memberPage(request,env,newsHTML,session),env):memberPage(request,env,editHTML,session,'/members/edit/app.js',editScript);
 }
 if(path==='/members'||path.startsWith('/members/')) {
  if(path==='/members'||MEMBER_VIEWS.some(v=>path===`/members/${v}`))return new Response(null,{status:301,headers:{Location:path+'/'}});
  const session=await authenticated(request,env);
  if(!session&&!(LINK_PATHS.includes(path)&&await readLink(request,env))) {
   if(path==='/members/app.js')return json({error:'authentication_required'},401);
   const next=memberPagePath(path)?path+url.search:'/members/'; // with the song, tab …; the browser keeps #… itself
   return new Response(null,{status:302,headers:{Location:'/login/?next='+encodeURIComponent(next),'Cache-Control':'no-store'}});
  }
  if(path==='/members/app.js')return memberScriptFile(request,memberScript);
  // Only 總覽 shows meetings and news. Without that part the other views read just the urgent notices.
  if(memberPagePath(path))return withLive(await memberPage(request,env,path==='/members/'?memberHTML:memberHTML.replace(/<!--home-->[\s\S]*<!--\/home-->\n/,''),session,'/members/app.js',memberScript),env);
  return new Response('Not found',{status:404,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
 }
 // Test addresses (workers.dev etc.) stay out of search engines; www serves public/robots.txt.
 if(path==='/robots.txt'&&url.hostname!==CANONICAL_HOST)return new Response('User-agent: *\nDisallow: /\n',{headers:{'Content-Type':'text/plain'}});
 // Pages get the content from 內容管理, so a browser's old copy (If-None-Match) is not asked about.
 if(request.method==='GET'&&!/\.[a-z0-9]+$/i.test(path)){
  const headers=new Headers(request.headers);headers.delete('If-None-Match');headers.delete('If-Modified-Since');
  const page=await withLive(await env.ASSETS.fetch(new Request(request.url,{headers})),env);
  return path==='/login/'&&googleLoginOn(env)?new Response((await page.text()).replace('<!--google-login-->',loginButton),page):page;
 }
 return env.ASSETS.fetch(request);
}
export async function respond(request, env, files) {
 const moved=siteRedirect(new URL(request.url));
 if(moved)return new Response(null,{status:301,headers:{Location:moved,'Cache-Control':'public, max-age=3600'}});
 let result;
 try { result=await handle(request,env,files); }
 catch(error) {
  if (!(error instanceof SessionStorageUnavailable)) throw error;
  result=json({error:'unavailable'},503);
 }
 const response=new Response(result.body,result);
 // Static PDFs open in the browser; API PDFs (詩歌庫) set their own inline/attachment name.
 if(new URL(request.url).pathname.endsWith('.pdf')&&response.headers.get('Content-Type')?.includes('application/pdf')&&!response.headers.has('Content-Disposition'))response.headers.set('Content-Disposition','inline');
 if(!indexable(new URL(request.url)))response.headers.set('X-Robots-Tag','noindex, nofollow, noarchive');
 // A visitor's browser may show a public page again for a minute without asking. Someone who is
 // logged in always gets the newest page, so an editor sees a change at once.
 else if(request.method==='GET'&&response.status===200&&(response.headers.get('Content-Type')||'').includes('text/html')&&!(request.headers.get('Cookie')||'').includes(COOKIE+'=')) {
  response.headers.set('Cache-Control','public, max-age=60');response.headers.set('Vary','Cookie');
 }
 response.headers.set('X-Content-Type-Options','nosniff');
 response.headers.set('Referrer-Policy','no-referrer');
 const memberPage = memberPagePath(new URL(request.url).pathname) && response.status === 200;
 // The 肢體專區 page (one document for every member view) also allows Google Picker for the
 // 詩歌庫: api.js from apis.google.com, the Picker iframe on docs.google.com / drive.google.com.
 // It also plays YouTube recordings of 講道. Public pages keep script-src 'self'; the only
 // frame there is a YouTube video in an event.
 response.headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'" + (memberPage ? ' https://apis.google.com' : '') + "; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob:; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; frame-src " + (memberPage ? 'https://docs.google.com https://drive.google.com https://www.youtube-nocookie.com' : 'https://www.youtube-nocookie.com'));
 return response;
}
