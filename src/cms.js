// 內容管理. Editors are people on the 准許名單 (cms_editors, Google login) or the 管理員; what each
// may change is in src/access.js, the list itself in src/people.js.
// Publishing is immediate; every version stays in cms_versions and can be restored.
// Text is in D1 (ATT_DB), pictures and PDFs in the church Google Drive (網站／圖片及文件).
import { OFFERING } from './library-core.js';
import { authenticated } from './auth.js';
import { can as may, LIBRARY } from './access.js';
import { people, templates } from './people.js';
import { applyLive, typesFor, phase, onHome, isUrgent, hkNow, homeCards } from '../site/lib/live.mjs';
import { TYPES, clean, checkUrgent, Invalid, nameOf, fileIds, sniff, FILE_ID } from './cms-core.js';
import { openDrive, driveMode, refreshToken } from './drive.js';
import { rollStatements } from './rolls.js';
import { letters, newLetters, forgetLetters } from './letters.js';

export const MAX_FILE = 20 * 1024 * 1024;
const FILE_RETENTION = 365 * 86400e3;
const permOf = type => ['spare', 'outside', 'resource'].includes(type) ? 'extra' : type;
// The one place that decides what a session may do here. The shared 同工 password alone: nothing.
export function cmsAccess(session) {
  const types = Object.keys(TYPES).filter(t => may(session, permOf(t))), list = may(session, 'people'), mail = may(session, 'letters');
  return { edit: types.length > 0 || list || mail, types, urgent: may(session, 'urgent'), people: list, letters: mail, admin: session?.role === 'admin' };
}
const whoIs = s => s.editor?.name || '網站管理員';
const stop = (status, error, extra = {}) => { throw Object.assign(new Error(error), { status, body: { error, ...extra } }); };
const mustEdit = (ctx, type) => ctx.can.types.includes(type) || stop(403, 'forbidden');
const reply = (request, data, status = 200, headers = {}) => new Response(request.method === 'HEAD' ? null : JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
const row = r => ({ ...r, data: JSON.parse(r.data), created_day: hkNow(Date.parse(r.created_at)).slice(0, 10) });

export async function cmsSettings(db) {
  const { results } = await db.prepare('SELECT key, value FROM cms_settings').all();
  const s = Object.fromEntries(results.map(r => [r.key, JSON.parse(r.value)]));
  return { home_max: 3, home_order: [], admin_seen: 0, people_seen: 0, ...s };
}
const setting = (db, key, value) => db.prepare('INSERT INTO cms_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, JSON.stringify(value));

// Changes by other people since a 管理員 last opened 修改紀錄 or 准許名單 (the red mark in 肢體專區).
export async function unseenChanges(env, who = '網站管理員') {
  try {
    const db = env.ATT_DB, { admin_seen, people_seen } = await cmsSettings(db), theirs = "id > ? AND by NOT IN ('網站管理員', ?)";
    return await db.prepare(`SELECT (SELECT COUNT(*) FROM cms_versions WHERE ${theirs}) AS content, (SELECT COUNT(*) FROM cms_log WHERE kind = 'people' AND ${theirs}) AS people`).bind(admin_seen, who, people_seen, who).first();
  } catch { return { content: 0, people: 0 }; }
}

// 來信 not dealt with yet, for the same mark.
export const unreadLetters = env => newLetters(env.ATT_DB).catch(() => 0);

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
// The content of every page is kept ready-made in cms_live: one row to read for a page view, however
// many items there are. Its triggers (migrations/0011_ready_made.sql) mark it out of date after a
// change and the next visit makes it again. Items left out because they had ended stay ended until
// someone changes them. After changing what is kept, raise LIVE_FORMAT.
const LIVE_FORMAT = 1, PAGE_SETTING = /^(home|edited)_/, isMade = kept => kept.made === `${LIVE_FORMAT}:${kept.rev}`;
async function pageData(db, types, now) {
  const part = types.length ? 'body' : 'banner', kept = await db.prepare(`SELECT rev, made, ${part} AS data FROM cms_live WHERE id = 1`).first();
  if (isMade(kept)) return JSON.parse(kept.data);
  const [settings, rows, open] = await Promise.all([cmsSettings(db), pageRows(db, Object.keys(TYPES), hkNow(now)),
    db.prepare("SELECT type, data FROM cms_items WHERE state = 'active' AND json_extract(data, '$.visibility') = 'public'").all()]);
  const all = { settings: Object.fromEntries(Object.entries(settings).filter(([k]) => PAGE_SETTING.test(k))), rows }, banner = { ...all, rows: rows.filter(r => r.type === 'notice' && r.data.urgent_until > hkNow(now)) };
  const files = [...new Set(open.results.flatMap(r => fileIds(r.type, JSON.parse(r.data))))].join(' ');
  // Not kept if something changed meanwhile. The page is right even when this fails.
  await db.prepare('UPDATE cms_live SET made = ?, body = ?, banner = ?, files = ? WHERE id = 1 AND rev = ?').bind(`${LIVE_FORMAT}:${kept.rev}`, JSON.stringify(all), JSON.stringify(banner), files, kept.rev).run().catch(e => console.error('cms_live: not kept', e?.message));
  return types.length ? all : banner;
}
// Is the file in a published 公開 item?
async function openToAll(db, id) {
  const kept = await db.prepare('SELECT rev, made, instr(files, ?) > 0 AS y FROM cms_live WHERE id = 1').bind(id).first();
  return isMade(kept) ? !!kept.y : !!await db.prepare("SELECT 1 AS y FROM cms_items WHERE state = 'active' AND json_extract(data, '$.visibility') = 'public' AND instr(data, ?) > 0 LIMIT 1").bind(id).first();
}
export async function liveHtml(html, env, { now = Date.now(), change } = {}) {
  const { settings, rows: stored } = await pageData(env.ATT_DB, typesFor(html), now);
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
  open = await openToAll(env.ATT_DB, id);
  } catch {
    // D1 is down: only files of 公開 items in the live copy, if Cloudflare still has them cached.
    const copy = await readCopy(env).catch(() => null);
    f = copy?.rows.filter(r => r.data.visibility === 'public').flatMap(r => [...(r.data.images || []), ...(r.data.files || [])]).find(x => x.id === id); if (!f) return none();
    f = { ...f, mime: { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' }[f.name.split('.').pop()] }; open = true;
  }
  if (!open && !await authenticated(request, env)) return none();
  // A file never changes under its id. A browser keeps a 公開 file for 30 days without asking (every
  // question is a Worker request); for the others it only needs the permission check.
  const cache = { ETag: `"${id}"`, 'Cache-Control': open ? 'public, max-age=2592000, immutable' : 'private, no-cache' };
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
async function save(ctx, item, base, { data = item.data, state = item.state, action }) {
  const at = new Date(ctx.now).toISOString(), v = base + 1, db = ctx.env.ATT_DB;
  const [r] = await db.batch([
    db.prepare('UPDATE cms_items SET data = ?, state = ?, version = ?, updated_at = ?, updated_by = ? WHERE id = ? AND version = ?').bind(JSON.stringify(data), state, v, at, ctx.who, item.id, base),
    db.prepare(VERSION_SQL).bind(action, item.id, v, at, ctx.who),
    setting(db, 'edited_' + item.type, true),
    ...rollStatements(db, { type: item.type, data, state, today: hkNow(ctx.now).slice(0, 10) }, 'id = ? AND version = ? AND updated_at = ? AND updated_by = ?', [item.id, v, at, ctx.who]),
  ]);
  if (!r.meta.changes) {
    // The same save sent again after its reply was lost is not a conflict.
    const now = await getItem(db, item.id), same = now.version === v && now.updated_by === ctx.who && now.state === state && JSON.stringify(now.data) === JSON.stringify(data);
    if (!same) stop(409, 'conflict', { item: out(now, ctx) });
  }
  return { item: out(await getItem(db, item.id), ctx) };
}
// The 緊急橫額 is on every page, so a notice with one now or still to come is changed only by
// someone with that permission.
const armed = (d, hk) => !!d?.urgent && d.urgent_until > hk;
const checkBanner = (ctx, type, ...data) => { if (type === 'notice' && !ctx.can.urgent && data.some(d => armed(d, hkNow(ctx.now)))) stop(403, 'urgent_only'); };
// Where a published item can be seen now; '' while it is not on any page.
function linkOf(r, shown) {
  if (shown !== 'live') return '';
  if (r.data.visibility === 'members') return `/members/news/#item-${r.id}`;
  return TYPES[r.type].page + (r.type === 'meeting' ? '#week-grid' : ['staff', 'weather'].includes(r.type) ? '' : `#item-${r.id}`);
}
function out(r, ctx) {
  const hk = hkNow(ctx.now), d = r.data, shown = r.state === 'active' ? phase(r.type, d, hk) : '', badges = [];
  if (shown && !['meeting', 'staff', 'weather'].includes(r.type)) {
    badges.push({ soon: '未開始', live: r.type === 'resource' ? '' : '顯示中', past: r.type === 'event' ? '過往活動' : '已結束' }[shown]);
    if (d.visibility === 'members') badges.push('只限會友');
    if (onHome(r.type, d, hk)) badges.push('首頁');
    if (r.type === 'notice' && d.urgent) badges.push(isUrgent(d, hk) ? '緊急橫額顯示中' : '橫額沒有顯示');
  }
  return { id: r.id, type: r.type, name: nameOf(r.type, d), data: d, pos: r.pos, state: r.state, version: r.version, badges: badges.filter(Boolean), phase: shown, link: linkOf(r, shown),
    created_day: r.created_day, banner: !!shown && r.type === 'notice' && isUrgent(d, hk), locked: r.type === 'notice' && !ctx.can.urgent && armed(d, hk), updated_at: r.updated_at, updated_by: r.updated_by };
}
const base = v => Number.isSafeInteger(v) && v > 0 ? v : stop(400, 'invalid_request');

async function create(ctx, b) {
  if (!Object.hasOwn(TYPES, b.type) || TYPES[b.type].single) stop(400, 'invalid_type');
  mustEdit(ctx, b.type);
  const db = ctx.env.ATT_DB, data = await withFiles(db, b.type, checkUrgent(clean(b.type, b.data || {}), hkNow(ctx.now))), at = new Date(ctx.now).toISOString();
  checkBanner(ctx, b.type, data);
  // The browser's one-time key makes a repeated tap or a resend return the first item.
  const key = typeof b.key === 'string' && FILE_ID.test(b.key) ? b.key : stop(400, 'invalid_request');
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO cms_items (type, data, pos, create_key, created_at, updated_at, updated_by) VALUES (?, ?, (SELECT COALESCE(MAX(pos), 0) + 10 FROM cms_items WHERE type = ?), ?, ?, ?, ?)').bind(b.type, JSON.stringify(data), b.type, key, at, at, ctx.who),
    db.prepare("INSERT OR IGNORE INTO cms_versions (item_id, version, type, data, state, action, at, by) SELECT id, version, type, data, state, 'create', updated_at, updated_by FROM cms_items WHERE create_key = ? AND version = 1").bind(key),
    setting(db, 'edited_' + b.type, true),
    ...rollStatements(db, { type: b.type, data, state: 'active', today: hkNow(ctx.now).slice(0, 10) }, 'create_key = ? AND version = 1 AND updated_at = ?', [key, at]),
  ]);
  const made = row(await db.prepare('SELECT * FROM cms_items WHERE create_key = ?').bind(key).first());
  // Sent again with corrections after a lost reply: keep the corrections.
  if (JSON.stringify(made.data) !== JSON.stringify(data)) return made.version === 1 && made.state === 'active' ? save(ctx, made, 1, { data, action: 'edit' }) : stop(409, 'conflict', { item: out(made, ctx) });
  return { item: out(made, ctx) };
}
async function update(ctx, b) {
  const item = await getItem(ctx.env.ATT_DB, b.id); mustEdit(ctx, item.type);
  if (item.state !== 'active') stop(409, 'conflict', { item: out(item, ctx) });
  const data = await withFiles(ctx.env.ATT_DB, item.type, checkUrgent(clean(item.type, b.data || {}), hkNow(ctx.now), item.data));
  checkBanner(ctx, item.type, item.data, data);
  return save(ctx, item, base(b.version), { data, action: 'edit' });
}
async function remove(ctx, b) {
  const item = await getItem(ctx.env.ATT_DB, b.id); mustEdit(ctx, item.type);
  if (TYPES[item.type].single) stop(400, 'invalid_type');
  if (item.state === 'active') checkBanner(ctx, item.type, item.data);
  return save(ctx, item, base(b.version), { state: 'removed', action: 'remove' });
}
async function restore(ctx, b) {
  const db = ctx.env.ATT_DB, item = await getItem(db, b.id); mustEdit(ctx, item.type);
  const old = await db.prepare('SELECT * FROM cms_versions WHERE item_id = ? AND version = ?').bind(item.id, base(b.to)).first(); if (!old) stop(404, 'not_found');
  // A field that did not exist at the time of the old version keeps its present value.
  const data = await withFiles(db, item.type, { ...item.data, ...JSON.parse(old.data) }, { keepMissing: true });
  checkBanner(ctx, item.type, item.state === 'active' && item.data, data);
  return save(ctx, item, base(b.version), { data, state: 'active', action: 'restore' });
}
// An order is one line in cms_log and changes no item's version, so a form that someone has open
// can still be saved.
function logOrder(ctx, what, rows, before, after) {
  const names = ids => JSON.stringify(ids.map(id => rows.find(r => r.id === id)).map(r => ({ id: r.id, name: nameOf(r.type, r.data) })));
  return ctx.env.ATT_DB.prepare("INSERT INTO cms_log (at, by, kind, action, what, before, after) VALUES (?, ?, 'order', 'order', ?, ?, ?)").bind(new Date(ctx.now).toISOString(), ctx.who, what, names(before), names(after));
}
const byPos = (a, b) => a.pos - b.pos || a.id - b.id;
async function order(ctx, b) {
  if (!TYPES[b.type]?.ordered || !Array.isArray(b.ids)) stop(400, 'invalid_type');
  mustEdit(ctx, b.type);
  const db = ctx.env.ATT_DB, rows = (await liveRows(db, [b.type])).sort(byPos), was = rows.map(r => r.id);
  if (b.ids.length !== rows.length || new Set(b.ids).size !== rows.length || was.some(id => !b.ids.includes(id))) stop(409, 'list_changed');
  if (b.ids.some((id, i) => id !== was[i])) await db.batch([
    ...b.ids.map((id, i) => db.prepare('UPDATE cms_items SET pos = ? WHERE id = ?').bind((i + 1) * 10, id)),
    logOrder(ctx, b.type, rows, was, b.ids), setting(db, 'edited_' + b.type, true)]);
  return { items: (await liveRows(db, [b.type])).sort(byPos).map(r => out(r, ctx)) };
}
// The newest 講道, 週刊 and 月訊, for those who upload them (the screens are in 講道及資源).
async function newest(ctx) {
  const mine = LIBRARY.filter(k => may(ctx.session, k)); if (!mine.length) return null;
  // One index look-up each, instead of reading every entry.
  const newestOf = type => `(SELECT day FROM library_items WHERE type = '${type}' AND state = 'active' AND label <> ?1 ORDER BY day DESC LIMIT 1) AS ${type}`;
  const days = await ctx.env.ATT_DB.prepare('SELECT ' + mine.map(newestOf).join(', ')).bind(OFFERING).first();
  return mine.map(type => ({ type, day: days[type] || '' }));
}
const seesHome = ctx => ctx.can.types.some(t => t === 'notice' || t === 'event');
const homeNow = (ctx, rows, list) => homeCards(rows, list, hkNow(ctx.now)).map(r => ({ id: r.id, type: r.type, name: nameOf(r.type, r.data) }));
async function overview(ctx) {
  const db = ctx.env.ATT_DB, settings = await cmsSettings(db), waiting = ctx.can.letters ? await newLetters(db) : 0;
  const { results } = await db.prepare('SELECT * FROM cms_items ORDER BY type, pos, id').all(), rows = results.map(row), active = rows.filter(r => r.state === 'active');
  return { can: ctx.can, who: ctx.who, types: Object.fromEntries(ctx.can.types.map(t => [t, TYPES[t]])), files: await driveReady(ctx.env), now: hkNow(ctx.now), home_max: settings.home_max, library: await newest(ctx),
    ...(ctx.can.letters ? { letters: waiting, mail_failed: waiting ? settings.letter_mail_failed : undefined } : {}),
    ...(ctx.can.people ? { people: (await db.prepare('SELECT COUNT(*) AS n FROM cms_editors').first()).n } : {}),
    ...(ctx.can.admin ? { unseen: await unseenChanges(ctx.env, ctx.who), seen: { content: settings.admin_seen, people: settings.people_seen }, backup: { ok: settings.backup_ok || null, error: settings.backup_error || null, late: !settings.backup_ok || ctx.now - Date.parse(settings.backup_ok) > 2 * 86400e3 } } : {}),
    home: seesHome(ctx) ? homeNow(ctx, active, settings.home_order) : [], items: rows.filter(r => ctx.can.types.includes(r.type)).map(r => out(r, ctx)) };
}
// 50 saves at a time, with the changes of order made in the same period. `next` asks for more.
async function history(ctx, q) {
  const db = ctx.env.ATT_DB, id = Number(q.get('id')), types = id ? [(await getItem(db, id)).type] : ctx.can.types, marks = list => list.map(() => '?').join(',');
  if (!types.length) stop(403, 'forbidden'); types.forEach(t => mustEdit(ctx, t));
  const { results } = await db.prepare(`SELECT v.*, i.version AS current, i.state AS now_state, p.data AS before, p.state AS before_state FROM cms_versions v JOIN cms_items i ON i.id = v.item_id LEFT JOIN cms_versions p ON p.item_id = v.item_id AND p.version = v.version - 1
    WHERE v.type IN (${marks(types)}) AND v.id < ?${id ? ' AND v.item_id = ?' : ''} ORDER BY v.id DESC LIMIT 50`).bind(...types, Number(q.get('before')) || Number.MAX_SAFE_INTEGER, ...(id ? [id] : [])).all();
  const more = results.length === 50, last = results.at(-1), lists = [...types, ...(seesHome(ctx) ? ['home'] : [])];
  const orders = id ? [] : (await db.prepare(`SELECT id, at, by, what, before, after FROM cms_log WHERE kind = 'order' AND what IN (${marks(lists)}) AND at >= ? AND at < ? ORDER BY id DESC LIMIT 200`).bind(...lists, more ? last.at : '', q.get('until') || '9').all()).results;
  return { more, next: more ? { before: last.id, until: last.at } : null, orders: orders.map(o => ({ ...o, before: JSON.parse(o.before), after: JSON.parse(o.after) })),
    versions: results.map(v => { const data = JSON.parse(v.data); return { id: v.id, item_id: v.item_id, version: v.version, current: v.current, now_state: v.now_state, type: v.type, name: nameOf(v.type, data), data, before: v.before ? JSON.parse(v.before) : null, before_state: v.before_state, state: v.state, action: v.action, at: v.at, by: v.by }; }) };
}
// The real page with this unsaved change in it, as HTML for a script-less frame.
async function preview(ctx, b) {
  if (!Object.hasOwn(TYPES, b.type)) stop(400, 'invalid_type');
  mustEdit(ctx, b.type);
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
  if (b.home_order !== undefined) {
    if (!seesHome(ctx)) stop(403, 'forbidden');
    if (!Array.isArray(b.home_order) || b.home_order.length > 100 || b.home_order.some(x => !Number.isSafeInteger(x))) stop(400, 'invalid_request');
    const rows = await liveRows(db, ['notice', 'event']), ids = list => homeNow(ctx, rows, list).map(r => r.id), was = ids((await cmsSettings(db)).home_order), next = ids(b.home_order);
    await db.batch([setting(db, 'home_order', b.home_order), ...(next.some((id, i) => id !== was[i]) ? [logOrder(ctx, 'home', rows, was, next)] : [])]);
  }
  // Seen up to the newest line that was on the screen.
  for (const [key, table] of [['admin_seen', 'cms_versions'], ['people_seen', 'cms_log']]) if (b[key] !== undefined) {
    if (!ctx.can.admin) stop(403, 'forbidden'); if (!Number.isSafeInteger(b[key]) || b[key] < 0) stop(400, 'invalid_request');
    await db.prepare(`INSERT INTO cms_settings (key, value) SELECT ?1, MAX(MIN(?2, (SELECT COALESCE(MAX(id), 0) FROM ${table})), COALESCE((SELECT CAST(value AS INTEGER) FROM cms_settings WHERE key = ?1), 0)) WHERE true ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(key, b[key]).run();
  }
  return { ok: true };
}

const ROUTES = { '': ['GET'], items: ['POST', 'PUT', 'DELETE'], restore: ['POST'], order: ['POST'], history: ['GET'], preview: ['POST'], settings: ['PUT'], files: ['POST'], editors: ['GET', 'POST', 'DELETE'], templates: ['POST', 'DELETE'], letters: ['GET', 'PUT', 'DELETE'] };
export async function cmsApi(request, env, { now = Date.now(), newsHTML = '', waitUntil } = {}) {
  const url = new URL(request.url), route = url.pathname.replace(/^\/api\/cms\/?/, ''), method = request.method === 'HEAD' ? 'GET' : request.method;
  if (!Object.hasOwn(ROUTES, route)) return reply(request, { error: 'not_found' }, 404);
  if (!ROUTES[route].includes(method)) return reply(request, { error: 'method_not_allowed' }, 405, { Allow: ROUTES[route].join(', ') });
  if (method !== 'GET' && request.headers.get('Origin') !== url.origin) return reply(request, { error: 'origin_not_allowed' }, 403);
  if (!env.ATT_DB) return reply(request, { error: 'unavailable' }, 503);
  const session = await authenticated(request, env), can = cmsAccess(session);
  if (!session) return reply(request, { error: 'authentication_required' }, 401);
  if (!can.edit) return reply(request, { error: 'forbidden' }, 403);
  const ctx = { request, env, now, can, session, who: whoIs(session), newsHTML };
  try {
    if (route === 'files') return can.types.length ? reply(request, await upload(ctx), 201) : stop(403, 'forbidden');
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
    if (route === 'letters') return can.letters ? reply(request, await letters(ctx, method, b, url.searchParams)) : stop(403, 'forbidden');
    return reply(request, await (route === 'templates' ? templates : people)(ctx, method, b));
  } catch (e) {
    if (e instanceof Invalid) return reply(request, { error: 'invalid', field: e.field, message: e.message, all: e.all }, 400);
    if (e.body) return reply(request, e.body, e.status);
    throw e;
  }
}

// ---- nightly (cron in wrangler.jsonc) ----
// 1. Files no published item uses are marked, and go to the Drive bin a year later.
// 2. Files in use that someone removed from Drive are reported to the 管理員.
// 3. If anything changed, a full copy of the content goes to the church Drive 網站／內容備份.
// 4. 來信 older than a year are deleted.
export async function cmsNightly(env, options = {}) {
  const db = env.ATT_DB, at = new Date(options.now ?? Date.now()).toISOString();
  await forgetLetters(db, Date.parse(at)).catch(e => console.error('letters: old ones not deleted', e?.message));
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
  // The newest save and the newest change of order.
  const { v, o } = await db.prepare("SELECT (SELECT COALESCE(MAX(id), 0) FROM cms_versions) AS v, (SELECT COALESCE(MAX(id), 0) FROM cms_log WHERE kind = 'order') AS o").first(), latest = `${v}.${o}`;
  if (latest === ((await cmsSettings(db)).exported ?? '0.0')) return { deleted: old.length, exported: false, backup: true, missing };
  const folder = await siteFolder(d, '內容備份');
  const all = async sql => (await db.prepare(sql).all()).results;
  const copy = { exported_at: at, items: (await all('SELECT * FROM cms_items')).map(r => ({ ...r, data: JSON.parse(r.data) })), versions: (await all('SELECT * FROM cms_versions')).map(r => ({ ...r, data: JSON.parse(r.data) })), settings: await all('SELECT * FROM cms_settings'), files: await all('SELECT * FROM cms_files') };
  await d.upload(folder, `內容備份 ${hkNow(now).slice(0, 10)}.json`, 'application/json', new TextEncoder().encode(JSON.stringify(copy)));
  await setting(db, 'exported', latest).run();
  return { deleted: old.length, exported: true, backup: true, missing };
}
