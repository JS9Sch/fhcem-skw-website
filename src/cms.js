// 內容管理. Editors are people on the allow-list (cms_editors, Google login) or the 管理員.
// Publishing is immediate; every version stays in cms_versions and can be restored.
// Text is in D1 (ATT_DB), pictures and PDFs in the church Google Drive (網站／圖片及文件).
import { authenticated } from './auth.js';
import { applyLive, typesFor, phase, onHome, isUrgent, hkNow, homeCards } from '../site/lib/live.mjs';
import { TYPES, clean, checkUrgent, Invalid, nameOf, fileIds, sniff, FILE_ID } from './cms-core.js';
import { openDrive, driveMode, refreshToken } from './drive.js';

export const MAX_FILE = 20 * 1024 * 1024;
const FILE_RETENTION = 365 * 86400e3;
// The one place that decides who may edit. The shared 同工 password alone does not allow it.
export function cmsAccess(session) {
  const admin = session?.role === 'admin';
  return { edit: admin || session?.editor?.role === 'editor', admin };
}
const whoIs = s => s.role === 'admin' ? '網站管理員' : s.editor.name;
const stop = (status, error, extra = {}) => { throw Object.assign(new Error(error), { status, body: { error, ...extra } }); };
const reply = (request, data, status = 200, headers = {}) => new Response(request.method === 'HEAD' ? null : JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
const row = r => ({ ...r, data: JSON.parse(r.data), created_day: hkNow(Date.parse(r.created_at)).slice(0, 10) });

export async function cmsSettings(db) {
  const { results } = await db.prepare('SELECT key, value FROM cms_settings').all();
  const s = Object.fromEntries(results.map(r => [r.key, JSON.parse(r.value)]));
  return { home_max: 3, home_order: [], admin_seen: 0, ...s };
}
const setting = (db, key, value) => db.prepare('INSERT INTO cms_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, JSON.stringify(value));

// Changes by editors since the 管理員 last opened 修改紀錄 (the red mark in 肢體專區).
export async function unseenChanges(env) {
  try { return (await env.ATT_DB.prepare("SELECT COUNT(*) AS n FROM cms_versions WHERE id > ? AND by <> '網站管理員'").bind((await cmsSettings(env.ATT_DB)).admin_seen).first()).n; } catch { return 0; }
}

// ---- public pages ----
async function liveRows(db, types) {
  const { results } = await db.prepare(`SELECT * FROM cms_items WHERE state = 'active' AND type IN (${types.map(() => '?').join(',')})`).bind(...types).all();
  return results.map(row);
}
// Rows one page can show. Ended items, older events and (where only the banner needs them)
// ordinary notices are left out in SQL, so pages stay fast as the content grows.
async function pageRows(db, types, hk) {
  const day = hk.slice(0, 10), get = k => `COALESCE(json_extract(data, '$.${k}'), '')`;
  const { results } = await db.prepare(`SELECT * FROM cms_items WHERE state = 'active' AND (
    (type IN (${types.map(() => '?').join(',') || "''"}) AND NOT (type IN ('notice', 'spare') AND ${get('ends')} <> '' AND ${get('ends')} < ?) AND NOT (type = 'outside' AND MAX(${get('end_date')}, ${get('start_date')}) < ?)
      AND (type <> 'event' OR id IN (SELECT id FROM cms_items WHERE state = 'active' AND type = 'event' ORDER BY ${get('start_date')} DESC LIMIT 80)))
    OR (type = 'notice' AND ${get('urgent_until')} > ?))`).bind(...types, day, day, hk).all();
  return results.map(row);
}
export async function liveHtml(html, env, { now = Date.now(), change } = {}) {
  const [settings, stored] = await Promise.all([cmsSettings(env.ATT_DB), pageRows(env.ATT_DB, typesFor(html), hkNow(now))]);
  const rows = change ? [...stored.filter(r => r.id !== change.id), change] : stored;
  return applyLive(html, { rows, settings, now });
}
// ---- live copy: what the public pages need, kept outside D1 after every change and nightly ----
const copyStore = env => env.SESSIONS.get(env.SESSIONS.idFromName('cms-live-copy'));
export async function keepCopy(env, now = Date.now()) {
  const [settings, rows] = await Promise.all([cmsSettings(env.ATT_DB), pageRows(env.ATT_DB, Object.keys(TYPES), hkNow(now))]);
  await copyStore(env).keepCopy(JSON.stringify({ at: new Date(now).toISOString(), settings, rows }));
}
const readCopy = async env => { const text = await copyStore(env).readCopy(); return text ? JSON.parse(text) : null; };
// Puts the published content into one HTML page. If D1 cannot be read the live copy is used;
// with neither (or before the CMS tables exist) the page keeps the text it was built with.
export async function withLive(response, env, now) {
  if (!env.ATT_DB || !(response.headers.get('Content-Type') || '').includes('text/html') || !response.body) return response;
  const html = await response.text(), headers = new Headers(response.headers);
  for (const h of ['ETag', 'Last-Modified', 'Content-Length', 'Content-Encoding']) headers.delete(h);
  if (!headers.has('Cache-Control') || !headers.get('Cache-Control').includes('no-store')) headers.set('Cache-Control', 'no-cache');
  let out = html;
  try { out = await liveHtml(html, env, { now }); }
  catch (e) {
    console.error('cms: D1 unavailable, using the live copy', e?.message);
    try { const copy = await readCopy(env); if (copy) out = applyLive(html, { ...copy, now: now ?? Date.now() }); } catch (x) { console.error('cms: no live copy', x?.message); }
  }
  return new Response(out, { status: response.status, headers });
}

// ---- files ----
async function withFiles(db, type, d, { keepMissing = false } = {}) {
  const ids = fileIds(type, d); if (!ids.length) return d;
  const { results } = await db.prepare(`SELECT id, name, mime, size, w, h FROM cms_files WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
  const found = new Map(results.map(f => [f.id, f])), out = { ...d };
  for (const f of TYPES[type].fields.filter(f => f.type === 'images' || f.type === 'files')) {
    out[f.key] = d[f.key].map(x => found.get(x.id || x)).filter(x => {
      const ok = x && (x.mime === 'application/pdf') === (f.type === 'files');
      if (!ok && !keepMissing) throw new Invalid(f.key, `「${f.label}」有檔案找不到，請重新上載。`);
      return ok;
    }).map(({ id, name, size, w, h }) => f.type === 'images' ? { id, name, size, w, h } : { id, name, size });
  }
  return out;
}
async function readLimited(request, max) {
  if (Number(request.headers.get('Content-Length') || 0) > max) stop(413, 'too_large');
  const reader = request.body?.getReader(); if (!reader) stop(400, 'invalid_request');
  const chunks = []; let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > max) { await reader.cancel(); stop(413, 'too_large'); } chunks.push(value); }
  const out = new Uint8Array(size); let at = 0; for (const c of chunks) { out.set(c, at); at += c.byteLength; } return out;
}
// Cloudflare's cache in front of Drive. The Worker answers every address before this cache and
// has no page at /cms-cache/, so a file is only reached through cmsFile, which checks permission.
const cacheKey = id => 'https://www.fhcem-skw.org/cms-cache/' + id;
async function cached(id) { try { const r = await globalThis.caches?.default.match(cacheKey(id)); return r ? await r.arrayBuffer() : null; } catch { return null; } }
async function keepCached(id, bytes) { try { await globalThis.caches?.default.put(cacheKey(id), new Response(bytes, { headers: { 'Cache-Control': 'public, max-age=31536000' } })); } catch {} }
const driveReady = async env => driveMode(env) === 'fake' || !!(driveMode(env) && await refreshToken(env));
const siteFolder = async (d, name) => d.folder(await d.folder(d.rootId, '網站'), name);
async function upload(ctx) {
  const { request, env, now, who } = ctx;
  if (!await driveReady(env)) stop(503, 'files_unavailable');
  const bytes = await readLimited(request, MAX_FILE), type = sniff(bytes);
  if (!type) stop(415, 'file_type');
  let name = ''; try { name = decodeURIComponent(request.headers.get('X-File-Name') || ''); } catch {}
  name = (name.normalize('NFC').replace(/[\u0000-\u001f\u007f\\/:*?"<>|#%]/g, ' ').replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/\s+/g, ' ').trim().slice(0, 60) || (type.ext === 'pdf' ? '附件' : '圖片')) + '.' + type.ext;
  const side = h => { const n = Number(request.headers.get(h)); return Number.isInteger(n) && n > 0 && n < 20000 ? n : null; };
  const f = { id: crypto.randomUUID(), name, size: bytes.byteLength, w: side('X-Image-Width'), h: side('X-Image-Height') };
  const d = openDrive(env); let driveId;
  try { driveId = (await d.upload(await siteFolder(d, '圖片及文件'), `${f.id.slice(0, 8)} ${f.name}`, type.mime, bytes)).id; }
  catch (e) { console.error('cms: upload to Drive failed', e?.message); stop(503, 'drive_failed'); }
  try { await env.ATT_DB.prepare('INSERT INTO cms_files (id, name, mime, size, w, h, created_at, created_by, drive_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(f.id, f.name, type.mime, f.size, f.w, f.h, new Date(now).toISOString(), who, driveId).run(); }
  catch (e) { await d.trash(driveId).catch(() => {}); throw e; }
  await keepCached(f.id, bytes);
  return { file: f };
}
// GET /files/<id>/<name>. Open to everyone only while a published 公開 item uses the file;
// otherwise it needs the 肢體專區 login.
export async function cmsFile(request, env) {
  const id = new URL(request.url).pathname.split('/')[2] || '', none = () => new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  if (!FILE_ID.test(id) || !env.ATT_DB) return none();
  let f, open;
  try {
  f = await env.ATT_DB.prepare('SELECT * FROM cms_files WHERE id = ?').bind(id).first(); if (!f) return none();
  open = await env.ATT_DB.prepare("SELECT 1 AS y FROM cms_items WHERE state = 'active' AND json_extract(data, '$.visibility') = 'public' AND instr(data, ?) > 0 LIMIT 1").bind(id).first();
  } catch {
    // D1 is down: only files of 公開 items in the live copy, if Cloudflare still has them cached.
    const copy = await readCopy(env).catch(() => null);
    f = copy?.rows.filter(r => r.data.visibility === 'public').flatMap(r => [...(r.data.images || []), ...(r.data.files || [])]).find(x => x.id === id); if (!f) return none();
    f = { ...f, mime: { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' }[f.name.split('.').pop()] }; open = true;
  }
  if (!open && !await authenticated(request, env)) return none();
  // A file never changes under its id, so a browser that has it only needs the permission check.
  const cache = { ETag: `"${id}"`, 'Cache-Control': open ? 'public, max-age=300' : 'private, no-cache' };
  if (request.headers.get('If-None-Match')?.includes(id)) return new Response(null, { status: 304, headers: cache });
  let body = await cached(id);
  if (!body) {
    if (!f.drive_id) return none(); // D1 is down: Drive cannot be opened either
    try { body = await (await openDrive(env).read(f.drive_id)).arrayBuffer(); }
    catch (e) {
      if (e?.code === 'drive_file_missing') return none();
      console.error('cms: Drive unavailable', e?.message);
      return new Response('Unavailable', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '60' } });
    }
    await keepCached(id, body);
  }
  return new Response(request.method === 'HEAD' ? null : body, { headers: { 'Content-Type': f.mime, 'Content-Length': String(body.byteLength), 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`, ...cache } });
}

