// /api/library/* — 講道, 週刊 and 月訊. Details in D1 (ATT_DB, migrations/0007), files in the church
// Google Drive (src/drive.js). Large files pass through in parts, so a recording never has to
// fit in one request, and are played back with Range requests.
import { authenticated } from './auth.js';
import { can as may } from './access.js';
import { hkNow } from '../site/lib/live.mjs';
import { openDrive, driveMode, refreshToken, sealToken, unsealToken, DriveError } from './drive.js';
import { disposition } from './songs-core.js';
import { libraryBackupStatus } from './library-backup.js';
import { TYPES, OFFERING, SLOTS, MIME, PART, FIELDS, Invalid, extOf, sniffKind, cleanItem, fileTitle, drivePlace, kindOf, stored } from './library-core.js';

// The one place that decides who may do what: every signed-in 會友 reads and listens; 講道, 週刊
// and 月訊 each have their own permission to upload and change (src/access.js). The shared 同工
// password alone has none of them.
export function libraryAccess(session) {
  const types = Object.keys(TYPES).filter(t => may(session, t));
  return { view: !!session, types, edit: types.length > 0, admin: session?.role === 'admin', who: types.length ? session.editor?.name || '網站管理員' : '' };
}
const mustEdit = (ctx, type) => ctx.can.types.includes(type) || stop(403, 'forbidden');
const stop = (status, error, extra = {}) => { throw Object.assign(new Error(error), { status, body: { error, ...extra } }); };
const reply = (request, data, status = 200, headers = {}) => new Response(request.method === 'HEAD' ? null : JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/, UNFILED = '上載中';
const iso = ctx => new Date(ctx.now).toISOString(), today = ctx => hkNow(ctx.now).slice(0, 10);

// ---- reading ----
const FILES = state => `(SELECT json_group_array(json_object('id', f.id, 'slot', f.slot, 'name', f.name, 'mime', f.mime, 'size', f.size)) FROM (SELECT * FROM library_files WHERE item_id = i.id AND state = '${state}' ORDER BY created_at, id) f)`;
const COLUMNS = `i.*, ${FILES('current')} AS files, ${FILES('old')} AS old`;
function out(ctx, r) {
  const files = JSON.parse(r.files), named = f => ({ ...f, url: `/api/library/file/${f.id}/${encodeURIComponent(fileTitle(r, f))}` });
  const item = { id: r.id, type: kindOf(r), version: r.version, ...Object.fromEntries(FIELDS.map(k => [k, r[k]])), files: files.map(named) };
  if (item.type === 'offering') item.label = '';
  if (ctx.can.types.includes(r.type)) return { ...item, state: r.state, old: JSON.parse(r.old).map(named), updated_at: r.updated_at, updated_by: r.updated_by };
  // Past its last day a recording is not sent to 會友 at all.
  if (r.until && r.until < today(ctx)) Object.assign(item, { youtube: '', link: '', files: item.files.filter(f => f.slot !== 'audio'), ended: true });
  return item;
}
const get = async (ctx, id, state = 'active') => (Number.isSafeInteger(id) && id > 0 && await ctx.db.prepare(`SELECT ${COLUMNS} FROM library_items i WHERE i.id = ? AND i.state = ?`).bind(id, state).first()) || stop(404, 'not_found');
const issueAt = (ctx, type, f) => type === 'sermon' ? null : ctx.db.prepare(`SELECT ${COLUMNS} FROM library_items i WHERE i.type = ? AND i.day = ? AND i.label = ? AND i.state = 'active'`).bind(type, f.day, f.label).first();

// The years of one kind, newest first, and how many each has. All of them are kept ready-made in
// library_years; its triggers (migrations/0010_fewer_reads.sql) say when to count again.
async function yearsOf(ctx, kind, state) {
  const kept = await ctx.db.prepare('SELECT rev, made, body FROM library_years WHERE id = 1').first(); let all;
  if (kept.made === kept.rev) all = JSON.parse(kept.body);
  else {
    all = (await ctx.db.prepare(`SELECT CASE WHEN type = 'monthly' AND label = '${OFFERING}' THEN 'offering' ELSE type END AS kind, state, substr(day, 1, 4) AS year, COUNT(*) AS n FROM library_items GROUP BY 1, 2, 3 ORDER BY 3 DESC`).all()).results;
    await ctx.db.prepare('UPDATE library_years SET made = ?, body = ? WHERE id = 1 AND rev = ?').bind(kept.rev, JSON.stringify(all), kept.rev).run().catch(e => console.error('library_years: not kept', e?.message));
  }
  return all.filter(y => y.kind === kind && y.state === state).map(({ year, n }) => ({ year, n }));
}
// The rows of one kind and year, kept ready-made in library_lists (migrations/0011_ready_made.sql).
// They hold everything; out() decides what each person gets.
const LIST_FORMAT = 1;
async function yearRows(ctx, kind, type, part, year) {
  const look = () => ctx.db.prepare('SELECT rev, made, body FROM library_lists WHERE year = ? AND kind = ?').bind(year, kind).first();
  let kept = await look();
  // The row comes first, so that a change from now on is marked in it.
  if (!kept) { await ctx.db.prepare('INSERT OR IGNORE INTO library_lists (year, kind) VALUES (?, ?)').bind(year, kind).run().catch(e => console.error('library_lists: not kept', e?.message)); kept = await look() || { rev: -1 }; }
  const made = `${LIST_FORMAT}:${kept.rev}`; if (kept.made === made) return JSON.parse(kept.body);
  const from = year + '-01-01', to = year + '-12-31', { results: rows } = await ctx.db.prepare(`SELECT ${COLUMNS} FROM library_items i WHERE i.type = ? AND i.state = 'active' AND ${part} AND i.day BETWEEN ? AND ? ORDER BY i.day DESC, i.id DESC LIMIT 201`).bind(type, from, to).all();
  if (type === 'weekly') await withSermons(ctx, rows);
  await ctx.db.prepare('UPDATE library_lists SET made = ?, body = ? WHERE year = ? AND kind = ? AND rev = ?').bind(made, JSON.stringify(rows), year, kind, kept.rev).run().catch(e => console.error('library_lists: not kept', e?.message));
  return rows;
}
// A 週刊 leads to the 講道 of the same day (seldom more than one).
async function withSermons(ctx, rows) {
  if (!rows.length) return;
  const { results } = await ctx.db.prepare("SELECT day, title, category FROM library_items WHERE type = 'sermon' AND state = 'active' AND day BETWEEN ? AND ? ORDER BY id DESC").bind(rows.at(-1).day, rows[0].day).all();
  for (const r of rows) { const same = results.filter(s => s.day === r.day); if (same.length) r.sermons = same.map(s => s.title || s.category); }
}
const WORDS = "lower(i.day || ' ' || i.title || ' ' || i.speaker || ' ' || i.passage || ' ' || i.points || ' ' || i.category || ' ' || i.label)";
// 講道 with every word, newest first (201 at most). library_search has the words of 100 items in one
// row; a row marked stale by its triggers is made again first.
async function sermonsWith(ctx, words) {
  const find = ctx.db.prepare(`SELECT stale, body FROM library_search WHERE stale = 1 OR (${words.map(() => 'instr(body, ?) > 0').join(' AND ')})`).bind(...words);
  let rows = (await find.all()).results;
  if (rows.some(r => r.stale)) rows = (await ctx.db.batch([ctx.db.prepare(`UPDATE library_search SET stale = 0, body = COALESCE((SELECT group_concat(i.id || char(9) || replace(replace(${WORDS}, char(10), ' '), char(13), ' '), char(10))
    FROM library_items i WHERE i.id BETWEEN part * 100 AND part * 100 + 99 AND i.type = 'sermon' AND i.state = 'active'), '') WHERE stale = 1`), find]))[1].results;
  const hits = rows.flatMap(r => r.body.split('\n')).map(line => [line.slice(line.indexOf('\t') + 1), parseInt(line, 10)]).filter(([text]) => words.every(w => text.includes(w)));
  // A line begins with the day.
  const ids = hits.map(([text, id]) => [text.slice(0, 10), id]).sort((a, b) => a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : b[1] - a[1]).slice(0, 201).map(([, id]) => id);
  return ids.length ? (await ctx.db.prepare(`SELECT ${COLUMNS} FROM library_items i WHERE i.id IN (${ids.join(',')}) ORDER BY i.day DESC, i.id DESC`).all()).results : [];
}
async function list(ctx) {
  const p = ctx.url.searchParams, kind = p.get('type'), type = stored(kind);
  if (!Object.hasOwn(TYPES, type || '')) stop(400, 'invalid_type');
  const part = type === 'monthly' ? `label ${kind === 'offering' ? '=' : '<>'} '${OFFERING}'` : '1';
  const deleted = p.get('deleted') === '1', mine = ctx.can.types.includes(type);
  if (deleted) mustEdit(ctx, type);
  const state = deleted ? 'deleted' : 'active', where = ['i.type = ?', 'i.state = ?', part], args = [type, state];
  const years = await yearsOf(ctx, kind, state);
  const words = (p.get('q') || '').normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5).map(w => w.slice(0, 40));
  let year = null, rows;
  if (!deleted && !words.length) {
    year = years.some(y => y.year === p.get('year')) ? p.get('year') : years[0]?.year || today(ctx).slice(0, 4);
    rows = years.length ? await yearRows(ctx, kind, type, part, year) : [];
  } else if (!deleted && type === 'sermon') rows = await sermonsWith(ctx, words);
  else {
    for (const w of words) { where.push(`instr(${WORDS}, ?) > 0`); args.push(w); }
    rows = (await ctx.db.prepare(`SELECT ${COLUMNS} FROM library_items i WHERE ${where.join(' AND ')} ORDER BY i.day DESC, i.id DESC LIMIT 201`).bind(...args).all()).results;
    if (type === 'weekly' && !deleted) await withSermons(ctx, rows);
  }
  const items = rows.slice(0, 200).map(r => ({ ...out(ctx, r), ...(r.sermons ? { sermons: r.sermons } : {}) }));
  return [{ can: { edit: mine, admin: ctx.can.admin, ...(ctx.can.edit ? { types: ctx.can.types } : {}) }, today: today(ctx), years, year, more: rows.length > 200, items,
    ...(ctx.can.edit ? { files_ready: await driveReady(ctx.env) } : {}), ...(ctx.can.admin ? { backup: await libraryBackupStatus(ctx.env, ctx.now) } : {}) }];
}
const one = async ctx => { const item = await get(ctx, Number(ctx.url.searchParams.get('id'))); return [{ can: { edit: ctx.can.types.includes(item.type) }, item: out(ctx, item) }]; };

