// 內容管理: rules, publishing, versions, permissions, files, live pages, Google login, nightly copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { sessionCookie } from '../src/auth.js';
import { respond, CANONICAL_HOST } from '../src/router.js';
import { cmsNightly, liveHtml } from '../src/cms.js';
import { normalEmail } from '../src/people.js';
import { PERMS, TEMPLATES, CONTENT, LIBRARY, TOOLS, tidyPerms, can, roleFor, rowPerms, oldRole } from '../src/access.js';
import { clean, sniff, Invalid } from '../src/cms-core.js';
import { ruleOf } from '../src/rolls.js';
import { parseRule, scheduledDates } from '../src/attendance-core.js';
import { openDrive } from '../src/drive.js';
import { builtCopy } from './cms-refresh.mjs';
import { restoreSql } from './cms-restore.mjs';
import { googleLogin } from '../src/google-login.js';
import { applyLive, richText, whenText, youtubeId, hkNow, phase, zhTime, weekGrid, agendaDays } from '../site/lib/live.mjs';
import { render } from '../site/build.mjs';

const BASE = 'https://preview.example', PAGES = render(null);
const SQL = readdirSync(new URL('../migrations/', import.meta.url)).sort().map(f => readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8'));
function d1() {
  const raw = new DatabaseSync(':memory:'); for (const m of SQL) raw.exec(m);
  const plain = r => r === undefined ? null : { ...r };
  const st = (sql, args = []) => ({ bind: (...a) => st(sql, a), first: async () => plain(raw.prepare(sql).get(...args)), all: async () => ({ results: raw.prepare(sql).all(...args).map(plain) }), run: async () => { const r = raw.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; } });
  return { raw, prepare: sql => st(sql), batch: async list => { raw.exec('BEGIN'); try { const out = []; for (const s of list) out.push(await s.run()); raw.exec('COMMIT'); return out; } catch (e) { raw.exec('ROLLBACK'); throw e; } } };
}
function environment() {
  const records = new Map();
  return {
    PREVIEW_PASSWORD_HASH: createHash('sha256').update('test-only').digest('hex'), PREVIEW_SESSION_SECRET: randomBytes(32).toString('hex'), ATTENDANCE_ADMIN_CODE_HASH: 'a'.repeat(32) + ':' + 'b'.repeat(64), ATT_DB: d1(),
    SESSIONS: { idFromName: id => id, get: id => ({ keepCopy: async t => records.set('copy', t), readCopy: async () => records.get('copy') ?? null, create: async e => records.set(id, e), active: async e => records.get(id) === e, revoke: async () => records.delete(id) }) },
    SONGS_FAKE_DRIVE: '1', LETTER_LIMITER: { limit: async () => ({ success: true }) },
    ASSETS: { fetch: async r => { const p = new URL(r.url).pathname.slice(1), html = PAGES[p + (p === '' || p.endsWith('/') ? 'index.html' : '')]; return new Response(html ?? PAGES['404.html'], { status: html ? 200 : 404, headers: { 'Content-Type': 'text/html; charset=utf-8', ETag: '"x"' } }); } },
  };
}
const TEXT = { memberScript: 'member', memberHTML: PAGES['../src/member-index.txt'], editScript: 'edit', editHTML: PAGES['../src/edit-index.txt'], newsHTML: PAGES['../src/news-index.txt'] };
async function client(env, role, person) {
  let cookie = '';
  // role alone = a row from before permissions; perms = a row of now.
  if (person) { env.ATT_DB.raw.prepare("INSERT INTO cms_editors (email_key, email, name, role, perms, created_at) VALUES (?, ?, ?, ?, ?, '')").run(person.name, person.name, person.name, person.role || 'staff', person.perms ? JSON.stringify(person.perms) : null); person.id = env.ATT_DB.raw.prepare('SELECT MAX(id) AS n FROM cms_editors').get().n; }
  if (role === 'staff') env.ATT_DB.raw.prepare("UPDATE settings SET value = ? WHERE key = 'staff_password'").run(JSON.stringify({ salt: 'c'.repeat(32), hash: 'd'.repeat(64), version: 1 }));
  if (role) cookie = (await sessionCookie(env, Date.now(), { role, version: person?.id ?? (role === 'staff' ? 1 : 0) })).split(';')[0];
  return async (method, path, body, headers = {}) => {
    const raw = body instanceof Uint8Array;
    const r = await respond(new Request(BASE + path, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), Origin: BASE, ...(body && !raw ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? raw ? body : JSON.stringify(body) : undefined }), env, TEXT);
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {} return { status: r.status, headers: r.headers, text, json };
  };
}
const add = (c, type, data, key = randomUUID()) => c('POST', '/api/cms/items', { type, data, key });
const day = n => hkNow(Date.now() + n * 86400e3).slice(0, 10);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]), PDF = new TextEncoder().encode('%PDF-1.7 test file');

test('the seeded database draws exactly the committed pages', async () => {
  const env = environment();
  for (const p of ['index.html', 'meetings/index.html', 'activities/index.html', 'notices/index.html', 'notices/weather/index.html', 'contact/index.html', 'about/index.html']) {
    assert.equal(await liveHtml(PAGES[p], env), PAGES[p].replace(/<!--\/?live:[a-z-]+-->/g, ''), p);
  }
});

test('an event is over at its end time in Hong Kong; without one, when its last day is over', () => {
  const at = (hk, d, type = 'event') => phase(type, { start_date: '2027-12-24', start_time: '19:30', ...d }, hk), end = { end_time: '21:30' };
  assert.deepEqual([at('2027-12-24T21:29', end), at('2027-12-24T21:30', end), at('2027-12-24T21:30', end, 'outside')], ['live', 'past', 'past']);
  assert.deepEqual([at('2027-12-24T23:59', {}), at('2027-12-25T00:00', {})], ['live', 'past']);
  assert.deepEqual([at('2027-12-25T22:00', { ...end, end_date: '2027-12-26' }), at('2027-12-26T21:30', { ...end, end_date: '2027-12-26' }), at('2027-12-26T23:59', { end_date: '2027-12-26' })], ['live', 'past', 'live']);
  assert.equal(at(hkNow(Date.UTC(2027, 11, 24, 13, 29)), end), 'live'); assert.equal(at(hkNow(Date.UTC(2027, 11, 24, 13, 30)), end), 'past');
});

test('field rules', () => {
  const bad = (type, d, field) => assert.throws(() => clean(type, d), e => e.field === field, `${type} ${field}`);
  bad('notice', { title: ' ' }, 'title');
  bad('notice', { title: 'a', home: true }, 'home_to');
  bad('notice', { title: 'a', home: true, home_to: '2027-01-01', visibility: 'members' }, 'home');
  bad('notice', { title: 'a', urgent: true }, 'urgent_until');
  bad('notice', { title: 'a', urgent: true, urgent_until: '2027-01-01T10:00', visibility: 'members' }, 'urgent');
  bad('notice', { title: 'a', url: 'javascript:alert(1)' }, 'url');
  bad('event', { title: 'a', start_date: '2027-02-30' }, 'start_date');
  bad('event', { title: 'a', start_date: '2027-02-03', end_date: '2027-02-01' }, 'end_date');
  bad('event', { title: 'a', start_date: '2027-02-03', start_time: '10:00', end_time: '09:00' }, 'end_time');
  bad('event', { title: 'a', start_date: '2027-02-03', youtube: 'https://www.youtube.com/@channel' }, 'youtube');
  bad('meeting', { name: 'a', slots: [{ day: '星期八', time: '10:00' }] }, 'slots');
  assert.equal(clean('notice', { title: ' 標題\t', body: 'a  \r\n\r\n\r\n\r\nb' }).body, 'a\n\nb');
  for (const u of ['https://youtu.be/abcdefghijk?si=1', 'https://www.youtube.com/watch?app=m&v=abcdefghijk', 'https://youtube.com/shorts/abcdefghijk', 'https://m.youtube.com/watch?v=abcdefghijk&t=3']) assert.equal(youtubeId(u), 'abcdefghijk', u);
  assert.equal(youtubeId('https://evil.example/?u=https://youtu.be/abcdefghijk'), '');
  assert.equal(whenText({ start_date: '2027-01-09', start_time: '14:30', end_time: '16:00' }), '2027 年 1 月 9 日（六） 14:30–16:00');
  assert.equal(richText('<b>x</b> 見 https://a.example/?a=1&b=2。\n二\n\n三'), '<p>&lt;b&gt;x&lt;/b&gt; 見 <a href="https://a.example/?a=1&amp;b=2" target="_blank" rel="noopener">https://a.example/?a=1&amp;b=2</a>。<br>二</p><p>三</p>');
  assert.equal(sniff(new TextEncoder().encode('<svg onload=1>')), null);
  assert.equal(normalEmail('Some.One+x@Gmail.com'), 'someone@gmail.com');
  assert.equal(normalEmail('a.b@fhcem-skw.org'), 'a.b@fhcem-skw.org');
});