// ---- items ----
const getItem = async (db, id) => { const r = Number.isSafeInteger(id) && id > 0 ? await db.prepare('SELECT * FROM cms_items WHERE id = ?').bind(id).first() : null; return r ? row(r) : stop(404, 'not_found'); };
const VERSION_SQL = 'INSERT OR IGNORE INTO cms_versions (item_id, version, type, data, state, action, at, by) SELECT id, version, type, data, state, ?, updated_at, updated_by FROM cms_items WHERE id = ? AND version = ? AND updated_at = ? AND updated_by = ?';
// Writes only if nobody saved since the version the editor opened.
async function save(ctx, item, base, { data = item.data, state = item.state, pos = item.pos, action }) {
  const at = new Date(ctx.now).toISOString(), v = base + 1, db = ctx.env.ATT_DB;
  const [r] = await db.batch([
    db.prepare('UPDATE cms_items SET data = ?, state = ?, pos = ?, version = ?, updated_at = ?, updated_by = ? WHERE id = ? AND version = ?').bind(JSON.stringify(data), state, pos, v, at, ctx.who, item.id, base),
    db.prepare(VERSION_SQL).bind(action, item.id, v, at, ctx.who),
    setting(db, 'edited_' + item.type, true),
  ]);
  if (!r.meta.changes) {
    // The same save sent again after its reply was lost is not a conflict.
    const now = await getItem(db, item.id), same = now.version === v && now.updated_by === ctx.who && now.state === state && JSON.stringify(now.data) === JSON.stringify(data);
    if (!same) stop(409, 'conflict', { item: out(now, ctx.now) });
  }
  return { item: out(await getItem(db, item.id), ctx.now) };
}
function out(r, now) {
  const hk = hkNow(now), d = r.data, badges = [];
  if (r.state === 'active' && !['meeting', 'staff', 'weather'].includes(r.type)) {
    badges.push({ soon: '未開始', live: r.type === 'resource' ? '' : '顯示中', past: r.type === 'event' ? '過往活動' : '已結束' }[phase(r.type, d, hk)]);
    if (d.visibility === 'members') badges.push('只限會友');
    if (onHome(r.type, d, hk)) badges.push('首頁');
    if (r.type === 'notice' && d.urgent) badges.push(isUrgent(d, hk) ? '緊急橫額顯示中' : '橫額沒有顯示');
  }
  return { id: r.id, type: r.type, name: nameOf(r.type, d), data: d, pos: r.pos, state: r.state, version: r.version, badges: badges.filter(Boolean), updated_at: r.updated_at, updated_by: r.updated_by };
}
const base = v => Number.isSafeInteger(v) && v > 0 ? v : stop(400, 'invalid_request');

