// 用 Google 帳戶登入, for people on the allow-list (cms_editors). Off until the Worker
// variable GOOGLE_LOGIN is "on" and the callback address is registered in Google Cloud.
import { sessionCookie } from './auth.js';
import { normalEmail } from './people.js';
import { rowPerms, CONTENT, LIBRARY } from './access.js';

const STATE = '__Host-fhcem_glogin';
export const googleLoginOn = env => env.GOOGLE_LOGIN === 'on' && !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET && !!env.ATT_DB;
export const loginButton = '<div class="login-alt"><span>或</span><a class="btn-plain" href="/api/auth/google/start">用 Google 帳戶登入</a><p class="form-note">只限已獲網站管理員加入名單的同工及編輯者。</p></div>';
// The page asked for before the login; '' = none. The same rule is in public/assets/site.js.
const memberAddress = s => typeof s === 'string' && s.length <= 500 && /^\/members\/(?:[a-z-]+\/)*(?:\?[\w.~%&=+-]*)?(?:#[\w.~%&=+/-]*)?$/.test(s) && s !== '/members/' ? s : '';
const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// A page (not a redirect) so that the next request starts from our own site and the
// SameSite=Strict session cookie is sent.
function page(message, next, status, cookies = []) {
  const headers = new Headers({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  for (const c of [`${STATE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`, ...cookies]) headers.append('Set-Cookie', c);
  return new Response(`<!doctype html><html lang="zh-Hant-HK"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Google 登入</title>${status === 200 ? `<meta http-equiv="refresh" content="0;url=${esc(next)}">` : ''}<link rel="stylesheet" href="/assets/site.css"></head><body><main class="login-wrap"><div class="login"><p>${esc(message)}</p><p><a class="link" href="${esc(next)}">${status === 200 ? '繼續' : '返回登入頁'}</a></p></div></main></body></html>`, { status, headers });
}
export async function googleLogin(request, env, { now = Date.now(), fetcher = globalThis.fetch } = {}) {
  const url = new URL(request.url), back = `${url.origin}/api/auth/google/callback`;
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const fail = (m, s = 400) => page(m, '/login/', s);
  if (!googleLoginOn(env)) return fail('Google 登入暫時未開放。', 503);
  if (url.pathname === '/api/auth/google/start') {
    const state = hex(crypto.getRandomValues(new Uint8Array(24))), nonce = hex(crypto.getRandomValues(new Uint8Array(24)));
    const q = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: back, response_type: 'code', scope: 'openid email', state, nonce, prompt: 'select_account' });
    return new Response(null, { status: 302, headers: { Location: 'https://accounts.google.com/o/oauth2/v2/auth?' + q, 'Cache-Control': 'no-store', 'Set-Cookie': `${STATE}=${state}.${nonce}.${encodeURIComponent(memberAddress(url.searchParams.get('next')))}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600` } });
  }
  if (url.pathname !== '/api/auth/google/callback') return fail('找不到這一頁。', 404);
  if (env.LOGIN_LIMITER && !(await env.LOGIN_LIMITER.limit({ key: 'g:' + (request.headers.get('CF-Connecting-IP') || 'local') })).success) return fail('嘗試次數太多，請一分鐘後再試。', 429);
  const [state, nonce, ...asked] = ((request.headers.get('Cookie') || '').split(';').map(x => x.trim()).find(x => x.startsWith(STATE + '='))?.slice(STATE.length + 1) || '').split('.');
  if (!state || !nonce || url.searchParams.get('state') !== state) return fail('這次登入已過期，請再試一次。');
  const code = url.searchParams.get('code');
  if (!code) return fail('你沒有允許 Google 登入。');
  let claims;
  try {
    const r = await fetcher('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: back, grant_type: 'authorization_code' }) });
    if (!r.ok) throw new Error('token');
    // The token comes straight from Google over TLS, so its claims need no signature check.
    const part = (await r.json()).id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), c => c.charCodeAt(0))));
  } catch { return fail('Google 暫時未能完成登入，請稍後再試。', 502); }
  if (claims.aud !== env.GOOGLE_CLIENT_ID || !['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) || !(claims.exp * 1000 > now) || claims.nonce !== nonce || claims.email_verified !== true || !claims.sub) return fail('Google 登入資料不正確，請再試一次。');
  const person = await env.ATT_DB.prepare('SELECT * FROM cms_editors WHERE email_key = ?').bind(normalEmail(claims.email) || '').first();
  // The first login ties the entry to that Google account, so a reused address cannot get in.
  if (!person || (person.google_sub && person.google_sub !== claims.sub)) return fail(`「${claims.email}」不在准許名單上。請向網站管理員查詢。`, 403);
  await env.ATT_DB.prepare('UPDATE cms_editors SET google_sub = ?, last_login = ? WHERE id = ?').bind(claims.sub, new Date(now).toISOString(), person.id).run();
  // To the page asked for, or straight to where this person works.
  let wanted = ''; try { wanted = memberAddress(decodeURIComponent(asked.join('.'))); } catch {}
  const perms = rowPerms(person), some = keys => perms.includes('admin') || keys.some(k => perms.includes(k));
  return page('登入成功，正在開啟…', wanted || (some([...CONTENT, 'people']) ? '/members/edit/' : some(LIBRARY) ? '/members/resources/' : '/members/'), 200, [await sessionCookie(env, now, { role: 'google', version: person.id })]);
}
