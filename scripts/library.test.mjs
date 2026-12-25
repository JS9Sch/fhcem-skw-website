// 講道及資源: field rules and names, the API against an in-memory D1 with the fake Drive, the
// Google calls against a mocked Google, and the nightly copy. No network and no accounts.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { cleanItem, fileTitle, drivePlace, sniffKind, extOf, PART, MB } from '../src/library-core.js';
import { libraryApi, libraryAccess, libraryTidy } from '../src/library.js';
import { libraryBackup, TABLES } from '../src/library-backup.js';
import { earlyMorning } from '../src/early-morning.js';
import { googleDrive } from '../src/drive.js';
import { restoreLibrarySql } from './library-restore.mjs';
import { sessionCookie } from '../src/auth.js';
import { respond } from '../src/router.js';

const MIGRATIONS = readdirSync(new URL('../migrations/', import.meta.url)).sort().map(f => readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8'));
function d1() {
  const db = new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys = ON'); for (const m of MIGRATIONS) db.exec(m);
  const run = (sql, args) => { const s = db.prepare(sql); if (/^\s*(SELECT|WITH)/i.test(sql)) return { results: s.all(...args).map(r => ({ ...r })) }; const r = s.run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; };
  const st = (sql, args = []) => ({ bind: (...a) => st(sql, a), first: async c => { const r = run(sql, args).results[0] ?? null; return r && c ? r[c] : r; }, all: async () => run(sql, args), run: async () => run(sql, args), sync: () => run(sql, args) });
  return { prepare: sql => st(sql), batch: async l => { db.exec('BEGIN'); try { const o = l.map(s => s.sync()); db.exec('COMMIT'); return o; } catch (e) { db.exec('ROLLBACK'); throw e; } }, raw: db };
}
const BASE = 'https://preview.example', NOW = Date.parse('2026-12-24T12:00:00+08:00');
async function setup(extra = {}) {
  const sessions = new Map();
  const env = { PREVIEW_PASSWORD_HASH: createHash('sha256').update('test-only').digest('hex'), PREVIEW_SESSION_SECRET: randomBytes(32).toString('hex'), ATTENDANCE_ADMIN_CODE_HASH: 'a'.repeat(32) + ':' + 'b'.repeat(64), ATT_DB: d1(), SONGS_FAKE_DRIVE: '1',
    SESSIONS: { idFromName: id => id, get: id => ({ create: async e => sessions.set(id, e), active: async e => sessions.get(id) === e, revoke: async () => sessions.delete(id) }) }, ASSETS: { fetch: async () => new Response('asset') }, ...extra };
  await env.ATT_DB.prepare("UPDATE settings SET value = ? WHERE key = 'staff_password'").bind(JSON.stringify({ salt: 'c'.repeat(32), hash: 'd'.repeat(64), version: 1 })).run();
  env.ATT_DB.raw.exec("INSERT INTO cms_editors (id, email_key, email, name, role, created_at) VALUES (1, 'a@example.org', 'a@example.org', '測試幹事', 'editor', '2026-12-01'), (2, 'b@example.org', 'b@example.org', '測試同工', 'staff', '2026-12-01')");
  const as = async (role, version = role === 'staff' ? 1 : 0, { fetcher } = {}) => {
    const cookie = role && (await sessionCookie(env, Date.now(), { role, version })).split(';')[0];
    return async (method, path, body, { headers = {}, now = NOW, origin = BASE } = {}) => {
      const raw = body instanceof Uint8Array, r = await libraryApi(new Request(BASE + '/api/library/' + path, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), Origin: origin, ...(raw ? { 'Content-Type': 'application/octet-stream' } : body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: raw ? body : body && JSON.stringify(body) }), env, { now, ...(fetcher ? { fetcher } : {}) });
      return { status: r.status, headers: r.headers, data: (r.headers.get('Content-Type') || '').includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer()) };
    };
  };
  return { env, as, member: await as('member'), editor: await as('google', 1), admin: await as('admin') };
}
const pdf = t => new TextEncoder().encode(`%PDF-1.4\n% ${t}\n%%EOF\n`);
const mp3 = n => { const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = i * 7 % 251; b.set([0x49, 0x44, 0x33, 4]); return b; };
async function send(call, slot, name, bytes) {
  let r = await call('POST', 'upload', { slot, name, size: bytes.length, modified: 1 });
  while (r.status < 300 && !r.data.done) r = await call('PUT', `upload?id=${r.data.id}&at=${r.data.sent}`, bytes.subarray(r.data.sent, r.data.sent + r.data.part));
  return r.status < 300 ? r.data.file.id : r;
}
function paths(env) {
  const rows = env.ATT_DB.raw.prepare('SELECT id, name, parent FROM fake_drive_files').all(), by = new Map(rows.map(r => [r.id, r]));
  const path = r => (by.has(r.parent) ? path(by.get(r.parent)) + '/' : '') + r.name;
  return rows.map(path).filter(p => /\.\w{3}$/.test(p)).sort();
}
const issue = (type, day, files, more = {}) => ({ type, day, files, key: randomUUID(), ...more });