test('who may edit: 管理員 and listed editors; not 會友, 同工 password, or 只同工; removal is immediate', async () => {
  const env = environment(), person = { name: '幹事', role: 'editor' };
  const [none, member, staff, only, editor, admin] = [await client(env), await client(env, 'member'), await client(env, 'staff'), await client(env, 'google', { name: '同工甲', role: 'staff' }), await client(env, 'google', person), await client(env, 'admin')];
  assert.equal((await none('GET', '/api/cms')).status, 401);
  for (const c of [member, staff, only]) {
    assert.equal((await c('GET', '/api/cms')).status, 403);
    assert.equal((await add(c, 'notice', { title: 'x' })).status, 403);
    assert.equal((await c('GET', '/members/edit/')).headers.get('Location'), '/members/');
    assert.equal((await c('GET', '/members/edit/app.js')).status, 403);
  }
  assert.deepEqual((await only('GET', '/api/session')).json, { authenticated: true, role: 'staff', edit: false });
  assert.deepEqual((await editor('GET', '/api/session')).json, { authenticated: true, role: 'staff', edit: true, types: ['notice', 'event', 'spare', 'outside', 'resource', 'meeting', 'staff', 'weather'] });
  assert.equal((await none('GET', '/members/edit/')).headers.get('Location'), '/login/?next=%2Fmembers%2Fedit%2F');
  assert.equal((await editor('GET', '/members/edit/')).status, 200);
  assert.equal((await editor('GET', '/api/cms/editors')).status, 403);
  assert.equal((await editor('PUT', '/api/cms/settings', { home_max: 5 })).status, 403);
  assert.equal((await admin('PUT', '/api/cms/settings', { home_max: 5 })).status, 200);
  assert.equal((await editor('POST', '/api/cms/items', { type: 'notice', data: { title: 'x' }, key: randomUUID() }, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await add(editor, 'notice', { title: 'x' })).json.item.updated_by, '幹事');
  assert.equal((await admin('GET', '/api/session')).json.changes, 1);
  assert.equal((await editor('PUT', '/api/cms/settings', { admin_seen: 1 })).status, 403);
  await admin('PUT', '/api/cms/settings', { admin_seen: (await admin('GET', '/api/cms/history')).json.versions[0].id });
  assert.equal((await admin('GET', '/api/session')).json.changes, 0);
  assert.equal((await admin('DELETE', '/api/cms/editors', { id: person.id })).status, 200);
  assert.equal((await editor('GET', '/api/cms')).status, 401);
  assert.equal((await editor('GET', '/members/')).status, 302);
  await admin('POST', '/api/cms/editors', { email: 'x@gmail.com', name: '幹事', perms: ['notice'] });
  assert.equal((await editor('GET', '/api/cms')).status, 401); // added again: the old login stays dead
});

test('publish, conflict, remove, restore; repeated create makes one item', async () => {
  const env = environment(), c = await client(env, 'admin'), key = randomUUID();
  const a = (await add(c, 'notice', { title: '第一版' }, key)).json.item;
  assert.equal((await add(c, 'notice', { title: '第一版' }, key)).json.item.id, a.id);
  assert.match((await c('GET', '/notices/')).text, /第一版/);
  const fixed = (await add(c, 'notice', { title: '第一版改' }, key)).json.item; assert.deepEqual([fixed.id, fixed.version, fixed.data.title], [a.id, 2, '第一版改']);
  assert.equal((await c('POST', '/api/cms/restore', { id: a.id, version: 2, to: 1 })).status, 200);
  const b = (await add(c, 'notice', { title: '重送' })).json.item;
  for (let i = 0; i < 2; i++) assert.equal((await c('PUT', '/api/cms/items', { id: b.id, version: 1, data: { title: '重送二' } })).json.item.version, 2);
  env.ATT_DB.raw.prepare('DELETE FROM cms_versions WHERE item_id = ? AND version > 1').run(a.id); env.ATT_DB.raw.prepare('UPDATE cms_items SET version = 1 WHERE id = ?').run(a.id);
  assert.equal((await c('PUT', '/api/cms/items', { id: a.id, version: 1, data: { title: '第二版' } })).json.item.version, 2);
  const lost = await c('PUT', '/api/cms/items', { id: a.id, version: 1, data: { title: '遲了' } });
  assert.equal(lost.status, 409); assert.equal(lost.json.item.data.title, '第二版');
  assert.equal((await c('DELETE', '/api/cms/items', { id: a.id, version: 2 })).json.item.state, 'removed');
  assert.doesNotMatch((await c('GET', '/notices/')).text, /第二版/);
  assert.equal((await c('POST', '/api/cms/restore', { id: a.id, version: 3, to: 1 })).json.item.data.title, '第一版');
  assert.match((await c('GET', '/notices/')).text, /第一版/);
  assert.deepEqual((await c('GET', '/api/cms/history?id=' + a.id)).json.versions.map(v => v.action), ['restore', 'remove', 'edit', 'create']);
  const log = (await c('GET', '/api/cms/history?id=' + a.id)).json.versions; assert.deepEqual(log.map(v => v.before?.title ?? null), ['第二版', '第二版', '第一版', null]); assert.equal(log[0].before_state, 'removed');
  assert.equal((await c('POST', '/api/cms/items', { type: 'weather', data: {}, key: randomUUID() })).status, 400);
});

test('members-only items and files never reach the public', async () => {
  const env = environment(), c = await client(env, 'admin'), open = await client(env), member = await client(env, 'member');
  const up = (await c('POST', '/api/cms/files', PDF, { 'X-File-Name': encodeURIComponent('../程序 表.exe') })).json.file, url = `/files/${up.id}/x`;
  assert.equal(up.name, '.. 程序 表.pdf');
  assert.equal((await open('GET', url)).status, 404); // not published yet
  const n = (await add(c, 'notice', { title: '內部消息', visibility: 'members', files: [{ id: up.id }] })).json.item;
  await add(c, 'event', { title: '內部活動', visibility: 'members', start_date: day(3) });
  for (const p of ['/', '/notices/', '/activities/', '/contact/']) assert.doesNotMatch((await open('GET', p)).text, /內部/, p);
  assert.equal((await open('GET', '/members/news/')).status, 302);
  assert.match((await member('GET', '/members/news/')).text, /內部消息[\s\S]*內部活動/);
  assert.equal((await open('GET', url)).status, 404); assert.equal((await member('GET', url)).status, 200);
  await c('PUT', '/api/cms/items', { id: n.id, version: 1, data: { title: '公開消息', files: [{ id: up.id }] } });
  const r = await open('GET', url); assert.equal(r.status, 200); assert.equal((await open('GET', url, null, { 'If-None-Match': r.headers.get('ETag') })).status, 304); assert.equal(r.headers.get('Content-Type'), 'application/pdf'); assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal((await c('POST', '/api/cms/files', new TextEncoder().encode('<html><script>1</script>'))).status, 415);
  assert.equal((await member('POST', '/api/cms/files', JPG)).status, 403);
  assert.equal((await add(c, 'notice', { title: 'x', images: [{ id: up.id }] })).json.field, 'images'); // a PDF is not a picture
});

test('home cards, dates, urgent banner, past events', async () => {
  const env = environment(), c = await client(env, 'admin'), ids = [];
  for (let i = 1; i <= 4; i++) ids.push((await add(c, 'notice', { title: `消息${i}號`, home: true, home_to: day(2) })).json.item.id);
  await add(c, 'notice', { title: '未到日期', starts: day(2), home: true, home_to: day(5) });
  const cards = async () => [...(await c('GET', '/')).text.matchAll(/消息(\d)號|未到日期/g)].map(m => m[1]);
  assert.deepEqual(await cards(), ['4', '3', '2']);
  await c('PUT', '/api/cms/settings', { home_order: [ids[0], ids[1], ids[2], ids[3]] });
  assert.deepEqual(await cards(), ['1', '2', '3']);
  await add(c, 'event', { title: '昨日活動', start_date: day(-1) }); await add(c, 'event', { title: '明日活動', start_date: day(1), youtube: 'https://youtu.be/abcdefghijk' });
  const acts = await c('GET', '/activities/');
  assert.match(acts.text, /明日活動[\s\S]*youtube-nocookie\.com\/embed\/abcdefghijk[\s\S]*過往活動（1）[\s\S]*昨日活動/); assert.doesNotMatch(acts.text, /暫時未有特別活動/);
  assert.match(acts.headers.get('Content-Security-Policy'), /frame-src https:\/\/www\.youtube-nocookie\.com$/); assert.equal(acts.headers.get('ETag'), null);
  await add(c, 'notice', { title: '取消崇拜', urgent: true, urgent_until: hkNow(Date.now() + 3600e3) }); assert.equal((await add(c, 'notice', { title: '舊警告', urgent: true, urgent_until: hkNow(Date.now() - 60e3) })).json.field, 'urgent_until');
  const old = (await add(c, 'notice', { title: '舊警告', urgent: true, urgent_until: hkNow(Date.now() + 3600e3) })).json.item;
  env.ATT_DB.raw.prepare("UPDATE cms_items SET data = json_set(data, '$.urgent_until', '2026-01-01T00:00') WHERE id = ?").run(old.id);
  assert.equal((await c('PUT', '/api/cms/items', { id: old.id, version: 1, data: { title: '舊警告二', urgent: true, urgent_until: '2026-01-01T00:00' } })).status, 200);
  for (const p of ['/', '/about/', '/credits/', '/no-such-page/', '/members/']) { const t = (await c('GET', p)).text.split('<header')[0]; assert.match(t, /取消崇拜/, p); assert.doesNotMatch(t, /舊警告/); }
});

test('timetable, staff and order changes show; hostile text stays text', async () => {
  const env = environment(), c = await client(env, 'admin'), all = (await c('GET', '/api/cms')).json.items, staff = all.filter(i => i.type === 'staff');
  await add(c, 'meeting', { name: '<img src=x onerror=1>', category: '團契', slots: [{ day: '星期一', time: '19:00' }] });
  const t = (await c('GET', '/meetings/')).text; assert.match(t, /&lt;img src=x/); assert.doesNotMatch(t, /<img src=x/);
  const r = await c('POST', '/api/cms/order', { type: 'staff', ids: staff.map(s => s.id).reverse() }); assert.equal(r.status, 200);
  assert.ok((await c('GET', '/contact/')).text.indexOf(staff.at(-1).data.name) < (await c('GET', '/contact/')).text.indexOf(staff[0].data.name));
  assert.equal((await c('POST', '/api/cms/order', { type: 'staff', ids: [staff[0].id] })).status, 409);
});

test('the time of a 聚會: weeks and months, once a week on one of two days, its rule for 點名', () => {
  const make = d => clean('meeting', { name: '測試團', ...d }), words = d => weekGrid([make(d)]).match(/<small>[^<]*(?=<\/small><\/li>)/g)?.map(x => x.slice(7)) || [];
  const fri = { day: '星期五', time: '20:00' }, sat = { day: '星期六', time: '17:00' }, sun = { day: '星期日', time: '10:30' };
  assert.deepEqual(words({ slots: [{ ...sat, weeks: [3] }, { ...sat, weeks: [1], months: 'even' }], note: '初中' }), ['每月第三週及雙月第一週・初中']);
  assert.deepEqual(words({ slots: [fri, sat], either: true }), ['每週一次，週五或週六', '每週一次，週五或週六']);
  assert.deepEqual(words({ slots: [{ ...fri, weeks: [2] }, { ...sat, weeks: [2] }], either: true }), ['每月第二週・週五或週六', '每月第二週・週五或週六']);
  assert.deepEqual(words({ slots: [{ ...sat, weeks: [5, 4, 3, 2, 1] }, sun] }), []); // all five weeks is every week
  const rule = d => ruleOf(make(d));
  assert.deepEqual(rule({ slots: [fri, sat], either: true }), { weekday: 6, alt: [-1] });
  assert.deepEqual(rule({ slots: [sun, sat], either: true }), { weekday: 0, alt: [-1] });
  assert.deepEqual(rule({ slots: [fri, sat] }), [{ weekday: 5 }, { weekday: 6 }]);
  assert.deepEqual(rule({ slots: [sun, { ...sun, time: '12:00' }] }), { weekday: 0 }); // two services on one day are one roll call
  assert.deepEqual(rule({ slots: [{ ...sat, weeks: [1], months: 'odd' }] }), { weekday: 6, weeks: [1], months: [1, 3, 5, 7, 9, 11] });
  for (const day of [fri, sat, sun]) for (const other of [fri, sat, sun, { day: '星期二', time: '10:00' }]) if (day !== other) assert.ok(parseRule(rule({ slots: [day, other], either: true })));
  assert.deepEqual(scheduledDates(rule({ slots: [{ ...sat, weeks: [3] }, { ...sat, weeks: [1], months: 'even' }] }), '2027-02'), ['2027-02-06', '2027-02-20']);
  const wrong = d => { try { make(d); } catch (e) { assert.ok(e instanceof Invalid); return e.all.map(x => x.field); } return []; };
  assert.deepEqual(wrong({ slots: [{ ...sat, weeks: [] }] }), ['slots']); assert.deepEqual(wrong({ slots: [{ ...sat, months: 'odd' }] }), ['slots']); assert.deepEqual(wrong({ roll: 'headcount' }), ['slots']);
  assert.deepEqual(wrong({ slots: [{ ...fri, weeks: [1] }, sat], either: true }), ['slots']); assert.deepEqual(wrong({ slots: [sat], roll: 'x' }), ['roll']);
  assert.equal(make({ slots: [sat], either: true }).either, false); assert.equal(make({ slots: [sat], roll: 'none', report: 'x' }).report, ''); assert.equal(make({ slots: [sat], roll: 'headcount', report: '測試團' }).report, '');
});

test('團契點名 follows 聚會時間: add, change, remove, restore; a refused save changes nothing', async () => {
  const env = environment(), c = await client(env, 'admin'), raw = env.ATT_DB.raw, today = day(0);
  const group = id => { const g = raw.prepare('SELECT * FROM groups WHERE item_id = ?').get(id); return g && { ...g }; }, all = () => raw.prepare('SELECT * FROM groups ORDER BY id').all().map(g => ({ ...g }));
  const items = (await c('GET', '/api/cms')).json.items.filter(i => i.type === 'meeting'), named = n => items.find(i => i.name === n);
  // As it is after the migration: the 16 groups are linked, and saving without a change alters none of them.
  assert.equal(items.filter(i => i.data.roll !== 'none').length, 16); const before = all(); assert.equal(before.length, 16);
  for (const i of items) { assert.deepEqual(clean('meeting', i.data), clean('meeting', clean('meeting', i.data))); assert.equal((await c('PUT', '/api/cms/items', { id: i.id, version: 1, data: i.data })).status, 200, i.name); }
  assert.deepEqual(all(), before);

  const slots = [{ day: '星期四', time: '20:00', weeks: [2, 4] }], key = randomUUID(), a = (await add(c, 'meeting', { name: '新團契', slots, roll: 'fellowship' }, key)).json.item;
  assert.deepEqual([group(a.id).name, group(a.id).kind, group(a.id).rule, group(a.id).since, group(a.id).active, group(a.id).sort], ['新團契', 'fellowship', '{"weekday":4,"weeks":[2,4]}', today, 1, 170]);
  await add(c, 'meeting', { name: '新團契', slots, roll: 'fellowship' }, key); assert.equal(all().length, 17);
  const put = async (id, data, version) => c('PUT', '/api/cms/items', { id, version: version ?? (await c('GET', '/api/cms')).json.items.find(i => i.id === id).version, data });
  raw.prepare("UPDATE groups SET since = '2026-01-01' WHERE item_id = ?").run(a.id);
  // Another time or name keeps the past; another day starts again from today.
  await put(a.id, { ...a.data, name: '新團', slots: [{ ...slots[0], time: '19:30' }], report: '新團(月訊)' }); assert.deepEqual([group(a.id).name, group(a.id).since], ['新團(月訊)', '2026-01-01']);
  assert.equal((await put(a.id, { ...a.data, slots: [{ day: '星期三', time: '19:30' }] }, 1)).status, 409); assert.equal(group(a.id).rule, '{"weekday":4,"weeks":[2,4]}');
  await put(a.id, { ...a.data, slots: [{ day: '星期三', time: '19:30' }] }); assert.deepEqual([group(a.id).rule, group(a.id).since], ['{"weekday":3}', today]);
  // 不用點名 and 移除 only put it out of use; the names and records stay.
  raw.prepare("INSERT INTO members (group_id, display_name, created_at, updated_at) VALUES (?, '阿明', '', '')").run(group(a.id).id); raw.prepare("UPDATE groups SET since = '2026-01-01', link_hash = 'x' WHERE item_id = ?").run(a.id);
  await put(a.id, { ...a.data, roll: 'none' }); assert.equal(group(a.id).active, 0);
  await put(a.id, { ...a.data, slots: [{ day: '星期三', time: '19:30' }], roll: 'headcount' }); assert.deepEqual([group(a.id).active, group(a.id).kind, group(a.id).since, group(a.id).link_hash], [1, 'headcount', today, 'x']);
  const paul = named('保羅團'); assert.equal((await c('DELETE', '/api/cms/items', { id: paul.id, version: 2 })).status, 200); assert.deepEqual([group(paul.id).id, group(paul.id).active], ['paul', 0]);
  assert.equal((await c('POST', '/api/cms/restore', { id: paul.id, version: 3, to: 3 })).status, 200); assert.deepEqual([group(paul.id).id, group(paul.id).active, group(paul.id).since], ['paul', 1, today]);
  // A version from before 點名 was part of a 聚會 keeps the present choice.
  raw.prepare("UPDATE cms_versions SET data = json_remove(data, '$.roll', '$.report', '$.either') WHERE item_id = ? AND version = 1").run(paul.id);
  await c('POST', '/api/cms/restore', { id: paul.id, version: 4, to: 1 }); assert.deepEqual([group(paul.id).active, group(paul.id).kind], [1, 'fellowship']);
  // A new one records names or only numbers, as most of the others do.
  assert.equal(group(a.id).record_mode, 'names'); raw.prepare("UPDATE groups SET record_mode = 'count' WHERE kind = 'fellowship' AND id <> 'paul'").run();
  const b = (await add(c, 'meeting', { name: '另一團契', slots, roll: 'fellowship' })).json.item; assert.deepEqual([group(b.id).record_mode, group(b.id).kind, group(paul.id).record_mode], ['count', 'fellowship', 'names']);
  // Nothing else touches the groups.
  const now = all(); await add(c, 'notice', { title: '通告' }); await c('POST', '/api/cms/order', { type: 'meeting', ids: (await c('GET', '/api/cms')).json.items.filter(i => i.type === 'meeting' && i.state === 'active').map(i => i.id).reverse() }); assert.deepEqual(all(), now);
});

test('寫信給我們: anyone may send, only 來信 may read; checked, kept once, limited, gone after a year', async () => {
  const env = environment(), [none, member, staff, office, notices, admin] = [await client(env), await client(env, 'member'), await client(env, 'staff'), await client(env, 'google', { name: '幹事', perms: ['letters'] }), await client(env, 'google', { name: '通告', perms: ['notice'] }), await client(env, 'admin')];
  const letter = { name: ' 陳 小姐 ', contact: 'chan@example.com', subject: '', body: '第一行\r\n\r\n\r\n\r\n<b>第二行</b>', key: randomUUID() }, send = (more = {}, headers) => none('POST', '/api/letters', { ...letter, key: randomUUID(), ...more }, headers);
  const first = await send({ key: letter.key }); assert.equal(first.status, 201); assert.deepEqual(first.json, { sent: true }); assert.equal(first.headers.get('Cache-Control'), 'no-store');
  assert.equal((await send({ key: letter.key })).status, 201); // the same letter once more, after a broken connection
  assert.equal(env.ATT_DB.raw.prepare('SELECT COUNT(*) AS n FROM letters').get().n, 1);
  // What is wrong is named, all at once.
  assert.deepEqual((await send({ name: '', contact: 'abc', body: ' ' })).json.all.map(x => x.field), ['name', 'contact', 'body']);
  assert.deepEqual((await send({ subject: 'x'.repeat(81), body: 'x'.repeat(2001), name: 5 })).json.all.map(x => x.field), ['name', 'subject', 'body']);
  for (const contact of ['9123 4567', '+852 9123-4567', '(852) 2560 9640', 'a.b+c@mail.example.org']) assert.equal((await send({ contact })).status, 201, contact);
  for (const contact of ['1234567', 'a@b', 'a b@example.com', 'a@example.com?bcc=x@example.com', 'javascript:alert(1)', '9123 4567 or mail']) assert.equal((await send({ contact })).status, 400, contact);
  // Not from this site, not JSON, too long, or a box filled in that people do not see: nothing is kept.
  const n = () => env.ATT_DB.raw.prepare('SELECT COUNT(*) AS n FROM letters').get().n, before = n();
  assert.deepEqual([(await send({}, { Origin: 'https://evil.example' })).status, (await send({}, { 'Content-Type': 'text/plain' })).status, (await send({ body: 'x'.repeat(20000) })).status, (await send({ website: 'x' })).status, (await send({ key: 'x' })).status, (await none('GET', '/api/letters')).status], [403, 415, 400, 400, 400, 405]);
  env.LETTER_LIMITER.limit = async () => ({ success: false }); assert.equal((await send()).status, 429); env.LETTER_LIMITER.limit = async () => ({ success: true });
  assert.equal(n(), before);
  // Reading: only with the permission; the count is in the login answer.
  for (const [c, status] of [[none, 401], [member, 403], [staff, 403], [notices, 403]]) { assert.equal((await c('GET', '/api/cms/letters')).status, status); assert.equal((await c('GET', '/api/session')).json.letters, undefined); }
  assert.deepEqual((await office('GET', '/api/session')).json, { authenticated: true, role: 'member', edit: true, types: [], letters: 5 });
  const list = (await office('GET', '/api/cms/letters')).json, mine = list.letters.at(-1); assert.equal(list.new, 5); assert.equal(list.more, false);
  assert.deepEqual([mine.name, mine.body, mine.email, 'send_key' in mine], ['陳 小姐', '第一行\n\n<b>第二行</b>', true, false]);
  assert.equal((await office('GET', '/api/cms')).json.letters, 5); assert.equal((await notices('GET', '/api/cms')).json.letters, undefined);
  assert.equal((await office('PUT', '/api/cms/letters', { id: mine.id, state: 'done' })).json.new, 4);
  const done = (await office('GET', '/api/cms/letters?state=done')).json.letters; assert.deepEqual([done.length, done[0].done_by], [1, '幹事']);
  assert.equal((await office('PUT', '/api/cms/letters', { id: mine.id, state: 'new' })).json.new, 5);
  assert.equal((await notices('DELETE', '/api/cms/letters', { id: mine.id })).status, 403); assert.equal((await office('DELETE', '/api/cms/letters', { id: mine.id })).json.new, 4);
  // At most 100 in a day; the visitor is told that it was not sent.
  const put = env.ATT_DB.raw.prepare("INSERT INTO letters (at, name, contact, subject, body, send_key) VALUES (?, 'a', 'b', '', 'c', ?)"), ago = d => new Date(Date.now() - d * 86400e3).toISOString();
  for (let i = 0; i < 95; i++) put.run(ago(0.5), 'k' + i); assert.equal((await send()).status, 201); assert.equal((await send()).status, 503);
  // 30 at a time.
  const page = (await admin('GET', '/api/cms/letters')).json; assert.deepEqual([page.letters.length, page.more], [30, true]);
  assert.ok((await admin('GET', '/api/cms/letters?before=' + page.letters.at(-1).id)).json.letters[0].id < page.letters.at(-1).id);
  // The night after a year; other content is not changed by it.
  put.run(ago(366), 'old'); put.run(ago(364), 'young'); await cmsNightly(env); const keys = env.ATT_DB.raw.prepare('SELECT send_key FROM letters').all().map(r => r.send_key); assert.ok(!keys.includes('old') && keys.includes('young'));
});

test('a letter also goes to the church mailbox once, ready to be answered; a failure loses nothing and is shown', async () => {
  const env = environment(), mails = []; let broken = ''; env.CHURCH_MAIL = { send: async m => { if (broken) throw Object.assign(new Error('x'), { code: broken }); mails.push(m); return { messageId: '1' }; } };
  const none = await client(env), office = await client(env, 'google', { name: '幹事', perms: ['letters'] }), notices = await client(env, 'google', { name: '通告', perms: ['notice'] });
  const letter = { name: '陳小姐', contact: 'chan@example.com', subject: '查詢受洗', body: '第一行\n\n第二行' }, send = more => none('POST', '/api/letters', { ...letter, key: randomUUID(), ...more }), start = async c => (await c('GET', '/api/cms')).json;
  const key = randomUUID(); assert.equal((await send({ key })).status, 201); assert.equal((await send({ key })).status, 201); assert.equal((await send({ name: '' })).status, 400); assert.equal(mails.length, 1);
  const [first] = mails; assert.deepEqual([first.to, first.from.email, first.replyTo, first.subject], ['fhcem@yahoo.com.hk', 'website@notice.fhcem-skw.org', letter.contact, '網站來信：查詢受洗']);
  // The visitor's words are all there, after the site's own; there is no HTML to break out of.
  const [own, theirs] = first.text.split('以下由訪客填寫'); for (const v of Object.values(letter)) assert.ok(theirs.includes(v) && !own.includes(v), v);
  assert.ok(own.includes(BASE + '/members/edit/#/letters') && own.includes('直接回覆')); assert.equal(first.html, undefined);
  // A phone number cannot be answered by e-mail.
  assert.equal((await send({ contact: '9123 4567', subject: '' })).status, 201); assert.equal('replyTo' in mails[1], false); assert.equal(mails[1].subject, '網站來信：陳小姐'); assert.match(mails[1].text, /不要回覆這封電郵/); assert.ok(!mails[1].text.includes('主題：'));
  assert.equal((await send({ contact: '陳chan@example.com' })).status, 400);
  // Not sent: the visitor and the letter are not affected. People who read 來信 are told while there is one to answer.
  broken = 'E_RECIPIENT_PLAN_RESTRICTED'; assert.equal((await send()).status, 201); let s = await start(office); assert.equal(s.letters, 3); assert.equal(s.mail_failed.unconfirmed, true); assert.match(s.mail_failed.at, /^\d{4}-/); assert.equal((await start(notices)).mail_failed, undefined);
  broken = 'E_DELIVERY_FAILED'; assert.equal((await send()).status, 201); assert.equal((await start(office)).mail_failed.unconfirmed, false);
  for (const l of (await office('GET', '/api/cms/letters')).json.letters) await office('PUT', '/api/cms/letters', { id: l.id, state: 'done' }); s = await start(office); assert.deepEqual([s.letters, s.mail_failed], [0, undefined]);
  broken = ''; assert.equal((await send()).status, 201); assert.deepEqual([(await start(office)).mail_failed, mails.length], [undefined, 3]);
  // Ten in a day (two of them were not sent); the tenth says that it is the last.
  for (let i = 0; i < 7; i++) assert.equal((await send()).status, 201);
  assert.equal(mails.length, 8); assert.deepEqual(mails.map(m => m.text.includes('暫不寄到信箱')), [...Array(7).fill(false), true]);
  // The binding itself can reach no other address.
  const set = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '')); assert.deepEqual(set.send_email, [{ name: 'CHURCH_MAIL', destination_address: first.to }]);
});