// GET /api/library/file/<id>/<name>. Recordings play inside the website only: no download
// button there, and opening the address by itself is refused. no-store, because 週刊 and 月訊
// have members' names in them: nothing should stay in the browser after 登出.
async function file(ctx) {
  const id = ctx.url.pathname.split('/')[4] || '', f = UUID.test(id) && await ctx.db.prepare('SELECT * FROM library_files WHERE id = ? AND drive_id IS NOT NULL').bind(id).first();
  if (!f) stop(404, 'file_not_found');
  const item = f.item_id && await ctx.db.prepare('SELECT * FROM library_items WHERE id = ?').bind(f.item_id).first(), audio = f.slot === 'audio';
  const mine = item ? ctx.can.types.includes(item.type) : ctx.can.edit && f.created_by === ctx.can.who;
  if (!mine && (!item || item.state !== 'active' || f.state !== 'current' || (audio && item.until && item.until < today(ctx)))) stop(404, 'file_not_found');
  if (audio && ['document', 'iframe'].includes(ctx.request.headers.get('Sec-Fetch-Dest'))) stop(403, 'listen_on_site');
  const name = item ? fileTitle(item, f) : f.name;
  const headers = { 'Content-Type': f.mime, 'Content-Disposition': disposition(!audio && ctx.url.searchParams.has('download') ? 'attachment' : 'inline', name), 'Cache-Control': 'private, no-store', 'Content-Length': String(f.size) };
  const head = ctx.request.method === 'HEAD';
  if (audio) {
    headers['Accept-Ranges'] = 'bytes';
    const m = /^bytes=(\d*)-(\d*)$/.exec(ctx.request.headers.get('Range') || '');
    if (!m || (!m[1] && !m[2])) return new Response(head ? null : (await ctx.drive().read(f.drive_id)).body, { headers });
    const from = m[1] ? Number(m[1]) : Math.max(0, f.size - Number(m[2])), to = Math.min(m[1] && m[2] ? Number(m[2]) : Infinity, f.size - 1);
    if (from > to) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${f.size}`, 'Cache-Control': 'no-store' } });
    const part = head ? null : await ctx.drive().read(f.drive_id, `bytes=${from}-${to}`);
    if (part && part.status !== 206) stop(502, 'drive_unavailable');
    return new Response(part && part.body, { status: 206, headers: { ...headers, 'Content-Length': String(to - from + 1), 'Content-Range': `bytes ${from}-${to}/${f.size}` } });
  }
  if (head) return new Response(null, { headers });
  // PDFs stay a short while in the Cloudflare cache; reached only after the checks above.
  const drive = ctx.drive(), cache = drive.mode === 'google' && typeof caches !== 'undefined' ? caches.default : null, key = `${ctx.url.origin}/__library-cache/${encodeURIComponent(f.drive_id)}`;
  let body = cache && (await cache.match(key))?.body;
  if (!body) {
    body = (await drive.read(f.drive_id)).body;
    if (cache) { const [a, b] = body.tee(); body = a; ctx.later(cache.put(key, new Response(b, { headers: { 'Content-Type': f.mime, 'Content-Length': String(f.size), 'Cache-Control': 'max-age=3600' } })).catch(() => {})); }
  }
  return new Response(body, { headers });
}

// ---- Drive folders and names ----
const driveReady = async env => driveMode(env) === 'fake' || !!(driveMode(env) && await refreshToken(env));
async function folderAt(ctx, names) {
  let parent = ctx.drive().rootId;
  for (let i = 0; i < names.length; i++) {
    const path = names.slice(0, i + 1).join('/'), known = await ctx.db.prepare('SELECT drive_id FROM drive_folders WHERE path = ?').bind(path).first();
    if (known) { parent = known.drive_id; continue; }
    parent = await ctx.drive().folder(parent, names[i]);
    await ctx.db.prepare('INSERT INTO drive_folders (path, drive_id) VALUES (?1, ?2) ON CONFLICT(path) DO UPDATE SET drive_id = ?2').bind(path, parent).run();
  }
  return parent;
}
// Someone removed a folder on Drive: forget the remembered ones and try once more.
async function inFolder(ctx, names, work) {
  try { return await work(await folderAt(ctx, names)); } catch (e) {
    if (e?.code !== 'drive_file_missing') throw e;
    await ctx.db.prepare("DELETE FROM drive_folders WHERE path = '網站' OR path LIKE '網站/%'").run();
    return work(await folderAt(ctx, names));
  }
}
// D1 decides what is shown; the name and folder on Drive follow afterwards. What fails here is
// tried again by the nightly run, and the website keeps working meanwhile (it uses Drive ids).
async function fileAway(ctx, itemId = null) {
  const { results } = await ctx.db.prepare(`SELECT * FROM library_files WHERE filed = 0 AND item_id IS NOT NULL AND drive_id IS NOT NULL ${itemId ? 'AND item_id = ?' : ''} LIMIT 8`).bind(...(itemId ? [itemId] : [])).all();
  for (const f of results) {
    try {
      const item = await ctx.db.prepare('SELECT * FROM library_items WHERE id = ?').bind(f.item_id).first(), place = drivePlace(item, f), drive = ctx.drive();
      const { parents = [] } = await drive.meta(f.drive_id);
      await inFolder(ctx, place.folder, folder => parents.includes(folder) ? drive.rename(f.drive_id, place.name) : drive.move(f.drive_id, folder, place.name));
      await ctx.db.prepare('UPDATE library_files SET filed = 1 WHERE id = ? AND state = ?').bind(f.id, f.state).run();
    } catch (e) {
      console.error('library: file not moved on Drive', e?.code || e?.message);
      // Deleted by hand on Drive: there is nothing to move, and trying every night would hold up the others.
      if (e?.code === 'drive_file_missing') await ctx.db.prepare('UPDATE library_files SET filed = 1 WHERE id = ?').bind(f.id).run();
    }
  }
}

// ---- uploading in parts ----
const uploadOut = f => ({ id: f.id, sent: f.sent, size: f.size, part: PART, ...(f.drive_id ? { done: true, file: { id: f.id, slot: f.slot, name: f.name, mime: f.mime, size: f.size, url: `/api/library/file/${f.id}/${encodeURIComponent(f.name)}` } } : {}) });
const ownUpload = async (ctx, id) => (UUID.test(id || '') && await ctx.db.prepare('SELECT * FROM library_files WHERE id = ? AND item_id IS NULL AND created_by = ?').bind(id, ctx.can.who).first()) || stop(404, 'upload_not_found');
// POST {slot, name, size, modified}: begins, or continues the same file after a break.
async function startUpload(ctx) {
  const { slot, name, size, modified } = ctx.body, rule = Object.hasOwn(SLOTS, slot || '') ? SLOTS[slot] : stop(400, 'invalid_slot');
  if (!rule.types.some(t => ctx.can.types.includes(t))) stop(403, 'forbidden');
  if (typeof name !== 'string' || !name.trim() || name.length > 255 || !Number.isSafeInteger(size)) stop(400, 'invalid_request');
  const kind = extOf(name);
  if (!rule.kinds.includes(kind)) stop(415, slot === 'audio' ? 'not_audio' : 'not_pdf');
  if (size < 1) stop(400, 'empty_file');
  if (size > rule.max) stop(413, 'too_large', { max: rule.max });
  const key = `${ctx.can.who}|${slot}|${name}|${size}|${Number(modified) || 0}`;
  const same = await ctx.db.prepare('SELECT * FROM library_files WHERE resume_key = ? AND item_id IS NULL AND created_at > ? ORDER BY created_at DESC LIMIT 1').bind(key, new Date(ctx.now - 36 * 3600e3).toISOString()).first();
  if (same) { try { return [uploadOut(await sync(ctx, same))]; } catch (e) { if (e?.code !== 'upload_expired' && e?.code !== 'drive_file_missing') throw e; } }
  const id = crypto.randomUUID(), clean = name.normalize('NFC').replace(/[\u0000-\u001f\u007f\\/]/g, ' ').trim();
  const session = await inFolder(ctx, ['網站', UNFILED], folder => ctx.drive().startUpload(folder, `${id.slice(0, 8)} ${clean}`, MIME[kind], size));
  await ctx.db.prepare('INSERT INTO library_files (id, slot, name, mime, size, resume_key, session, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, slot, clean, MIME[kind], size, key, await sealToken(session, ctx.env.PREVIEW_SESSION_SECRET), iso(ctx), ctx.can.who).run();
  return [{ id, sent: 0, size, part: PART }, 201];
}
async function advance(ctx, f, at, bytes) {
  const session = await unsealToken(f.session, ctx.env.PREVIEW_SESSION_SECRET); if (!session) stop(410, 'upload_expired');
  const r = await ctx.drive().uploadPart(session, f.size, at, bytes);
  await ctx.db.prepare('UPDATE library_files SET sent = ?, drive_id = ?, session = ? WHERE id = ?').bind(r.sent, r.id || null, r.id ? null : f.session, f.id).run();
  return { ...f, sent: r.sent, drive_id: r.id || null };
}
const sync = (ctx, f) => f.drive_id ? f : advance(ctx, f);
const uploadStatus = async ctx => [uploadOut(await sync(ctx, await ownUpload(ctx, ctx.url.searchParams.get('id'))))];
// PUT ?id=&at= — body: the next part of the file.
async function uploadPart(ctx) {
  const f = await ownUpload(ctx, ctx.url.searchParams.get('id')), at = Number(ctx.url.searchParams.get('at'));
  if (f.drive_id) return [uploadOut(f)];
  if (at !== f.sent) stop(409, 'wrong_position', { sent: f.sent });
  if (Number(ctx.request.headers.get('Content-Length') || 0) > PART) stop(413, 'too_large');
  const bytes = new Uint8Array(await ctx.request.arrayBuffer());
  if (!bytes.length || bytes.length !== Math.min(PART, f.size - at)) stop(400, 'wrong_size');
  if (at === 0 && MIME[sniffKind(bytes)] !== f.mime) {
    await ctx.db.prepare('DELETE FROM library_files WHERE id = ?').bind(f.id).run();
    stop(415, f.slot === 'audio' ? 'not_audio' : 'not_pdf');
  }
  return [uploadOut(await advance(ctx, f, at, bytes))];
}

// ---- saving ----
// The chosen files, checked: complete, of the right kind, and new or already with this item.
async function chosen(ctx, type, ids, itemId = 0) {
  if (!Array.isArray(ids) || ids.length > 6 || ids.some(x => !UUID.test(x)) || new Set(ids).size !== ids.length) stop(400, 'invalid_files');
  const rows = ids.length ? (await ctx.db.prepare(`SELECT * FROM library_files WHERE id IN (${ids.map(() => '?').join(',')}) AND drive_id IS NOT NULL`).bind(...ids).all()).results : [];
  if (rows.length !== ids.length || rows.some(f => (f.item_id === null ? f.created_by !== ctx.can.who : f.item_id !== itemId) || !SLOTS[f.slot].types.includes(type))) stop(400, 'invalid_files');
  for (const [slot, rule] of Object.entries(SLOTS)) if (rows.filter(f => f.slot === slot).length > rule.count) stop(400, 'too_many_files');
  if (type !== 'sermon' && !rows.length) throw new Invalid('pdf', '請選擇 PDF 檔案。');
  return ids;
}
const marks = list => list.map(() => '?').join(',') || "''";
const versionRow = (ctx, id, version, f, ids) => ctx.db.prepare('INSERT INTO library_versions (item_id, version, data, at, by) SELECT id, version, ?1, updated_at, updated_by FROM library_items WHERE (id = ?2 OR create_key = ?2) AND version = ?3 AND updated_at = ?4 AND updated_by = ?5')
  .bind(JSON.stringify({ ...f, files: ids }), id, version, iso(ctx), ctx.can.who);
const unique = e => /UNIQUE constraint failed: library_items/i.test(e?.message || '');
const madeBy = (ctx, key) => ctx.db.prepare(`SELECT ${COLUMNS} FROM library_items i WHERE i.create_key = ?`).bind(key).first();
async function insertItem(ctx, type, f, key, ids, before = []) {
  try {
    await ctx.db.batch([...before,
      ctx.db.prepare(`INSERT INTO library_items (type, ${FIELDS.join(', ')}, create_key, created_at, updated_at, updated_by) VALUES (?, ${FIELDS.map(() => '?').join(', ')}, ?, ?, ?, ?)`).bind(type, ...FIELDS.map(k => f[k]), key, iso(ctx), iso(ctx), ctx.can.who),
      ctx.db.prepare(`UPDATE library_files SET item_id = (SELECT id FROM library_items WHERE create_key = ?), filed = 0 WHERE id IN (${marks(ids)}) AND item_id IS NULL`).bind(key, ...ids),
      versionRow(ctx, key, 1, f, ids)]);
  } catch (e) { if (!unique(e)) throw e; }
  const made = await madeBy(ctx, key);
  if (!made) stop(409, 'exists', { item: out(ctx, await issueAt(ctx, type, f)) });
  ctx.later(fileAway(ctx, made.id));
  return [{ item: out(ctx, made) }, 201];
}
async function create(ctx) {
  const { type: kind, key } = ctx.body, type = stored(kind);
  if (!Object.hasOwn(TYPES, type || '')) stop(400, 'invalid_type');
  mustEdit(ctx, type);
  if (!UUID.test(key || '')) stop(400, 'invalid_request');
  const again = await madeBy(ctx, key);
  if (again) return [{ item: out(ctx, again) }]; // the same press sent twice
  const f = cleanItem(kind, ctx.body, today(ctx)), ids = await chosen(ctx, type, ctx.body.files || []), taken = await issueAt(ctx, type, f);
  if (taken) stop(409, 'exists', { item: out(ctx, taken) });
  return insertItem(ctx, type, f, key, ids);
}
// `version` is the one the form loaded: a save over someone else's newer text is refused.
async function edit(ctx) {
  const item = await get(ctx, ctx.body.id); mustEdit(ctx, item.type);
  const f = cleanItem(kindOf(item), ctx.body, today(ctx)), ids = await chosen(ctx, item.type, ctx.body.files || [], item.id);
  if (ctx.body.version !== item.version) stop(409, 'changed', { item: out(ctx, item) });
  const taken = await issueAt(ctx, item.type, f);
  if (taken && taken.id !== item.id) stop(409, 'exists', { item: out(ctx, taken) });
  const v = item.version + 1, saved = 'EXISTS (SELECT 1 FROM library_items WHERE id = ? AND version = ? AND updated_at = ? AND updated_by = ?)', mine = [item.id, v, iso(ctx), ctx.can.who];
  const [r] = await ctx.db.batch([
    ctx.db.prepare(`UPDATE library_items SET ${FIELDS.map(k => k + ' = ?').join(', ')}, version = ?, updated_at = ?, updated_by = ? WHERE id = ? AND version = ? AND state = 'active'`).bind(...FIELDS.map(k => f[k]), v, iso(ctx), ctx.can.who, item.id, item.version),
    ctx.db.prepare(`UPDATE library_files SET state = 'old', filed = 0, changed_at = ? WHERE item_id = ? AND state = 'current' AND id NOT IN (${marks(ids)}) AND ${saved}`).bind(iso(ctx), item.id, ...ids, ...mine),
    ctx.db.prepare(`UPDATE library_files SET item_id = ?, state = 'current', filed = 0, changed_at = ? WHERE id IN (${marks(ids)}) AND ${saved}`).bind(item.id, iso(ctx), ...ids, ...mine),
    versionRow(ctx, item.id, v, f, ids)]);
  if (!r.meta.changes) stop(409, 'changed', { item: out(ctx, await get(ctx, item.id)) });
  ctx.later(fileAway(ctx, item.id));
  return [{ item: out(ctx, await get(ctx, item.id)) }];
}
// Nothing is erased: the item is hidden and its files go to 已刪除 on Drive.
async function setState(ctx, from, to) {
  const item = await get(ctx, ctx.body.id, from); mustEdit(ctx, item.type);
  if (ctx.body.version !== item.version) stop(409, 'changed', { item: out(ctx, item) });
  const taken = to === 'active' && await issueAt(ctx, item.type, item);
  if (taken) stop(409, 'exists', { item: out(ctx, taken) });
  await ctx.db.batch([
    ctx.db.prepare('UPDATE library_items SET state = ?, version = version + 1, updated_at = ?, updated_by = ? WHERE id = ? AND version = ?').bind(to, iso(ctx), ctx.can.who, item.id, item.version),
    ctx.db.prepare('UPDATE library_files SET filed = 0 WHERE item_id = ?').bind(item.id)]);
  ctx.later(fileAway(ctx, item.id));
  return [{ item: out(ctx, await get(ctx, item.id, to)) }];
}

// ---- 舊週刊 and 月訊 picked on Google Drive ----
// The original stays where it is; the website keeps its own copy.
async function importOld(ctx) {
  const { type, drive_id: source, key } = ctx.body;
  if (!['weekly', 'monthly'].includes(type)) stop(400, 'invalid_type');
  mustEdit(ctx, type);
  if (typeof source !== 'string' || !/^[\w-]{10,80}$/.test(source) || !UUID.test(key || '')) stop(400, 'invalid_request');
  const f = cleanItem(type, ctx.body, today(ctx)), again = await madeBy(ctx, key);
  if (again) return [{ item: out(ctx, again) }];
  const used = await ctx.db.prepare("SELECT i.day FROM library_files f JOIN library_items i ON i.id = f.item_id WHERE f.source_id = ? AND i.state = 'active'").bind(source).first();
  if (used) stop(409, 'already_added', { day: used.day });
  const taken = await issueAt(ctx, type, f);
  if (taken) stop(409, 'exists', { item: out(ctx, taken) });
  const m = await ctx.drive().meta(source);
  if (m.trashed || m.mimeType !== MIME.pdf) stop(415, 'not_pdf');
  if (Number(m.size) > SLOTS.pdf.max) stop(413, 'too_large');
  const id = crypto.randomUUID(), place = drivePlace({ type, ...f, state: 'active' }, { id, slot: 'pdf', mime: MIME.pdf, state: 'current' });
  const copy = await inFolder(ctx, place.folder, folder => ctx.drive().copy(source, folder, place.name));
  try {
    const made = await insertItem(ctx, type, f, key, [id], [ctx.db.prepare("INSERT INTO library_files (id, slot, name, mime, size, sent, drive_id, source_id, created_at, created_by) VALUES (?1, 'pdf', ?2, ?3, ?4, ?4, ?5, ?6, ?7, ?8)").bind(id, String(m.name).slice(0, 255), MIME.pdf, copy.size || Number(m.size), copy.id, source, iso(ctx), ctx.can.who)]);
    if (!made[0].item.files.some(x => x.id === id)) await ctx.drive().trash(copy.id).catch(() => {}); // the same request sent twice
    return made;
  } catch (e) { await ctx.drive().trash(copy.id).catch(() => {}); throw e; }
}
// Local development only: stands in for Google Picker with the files in one folder of the fake Drive.
const demoFiles = async ctx => driveMode(ctx.env) === 'fake' ? [{ mode: 'fake', files: await ctx.drive().list(await ctx.drive().folder('root', '示範舊檔案')) }] : [{ mode: 'google' }];

// ---- nightly (src/early-morning.js) ----
export async function libraryTidy(env, { now = Date.now(), drive } = {}) {
  if (!drive && !await driveReady(env)) return;
  const ctx = { env, now, db: env.ATT_DB, drive: () => drive || (drive = openDrive(env)) };
  await fileAway(ctx);
  // Uploads whose form was never saved.
  const { results } = await ctx.db.prepare('SELECT id, drive_id FROM library_files WHERE item_id IS NULL AND created_at < ? LIMIT 10').bind(new Date(now - 48 * 3600e3).toISOString()).all();
  for (const f of results) {
    try { if (f.drive_id) await ctx.drive().trash(f.drive_id); } catch (e) { if (e?.code !== 'drive_file_missing') { console.error('library: tidy failed', e?.message); continue; } }
    await ctx.db.prepare('DELETE FROM library_files WHERE id = ? AND item_id IS NULL').bind(f.id).run();
  }
}

// A file opened in its own tab that cannot be shown: a page people can read, not JSON.
const PROBLEMS = { file_not_found: '找不到這個檔案，可能已更換或刪除。', drive_file_missing: '在教會 Google Drive 找不到這個檔案，請通知網站管理員。', listen_on_site: '講道錄音只可在網站的「講道及資源」收聽。' };
const problemPage = (code, status) => new Response(`<!doctype html><html lang="zh-Hant-HK"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>講道及資源</title><link rel="stylesheet" href="/assets/site.css"></head><body><main class="login-wrap"><div class="login"><p>${PROBLEMS[code] || '暫時未能開啟檔案，請稍後再試。'}</p><p><a class="link" href="/members/resources/">返回講道及資源</a></p></div></main></body></html>`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

const ROUTES = {
  list: { GET: list }, file: { GET: file },
  item: { GET: one, POST: create, PATCH: edit, DELETE: ctx => setState(ctx, 'active', 'deleted') }, restore: { POST: ctx => setState(ctx, 'deleted', 'active') },
  upload: { GET: uploadStatus, POST: startUpload, PUT: uploadPart }, import: { POST: importOld }, picker: { GET: demoFiles },
};
const OPEN = new Set(['list', 'file', 'item']);
export async function libraryApi(request, env, { now = Date.now(), fetcher = globalThis.fetch, waitUntil } = {}) {
  const url = new URL(request.url), name = url.pathname.slice('/api/library/'.length).split('/')[0], method = request.method === 'HEAD' ? 'GET' : request.method;
  const route = Object.hasOwn(ROUTES, name) ? ROUTES[name] : null;
  if (!route) return reply(request, { error: 'not_found' }, 404);
  if (!Object.hasOwn(route, method)) return reply(request, { error: 'method_not_allowed' }, 405, { Allow: Object.keys(route).join(', ') });
  if (method !== 'GET' && request.headers.get('Origin') !== url.origin) return reply(request, { error: 'origin_not_allowed' }, 403);
  if (!env.ATT_DB) return reply(request, { error: 'unavailable' }, 503);
  const session = await authenticated(request, env), can = libraryAccess(session), ownTab = name === 'file' && request.headers.get('Sec-Fetch-Dest') === 'document';
  if (!can.view) return ownTab ? new Response(null, { status: 302, headers: { Location: '/login/?next=%2Fmembers%2Fresources%2F', 'Cache-Control': 'no-store' } }) : reply(request, { error: 'authentication_required' }, 401);
  if (!can.edit && !(OPEN.has(name) && method === 'GET')) return reply(request, { error: 'forbidden' }, 403);
  let drive; const waiting = [];
  const ctx = { request, env, db: env.ATT_DB, url, now, can, body: null, later: p => { if (waitUntil) waitUntil(p); else waiting.push(p); },
    drive: () => drive || (drive = openDrive(env, fetcher)) || stop(503, 'drive_not_connected') };
  try {
    if (method !== 'GET' && !(name === 'upload' && method === 'PUT')) {
      if (!(request.headers.get('Content-Type') || '').startsWith('application/json')) stop(415, 'content_type');
      const text = await request.text(); if (text.length > 16384) stop(413, 'too_large');
      try { ctx.body = JSON.parse(text); } catch {}
      if (!ctx.body || typeof ctx.body !== 'object' || Array.isArray(ctx.body)) stop(400, 'invalid_request');
    }
    const result = await route[method](ctx);
    await Promise.all(waiting);
    return result instanceof Response ? result : reply(request, ...result);
  } catch (e) {
    if (e instanceof Invalid) return reply(request, { error: 'invalid', field: e.field, message: e.message }, 400);
    if (ownTab && (e.body || e instanceof DriveError)) return problemPage(e.body?.error || e.code, e.status);
    if (e instanceof DriveError) return reply(request, { error: e.code }, e.status);
    if (e.body) return reply(request, e.body, e.status);
    throw e;
  }
}