test('fields: dates, titles, YouTube and Drive links', () => {
  const t = '2026-12-24', s = { day: '2026-12-20', title: ' 測試　講題 ' };
  assert.equal(cleanItem('sermon', s, t).title, '測試 講題');
  assert.equal(cleanItem('sermon', { ...s, youtube: 'https://www.youtube.com/live/abcdefghijk?si=x' }, t).youtube, 'abcdefghijk');
  assert.equal(cleanItem('monthly', { day: '2026-10' }, t).day, '2026-10-01');
  for (const [type, bad, field] of [['sermon', { ...s, title: '' }, 'title'], ['sermon', { ...s, day: '2109-05-11' }, 'day'], ['weekly', { day: '2026-02-30' }, 'day'], ['sermon', { ...s, youtube: 'https://example.org/x' }, 'youtube'], ['sermon', { ...s, link: 'javascript:alert(1)' }, 'link'], ['sermon', { ...s, link: 'https://example.org/a' }, 'link'], ['sermon', { ...s, speaker: '字'.repeat(41) }, 'speaker'], ['sermon', { ...s, until: 'x' }, 'until']])
    assert.throws(() => cleanItem(type, bad, t), e => e.field === field, field);
});
test('Drive names and folders; file kinds from the first bytes', () => {
  const f = { id: 'abcdef12', slot: 'audio', mime: 'audio/mpeg', state: 'current' }, s = { type: 'sermon', day: '2026-12-20', title: '你/我: 測試', label: '', state: 'active' };
  assert.deepEqual(drivePlace(s, f), { folder: ['網站', '講道錄音', '2026'], name: '2026-12-20 你 我 測試.mp3' });
  assert.deepEqual(drivePlace(s, { ...f, state: 'old' }).folder, ['網站', '講道錄音', '舊版']);
  assert.deepEqual(drivePlace({ ...s, state: 'deleted' }, f).folder, ['網站', '講道錄音', '已刪除']);
  assert.equal(fileTitle({ type: 'monthly', day: '2026-10-01', label: '' }, { slot: 'pdf', mime: 'application/pdf' }), '2026-10 月訊.pdf');
  assert.equal(sniffKind(mp3(9)), 'mp3'); assert.equal(sniffKind(pdf('x')), 'pdf'); assert.equal(sniffKind(new TextEncoder().encode('\0\0\0 ftypM4A 0000')), 'm4a'); assert.equal(sniffKind(new TextEncoder().encode('RIFF0000WAVEfmt ')), null); assert.equal(extOf('a.M4A'), 'm4a');
});
test('dates in old file names', () => {
  const box = { window: {} }; vm.runInNewContext(readFileSync(new URL('../public/assets/library.js', import.meta.url), 'utf8'), box);
  const g = box.window.library.guessDay;
  for (const [name, type, want] of [['10月25日 主日報告與程序.pdf', 'weekly', '2024-10-25'], ['2025年3月2日週刊.pdf', 'weekly', '2025-03-02'], ['20230108.pdf', 'weekly', '2023-01-08'], ['2023-01-08 程序.pdf', 'weekly', '2023-01-08'], ['8-1-2023.pdf', 'weekly', '2023-01-08'], ['230108.pdf', 'weekly', '2023-01-08'], ['２５年１月５日.pdf', 'weekly', '2025-01-05'], ['程序.pdf', 'weekly', ''], ['2月30日.pdf', 'weekly', ''],
    ['月訊(26年10月份).pdf', 'monthly', '2026-10-01'], ['月訊 2019-07.pdf', 'monthly', '2019-07-01'], ['十二月月訊.pdf', 'monthly', '2024-12-01'], ['十月號.pdf', 'monthly', '2024-10-01'], ['五月.pdf', 'monthly', '2024-05-01'], ['月訊.pdf', 'monthly', ''],
    ['奉獻明細表-SEP2026.pdf', 'offering', '2026-09-01'], ['奉獻明細表 - June25.pdf', 'offering', '2025-06-01'], ['2024年8月奉獻明細表.pdf', 'offering', '2024-08-01'], ['2024 5月奉獻.pdf', 'offering', '2024-05-01']]) assert.equal(g(name, type, '2024'), want, name);
});
test('who may do what', async () => {
  const { as, member, editor, env } = await setup(), none = await as(null), staff = await as('staff'), googleStaff = await as('google', 2);
  assert.equal((await none('GET', 'list?type=weekly')).status, 401);
  assert.equal((await none('GET', 'file/' + randomUUID() + '/x.pdf')).status, 401);
  for (const who of [member, staff, googleStaff]) {
    assert.equal((await who('GET', 'list?type=weekly')).data.can.edit, false);
    for (const [m, p, b] of [['POST', 'item', {}], ['PATCH', 'item', {}], ['DELETE', 'item', {}], ['POST', 'restore', {}], ['POST', 'upload', {}], ['PUT', 'upload', pdf('x')], ['GET', 'upload'], ['POST', 'import', {}], ['GET', 'picker'], ['GET', 'list?type=weekly&deleted=1']]) assert.equal((await who(m, p, b)).status, 403, m + ' ' + p);
  }
  assert.equal((await editor('GET', 'list?type=weekly')).data.can.edit, true);
  assert.equal((await editor('POST', 'upload', { slot: 'pdf', name: 'a.pdf', size: 9 }, { origin: 'https://evil.example' })).status, 403);
  assert.deepEqual(libraryAccess(false), { view: false, types: [], edit: false, admin: false, who: '' });
  const page = await respond(new Request(BASE + '/api/library/list?type=weekly'), env, {}); assert.equal(page.status, 401);
});
test('週刊 only: 講道 and 月訊 stay read-only for that person', async () => {
  const { env, editor, as } = await setup(); env.ATT_DB.raw.exec(`INSERT INTO cms_editors (id, email_key, email, name, role, perms, created_at) VALUES (3, 'c@example.org', 'c@example.org', '週刊員', 'staff', '["weekly"]', '2026-12-01')`);
  const c = await as('google', 3), a = await send(editor, 'pdf', 'a.pdf', pdf('a')), month = (await editor('POST', 'item', issue('monthly', '2026-10', [a]))).data.item, draft = await send(editor, 'pdf', 'b.pdf', pdf('b'));
  assert.equal((await c('GET', 'list?type=weekly')).data.can.edit, true); const seen = (await c('GET', 'list?type=monthly')).data; assert.equal(seen.can.edit, false); assert.equal(seen.items[0].updated_by, undefined);
  for (const [m, p, b] of [['PATCH', 'item', { id: month.id, version: 1, day: '2026-10', files: [a] }], ['DELETE', 'item', { id: month.id, version: 1 }], ['POST', 'item', issue('monthly', '2026-11', [a])], ['POST', 'item', issue('sermon', '2026-12-20', [], { title: 'x' })], ['POST', 'upload', { slot: 'audio', name: 'a.mp3', size: 9 }], ['POST', 'import', { type: 'monthly', drive_id: 'x'.repeat(20), day: '2025-10', key: randomUUID() }], ['GET', 'list?type=monthly&deleted=1']]) assert.equal((await c(m, p, b)).status, 403, m + ' ' + p);
  assert.equal((await c('GET', `file/${draft}/x.pdf`)).status, 404, 'an unsaved upload is seen only by the person who sent it');
  const mine = await send(c, 'pdf', 'c.pdf', pdf('c')); assert.equal((await c('GET', `file/${mine}/x.pdf`)).status, 200); const made = await c('POST', 'item', issue('weekly', '2026-12-20', [mine])); assert.equal(made.status, 201); assert.equal(made.data.item.updated_by, '週刊員');
});
test('週刊: names the 講道 of the same day; an editor is told which kinds may be added', async () => {
  const { env, as, member, editor } = await setup(), talk = async (day, title, more) => (await editor('POST', 'item', issue('sermon', day, [], { title, ...more }))).data.item;
  for (const day of ['2026-12-20', '2026-12-13', '2026-12-06']) assert.equal((await editor('POST', 'item', issue('weekly', day, [await send(editor, 'pdf', day + '.pdf', pdf(day))]))).status, 201);
  await talk('2026-12-20', '甲篇'); await talk('2026-12-20', '乙篇'); await talk('2026-12-05', '週六講座'); const gone = await talk('2026-12-13', '已刪除的'); assert.equal((await editor('DELETE', 'item', { id: gone.id, version: gone.version })).status, 200);
  const seen = (await member('GET', 'list?type=weekly')).data; assert.deepEqual(seen.items.map(i => i.sermons), [['乙篇', '甲篇'], undefined, undefined], 'the same order as in 講道'); assert.deepEqual(seen.can, { edit: false, admin: false }); assert.equal(seen.files_ready, undefined);
  assert.equal((await member('GET', 'list?type=sermon')).data.items[0].sermons, undefined); assert.equal((await editor('GET', 'list?type=weekly&deleted=1')).data.items.length, 0);
  assert.deepEqual((await editor('GET', 'list?type=photos')).status, 400); assert.deepEqual((await editor('GET', 'list?type=sermon')).data.can.types, ['sermon', 'weekly', 'monthly']);
  env.ATT_DB.raw.exec(`INSERT INTO cms_editors (id, email_key, email, name, role, perms, created_at) VALUES (3, 'c@example.org', 'c@example.org', '週刊員', 'staff', '["weekly"]', '2026-12-01')`);
  const only = (await (await as('google', 3))('GET', 'list?type=sermon')).data; assert.deepEqual([only.can, only.files_ready], [{ edit: false, admin: false, types: ['weekly'] }, true]);
});
test('週刊: upload, show, replace with the old file kept, delete and restore', async () => {
  const { env, member, editor } = await setup(), a = await send(editor, 'pdf', '示範.pdf', pdf('one'));
  assert.equal((await member('GET', `file/${a}/x.pdf`)).status, 404, 'not visible before 發佈');
  const body = issue('weekly', '2026-12-20', [a]), made = await editor('POST', 'item', body);
  assert.equal(made.status, 201); assert.equal((await editor('POST', 'item', body)).data.item.id, made.data.item.id, 'the same press twice');
  assert.deepEqual(paths(env), ['網站/週刊/2026/2026-12-20 週刊.pdf']);
  const seen = (await member('GET', 'list?type=weekly')).data; assert.equal(seen.items.length, 1); assert.equal(seen.items[0].updated_by, undefined); assert.equal(seen.year, '2026');
  const open = await member('GET', seen.items[0].files[0].url.slice('/api/library/'.length)); assert.equal(open.headers.get('content-type'), 'application/pdf'); assert.match(open.headers.get('content-disposition'), /^inline/); assert.deepEqual(open.data, pdf('one'));
  assert.match((await member('GET', `file/${a}/x.pdf?download`)).headers.get('content-disposition'), /^attachment.*2026-12-20/);
  const b = await send(editor, 'pdf', '新版.pdf', pdf('two')), clash = await editor('POST', 'item', issue('weekly', '2026-12-20', [b]));
  assert.equal(clash.status, 409); assert.equal(clash.data.error, 'exists');
  const item = clash.data.item, next = await editor('PATCH', 'item', { id: item.id, version: item.version, day: '2026-12-20', files: [b] });
  assert.equal(next.status, 200); assert.equal(next.data.item.old[0].id, a); assert.equal(paths(env).length, 2); assert.match(paths(env)[1], /^網站\/週刊\/舊版\/2026-12-20 週刊 舊版 /);
  assert.equal((await member('GET', `file/${a}/x.pdf`)).status, 404); assert.equal((await editor('GET', `file/${a}/x.pdf`)).status, 200);
  assert.equal((await editor('PATCH', 'item', { id: item.id, version: item.version, day: '2026-12-20', files: [a] })).data.error, 'changed');
  const back = await editor('PATCH', 'item', { id: item.id, version: 2, day: '2026-12-13', files: [a] }); assert.equal(back.data.item.files[0].id, a); assert.ok(paths(env).includes('網站/週刊/2026/2026-12-13 週刊.pdf'));
  assert.equal((await editor('DELETE', 'item', { id: item.id, version: 3 })).status, 200);
  assert.equal((await member('GET', `file/${a}/x.pdf`)).status, 404); assert.ok(paths(env).every(p => p.startsWith('網站/週刊/已刪除/'))); assert.equal((await member('GET', 'list?type=weekly')).data.items.length, 0);
  assert.equal((await editor('GET', 'list?type=weekly&deleted=1')).data.items.length, 1);
  assert.equal((await editor('POST', 'restore', { id: item.id, version: 4 })).status, 200); assert.ok(paths(env).includes('網站/週刊/2026/2026-12-13 週刊.pdf'));
  assert.equal((await editor('POST', 'item', issue('weekly', '2026-12-06', []))).data.field, 'pdf');
});
test('奉獻明細表: its own list, stored as a 月訊 with that name', async () => {
  const { env, member, editor } = await setup(), n = async s => send(editor, 'pdf', s + '.pdf', pdf(s)), kinds = async type => (await member('GET', 'list?type=' + type)).data;
  const made = await editor('POST', 'item', issue('offering', '2026-09', [await n('a')])); assert.equal(made.status, 201); assert.equal(made.data.item.type, 'offering'); assert.equal(made.data.item.label, '');
  assert.equal((await editor('POST', 'item', issue('monthly', '2026-09', [await n('b')]))).status, 201, '月訊 of the same month');
  assert.equal((await editor('POST', 'item', issue('monthly', '2025-08', [await n('c')], { label: '奉獻明細表' }))).data.item.type, 'offering', 'added before the tab existed');
  assert.deepEqual(env.ATT_DB.raw.prepare("SELECT type, day, label FROM library_items ORDER BY id").all().map(r => ({ ...r })), [['2026-09-01', '奉獻明細表'], ['2026-09-01', ''], ['2025-08-01', '奉獻明細表']].map(([day, label]) => ({ type: 'monthly', day, label })));
  const o = await kinds('offering'), m = await kinds('monthly'); assert.deepEqual([o.items.length, o.years.map(y => y.year), m.items.length, m.items[0].type, m.years.map(y => y.n)], [1, ['2026', '2025'], 1, 'monthly', [1]]);
  assert.equal((await editor('POST', 'item', issue('offering', '2026-09', [await n('d')]))).data.error, 'exists');
  const i = made.data.item, next = await editor('PATCH', 'item', { id: i.id, version: 1, day: '2026-08', files: i.files.map(f => f.id) }); assert.equal(next.data.item.type, 'offering', 'a change keeps it in its list'); assert.equal((await kinds('monthly')).items.length, 1);
  assert.equal((await editor('DELETE', 'item', { id: i.id, version: 2 })).status, 200); assert.equal((await editor('GET', 'list?type=offering&deleted=1')).data.items.length, 1); assert.equal((await editor('GET', 'list?type=monthly&deleted=1')).data.items.length, 0);
  assert.equal((await member('POST', 'item', issue('offering', '2026-07', []))).status, 403); assert.equal((await member('GET', 'list?type=other')).status, 400);
});
test('年份: counted again only after a change, for each kind and for deleted entries', async () => {
  const { env, editor } = await setup(), { prepare } = env.ATT_DB, raw = env.ATT_DB.raw; let counted = 0;
  env.ATT_DB.prepare = sql => { if (sql.includes('GROUP BY 1, 2, 3')) counted++; return prepare(sql); };
  const years = async (type, more = '') => { counted = 0; const r = await editor('GET', `list?type=${type}${more}`); assert.equal(r.status, 200); return r.data.years.map(y => `${y.year}:${y.n}`).join(' '); };
  const add = (type, day, label = '') => raw.prepare("INSERT INTO library_items (type, day, label, created_at, updated_at, updated_by) VALUES (?, ?, ?, 'a', 'a', 'x')").run(type, day, label);
  assert.equal(await years('weekly'), ''); assert.equal(counted, 1); assert.equal(await years('weekly'), ''); assert.equal(counted, 0);
  add('weekly', '2025-12-28'); add('weekly', '2026-01-04'); add('weekly', '2026-01-11'); add('monthly', '2026-01-01'); add('monthly', '2026-01-01', '奉獻明細表'); add('monthly', '2025-01-01', '奉獻明細表');
  assert.equal(await years('weekly'), '2026:2 2025:1'); assert.equal(counted, 1);
  assert.equal(await years('monthly'), '2026:1'); assert.equal(await years('offering'), '2026:1 2025:1'); assert.equal(await years('sermon'), ''); assert.equal(counted, 0);
  raw.exec("UPDATE library_items SET note = 'x', day = '2026-01-05' WHERE day = '2026-01-04'"); assert.equal(await years('weekly'), '2026:2 2025:1'); assert.equal(counted, 0, 'same year: nothing to count');
  raw.exec("UPDATE library_items SET state = 'deleted' WHERE day = '2025-12-28'"); assert.equal(await years('weekly'), '2026:2'); assert.equal(counted, 1); assert.equal(await years('weekly', '&deleted=1'), '2025:1');
  raw.exec("DELETE FROM library_items WHERE type = 'weekly'"); assert.equal(await years('weekly'), '');
});
test('lists and 講道 search are kept ready-made, never out of date', async () => {
  const { env, member, editor } = await setup(), { prepare } = env.ATT_DB, raw = env.ATT_DB.raw; let asked = 0;
  env.ATT_DB.prepare = sql => { if (sql.includes('FROM library_items i WHERE i.type') || sql.startsWith('UPDATE library_search')) asked++; return prepare(sql); };
  const see = async (path, who = member) => { asked = 0; const r = await who('GET', 'list?' + path); assert.equal(r.status, 200); return [r.data, asked]; };
  const fresh = async (path, what) => { const [a, n] = await see(path), [b, m] = await see(path); assert.equal(n, 1, what + ': read again'); assert.equal(m, 0, what + ': kept'); assert.deepEqual(b, a, what); return a.items; };
  const talk = async (day, title, more) => (await editor('POST', 'item', issue('sermon', day, more?.files || [], { title, ...more }))).data.item, q = w => 'type=sermon&q=' + encodeURIComponent(w);
  const a = await talk('2026-12-20', '甲篇', { points: '第一點\n第二點' }); assert.deepEqual((await fresh('type=sermon', 'new')).map(i => i.title), ['甲篇']); assert.deepEqual((await fresh(q('第二點'), 'search')).map(i => i.title), ['甲篇']);
  raw.exec("INSERT INTO library_items (id, type, day, title, created_at, updated_at, updated_by) VALUES (7431, 'sermon', '2020-02-02', '別的', 'a', 'a', 'x')"); assert.equal((await fresh(q('別的'), 'another part')).length, 1); assert.equal((await see(q('7431')))[0].items.length, 0, 'the number of the entry is not searched'); raw.exec('DELETE FROM library_items WHERE id = 7431'); assert.equal((await see(q('第一點第二點')))[0].items.length, 0); assert.equal((await see(q('第一點 2026-12-20 甲')))[0].items.length, 1, 'every word, in any order');
  assert.equal((await editor('POST', 'item', issue('weekly', '2026-12-20', [await send(editor, 'pdf', 'w.pdf', pdf('w'))]))).status, 201);
  assert.deepEqual((await fresh('type=weekly', '週刊'))[0].sermons, ['甲篇']);
  const p = await editor('PATCH', 'item', { ...a, title: '乙篇', files: [] }); assert.equal(p.status, 200);
  assert.deepEqual((await fresh('type=weekly', '講題 changed'))[0].sermons, ['乙篇']); assert.deepEqual((await fresh('type=sermon', 'edit')).map(i => i.title), ['乙篇']); assert.equal((await fresh(q('乙篇'), 'search after an edit')).length, 1); assert.equal((await see(q('甲篇')))[0].items.length, 0);
  // A file added, and another year.
  const audio = await send(editor, 'audio', 'a.mp3', mp3(300)); assert.equal((await see('type=sermon'))[1], 0, 'an upload not yet saved changes no list');
  await editor('PATCH', 'item', { ...a, title: '乙篇', version: 2, files: [audio] }); assert.equal((await fresh('type=sermon', 'file'))[0].files.length, 1);
  await editor('PATCH', 'item', { ...a, title: '乙篇', version: 3, day: '2025-01-05', files: [audio] }); assert.deepEqual((await fresh('type=sermon', 'moved to another year')).map(i => i.day), ['2025-01-05']); assert.equal((await fresh('type=weekly', 'its 講道 has gone'))[0].sermons, undefined);
  await editor('DELETE', 'item', { id: a.id, version: 4 }); assert.equal((await see('type=sermon'))[0].items.length, 0); assert.equal((await fresh(q('乙篇'), 'search after deleting')).length, 0); assert.equal((await see('type=sermon&deleted=1&q=' + encodeURIComponent('乙篇'), editor))[0].items.length, 1);
  await editor('POST', 'restore', { id: a.id, version: 5 }); assert.equal((await fresh('type=sermon', 'restored')).length, 1); assert.equal((await fresh(q('乙篇'), 'search after restoring')).length, 1);
  // What each person gets is decided at each visit: the last day of a recording, and who may edit.
  raw.exec("UPDATE library_items SET until = '2026-12-24' WHERE type = 'sermon'"); await see('type=sermon'); assert.equal((await see('type=sermon'))[0].items[0].files.length, 1);
  const later = (await member('GET', 'list?type=sermon', undefined, { now: NOW + 864e5 })).data.items[0]; assert.deepEqual([later.ended, later.files.length], [true, 0]); assert.equal((await see('type=sermon', editor))[0].items[0].updated_by, '測試幹事'); assert.equal((await see('type=sermon'))[0].items[0].updated_by, undefined);
  // More than 200 found: the newest 200, and the page says there are more.
  const many = raw.prepare("INSERT INTO library_items (type, day, title, created_at, updated_at, updated_by) VALUES ('sermon', ?, '常用字', 'a', 'a', 'x')"); for (let i = 0; i < 230; i++) many.run(`20${10 + i % 9}-0${1 + i % 9}-1${i % 10}`);
  const [big] = await see(q('常用字')); assert.equal(big.items.length, 200); assert.equal(big.more, true); assert.deepEqual(big.items.map(i => i.id), raw.prepare("SELECT id FROM library_items WHERE title = '常用字' ORDER BY day DESC, id DESC LIMIT 200").all().map(r => r.id));
  // A change while a list is being made: that list is not kept.
  raw.exec('UPDATE library_lists SET rev = rev + 1'); let once = true; const listen = env.ATT_DB.prepare;
  env.ATT_DB.prepare = sql => { if (once && sql.startsWith('UPDATE library_lists')) { once = false; raw.exec("UPDATE library_items SET title = '同時改' WHERE title = '乙篇'"); } return listen(sql); };
  await see('type=sermon&year=2025'); assert.equal((await fresh('type=sermon&year=2025', 'change meanwhile'))[0].title, '同時改');
});
test('錄音: parts, continuing after a break, Range playback, no opening by itself', async () => {
  const { env, member, editor, admin } = await setup(), bytes = mp3(PART * 2 + 12345), info = { slot: 'audio', name: '示範.mp3', size: bytes.length, modified: 5 };
  const one = (await editor('POST', 'upload', info)).data; assert.equal(one.part, PART);
  assert.equal((await editor('PUT', `upload?id=${one.id}&at=0`, bytes.subarray(0, 100))).data.error, 'wrong_size');
  assert.equal((await editor('PUT', `upload?id=${one.id}&at=0`, bytes.subarray(0, PART))).data.sent, PART);
  assert.equal((await admin('GET', 'upload?id=' + one.id)).status, 404, 'only the person uploading');
  const again = (await editor('POST', 'upload', info)).data; assert.equal(again.id, one.id); assert.equal(again.sent, PART, 'the same file continues');
  assert.equal((await editor('PUT', `upload?id=${one.id}&at=0`, bytes.subarray(0, PART))).data.sent, PART, 'wrong position is told where to go on');
  assert.equal((await editor('POST', 'item', issue('sermon', '2026-12-20', [one.id], { title: '示範' }))).status, 400, 'unfinished file');
  const id = await send(editor, 'audio', '示範.mp3', bytes); assert.notEqual(id, null);
  await editor('PUT', `upload?id=${one.id}&at=${PART}`, bytes.subarray(PART, PART * 2)); await editor('PUT', `upload?id=${one.id}&at=${PART * 2}`, bytes.subarray(PART * 2));
  assert.equal((await editor('POST', 'item', issue('sermon', '2026-12-20', [one.id], { title: '示範講題', speaker: '示範講員', passage: '約 3:16' }))).status, 201);
  assert.ok(paths(env).includes('網站/講道錄音/2026/2026-12-20 示範講題.mp3'));
  const at = `file/${one.id}/x.mp3`, all = await member('GET', at); assert.equal(all.status, 200); assert.equal(all.headers.get('accept-ranges'), 'bytes'); assert.equal(all.headers.get('cache-control'), 'private, no-store'); assert.deepEqual(all.data, bytes);
  for (const [range, from, to] of [['bytes=0-1', 0, 1], [`bytes=${PART + 3}-${PART + 300}`, PART + 3, PART + 300], [`bytes=${bytes.length - 10}-`, bytes.length - 10, bytes.length - 1], ['bytes=-7', bytes.length - 7, bytes.length - 1]]) {
    const r = await member('GET', at, undefined, { headers: { Range: range } }); assert.equal(r.status, 206, range); assert.equal(r.headers.get('content-range'), `bytes ${from}-${to}/${bytes.length}`); assert.equal(r.headers.get('content-length'), String(to - from + 1)); assert.deepEqual(r.data, bytes.slice(from, to + 1));
  }
  assert.equal((await member('GET', at, undefined, { headers: { Range: `bytes=${bytes.length}-` } })).status, 416);
  const alone = await member('GET', at, undefined, { headers: { 'Sec-Fetch-Dest': 'document' } }); assert.equal(alone.status, 403); assert.match(new TextDecoder().decode(alone.data), /只可在網站的「講道及資源」收聽/);
  assert.doesNotMatch((await member('GET', at + '?download')).headers.get('content-disposition'), /attachment/);
  assert.equal((await send(editor, 'audio', '假.mp3', pdf('not audio'))).data.error, 'not_audio'); assert.equal((await send(editor, 'pdf', '假.pdf', mp3(50))).data.error, 'not_pdf');
  assert.equal((await editor('POST', 'upload', { ...info, name: 'a.wav' })).status, 415); assert.equal((await editor('POST', 'upload', { ...info, size: 301 * MB })).status, 413);
});
test('Drive: a file deleted there by hand is not tried every night, and the others are still put away', async () => {
  const { env, editor } = await setup(), ids = [];
  for (const [n, day] of ['2026-12-06', '2026-12-13'].entries()) { ids.push(await send(editor, 'pdf', n + '.pdf', pdf('p' + n))); await editor('POST', 'item', issue('weekly', day, [ids[n]])); }
  env.ATT_DB.raw.exec('UPDATE library_files SET filed = 0'); env.ATT_DB.raw.prepare('DELETE FROM fake_drive_files WHERE id = (SELECT drive_id FROM library_files WHERE id = ?)').run(ids[0]);
  await libraryTidy(env); assert.deepEqual(env.ATT_DB.raw.prepare('SELECT filed FROM library_files').all().map(r => r.filed), [1, 1]);
  assert.equal((await editor('GET', `file/${ids[0]}/x.pdf`)).data.error, 'drive_file_missing'); assert.equal((await editor('GET', `file/${ids[1]}/x.pdf`)).status, 200);
});
test('講道: search, and a recording open only until a day', async () => {
  const { member, editor } = await setup(), id = await send(editor, 'audio', 'a.mp3', mp3(500));
  const make = (day, title, more) => editor('POST', 'item', issue('sermon', day, more?.files || [], { title, speaker: '示範講員', ...more }));
  await make('2026-12-13', '盼望', { passage: '羅馬書 5:1-5', files: [id], youtube: 'https://youtu.be/abcdefghijk', until: '2026-12-23' }); await make('2025-06-01', '忠心', { passage: '但以理書 3:1-30' });
  assert.deepEqual((await member('GET', 'list?type=sermon')).data.items.map(i => i.title), ['盼望']);
  assert.deepEqual((await member('GET', 'list?type=sermon&year=2025')).data.items.map(i => i.title), ['忠心']);
  assert.deepEqual((await member('GET', 'list?type=sermon&q=' + encodeURIComponent('示範講員 但以理'))).data.items.map(i => i.title), ['忠心']);
  const gone = (await member('GET', 'list?type=sermon')).data.items[0]; assert.equal(gone.ended, true); assert.equal(gone.youtube, ''); assert.equal(gone.files.length, 0);
  assert.equal((await member('GET', `file/${id}/x.mp3`)).status, 404); assert.equal((await editor('GET', `file/${id}/x.mp3`)).status, 200);
  assert.equal((await member('GET', `file/${id}/x.mp3`, undefined, { now: Date.parse('2026-12-23T23:00:00+08:00') })).status, 200, 'the last day is included');
});
test('舊週刊: a copy is kept, the original is not touched, nothing twice', async () => {
  const { env, member, editor } = await setup(); await editor('GET', 'picker');
  const { fakeDrive } = await import('../src/drive.js'), d = fakeDrive(env.ATT_DB), folder = await d.folder('root', '示範舊檔案'), old = await d.upload(folder, '10月26日.pdf', 'application/pdf', pdf('old')), doc = await d.upload(folder, 'a.doc', 'application/msword', pdf('x'));
  const r = await editor('POST', 'import', { type: 'weekly', drive_id: old.id, day: '2025-10-26', key: randomUUID() }); assert.equal(r.status, 201);
  assert.deepEqual(paths(env).filter(p => p.endsWith('.pdf')), ['示範舊檔案/10月26日.pdf', '網站/週刊/2025/2025-10-26 週刊.pdf']);
  assert.deepEqual((await member('GET', r.data.item.files[0].url.slice('/api/library/'.length))).data, pdf('old'));
  assert.equal((await editor('POST', 'import', { type: 'weekly', drive_id: old.id, day: '2025-10-19', key: randomUUID() })).data.error, 'already_added');
  assert.equal((await editor('POST', 'import', { type: 'weekly', drive_id: doc.id, day: '2025-10-19', key: randomUUID() })).data.error, 'not_pdf');
  const other = await d.upload(folder, 'b.pdf', 'application/pdf', pdf('b')); assert.equal((await editor('POST', 'import', { type: 'weekly', drive_id: other.id, day: '2025-10-26', key: randomUUID() })).data.error, 'exists'); assert.equal(paths(env).length, 4, 'no stray copy');
});
test('nightly: unsaved uploads are removed, unfiled files are filed, and the copy restores the same rows', async () => {
  const { env, editor } = await setup(), kept = await send(editor, 'pdf', 'a.pdf', pdf('a')), lost = await send(editor, 'pdf', 'b.pdf', pdf('b'));
  await editor('POST', 'item', issue('monthly', '2026-10', [kept])); env.ATT_DB.raw.exec("UPDATE library_files SET filed = 0 WHERE item_id IS NOT NULL");
  await libraryTidy(env, { now: NOW + 3600e3 }); assert.equal(paths(env).length, 2, 'a recent upload stays');
  await libraryTidy(env, { now: NOW + 72 * 3600e3 }); assert.deepEqual(paths(env), ['網站/月訊/2026/2026-10 月訊.pdf']); assert.equal(env.ATT_DB.raw.prepare('SELECT COUNT(*) n FROM library_files WHERE id = ?').get(lost).n, 0); assert.equal(env.ATT_DB.raw.prepare('SELECT filed FROM library_files').get().filed, 1);
  let r; for (let i = 0; i < 12 && !r?.done; i++) r = await libraryBackup(env, { now: NOW, force: i === 0 }); assert.equal(r.saved, true);
  const { fakeDrive } = await import('../src/drive.js'), d = fakeDrive(env.ATT_DB), f = env.ATT_DB.raw.prepare("SELECT id FROM fake_drive_files WHERE parent IN (SELECT id FROM fake_drive_files WHERE name = '講道及資源備份')").get();
  const texts = [], manifest = {}; for (const x of await d.list(f.id)) { const t = await (await d.read(x.id)).text(); if (x.name.endsWith('.jsonl')) texts.push(t); else Object.assign(manifest, JSON.parse(t)); }
  const dump = db => Object.entries(TABLES).map(([t, [order, , cols]]) => db.prepare(`SELECT ${cols.join(', ')} FROM ${t} ORDER BY ${order}`).all().map(x => ({ ...x }))), target = d1(); target.raw.exec(restoreLibrarySql(manifest, texts)); assert.deepEqual(dump(target.raw), dump(env.ATT_DB.raw));
  assert.doesNotMatch(texts.join(''), /"session"|resume_key/);
});
test('a file that cannot be shown: a readable page in its own tab, JSON elsewhere; a lost login goes to the login page', async () => {
  const { as, member } = await setup(), none = await as(null), at = `file/${randomUUID()}/x.pdf`, tab = { headers: { 'Sec-Fetch-Dest': 'document' } };
  const r = await member('GET', at, undefined, tab); assert.equal(r.status, 404); assert.match(r.headers.get('content-type'), /text\/html/); assert.match(new TextDecoder().decode(r.data), /找不到這個檔案/);
  assert.equal((await member('GET', at)).data.error, 'file_not_found');
  const out = await none('GET', at, undefined, tab); assert.equal(out.status, 302); assert.equal(out.headers.get('location'), '/login/?next=%2Fmembers%2Fresources%2F');
  assert.equal((await none('GET', at)).data.error, 'authentication_required');
});
test('05:00–05:59: 團契點名 is copied first, then 講道及資源, and the last minute tidies', async () => {
  const { env, editor } = await setup(), kept = await send(editor, 'pdf', 'a.pdf', pdf('a')); await send(editor, 'pdf', 'b.pdf', pdf('b'));
  await editor('POST', 'item', issue('weekly', '2026-12-20', [kept]));
  const five = Date.parse('2026-12-27T05:00:00+08:00'), status = key => JSON.parse(env.ATT_DB.raw.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value || '{}'), done = {};
  for (let m = 0; m < 60; m++) { await earlyMorning({ scheduledTime: five + m * 60e3 }, env); for (const k of ['attendance_backup', 'library_backup']) if (status(k).saved && !(k in done)) done[k] = m; }
  assert.ok(done.attendance_backup < done.library_backup && done.library_backup < 30, JSON.stringify(done));
  assert.equal(status('attendance_backup').error, null); assert.equal(status('library_backup').error, null);
  assert.equal(env.ATT_DB.raw.prepare('SELECT COUNT(*) n FROM library_files').get().n, 1, 'the unsaved upload is gone');
  // Nothing changed the next night: checked, but no second copy.
  const first = status('library_backup').saved; for (let m = 0; m < 20; m++) await earlyMorning({ scheduledTime: five + 86400e3 + m * 60e3 }, env);
  assert.ok(status('library_backup').ok > first); assert.notEqual(status('library_backup').saved, null);
});
test('Google: upload in parts, asking for the position, expiry, Range and copy', async () => {
  const calls = [], env = { ATT_DB: d1(), GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's', GOOGLE_REFRESH_TOKEN: 'r-' + randomUUID(), PREVIEW_SESSION_SECRET: 'x'.repeat(64) }, at = 'https://www.googleapis.com/upload/session-1';
  let got = 0, status = 0;
  const d = googleDrive(env, async (u, init = {}) => {
    calls.push([init.method || 'GET', String(u), init.headers || {}, init.body]);
    if (String(u).includes('/token')) return Response.json({ access_token: 't', expires_in: 3600 });
    if (String(u) === at) { if (status) return new Response('', { status }); const m = /bytes (\d+)-(\d+)\/(\d+)/.exec(init.headers['Content-Range']); if (m) got = Number(m[2]) + 1; return got === 10 ? Response.json({ id: 'F1' }) : new Response(null, { status: 308, headers: got ? { Range: `bytes=0-${got - 1}` } : {} }); }
    if (String(u).includes('uploadType=resumable')) return new Response('', { headers: { Location: at } });
    return String(u).includes('/copy') ? Response.json({ id: 'C1', name: 'n', size: '7' }) : new Response('ab', { status: 206 });
  });
  const s = await d.startUpload('P', 'n.mp3', 'audio/mpeg', 10); assert.equal(calls.at(-1)[2]['X-Upload-Content-Length'], '10');
  assert.deepEqual(await d.uploadPart(s, 10), { sent: 0 }); assert.equal(calls.at(-1)[2]['Content-Range'], 'bytes */10');
  assert.deepEqual(await d.uploadPart(s, 10, 0, new Uint8Array(6)), { sent: 6 }); assert.equal(calls.at(-1)[2]['Content-Range'], 'bytes 0-5/10'); assert.equal(calls.at(-1)[2].Authorization, undefined);
  assert.deepEqual(await d.uploadPart(s, 10, 6, new Uint8Array(4)), { sent: 10, id: 'F1' });
  status = 404; await assert.rejects(d.uploadPart(s, 10), e => e.code === 'upload_expired'); status = 503; await assert.rejects(d.uploadPart(s, 10), e => e.code === 'drive_unavailable');
  assert.equal((await d.read('F1', 'bytes=0-1')).status, 206); assert.equal(calls.at(-1)[2].Range, 'bytes=0-1');
  assert.equal((await d.copy('A', 'P', 'n')).size, 7); assert.match(calls.at(-1)[1], /files\/A\/copy/);
});