test('preview shows the unsaved change, keeps nothing and has no scripts', async () => {
  const env = environment(), c = await client(env, 'admin');
  const r = (await c('POST', '/api/cms/preview', { type: 'event', data: { title: '預覽活動', start_date: day(2) } })).json;
  assert.match(r.html, /預覽活動/); assert.doesNotMatch(r.html, /<script/); assert.equal(r.path, '/activities/');
  assert.doesNotMatch((await c('GET', '/activities/')).text, /預覽活動/);
});

test('a database outage leaves the committed page', async () => {
  const env = environment(), c = await client(env); env.ATT_DB.raw.exec('DROP TABLE cms_settings'); const log = console.error; console.error = () => {};
  const r = await c('GET', '/meetings/'); console.error = log; assert.equal(r.status, 200); assert.match(r.text, /主日崇拜/);
  assert.equal(applyLive('a<!--live:unknown-->b<!--/live:unknown-->', { rows: [], settings: {}, now: 0 }), 'a<!--live:unknown-->b<!--/live:unknown-->');
});

test('Google login: listed people only, tied to one Google account', async () => {
  const env = environment(), admin = await client(env, 'admin');
  const start = () => googleLogin(new Request(BASE + '/api/auth/google/start'), env);
  assert.equal((await start()).status, 503); assert.doesNotMatch((await admin('GET', '/login/')).text, /用 Google 帳戶登入/);
  Object.assign(env, { GOOGLE_LOGIN: 'on', GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'cs' }); assert.match((await admin('GET', '/login/')).text, /用 Google 帳戶登入/);
  await admin('POST', '/api/cms/editors', { email: 'Clerk.One@gmail.com', name: '幹事', perms: ['event'] });
  const attempt = async (over = {}, state) => {
    const s = await start(), to = new URL(s.headers.get('Location')), cookie = s.headers.get('Set-Cookie').split(';')[0];
    const claims = { aud: 'cid', iss: 'https://accounts.google.com', exp: Date.now() / 1000 + 600, nonce: to.searchParams.get('nonce'), email: 'clerkone@gmail.com', email_verified: true, sub: 's1', ...over };
    return googleLogin(new Request(`${BASE}/api/auth/google/callback?code=c&state=${state || to.searchParams.get('state')}`, { headers: { Cookie: cookie } }), env, { fetcher: async () => Response.json({ id_token: 'h.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.s' }) });
  };
  assert.equal((await attempt({ email: 'other@gmail.com' })).status, 403);
  for (const o of [{ aud: 'x' }, { nonce: 'x' }, { email_verified: false }, { exp: 1 }, { iss: 'https://evil.example' }]) assert.equal((await attempt(o)).status, 400);
  assert.equal((await attempt({}, 'wrong')).status, 400);
  const ok = await attempt(), session = ok.headers.getSetCookie().find(c => c.startsWith('__Host-fhcem_preview=')); assert.equal(ok.status, 200);
  assert.equal((await respond(new Request(BASE + '/api/cms', { headers: { Cookie: session.split(';')[0] } }), env, TEXT)).status, 200);
  assert.equal((await attempt({ sub: 's2' })).status, 403);
});