async function create(ctx, b) {
  if (!Object.hasOwn(TYPES, b.type) || TYPES[b.type].single) stop(400, 'invalid_type');
  const db = ctx.env.ATT_DB, data = await withFiles(db, b.type, checkUrgent(clean(b.type, b.data || {}), hkNow(ctx.now))), at = new Date(ctx.now).toISOString();
  // The browser's one-time key makes a repeated tap or a resend return the first item.
  const key = typeof b.key === 'string' && FILE_ID.test(b.key) ? b.key : stop(400, 'invalid_request');
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO cms_items (type, data, pos, create_key, created_at, updated_at, updated_by) VALUES (?, ?, (SELECT COALESCE(MAX(pos), 0) + 10 FROM cms_items WHERE type = ?), ?, ?, ?, ?)').bind(b.type, JSON.stringify(data), b.type, key, at, at, ctx.who),
    db.prepare("INSERT OR IGNORE INTO cms_versions (item_id, version, type, data, state, action, at, by) SELECT id, version, type, data, state, 'create', updated_at, updated_by FROM cms_items WHERE create_key = ? AND version = 1").bind(key),
    setting(db, 'edited_' + b.type, true),
  ]);
  const made = row(await db.prepare('SELECT * FROM cms_items WHERE create_key = ?').bind(key).first());
  // Sent again with corrections after a lost reply: keep the corrections.
  if (JSON.stringify(made.data) !== JSON.stringify(data)) return made.version === 1 && made.state === 'active' ? save(ctx, made, 1, { data, action: 'edit' }) : stop(409, 'conflict', { item: out(made, ctx.now) });
  return { item: out(made, ctx.now) };
}
async function update(ctx, b) {
  const item = await getItem(ctx.env.ATT_DB, b.id);
  if (item.state !== 'active') stop(409, 'conflict', { item: out(item, ctx.now) });
  return save(ctx, item, base(b.version), { data: await withFiles(ctx.env.ATT_DB, item.type, checkUrgent(clean(item.type, b.data || {}), hkNow(ctx.now), item.data)), action: 'edit' });
}
async function remove(ctx, b) {
  const item = await getItem(ctx.env.ATT_DB, b.id);
  if (TYPES[item.type].single) stop(400, 'invalid_type');
  return save(ctx, item, base(b.version), { state: 'removed', action: 'remove' });
}
async function restore(ctx, b) {
  const db = ctx.env.ATT_DB, item = await getItem(db, b.id);
  const old = await db.prepare('SELECT * FROM cms_versions WHERE item_id = ? AND version = ?').bind(item.id, base(b.to)).first(); if (!old) stop(404, 'not_found');
  return save(ctx, item, base(b.version), { data: await withFiles(db, item.type, JSON.parse(old.data), { keepMissing: true }), state: 'active', action: 'restore' });
}
async function order(ctx, b) {
  if (!TYPES[b.type]?.ordered || !Array.isArray(b.ids)) stop(400, 'invalid_type');
  const rows = await liveRows(ctx.env.ATT_DB, [b.type]);
  if (b.ids.length !== rows.length || new Set(b.ids).size !== rows.length || rows.some(r => !b.ids.includes(r.id))) stop(409, 'conflict');
  for (const r of rows) { const pos = (b.ids.indexOf(r.id) + 1) * 10; if (pos !== r.pos) await save(ctx, r, r.version, { pos, action: 'order' }); }
  return { items: (await liveRows(ctx.env.ATT_DB, [b.type])).sort((x, y) => x.pos - y.pos).map(r => out(r, ctx.now)) };
}
async function overview(ctx) {
  const db = ctx.env.ATT_DB, settings = await cmsSettings(db);
  const { results } = await db.prepare('SELECT * FROM cms_items ORDER BY type, pos, id').all(), rows = results.map(row), active = rows.filter(r => r.state === 'active');
  const unseen = ctx.can.admin ? await unseenChanges(ctx.env) : 0;
  return { can: ctx.can, who: ctx.who, types: TYPES, files: await driveReady(ctx.env), now: hkNow(ctx.now), home_max: settings.home_max, ...(ctx.can.admin ? { backup: { ok: settings.backup_ok || null, error: settings.backup_error || null, late: !settings.backup_ok || ctx.now - Date.parse(settings.backup_ok) > 2 * 86400e3 } } : {}),
    home: homeCards(active, settings.home_order, hkNow(ctx.now)).map(r => r.id), unseen, items: rows.map(r => out(r, ctx.now)) };
}
async function history(ctx, q) {
  const id = Number(q.get('id')), before = Number(q.get('before')) || Number.MAX_SAFE_INTEGER;
  const { results } = await (id ? ctx.env.ATT_DB.prepare('SELECT v.*, i.version AS current, p.data AS before, p.state AS before_state FROM cms_versions v JOIN cms_items i ON i.id = v.item_id LEFT JOIN cms_versions p ON p.item_id = v.item_id AND p.version = v.version - 1 WHERE v.item_id = ? AND v.id < ? ORDER BY v.id DESC LIMIT 50').bind(id, before)
    : ctx.env.ATT_DB.prepare('SELECT v.*, i.version AS current, p.data AS before, p.state AS before_state FROM cms_versions v JOIN cms_items i ON i.id = v.item_id LEFT JOIN cms_versions p ON p.item_id = v.item_id AND p.version = v.version - 1 WHERE v.id < ? ORDER BY v.id DESC LIMIT 50').bind(before)).all();
  return { more: results.length === 50, versions: results.map(v => { const data = JSON.parse(v.data); return { id: v.id, item_id: v.item_id, version: v.version, current: v.current, type: v.type, name: nameOf(v.type, data), data, before: v.before ? JSON.parse(v.before) : null, before_state: v.before_state, state: v.state, action: v.action, at: v.at, by: v.by }; }) };
}
// The real page with this unsaved change in it, as HTML for a script-less frame.
async function preview(ctx, b) {
  if (!Object.hasOwn(TYPES, b.type)) stop(400, 'invalid_type');
  const db = ctx.env.ATT_DB, data = await withFiles(db, b.type, clean(b.type, b.data || {})), old = b.id ? await getItem(db, b.id) : null, day = hkNow(ctx.now).slice(0, 10);
  const members = data.visibility === 'members';
  // A later start date should not leave the preview blank.
  if (data.starts > day) data.starts = '';
  const change = { id: old?.id || 999999999, type: b.type, data, pos: old?.pos ?? 1e9, version: 2, created_day: day };
  const path = members ? '/members/news/' : data.home || data.urgent ? (b.where === 'home' ? '/' : TYPES[b.type].page) : TYPES[b.type].page;
  const source = members ? ctx.newsHTML : await (await ctx.env.ASSETS.fetch(new Request(new URL(path, ctx.request.url)))).text();
  const html = (await liveHtml(source, ctx.env, { now: ctx.now, change })).replace(/<script\b[^>]*><\/script>\n?/g, '').replaceAll('loading="lazy"', 'loading="eager"')
    .replace(/<iframe src="https:\/\/www\.youtube[\s\S]*?<\/iframe>/g, '<p style="padding:60px 20px;text-align:center;background:#1A1918;color:#fff">發佈後，短片會在這裏播放。</p>').replace('</head>', '<style>a,summary{pointer-events:none}.member-shell .sidebar,.member-shell .work-actions{display:none}.member-shell .work-grid{display:block}</style></head>');
  return { html, path, anchor: `item-${change.id}` };
}
async function settingsPut(ctx, b) {
  const db = ctx.env.ATT_DB;
  if (b.home_max !== undefined) { if (!ctx.can.admin) stop(403, 'forbidden'); if (!Number.isInteger(b.home_max) || b.home_max < 1 || b.home_max > 8) stop(400, 'invalid_request'); await setting(db, 'home_max', b.home_max).run(); }
  if (b.home_order !== undefined) { if (!Array.isArray(b.home_order) || b.home_order.length > 100 || b.home_order.some(x => !Number.isSafeInteger(x))) stop(400, 'invalid_request'); await setting(db, 'home_order', b.home_order).run(); }
  if (b.seen) { if (!ctx.can.admin) stop(403, 'forbidden'); await setting(db, 'admin_seen', (await db.prepare('SELECT COALESCE(MAX(id), 0) AS n FROM cms_versions').first()).n).run(); }
  return { ok: true };
}

// ---- who may sign in with Google (管理員 only) ----
export function normalEmail(s) {
  const m = /^([^\s@<>"']{1,64})@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/.exec(typeof s === 'string' ? s.trim().toLowerCase() : '');
  if (!m) return null;
  return ['gmail.com', 'googlemail.com'].includes(m[2]) ? m[1].replace(/\+.*$/, '').replace(/\./g, '') + '@gmail.com' : m[0];
}
async function editors(ctx, method, b) {
  const db = ctx.env.ATT_DB, at = new Date(ctx.now).toISOString();
  if (!ctx.can.admin) stop(403, 'forbidden');
  if (method === 'POST') {
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '', key = normalEmail(b.email), name = typeof b.name === 'string' ? b.name.trim().slice(0, 20) : '';
    if (!key) throw new Invalid('email', '電郵地址不正確。');
    if (!name || name === '網站管理員') throw new Invalid('name', '請填稱呼，修改紀錄會用這個名稱。');
    if (!['editor', 'staff'].includes(b.role)) throw new Invalid('role', '請選擇權限。');
    await db.prepare("INSERT INTO cms_editors (email_key, email, name, role, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email_key) DO UPDATE SET email = excluded.email, name = excluded.name, role = excluded.role").bind(key, email, name, b.role, at).run();
  // Deleted, not marked: ids are never used again, so a login from before cannot come back.
  } else if (method === 'DELETE') await db.prepare('DELETE FROM cms_editors WHERE id = ?').bind(base(b.id)).run();
  const { results } = await db.prepare("SELECT id, email, name, role, last_login FROM cms_editors ORDER BY id").all();
  return { editors: results };
}

const ROUTES = { '': ['GET'], items: ['POST', 'PUT', 'DELETE'], restore: ['POST'], order: ['POST'], history: ['GET'], preview: ['POST'], settings: ['PUT'], files: ['POST'], editors: ['GET', 'POST', 'DELETE'] };
export async function cmsApi(request, env, { now = Date.now(), newsHTML = '', waitUntil } = {}) {
  const url = new URL(request.url), route = url.pathname.replace(/^\/api\/cms\/?/, ''), method = request.method === 'HEAD' ? 'GET' : request.method;
  if (!Object.hasOwn(ROUTES, route)) return reply(request, { error: 'not_found' }, 404);
  if (!ROUTES[route].includes(method)) return reply(request, { error: 'method_not_allowed' }, 405, { Allow: ROUTES[route].join(', ') });
  if (method !== 'GET' && request.headers.get('Origin') !== url.origin) return reply(request, { error: 'origin_not_allowed' }, 403);
  if (!env.ATT_DB) return reply(request, { error: 'unavailable' }, 503);
  const session = await authenticated(request, env), can = cmsAccess(session);
  if (!session) return reply(request, { error: 'authentication_required' }, 401);
  if (!can.edit) return reply(request, { error: 'forbidden' }, 403);
  const ctx = { request, env, now, can, who: whoIs(session), newsHTML };
  try {
    if (route === 'files') return reply(request, await upload(ctx), 201);
    let b = {};
    if (method !== 'GET') {
      if (!(request.headers.get('Content-Type') || '').startsWith('application/json')) stop(415, 'content_type');
      try { b = JSON.parse(new TextDecoder().decode(await readLimited(request, 64 * 1024))); } catch (e) { if (e.status) throw e; stop(400, 'invalid_request'); }
      if (!b || typeof b !== 'object' || Array.isArray(b)) stop(400, 'invalid_request');
    }
    if (route === '') return reply(request, await overview(ctx));
    const change = { items: { POST: create, PUT: update, DELETE: remove }[method], restore, order, settings: settingsPut }[route];
    if (change) {
      const done = await change(ctx, b);
      // Published already; a problem with the copy must not look like a failed save.
      const copied = keepCopy(env, now).catch(e => console.error('cms: live copy not updated', e?.message));
      if (waitUntil) waitUntil(copied); else await copied;
      return reply(request, done, route === 'items' && method === 'POST' ? 201 : 200);
    }
    if (route === 'history') return reply(request, await history(ctx, url.searchParams));
    if (route === 'preview') return reply(request, await preview(ctx, b));
    return reply(request, await editors(ctx, method, b));
  } catch (e) {
    if (e instanceof Invalid) return reply(request, { error: 'invalid', field: e.field, message: e.message }, 400);
    if (e.body) return reply(request, e.body, e.status);
    throw e;
  }
}

// ---- nightly (cron in wrangler.jsonc) ----
// 1. Files no published item uses are marked, and go to the Drive bin a year later.
// 2. Files in use that someone removed from Drive are reported to the 管理員.
// 3. If anything changed, a full copy of the content goes to the church Drive 網站／內容備份.
export async function cmsNightly(env, options = {}) {
  const db = env.ATT_DB, at = new Date(options.now ?? Date.now()).toISOString();
  try {
    const r = await nightly(env, options);
    if (r.backup) await db.batch([setting(db, 'backup_ok', at), setting(db, 'backup_error', r.missing.length ? `有 ${r.missing.length} 個使用中的檔案在教會 Google Drive 找不到，或已放進垃圾桶：${r.missing.slice(0, 5).join('、')}。` : '')]); else await setting(db, 'backup_error', '網站未連接教會 Google Drive。').run();
    return r;
  } catch (e) { console.error('cms: nightly job failed', e?.message); await setting(db, 'backup_error', '未能寫入教會 Google Drive。').run(); return { failed: true }; }
}
// Staff may move files to another folder (the id still works); only deleted ones are missing.
async function missingFiles(db, d) {
  const { results } = await db.prepare('SELECT name, drive_id FROM cms_files WHERE unused_since IS NULL').all(); if (!results.length) return [];
  const there = new Set((await d.list(await siteFolder(d, '圖片及文件'))).map(f => f.id)), missing = [];
  for (const f of results.filter(f => !there.has(f.drive_id)).slice(0, 20)) {
    try { if ((await d.meta(f.drive_id)).trashed) missing.push(f.name); } catch (e) { if (e?.code !== 'drive_file_missing') throw e; missing.push(f.name); }
  }
  return missing;
}
async function nightly(env, { now = Date.now(), drive } = {}) {
  await keepCopy(env, now).catch(e => console.error('cms: live copy not updated', e?.message));
  const db = env.ATT_DB, at = new Date(now).toISOString();
  const used = "EXISTS (SELECT 1 FROM cms_items i WHERE i.state = 'active' AND instr(i.data, cms_files.id) > 0)";
  await db.batch([db.prepare(`UPDATE cms_files SET unused_since = NULL WHERE unused_since IS NOT NULL AND ${used}`), db.prepare(`UPDATE cms_files SET unused_since = ? WHERE unused_since IS NULL AND NOT ${used}`).bind(at)]);
  if (!drive && !await driveReady(env)) return { deleted: 0, exported: false, backup: false, missing: [] };
  const d = drive || openDrive(env);
  const { results: old } = await db.prepare('SELECT id, drive_id FROM cms_files WHERE unused_since < ? LIMIT 20').bind(new Date(now - FILE_RETENTION).toISOString()).all();
  for (const f of old) {
    try { await d.trash(f.drive_id); } catch (e) { if (e?.code !== 'drive_file_missing') throw e; }
    await db.prepare('DELETE FROM cms_files WHERE id = ?').bind(f.id).run();
  }
  const missing = await missingFiles(db, d);
  const latest = (await db.prepare('SELECT COALESCE(MAX(id), 0) AS n FROM cms_versions').first()).n, last = (await cmsSettings(db)).exported || 0;
  if (latest === last) return { deleted: old.length, exported: false, backup: true, missing };
  const folder = await siteFolder(d, '內容備份');
  const all = async sql => (await db.prepare(sql).all()).results;
  const copy = { exported_at: at, items: (await all('SELECT * FROM cms_items')).map(r => ({ ...r, data: JSON.parse(r.data) })), versions: (await all('SELECT * FROM cms_versions')).map(r => ({ ...r, data: JSON.parse(r.data) })), settings: await all('SELECT * FROM cms_settings'), files: await all('SELECT * FROM cms_files') };
  await d.upload(folder, `內容備份 ${hkNow(now).slice(0, 10)}.json`, 'application/json', new TextEncoder().encode(JSON.stringify(copy)));
  await setting(db, 'exported', latest).run();
  return { deleted: old.length, exported: true, backup: true, missing };
}