test('the permission list: known keys, templates, shared passwords and old rows', () => {
  assert.equal(PERMS.length, 14); assert.deepEqual([...CONTENT, ...LIBRARY, ...TOOLS, 'people'], PERMS.map(p => p.key));
  assert.deepEqual(tidyPerms(['songs', 'x', 'urgent', 'songs']), ['notice', 'urgent', 'songs']); assert.deepEqual(tidyPerms(['admin', 'songs']), ['admin']); assert.deepEqual(tidyPerms('admin'), []);
  assert.deepEqual(TEMPLATES.map(t => t.name), ['網站管理員', '幹事', '傳道同工', '執事', '週刊及錄音', '詩歌', '點名']);
  for (const t of TEMPLATES) { assert.deepEqual(tidyPerms(t.perms), t.perms, t.name); assert.ok(!t.perms.includes('people')); }
  for (const p of PERMS) { assert.equal(can({ role: 'member' }, p.key), false); assert.equal(can({ role: 'staff' }, p.key), TOOLS.includes(p.key)); assert.equal(can({ role: 'admin' }, p.key), true); assert.equal(can(false, p.key), false); }
  assert.deepEqual([['admin'], TOOLS, ['songs'], CONTENT].map(roleFor), ['admin', 'staff', 'member', 'member']);
  // 來信 is personal: a row from before permissions does not get it by itself, and is still 編輯 for an older version.
  const old = rowPerms({ role: 'editor' }); assert.deepEqual(TEMPLATES[1].perms.filter(k => !old.includes(k)), ['letters']); assert.deepEqual([old, TEMPLATES[1].perms, TOOLS].map(oldRole), ['editor', 'editor', 'staff']);
});

test('each permission opens its own part only', async () => {
  const env = environment(), admin = await client(env, 'admin'), as = (name, perms) => client(env, 'google', { name, perms });
  const [events, banner, songs, book, media, chief] = [await as('活動員', ['event']), await as('執事', ['notice', 'urgent', 'event', 'extra']), await as('領詩', ['songs']), await as('點名員', ['attendance']), await as('週刊員', ['weekly']), await as('主管', ['admin'])];
  assert.deepEqual((await events('GET', '/api/session')).json, { authenticated: true, role: 'member', edit: true, types: ['event'] });
  assert.deepEqual((await songs('GET', '/api/session')).json, { authenticated: true, role: 'member', edit: false });
  assert.equal((await chief('GET', '/api/session')).json.role, 'admin');
  const n = (await add(admin, 'notice', { title: '普通通告' })).json.item, seen = (await events('GET', '/api/cms')).json;
  assert.deepEqual(Object.keys(seen.types), ['event']); assert.doesNotMatch(JSON.stringify(seen), /普通通告/); assert.equal(seen.backup, undefined); assert.equal(seen.unseen, undefined);
  assert.equal((await add(events, 'event', { title: '活動甲', start_date: day(3) })).status, 201);
  assert.equal((await add(events, 'notice', { title: 'x' })).status, 403);
  for (const [m, p, b] of [['PUT', 'items', { id: n.id, version: 1, data: { title: 'x' } }], ['DELETE', 'items', { id: n.id, version: 1 }], ['POST', 'restore', { id: n.id, version: 1, to: 1 }], ['POST', 'preview', { type: 'notice', data: { title: 'x' } }], ['GET', 'history?id=' + n.id], ['POST', 'order', { type: 'staff', ids: [] }], ['GET', 'editors'], ['POST', 'editors', {}], ['POST', 'templates', {}]]) assert.equal((await events(m, '/api/cms/' + p, b)).status, 403, m + ' ' + p);
  assert.doesNotMatch((await events('GET', '/api/cms/history')).text, /普通通告/);
  for (const c of [songs, book, media]) { assert.equal((await c('GET', '/api/cms')).status, 403); assert.equal((await c('POST', '/api/cms/files', JPG)).status, 403); assert.equal((await c('GET', '/members/edit/')).status, 302); }
  assert.equal((await songs('GET', '/api/songs/list')).json.can.edit, true); assert.equal((await book('GET', '/api/songs/list')).json.can.edit, false);
  assert.equal((await book('GET', '/api/attendance/me')).json.role.role, 'staff'); assert.deepEqual([(await songs('GET', '/api/attendance/me')).json.role, (await songs('GET', '/api/attendance/me')).json.member], [null, true]);
  assert.equal((await media('GET', '/api/library/list?type=weekly')).json.can.edit, true); assert.equal((await media('GET', '/api/library/list?type=sermon')).json.can.edit, false);
  // 奉獻明細表 is stored as a 月訊: its month is not 「最新月訊」, and whoever uploads 月訊 uploads it.
  for (const [day, label] of [['2026-10-01', ''], ['2026-11-01', '奉獻明細表']]) env.ATT_DB.raw.prepare("INSERT INTO library_items (type, day, label, state, version, created_at, updated_at, updated_by) VALUES ('monthly', ?, ?, 'active', 1, '', '', 'x')").run(day, label);
  const issues = await as('月訊員', ['notice', 'monthly']); assert.deepEqual((await issues('GET', '/api/cms')).json.library, [{ type: 'monthly', day: '2026-10-01' }]);
  assert.equal((await issues('GET', '/api/library/list?type=offering')).json.can.edit, true); assert.equal((await media('GET', '/api/library/list?type=offering')).json.can.edit, false);
  assert.equal((await chief('PUT', '/api/cms/settings', { home_max: 4 })).status, 200); assert.equal((await chief('GET', '/api/attendance/me')).json.role.role, 'admin'); assert.equal((await chief('GET', '/api/updates')).json.can.edit, true);
  assert.equal((await add(banner, 'notice', { title: '停止聚會', urgent: true, urgent_until: hkNow(Date.now() + 3600e3) })).status, 201);
});

test('the 緊急橫額 is started, changed and ended only with its own permission', async () => {
  const env = environment(), admin = await client(env, 'admin'), c = await client(env, 'google', { name: '通告員', perms: ['notice'] }), soon = hkNow(Date.now() + 3600e3), later = hkNow(Date.now() + 7200e3);
  assert.equal((await add(c, 'notice', { title: 'x', urgent: true, urgent_until: soon })).json.error, 'urgent_only');
  const n = (await add(c, 'notice', { title: '甲' })).json.item, u = (await add(admin, 'notice', { title: '橫額', urgent: true, urgent_until: soon })).json.item;
  assert.deepEqual([u.banner, u.locked, u.phase, u.link], [true, false, 'live', `/notices/#item-${u.id}`]);
  assert.equal((await c('PUT', '/api/cms/items', { id: n.id, version: 1, data: { title: '甲', urgent: true, urgent_until: later } })).json.error, 'urgent_only');
  for (const [m, p, b] of [['PUT', 'items', { data: { title: '改' } }], ['PUT', 'items', { data: { title: '橫額', urgent: true, urgent_until: later } }], ['DELETE', 'items', {}], ['POST', 'restore', { to: 1 }]]) assert.equal((await c(m, '/api/cms/' + p, { id: u.id, version: 1, ...b })).json.error, 'urgent_only', m);
  assert.equal((await c('GET', '/api/cms')).json.items.find(i => i.id === u.id).locked, true);
  assert.equal((await admin('PUT', '/api/cms/items', { id: u.id, version: 1, data: { title: '橫額' } })).status, 200); // ended: now an ordinary notice
  assert.equal((await c('POST', '/api/cms/restore', { id: u.id, version: 2, to: 1 })).json.error, 'urgent_only');
  assert.equal((await c('PUT', '/api/cms/items', { id: u.id, version: 2, data: { title: '改了' } })).status, 200);
});

test('准許名單: who may add whom, and every change is recorded without addresses', async () => {
  const env = environment(), admin = await client(env, 'admin'), helper = await client(env, 'google', { name: '小組長', perms: ['notice', 'people'] }), other = { name: '另一位', perms: ['songs', 'people'] }, chief = { name: '主管', perms: ['admin'] };
  await client(env, 'google', other); await client(env, 'google', chief);
  const post = (c, b) => c('POST', '/api/cms/editors', b), list = async c => (await c('GET', '/api/cms/editors')).json, find = (l, name) => l.editors.find(e => e.name === name);
  const made = await post(helper, { email: 'New.Person@gmail.com', name: '新同工', perms: ['songs', 'attendance'], templates: ['songs', 'rollcall'] }); assert.equal(made.status, 200);
  const p = find(made.json, '新同工'); assert.deepEqual([p.label, p.added_by, p.perms, p.may], ['詩歌＋點名', '小組長', ['attendance', 'songs'], true]);
  assert.equal(env.ATT_DB.raw.prepare('SELECT role FROM cms_editors WHERE id = ?').get(p.id).role, 'staff'); // for an older version of the site
  assert.deepEqual(made.json.templates.map(t => t.id).includes('admin'), false); assert.equal((await list(admin)).templates[0].id, 'admin');
  // more than their own permissions, but never 網站管理員 or the permission to add people
  assert.equal((await post(helper, { id: p.id, name: '新同工', perms: ['songs', 'attendance', 'event'], templates: ['songs', 'rollcall'] })).json.editors.find(e => e.id === p.id).label, '詩歌＋點名（已調整）');
  for (const perms of [['admin'], ['songs', 'people']]) { assert.equal((await post(helper, { id: p.id, name: '新同工', perms })).json.error, 'admin_only'); assert.equal((await post(helper, { email: 'z@gmail.com', name: 'z', perms })).status, 403); }
  const me = find(await list(helper), '小組長'), o = find(await list(helper), '另一位'), a = find(await list(helper), '主管'); assert.deepEqual([me.me, me.may, o.may, a.may], [true, false, true, false]);
  assert.equal((await post(helper, { id: me.id, name: '小組長', perms: ['notice', 'people', 'event'] })).json.error, 'own_account'); assert.equal((await helper('DELETE', '/api/cms/editors', { id: me.id })).status, 403);
  assert.equal((await post(helper, { id: o.id, name: '另一位', perms: ['songs'] })).json.error, 'admin_only'); assert.equal((await post(helper, { id: o.id, name: '另一位', perms: ['songs', 'weekly', 'people'] })).status, 200);
  assert.equal((await post(helper, { id: a.id, name: '主管', perms: ['songs'] })).status, 403); assert.equal((await helper('DELETE', '/api/cms/editors', { id: a.id })).json.error, 'admin_only');
  // what is wrong is listed together; an address already there is not changed silently
  assert.deepEqual((await post(admin, { email: 'x', name: '新同工', perms: [] })).json.all.map(x => x.field), ['name', 'email', 'perms']);
  assert.match((await post(admin, { email: 'newperson@googlemail.com', name: '別名', perms: ['songs'] })).json.message, /已在名單上（新同工）/);
  assert.equal((await post(admin, { id: 999, name: 'x', perms: ['songs'] })).status, 404);
  assert.equal((await post(admin, { id: o.id, name: '另一位', perms: ['songs'] })).status, 200); assert.equal((await helper('DELETE', '/api/cms/editors', { id: p.id })).status, 200);
  const { log } = await list(admin); assert.deepEqual(log.map(l => [l.by, l.action, l.what]), [['小組長', 'remove', '新同工'], ['網站管理員', 'edit', '另一位'], ['小組長', 'edit', '另一位'], ['小組長', 'edit', '新同工'], ['小組長', 'add', '新同工']]);
  assert.equal(log.at(-1).after.id, p.id); assert.deepEqual(log[0].before.perms, ['event', 'attendance', 'songs']); assert.doesNotMatch(JSON.stringify(log), /@/);
  assert.equal((await admin('GET', '/api/session')).json.changes, 4); await admin('PUT', '/api/cms/settings', { people_seen: log[0].id }); assert.equal((await admin('GET', '/api/session')).json.changes, 0);
});

test('自訂範本: 管理員 only; deleting one changes nobody', async () => {
  const env = environment(), admin = await client(env, 'admin'), helper = await client(env, 'google', { name: '小組長', perms: ['people'] });
  assert.equal((await helper('POST', '/api/cms/templates', { name: '主日學', perms: ['meeting'] })).status, 403);
  const t = (await admin('POST', '/api/cms/templates', { name: '主日學', perms: ['meeting', 'people'] })).json.templates.at(-1); assert.deepEqual([t.name, t.own, t.perms], ['主日學', true, ['meeting']]);
  assert.equal((await admin('POST', '/api/cms/templates', { name: '幹事', perms: ['meeting'] })).json.field, 'template'); assert.equal((await admin('POST', '/api/cms/templates', { name: '空', perms: [] })).status, 400);
  await admin('POST', '/api/cms/editors', { email: 'a@gmail.com', name: '甲', perms: ['meeting', 'songs'], templates: [t.id, 'songs'] });
  assert.equal((await admin('GET', '/api/cms/editors')).json.editors.at(-1).label, '詩歌＋主日學');
  // Another name: the accounts that use it show it; not a name that is taken.
  const other = (await admin('POST', '/api/cms/templates', { name: '另一個', perms: ['songs'] })).json.templates.at(-1), rename = (id, name) => admin('POST', '/api/cms/templates', { id, name });
  assert.equal((await rename(t.id, '兒童主日學')).json.editors.at(-1).label, '詩歌＋兒童主日學'); assert.deepEqual((await rename(t.id, '兒童主日學')).json.templates.find(x => x.id === t.id).perms, ['meeting']);
  for (const [id, name, status] of [[t.id, '幹事', 400], [t.id, '另一個', 400], [t.id, ' ', 400], ['office', '新名', 404]]) assert.equal((await rename(id, name)).status, status, name); assert.equal((await helper('POST', '/api/cms/templates', { id: t.id, name: '甲' })).status, 403);
  await admin('DELETE', '/api/cms/templates', { id: other.id });
  const left = (await admin('DELETE', '/api/cms/templates', { id: t.id })).json; assert.equal(left.templates.length, 7); assert.deepEqual(left.editors.at(-1).perms, ['meeting', 'songs']);
});

test('an order is one line in 修改紀錄, and an open form can still be saved', async () => {
  const env = environment(), c = await client(env, 'admin'), items = async type => (await c('GET', '/api/cms')).json.items.filter(i => i.type === type), staff = await items('staff'), ids = staff.map(s => s.id);
  await c('POST', '/api/cms/order', { type: 'staff', ids: [...ids].reverse() }); await c('POST', '/api/cms/order', { type: 'staff', ids: [...ids].reverse() });
  const h = (await c('GET', '/api/cms/history')).json; assert.equal(h.versions.length, 27); assert.equal(h.orders.length, 1); assert.deepEqual([h.orders[0].what, h.orders[0].before[0].id, h.orders[0].after[0].id], ['staff', ids[0], ids.at(-1)]);
  assert.equal((await c('PUT', '/api/cms/items', { id: ids[0], version: 1, data: { ...staff[0].data, role: '主任' } })).status, 200); assert.equal((await items('staff')).at(-1).data.role, '主任');
  assert.equal((await c('POST', '/api/cms/order', { type: 'staff', ids: ids.slice(1) })).json.error, 'list_changed');
  const [a, b] = [(await add(c, 'notice', { title: '甲', home: true, home_to: day(2) })).json.item.id, (await add(c, 'event', { title: '乙', start_date: day(1), home: true })).json.item.id];
  assert.deepEqual((await c('GET', '/api/cms')).json.home.map(x => [x.id, x.type, x.name]), [[b, 'event', '乙'], [a, 'notice', '甲']]);
  await c('PUT', '/api/cms/settings', { home_order: [a, b] }); await c('PUT', '/api/cms/settings', { home_order: [a, b] }); assert.deepEqual((await c('GET', '/api/cms/history')).json.orders.map(o => o.what), ['home', 'staff']);
  const only = await client(env, 'google', { name: '同工員', perms: ['meeting'] }); assert.equal((await only('PUT', '/api/cms/settings', { home_order: [b, a] })).status, 403); assert.deepEqual((await only('GET', '/api/cms/history')).json.orders, []);
  // a night with only a new order still makes a copy
  const up = [], drive = { ...openDrive(env), upload: async (p, n) => { up.push(n); } }; await cmsNightly(env, { drive }); assert.equal((await cmsNightly(env, { drive })).exported, false);
  await c('POST', '/api/cms/order', { type: 'staff', ids }); assert.equal((await cmsNightly(env, { drive })).exported, true); assert.equal(up.length, 2);
});

test('修改紀錄 comes in parts, each with the orders of its own time', async () => {
  const env = environment(), c = await client(env, 'admin'), raw = env.ATT_DB.raw, n = (await add(c, 'notice', { title: 'v1' })).json.item, at = i => new Date(Date.now() + i * 1000).toISOString();
  for (let i = 2; i <= 61; i++) raw.prepare("INSERT INTO cms_versions (item_id, version, type, data, state, action, at, by) VALUES (?, ?, 'notice', ?, 'active', 'edit', ?, 'x')").run(n.id, i, JSON.stringify({ title: 'v' + i }), at(i));
  for (const [i, what] of [[5.5, 'staff'], [40.5, 'meeting'], [70, 'home']]) raw.prepare("INSERT INTO cms_log (at, by, kind, action, what, before, after) VALUES (?, 'x', 'order', 'order', ?, '[]', '[]')").run(at(i), what);
  const one = (await c('GET', '/api/cms/history')).json, two = (await c('GET', `/api/cms/history?before=${one.next.before}&until=${encodeURIComponent(one.next.until)}`)).json;
  assert.deepEqual([one.versions.length, one.more, one.orders.map(o => o.what)], [50, true, ['home', 'meeting']]); assert.deepEqual([two.versions.length, two.next, two.orders.map(o => o.what)], [38, null, ['staff']]);
});

test('every problem in a form is returned together, in the order of the form', async () => {
  const env = environment(), c = await client(env, 'admin');
  const r = await add(c, 'event', { title: '', start_date: day(3), end_date: day(1), url: 'x', signup: 'abc', images: 'x' }); assert.equal(r.status, 400);
  assert.deepEqual(r.json.all.map(x => x.field), ['title', 'end_date', 'images', 'signup']); assert.equal(r.json.field, 'title'); assert.equal(r.json.message, r.json.all[0].message);
});

test('where an item can be seen now', async () => {
  const env = environment(), c = await client(env, 'admin'), link = async (type, d) => { const i = (await add(c, type, d)).json.item; return [i.phase, i.link.replace(String(i.id), 'N')]; };
  assert.deepEqual(await link('notice', { title: 'a' }), ['live', '/notices/#item-N']); assert.deepEqual(await link('notice', { title: 'a', visibility: 'members' }), ['live', '/members/news/#item-N']);
  assert.deepEqual(await link('notice', { title: 'a', starts: day(2) }), ['soon', '']); assert.deepEqual(await link('event', { title: 'a', start_date: day(-2) }), ['past', '']);
  assert.deepEqual(await link('spare', { title: 'a' }), ['live', '/#item-N']); assert.deepEqual(await link('meeting', { name: 'a' }), ['live', '/meetings/#week-grid']); assert.deepEqual(await link('staff', { role: 'a', name: 'b' }), ['live', '/contact/']);
});

test('after a login: back to the page that was asked for', async () => {
  const env = Object.assign(environment(), { GOOGLE_LOGIN: 'on', GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'cs' }), admin = await client(env, 'admin'), out = async p => (await respond(new Request(BASE + p), env, TEXT)).headers.get('Location');
  assert.equal(await out('/members/songs/?song=17'), '/login/?next=' + encodeURIComponent('/members/songs/?song=17')); assert.equal(await out('/members/edit/?a=1'), '/login/?next=' + encodeURIComponent('/members/edit/?a=1')); assert.equal(await out('/members/none/?song=17'), '/login/?next=%2Fmembers%2F');
  assert.equal((await admin('POST', '/api/cms/editors', { email: 'x@example.org', name: '甲', perms: ['event'] })).status, 200);
  const land = async next => {
    const s = await googleLogin(new Request(BASE + '/api/auth/google/start' + (next === undefined ? '' : '?next=' + encodeURIComponent(next))), env), q = new URL(s.headers.get('Location')).searchParams, claims = { aud: 'cid', iss: 'https://accounts.google.com', exp: Date.now() / 1000 + 600, nonce: q.get('nonce'), email: 'x@example.org', email_verified: true, sub: 'x' };
    const done = await googleLogin(new Request(`${BASE}/api/auth/google/callback?code=c&state=${q.get('state')}`, { headers: { Cookie: s.headers.get('Set-Cookie').split(';')[0] } }), env, { fetcher: async () => Response.json({ id_token: 'h.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.s' }) });
    return /url=([^"]*)"/.exec(await done.text())[1];
  };
  assert.equal(await land('/members/songs/?song=17'), '/members/songs/?song=17'); assert.equal(await land('/members/resources/?type=weekly&year=2026'), '/members/resources/?type=weekly&amp;year=2026'); assert.equal(await land('/members/edit/#/people/4'), '/members/edit/#/people/4');
  for (const bad of [undefined, '/members/', 'https://evil.example/', '//evil.example/members/', '/members/../login/', '/members//evil.example/', '/members/songs/?x="><script>', 'javascript:alert(1)', '/members/songs/?' + 'a'.repeat(600)]) assert.equal(await land(bad), '/members/edit/', String(bad));
});

test('Google login opens the part a person works in', async () => {
  const env = Object.assign(environment(), { GOOGLE_LOGIN: 'on', GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'cs' }), admin = await client(env, 'admin');
  for (const [perms, to] of [[['admin'], '/members/edit/'], [['event'], '/members/edit/'], [['songs', 'people'], '/members/edit/'], [['weekly', 'songs'], '/members/resources/'], [['songs', 'attendance'], '/members/']]) {
    const email = perms.join('') + '@example.org'; assert.equal((await admin('POST', '/api/cms/editors', { email, name: perms.join(''), perms })).status, 200);
    const s = await googleLogin(new Request(BASE + '/api/auth/google/start'), env), q = new URL(s.headers.get('Location')).searchParams, claims = { aud: 'cid', iss: 'https://accounts.google.com', exp: Date.now() / 1000 + 600, nonce: q.get('nonce'), email, email_verified: true, sub: email };
    const done = await googleLogin(new Request(`${BASE}/api/auth/google/callback?code=c&state=${q.get('state')}`, { headers: { Cookie: s.headers.get('Set-Cookie').split(';')[0] } }), env, { fetcher: async () => Response.json({ id_token: 'h.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.s' }) });
    assert.match(await done.text(), new RegExp(`url=${to}"`), perms.join());
  }
});

const stored = env => env.ATT_DB.raw.prepare("SELECT * FROM fake_drive_files WHERE mime <> 'application/vnd.google-apps.folder'").all();
test('nightly: copy to Drive only after changes; unused files go after a year', async () => {
  const env = environment(), c = await client(env, 'admin'), up = [], drive = { ...openDrive(env), upload: async (p, n, m, b) => { up.push([n, b]); } };
  const f = (await c('POST', '/api/cms/files', JPG)).json.file, n = (await add(c, 'notice', { title: 'x', images: [{ id: f.id }] })).json.item;
  assert.equal((await cmsNightly(env, { drive })).exported, true); assert.equal(up.length, 1); assert.match(up[0][0], /^內容備份 \d{4}-\d\d-\d\d\.json$/); assert.equal(JSON.parse(new TextDecoder().decode(up[0][1])).items.length, 28);
  assert.equal((await cmsNightly(env, { drive })).exported, false);
  await c('DELETE', '/api/cms/items', { id: n.id, version: 1 }); await cmsNightly(env, { drive }); assert.equal(stored(env).length, 1);
  await cmsNightly(env, { drive, now: Date.now() + 366 * 86400e3 }); assert.equal(stored(env).length, 0);
  assert.deepEqual((await c('POST', '/api/cms/restore', { id: n.id, version: 2, to: 1 })).json.item.data.images, []);
});

test('files live in the church Drive: failures are reported, moved files still work, deleted ones are named', async () => {
  const env = environment(), c = await client(env, 'admin'), f = (await c('POST', '/api/cms/files', JPG, { 'X-File-Name': 'poster.jpg' })).json.file, url = `/files/${f.id}/x`, d = openDrive(env);
  await add(c, 'notice', { title: 'x', images: [{ id: f.id }] });
  const [s] = stored(env); assert.equal(s.name, `${f.id.slice(0, 8)} poster.jpg`); assert.doesNotMatch(JSON.stringify(f), /fake-/);
  await d.move(s.id, await d.folder('root', '其他')); assert.deepEqual((await cmsNightly(env)).missing, []); assert.equal((await c('GET', url)).status, 200);
  await d.trash(s.id); assert.deepEqual((await cmsNightly(env)).missing, ['poster.jpg']); assert.match((await c('GET', '/api/cms')).json.backup.error, /poster\.jpg/); assert.equal((await c('GET', url)).status, 404);
  const error = console.error; console.error = () => {}; const prepare = env.ATT_DB.prepare;
  env.ATT_DB.prepare = sql => { if (sql.includes('INSERT INTO fake_drive')) throw new Error('Drive down'); return prepare(sql); };
  const r = await c('POST', '/api/cms/files', JPG); assert.equal(r.status, 503); assert.equal(r.json.error, 'drive_failed'); env.ATT_DB.prepare = prepare; console.error = error;
  env.SONGS_FAKE_DRIVE = ''; assert.equal((await c('GET', '/api/cms')).json.files, false); assert.equal((await c('POST', '/api/cms/files', JPG)).json.error, 'files_unavailable');
});

test('a failed backup is shown to the 管理員; a backup file restores everything', async () => {
  const env = environment(), c = await client(env, 'admin'), log = console.error; let file;
  const drive = { ...openDrive(env), upload: async (p, n, m, b) => { file = JSON.parse(new TextDecoder().decode(b)); } };
  await add(c, 'notice', { title: "O'Brien 測試" });
  console.error = () => {}; await cmsNightly(env, { drive: { ...drive, upload: async () => { throw new Error('revoked'); } } }); console.error = log;
  let b = (await c('GET', '/api/cms')).json.backup; assert.equal(b.late, true); assert.match(b.error, /Google Drive/);
  await cmsNightly(env, { drive }); b = (await c('GET', '/api/cms')).json.backup; assert.equal(b.late, false); assert.equal(b.error, null);
  const other = environment(); other.ATT_DB.raw.exec(restoreSql(file));
  for (const t of ['cms_items', 'cms_versions']) assert.deepEqual(other.ATT_DB.raw.prepare(`SELECT * FROM ${t} ORDER BY id`).all(), env.ATT_DB.raw.prepare(`SELECT * FROM ${t} ORDER BY id`).all());
});

test('肢體專區 pages bring the login answer; browsers keep the scripts of this version, 公開 files and, for a minute, public pages', async () => {
  const env = environment(), open = await client(env), member = await client(env, 'member'), admin = await client(env, 'admin'), given = t => JSON.parse(/<script type="application\/json" id="session">(.*)<\/script>/.exec(t)[1]);
  for (const [who, path] of [[member, '/members/'], [member, '/members/songs/'], [member, '/members/news/'], [admin, '/members/'], [admin, '/members/news/'], [admin, '/members/edit/']]) {
    const page = await who('GET', path); assert.equal(page.status, 200); assert.equal(page.headers.get('Cache-Control'), 'no-store'); assert.deepEqual(given(page.text), (await who('GET', '/api/session')).json, path);
  }
  assert.equal(given((await member('GET', '/members/')).text).edit, false); assert.equal(given((await admin('GET', '/members/')).text).edit, true);
  assert.equal((await open('GET', '/members/')).status, 302); assert.doesNotMatch((await open('GET', '/')).text, /id="session"/);
  // The address of a script changes with its content. Any other address, or no login, keeps nothing.
  for (const [who, page, address] of [[member, '/members/', '/members/app.js'], [admin, '/members/edit/', '/members/edit/app.js']]) {
    const src = new RegExp(`src="(${address}\\?v=[0-9a-f]{12})"`).exec((await who('GET', page)).text)[1], kept = await who('GET', src);
    assert.equal(kept.headers.get('Cache-Control'), 'private, max-age=31536000, immutable'); assert.equal((await who('GET', address)).text, kept.text);
    for (const other of [address, address + '?v=', address + '?v=000000000000']) assert.equal((await who('GET', other)).headers.get('Cache-Control'), 'no-store', other);
    assert.equal((await open('GET', src)).status, 401);
  }
  assert.equal((await member('GET', '/members/edit/app.js')).status, 403);
  // A visitor's browser may show a page again for a minute. Never for someone logged in, a page that is not there, or a private one.
  const life = async (who, path) => (await who('GET', path)).headers.get('Cache-Control'), cookie = async role => (await sessionCookie(env, Date.now(), { role, version: 0 })).split(';')[0], live = await cookie('member');
  const public_ = async (path, Cookie, host = CANONICAL_HOST) => { const r = await respond(new Request('https://' + host + path, { headers: Cookie ? { Cookie } : {} }), env, TEXT); return [r.headers.get('Cache-Control'), r.headers.get('Vary')]; };
  for (const path of ['/', '/notices/', '/about/']) assert.deepEqual(await public_(path, 'other=1'), ['public, max-age=60', 'Cookie'], path);
  for (const [path, who, host] of [['/notices/', live], ['/', live], ['/no-such-page/'], ['/login/'], ['/members/'], ['/notices/', '', 'preview.example']]) assert.notEqual((await public_(path, who, host))[0], 'public, max-age=60', path);
  const [a, b] = [(await admin('POST', '/api/cms/files', JPG)).json.file, (await admin('POST', '/api/cms/files', PDF)).json.file];
  await add(admin, 'notice', { title: 'a', images: [{ id: a.id }] }); await add(admin, 'notice', { title: 'b', visibility: 'members', files: [{ id: b.id }] });
  assert.equal(await life(open, `/files/${a.id}/x`), 'public, max-age=2592000, immutable'); assert.equal(await life(member, `/files/${b.id}/x`), 'private, no-cache'); assert.equal((await open('GET', `/files/${b.id}/x`)).status, 404);
});

test('page content is kept ready-made: one row for a page view, never out of date', async () => {
  const env = environment(), c = await client(env, 'admin'), open = await client(env), raw = env.ATT_DB.raw, { prepare } = env.ATT_DB; let asked = [];
  const add1 = raw.prepare("INSERT INTO cms_items (type, data, created_at, updated_at, updated_by) VALUES (?, ?, '2026-01-01T00:00:00Z', '', '')");
  for (let i = 0; i < 300; i++) { add1.run('notice', JSON.stringify({ title: 'n' + i, visibility: 'public', ends: '2026-01-02' })); add1.run('event', JSON.stringify({ title: 'e' + i, visibility: 'public', start_date: `202${i % 6}-01-01` })); }
  env.ATT_DB.prepare = sql => { asked.push(sql); return prepare(sql); };
  const see = async (path, who = open) => { asked = []; const r = await who('GET', path); assert.ok([200, 404].includes(r.status)); return [r.text, asked.filter(q => /cms_(items|settings)/.test(q)).length]; };
  // After each change the items are read again once; the next view is the same page from one row.
  const fresh = async (what, path = '/notices/') => { const [t, n] = await see(path), [u, m] = await see(path); assert.ok(n > 0, what + ': read again'); assert.equal(m, 0, what + ': kept'); assert.equal(u, t, what); return t; };
  await fresh('first'); for (const p of ['/', '/about/', '/activities/', '/contact/', '/meetings/', '/no-such-page/']) assert.equal((await see(p))[1], 0, p); assert.equal((await see('/members/', await client(env, 'member')))[1], 0);
  assert.ok(JSON.parse(raw.prepare('SELECT body FROM cms_live').get().body).rows.length < 120, 'ended 通告 and old 活動 are left out');
  const n = (await add(c, 'notice', { title: '第一則' })).json.item; assert.match(await fresh('publish'), /第一則/);
  await c('PUT', '/api/cms/items', { id: n.id, version: 1, data: { title: '第二則', urgent: true, urgent_until: hkNow(Date.now() + 3600e3) } }); assert.match(await fresh('edit and 緊急橫額', '/about/'), /class="urgent"[\s\S]*第二則/); assert.match((await see('/notices/'))[0], /第二則/);
  await c('DELETE', '/api/cms/items', { id: n.id, version: 2 }); assert.doesNotMatch(await fresh('removed', '/about/'), /第二則/);
  await c('POST', '/api/cms/restore', { id: n.id, version: 3, to: 1 }); assert.match(await fresh('restored'), /第一則/);
  const cards = [1, 2].map(i => add(c, 'notice', { title: `卡${i}號`, home: true, home_to: day(2) })), ids = []; for (const x of cards) ids.push((await x).json.item.id);
  const order = t => [...t.matchAll(/卡(\d)號/g)].map(m => m[1]).join(''); await fresh('cards', '/');
  await c('PUT', '/api/cms/settings', { home_order: ids }); assert.equal(order(await fresh('order on the home page', '/')).slice(0, 2), '12'); await c('PUT', '/api/cms/settings', { home_order: [...ids].reverse() }); assert.equal(order(await fresh('other order', '/')).slice(0, 2), '21');
  raw.exec("UPDATE cms_settings SET value = '5' WHERE key = 'admin_seen'"); assert.equal((await see('/'))[1], 0, 'a setting no page uses');
  raw.exec("PRAGMA foreign_keys = OFF; DELETE FROM cms_items WHERE type = 'notice'; PRAGMA foreign_keys = ON"); assert.doesNotMatch(await fresh('restored from a backup'), /第一則/);
  // A change while the row is being made: that row is not kept.
  raw.exec('UPDATE cms_live SET rev = rev + 1'); let once = true; const listen = env.ATT_DB.prepare;
  env.ATT_DB.prepare = sql => { if (once && sql.startsWith('UPDATE cms_live')) { once = false; add1.run('notice', JSON.stringify({ title: '同時加入', visibility: 'public' })); } return listen(sql); };
  await see('/notices/'); assert.match(await fresh('change meanwhile'), /同時加入/);
  // The page is still right when the row cannot be kept (for example, over the daily limit of writes).
  raw.exec('UPDATE cms_live SET rev = rev + 1'); const log = console.error; console.error = () => {};
  env.ATT_DB.prepare = sql => sql.startsWith('UPDATE cms_live') ? { bind: () => ({ run: async () => { throw new Error('limit'); } }) } : prepare(sql);
  assert.match((await open('GET', '/notices/')).text, /同時加入/); console.error = log;
});

test('總覽: the next seven days follow 聚會時間 and 活動, on the same dates as 點名', async () => {
  const slot = (day, time, more) => ({ day, time, ...more }), found = (meetings, events, hk) => agendaDays(meetings, events, hk).map(d => [d.day.slice(5), ...d.items.map(x => `${x.time} ${x.name}`.trim())].join(' | ')).filter(x => x.includes('|'));
  const list = [{ name: '崇拜', slots: [slot('星期日', '10:00'), slot('星期日', '08:30')] }, { name: '雙週', slots: [slot('星期五', '20:00', { weeks: [2, 4] })] }, { name: '單月', slots: [slot('星期日', '13:00', { weeks: [1], months: 'odd' })] }];
  const trip = { id: 7, type: 'event', data: { title: '旅行', start_date: '2027-01-06', start_time: '09:00', end_date: '2027-01-07', place: '碼頭', visibility: 'members' } };
  assert.deepEqual(found(list, [trip], '2027-01-01T23:59'), ['01-03 | 08:30 崇拜 | 10:00 崇拜 | 13:00 單月', '01-06 | 09:00 旅行', '01-07 | 旅行']);
  assert.deepEqual(found(list, [trip], '2027-01-08T00:00'), ['01-08 | 20:00 雙週', '01-10 | 08:30 崇拜 | 10:00 崇拜']); assert.deepEqual(found(list, [], '2027-02-06T00:00'), ['02-07 | 08:30 崇拜 | 10:00 崇拜', '02-12 | 20:00 雙週']);
  assert.equal(agendaDays(list, [trip], '2027-01-06')[0].items[0].href, '/members/news/#item-7');
  // Every 聚會 of the church that is on 團契點名, for a year.
  const env = environment(), meetings = env.ATT_DB.raw.prepare("SELECT data FROM cms_items WHERE type = 'meeting'").all().map(r => JSON.parse(r.data)).filter(d => d.roll !== 'none' && !d.either); assert.ok(meetings.length > 10);
  const seen = Object.fromEntries(meetings.map(d => [d.name, new Set()])); for (let t = Date.parse('2026-12-01'); t < Date.parse('2027-12-01'); t += 7 * 864e5) for (const d of agendaDays(meetings, [], new Date(t).toISOString())) for (const x of d.items) seen[x.name].add(d.day);
  for (const d of meetings) { const want = []; for (let m = 0; m < 12; m++) want.push(...scheduledDates(parseRule(JSON.stringify(ruleOf(d))), new Date(Date.UTC(2026, 11 + m, 1)).toISOString().slice(0, 7))); assert.deepEqual([...seen[d.name]].filter(x => x < '2027-12-01').sort(), want.sort(), d.name); }

  // It comes with 總覽 only, from the one row that every page reads; members-only news stay inside.
  const admin = await client(env, 'admin'), member = await client(env, 'member'), open = await client(env), { prepare } = env.ATT_DB; let asked = [];
  assert.doesNotMatch((await member('GET', '/members/')).text, /home-news/); const n = (await add(admin, 'notice', { title: '只給會友', visibility: 'members' })).json.item; await member('GET', '/members/');
  env.ATT_DB.prepare = sql => { asked.push(sql); return prepare(sql); }; const see = async (who, path) => { asked = []; const t = (await who('GET', path)).text; return [t, asked.filter(q => /cms_/.test(q)).map(q => /(body|banner) AS data FROM cms_live/.exec(q)?.[1] || q)]; };
  let [t, q] = await see(member, '/members/'); assert.match(t, /<template id="home-live">[\s\S]*未來七日聚會[\s\S]*只給會友[\s\S]*<\/template>/); assert.ok(t.includes(`/members/news/#item-${n.id}`)); assert.deepEqual(q, ['body']);
  [t, q] = await see(member, '/members/songs/'); assert.doesNotMatch(t, /home-live|<!--home|只給會友/); assert.deepEqual(q, ['banner']);
  for (const path of ['/', '/notices/', '/activities/', '/login/']) assert.doesNotMatch((await see(open, path))[0], /只給會友|home-live/, path);
});

test('a file is open to everyone exactly while a published 公開 item uses it', async () => {
  const env = environment(), c = await client(env, 'admin'), open = await client(env), f = (await c('POST', '/api/cms/files', JPG)).json.file, url = `/files/${f.id}/x`, raw = env.ATT_DB.raw;
  const status = async () => { const before = (await open('GET', url)).status; await open('GET', '/notices/'); const after = (await open('GET', url)).status; assert.equal(before, after, 'before and after the row is made'); return after; };
  assert.equal(await status(), 404); const n = (await add(c, 'notice', { title: 'a', images: [{ id: f.id }] })).json.item; assert.equal(await status(), 200);
  raw.prepare("UPDATE cms_items SET data = json_set(data, '$.ends', '2026-01-01') WHERE id = ?").run(n.id); assert.equal(await status(), 200, 'ended, still published');
  await c('PUT', '/api/cms/items', { id: n.id, version: 1, data: { title: 'a', visibility: 'members', images: [{ id: f.id }] } }); assert.equal(await status(), 404);
  await c('PUT', '/api/cms/items', { id: n.id, version: 2, data: { title: 'a', images: [{ id: f.id }] } }); assert.equal(await status(), 200);
  await c('DELETE', '/api/cms/items', { id: n.id, version: 3 }); assert.equal(await status(), 404);
});

test('database outage: pages, banner and pictures come from the live copy; members-only stays private', async () => {
  const kept = new Map(); globalThis.caches = { default: { match: async k => kept.has(k) ? new Response(kept.get(k)) : undefined, put: async (k, r) => { kept.set(k, await r.arrayBuffer()); } } };
  const env = environment(), c = await client(env, 'admin'), open = await client(env), f = (await c('POST', '/api/cms/files', JPG)).json.file, g = (await c('POST', '/api/cms/files', PDF)).json.file;
  await add(c, 'notice', { title: '今日取消', urgent: true, urgent_until: hkNow(Date.now() + 3600e3), images: [{ id: f.id }] });
  await add(c, 'notice', { title: '內部', visibility: 'members', files: [{ id: g.id }] });
  const before = (await open('GET', '/notices/')).text, error = console.error; console.error = () => {};
  env.ATT_DB.prepare = () => { throw new Error('D1 down'); };
  assert.equal((await open('GET', '/notices/')).text, before); assert.match(before, /今日取消/); assert.doesNotMatch(before, /內部/);
  assert.match((await open('GET', '/about/')).text, /class="urgent"/);
  assert.equal((await open('GET', `/files/${f.id}/x`)).headers.get('Content-Type'), 'image/jpeg'); assert.equal((await open('GET', `/files/${g.id}/x`)).status, 404);
  kept.clear(); assert.equal((await open('GET', `/files/${f.id}/x`)).status, 404); delete globalThis.caches;
  console.error = error;
});

test('service times on the pages follow the timetable', async () => {
  assert.deepEqual(['09:15', '10:30', '12:30', '14:30', '17:00', '19:30', '20:05', '11:45'].map(zhTime), ['上午九時十五分', '上午十時半', '中午十二時半', '下午二時半', '下午五時', '晚上七時半', '晚上八時零五分', '上午十一時四十五分']);
  const env = environment(), c = await client(env, 'admin'), m = (await c('GET', '/api/cms')).json.items.find(i => i.name === '主日崇拜');
  assert.match((await c('GET', '/')).text, />主日上午十時半，<br>/); assert.match((await c('GET', '/meetings/')).text, /主日崇拜在主日上午十時半，週六晚崇拜在週六晚上七時半。歡迎/);
  await c('PUT', '/api/cms/items', { id: m.id, version: 1, data: { ...m.data, slots: [{ day: '星期日', time: '11:00' }] } });
  for (const p of ['/', '/meetings/', '/activities/']) assert.doesNotMatch((await c('GET', p)).text, /十時半/, p);
  assert.match((await c('GET', '/')).text, />主日上午十一時，<br>/);
});

test('the built pages can be refreshed from a backup, without notices', async () => {
  const env = environment(), c = await client(env, 'admin'), staff = (await c('GET', '/api/cms')).json.items.find(i => i.type === 'staff'); let file;
  await c('PUT', '/api/cms/items', { id: staff.id, version: 1, data: { role: '堂主任', name: '測試先生' } }); await add(c, 'notice', { title: '內部', visibility: 'members' });
  await cmsNightly(env, { drive: { ...openDrive(env), upload: async (p, n, t, b) => { file = JSON.parse(new TextDecoder().decode(b)); } } });
  const copy = builtCopy(file), pages = render(copy); assert.doesNotMatch(JSON.stringify(copy), /內部/); assert.match(pages['contact/index.html'], /<!--live:staff-->.*測試先生/s);
  assert.equal(await liveHtml(pages['contact/index.html'], env), await liveHtml(PAGES['contact/index.html'], env));
  assert.equal(pages['about/index.html'], PAGES['about/index.html']);
});
