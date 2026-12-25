// 詩歌庫: title rules, stroke-order sort, search, then the API against an in-memory D1
// (node:sqlite) with the fake Drive, and the Google back end against a mocked Google.
// No network, no Cloudflare or Google account.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { stripLeading, searchForm, sortSongs, searchSongs, cleanKey, cleanTitle, cleanVersion, cleanTags, fileLabel, deletedName, fileName, oldName, downloadName, disposition, isPdf, imageType, MAX_UPLOAD, parseLyrics, cleanLyrics, lyricSearch } from '../src/songs-core.js';
import { songsApi, googleApi, songAccess, STATE_COOKIE } from '../src/songs.js';
import { googleDrive, sealToken, unsealToken, refreshToken } from '../src/drive.js';
import { songsBackup, SONGS_CRON, TABLES } from '../src/songs-backup.js';
import { restoreSongsSql } from './songs-restore.mjs';
import { sessionCookie } from '../src/auth.js';
import { respond } from '../src/router.js';

const MIGRATIONS = ['0001_attendance.sql', '0002_songs.sql', '0003_song_versions.sql', '0006_song_lyrics.sql', '0007_library.sql', '0009_song_list.sql', '0010_fewer_reads.sql', '0012_song_credits.sql', '0015_song_web_credits.sql'].map(f => readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8'));
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON'); for (const m of MIGRATIONS) db.exec(m);
  const plain = r => r === undefined ? null : { ...r };
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    first: async col => { const r = plain(db.prepare(sql).get(...args)); return r && col ? r[col] : r; },
    all: async () => ({ results: db.prepare(sql).all(...args).map(plain) }),
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; },
    sync: () => { if (/^\s*SELECT/i.test(sql)) return { results: db.prepare(sql).all(...args).map(plain) }; const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
  });
  return { prepare: sql => statement(sql), batch: async list => { db.exec('BEGIN'); try { const out = list.map(s => s.sync()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } }, raw: db };
}
const BASE = 'https://preview.example', NOW = Date.parse('2026-11-06T22:15:00+08:00');
function environment(extra = {}) {
  const records = new Map();
  return {
    PREVIEW_PASSWORD_HASH: createHash('sha256').update('test-only').digest('hex'), PREVIEW_SESSION_SECRET: randomBytes(32).toString('hex'),
    ATTENDANCE_ADMIN_CODE_HASH: 'a'.repeat(32) + ':' + 'b'.repeat(64), ATT_DB: d1(), SONGS_FAKE_DRIVE: '1',
    SESSIONS: { idFromName: id => id, get: id => ({ create: async e => records.set(id, e), active: async e => records.get(id) === e, revoke: async () => records.delete(id) }) },
    ASSETS: { fetch: async () => new Response('asset') }, ...extra,
  };
}
const cookieFor = async (env, role) => (await sessionCookie(env, Date.now(), { role, version: role === 'staff' ? 1 : 0 })).split(';')[0];
async function asStaff(env) { await env.ATT_DB.prepare("UPDATE settings SET value = ? WHERE key = 'staff_password'").bind(JSON.stringify({ salt: 'c'.repeat(32), hash: 'd'.repeat(64), version: 1 })).run(); }
function client(env, cookie) {
  return async (method, path, body, { origin = BASE, type, headers = {} } = {}) => {
    const h = { ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}), ...headers };
    let payload;
    if (body instanceof Uint8Array) { payload = body; h['Content-Type'] = type || 'application/pdf'; }
    else if (body !== undefined) { payload = JSON.stringify(body); h['Content-Type'] = 'application/json'; }
    const r = await songsApi(new Request(BASE + '/api/songs/' + path, { method, headers: h, body: payload }), env, { now: NOW });
    const ct = r.headers.get('Content-Type') || '';
    return { status: r.status, headers: r.headers, data: ct.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer()) };
  };
}
const pdf = text => new TextEncoder().encode(`%PDF-1.4\n% ${text}\n%%EOF\n`);
const jpeg = () => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
// Every fake-Drive item as a path, e.g. "網站/詩歌庫/奇異恩典/樂譜（G調）.pdf".
function drivePaths(env) {
  const rows = env.ATT_DB.raw.prepare('SELECT id, name, parent FROM fake_drive_files').all(), byId = new Map(rows.map(r => [r.id, r]));
  const path = r => (byId.has(r.parent) ? path(byId.get(r.parent)) + '/' : '') + r.name;
  return rows.map(path).sort();
}

test('titles: numbers and punctuation in front are ignored; search form is width- and case-blind', () => {
  assert.equal(stripLeading('0002 我心所慕(這是天父世界)'), '我心所慕(這是天父世界)');
  assert.equal(stripLeading('（12）、主啊'), '主啊');
  assert.equal(searchForm('God Will  Make a Way!'), 'godwillmakeaway');
  assert.equal(searchForm('ＡＢＣ　１２３'), 'abc123');
  assert.equal(searchForm('主，我願'), '主我願');
  assert.equal(cleanTitle('  奇異\n恩典 '), '奇異 恩典');
  assert.equal(cleanTitle('長'.repeat(61)), null);
});

test('sort: Chinese titles by stroke count (zh-HK), English-only titles after, A–Z', () => {
  const list = [{ id: 1, title_zh: '讚美之泉', title_en: '' }, { id: 2, title_zh: '', title_en: 'Amazing Grace' }, { id: 3, title_zh: '一顆謙卑的心', title_en: '' },
    { id: 4, title_zh: '0002 我心所慕', title_en: '' }, { id: 5, title_zh: '主啊賜下靈火', title_en: '' }, { id: 6, title_zh: '', title_en: 'bridal march' }, { id: 7, title_zh: '人生', title_en: '' }];
  assert.deepEqual(sortSongs(list).map(s => s.id), [3, 7, 5, 4, 1, 2, 6]); // 一(1) 人(2) 主(5) 我(7) 讚(26); then A, b
});

test('search: exact first, then starts-with, then contains; Chinese or English title', () => {
  const list = [{ id: 1, title_zh: '主啊，我願', title_en: '' }, { id: 2, title_zh: '主', title_en: '' }, { id: 3, title_zh: '讚美主', title_en: 'Praise the Lord' },
    { id: 4, title_zh: '0002 我心所慕(這是天父世界)', title_en: '' }, { id: 5, title_zh: '', title_en: 'God Will Make a Way' }];
  assert.deepEqual(searchSongs(list, '主').map(s => s.id), [2, 1, 3]);
  assert.deepEqual(searchSongs(list, '我心所慕').map(s => s.id), [4]);
  assert.deepEqual(searchSongs(list, '這是天父世界').map(s => s.id), [4]);
  assert.deepEqual(searchSongs(list, 'god will').map(s => s.id), [5]);
  assert.deepEqual(searchSongs(list, 'PRAISE').map(s => s.id), [3]);
  assert.deepEqual(searchSongs(list, '主啊我願').map(s => s.id), [1]); // punctuation in the title ignored
  assert.deepEqual(searchSongs(list, '找不到'), []);
  // Full-width and half-width forms match each other (titles are stored NFKC, half-width).
  assert.deepEqual(searchSongs(list, '我心所慕（這是天父世界）').map(s => s.id), [4]);
  assert.deepEqual(searchSongs(list, '我心所慕(這是天父').map(s => s.id), [4]);
  assert.deepEqual(searchSongs(list, 'Ｇｏｄ　Ｗｉｌｌ').map(s => s.id), [5]);
  assert.deepEqual(searchSongs([{ id: 6, title_zh: '十字架（玻璃海）', title_en: '' }], '十字架(玻璃海)').map(s => s.id), [6]);
  assert.equal(searchSongs(list, '  ').length, 5);
});

test('keys, names and file checks', () => {
  assert.equal(cleanKey('G'), 'G'); assert.equal(cleanKey('bb'), 'B♭'); assert.equal(cleanKey('F#'), 'F♯'); assert.equal(cleanKey('Am'), 'Am');
  assert.equal(cleanKey('E♭調'), 'E♭'); assert.equal(cleanKey(''), ''); assert.equal(cleanKey('H'), null); assert.equal(cleanKey('G major'), null);
  assert.equal(fileName('score', 'G'), '樂譜（G調）.pdf'); assert.equal(fileName('drum', ''), '鼓譜.pdf'); assert.equal(fileName('score', ''), '樂譜.pdf');
  assert.equal(oldName('score', 'G', NOW), '樂譜（G調） 2026-11-06 2215.pdf');
  assert.equal(downloadName('奇異恩典', 'score', 'B♭'), '奇異恩典－樂譜（B♭調）.pdf');
  assert.match(disposition('attachment', '奇異恩典－樂譜.pdf'), /^attachment; filename="[^"]+"; filename\*=UTF-8''%E5%A5%87/);
  assert.ok(isPdf(pdf('x'))); assert.ok(!isPdf(jpeg()));
  assert.equal(imageType(jpeg()).mime, 'image/jpeg'); assert.equal(imageType(pdf('x')), null);
});

test('版本 and 標籤: clean-up rules and file names', () => {
  assert.equal(cleanVersion(undefined), ''); assert.equal(cleanVersion(''), ''); assert.equal(cleanVersion(' 標準 '), '');
  assert.equal(cleanVersion(' 簡譜 '), '簡譜'); assert.equal(cleanVersion('ＡＬＴＯ'), 'ALTO'); assert.equal(cleanVersion('粵語  版'), '粵語 版');
  assert.equal(cleanVersion('長'.repeat(16)), '長'.repeat(16)); assert.equal(cleanVersion('長'.repeat(17)), null);
  assert.equal(cleanVersion('a/b'), null); assert.equal(cleanVersion('a\\b'), null); assert.equal(cleanVersion('a\u0001'), null); assert.equal(cleanVersion(3), null);
  assert.equal(fileLabel('score', 'G', '簡譜'), '樂譜（簡譜）（G調）'); assert.equal(fileName('score', '', ''), '樂譜.pdf'); assert.equal(fileName('drum', '', '前奏'), '鼓譜（前奏）.pdf');
  assert.equal(oldName('score', 'G', NOW, '鋼琴'), '樂譜（鋼琴）（G調） 2026-11-06 2215.pdf');
  assert.equal(deletedName('奇異恩典', 'score', 'G', NOW, '和弦'), '奇異恩典－樂譜（和弦）（G調） 2026-11-06 2215.pdf');
  assert.equal(downloadName('奇異恩典', 'score', 'B♭', 'Alto'), '奇異恩典－樂譜（Alto）（B♭調）.pdf');
  assert.deepEqual(cleanTags([]), []); assert.deepEqual(cleanTags([' 其他 ', '其他', 'ＡＢ']), ['其他', 'AB']);
  assert.deepEqual(cleanTags(['a', 'b', 'c', 'd', 'e', 'e']), ['a', 'b', 'c', 'd', 'e']);
  assert.equal(cleanTags(['a', 'b', 'c', 'd', 'e', 'f']), null); assert.equal(cleanTags(['']), null); assert.equal(cleanTags(['長'.repeat(13)]), null);
  assert.deepEqual(cleanTags(['長'.repeat(12)]), ['長'.repeat(12)]); assert.equal(cleanTags('其他'), null); assert.equal(cleanTags([1]), null);
  // Search also finds tags, after every title match.
  const list = [{ id: 1, title_zh: '其他的愛', title_en: '', tags: [] }, { id: 2, title_zh: '主', title_en: '', tags: ['其他'] }, { id: 3, title_zh: '讚美', title_en: '', tags: ['只有鼓譜'] }];
  assert.deepEqual(searchSongs(list, '其他').map(s => s.id), [1, 2]);
  assert.deepEqual(searchSongs(list, '鼓譜').map(s => s.id), [3]);
});

test('versions: same 類型 and 調, different 版本 sit side by side; replace and restore stay within one version', async () => {
  const env = environment(); await asStaff(env);
  const member = client(env, await cookieFor(env, 'member')), staff = client(env, await cookieFor(env, 'staff'));
  const id = (await staff('POST', 'song', { title_zh: '奇異恩典' })).data.song.id;
  const std = await staff('POST', `upload?song=${id}&kind=score&key=G`, pdf('std'));
  const jianpu = await staff('POST', `upload?song=${id}&kind=score&key=G&version=${encodeURIComponent('簡譜')}`, pdf('jianpu'));
  assert.equal(jianpu.status, 201); assert.equal(jianpu.data.replaced, null); assert.equal(jianpu.data.file.version, '簡譜');
  const piano = await staff('POST', `upload?song=${id}&kind=score&key=G&version=${encodeURIComponent('鋼琴')}`, pdf('piano'));
  assert.equal(piano.data.replaced, null);
  // 「標準」 is the same as no version: it replaces the standard file only.
  const std2 = await staff('POST', `upload?song=${id}&kind=score&key=G&version=${encodeURIComponent('標準')}`, pdf('std2'));
  assert.equal(std2.data.replaced, std.data.file.id); assert.equal(std2.data.file.version, '');
  const jianpu2 = await staff('POST', `upload?song=${id}&kind=score&key=G&version=${encodeURIComponent(' 簡譜 ')}`, pdf('jianpu2'));
  assert.equal(jianpu2.data.replaced, jianpu.data.file.id);
  assert.equal((await staff('POST', `upload?song=${id}&kind=score&key=G&version=a%2Fb`, pdf('x'))).data.error, 'invalid_version');
  const shown = (await member('GET', 'song?id=' + id)).data;
  assert.deepEqual(shown.files.map(f => [f.key, f.version]), [['G', ''], ['G', '簡譜'], ['G', '鋼琴']]); // 標準 first
  const old = (await staff('GET', 'song?id=' + id)).data.old;
  assert.deepEqual(old.map(f => f.version).sort(), ['', '簡譜']);
  const paths = drivePaths(env);
  for (const p of ['樂譜（G調）.pdf', '樂譜（簡譜）（G調）.pdf', '樂譜（鋼琴）（G調）.pdf', '舊版/樂譜（G調） 2026-11-06 2215.pdf', '舊版/樂譜（簡譜）（G調） 2026-11-06 2215.pdf'])
    assert.ok(paths.includes('網站/詩歌庫/奇異恩典/' + p), p);
  assert.match((await member('GET', `download/${jianpu2.data.file.id}`)).headers.get('Content-Disposition'), /filename\*=UTF-8''.*%E7%B0%A1%E8%AD%9C/); // 簡譜 in the name
  // Restore the old 簡譜: only 簡譜 swaps, 標準 and 鋼琴 stay.
  const back = await staff('POST', 'restore', { id: jianpu.data.file.id });
  assert.equal(back.data.replaced, jianpu2.data.file.id); assert.equal(back.data.file.version, '簡譜');
  const after = (await member('GET', 'song?id=' + id)).data.files;
  assert.deepEqual(after.map(f => f.id), [std2.data.file.id, jianpu.data.file.id, piano.data.file.id]);
  assert.equal(new TextDecoder().decode((await member('GET', `download/${jianpu.data.file.id}`)).data), new TextDecoder().decode(pdf('jianpu')));
  // Delete one version: the name in 已刪除 says which.
  await staff('DELETE', 'file', { id: piano.data.file.id });
  assert.ok(drivePaths(env).includes('網站/詩歌庫/已刪除/奇異恩典－樂譜（鋼琴）（G調） 2026-11-06 2215.pdf'));
  const row = (await member('GET', 'list')).data.songs[0];
  assert.deepEqual(row.keys, ['G']); assert.deepEqual(row.versions, ['簡譜']);
  // Attach a scanned PDF as a version.
  const { fakeDrive } = await import('../src/drive.js');
  const root = env.ATT_DB.raw.prepare("SELECT drive_id FROM drive_folders WHERE path = '網站/詩歌庫'").get().drive_id;
  const loose = await fakeDrive(env.ATT_DB).upload(root, 'scan 002.pdf', 'application/pdf', pdf('loose'));
  assert.equal((await staff('POST', 'attach', { drive_id: loose.id, song: id, kind: 'score', key: 'G', version: 3 })).data.error, 'invalid_version');
  const filed = await staff('POST', 'attach', { drive_id: loose.id, song: id, kind: 'score', key: 'G', version: '前奏' });
  assert.equal(filed.status, 201); assert.equal(filed.data.replaced, null);
  assert.ok(drivePaths(env).includes('網站/詩歌庫/奇異恩典/樂譜（前奏）（G調）.pdf'));
});

test('tags: set on create and edit, kept when not sent, listed with counts, searchable', async () => {
  const env = environment(); await asStaff(env);
  const member = client(env, await cookieFor(env, 'member')), staff = client(env, await cookieFor(env, 'staff'));
  assert.equal((await staff('POST', 'song', { title_zh: '甲', tags: '其他' })).data.error, 'invalid_tags');
  assert.equal((await staff('POST', 'song', { title_zh: '甲', tags: ['1', '2', '3', '4', '5', '6'] })).data.error, 'invalid_tags');
  const a = (await staff('POST', 'song', { title_zh: '平安', title_en: 'Peace', tags: ['其他', ' 其他 '] })).data.song;
  assert.deepEqual(a.tags, ['其他']);
  const b = (await staff('POST', 'song', { title_zh: '讚美' })).data.song;
  assert.deepEqual(b.tags, []);
  await staff('POST', 'song', { title_zh: '鼓聲', tags: ['只有鼓譜', '其他'] });
  const kept = await staff('PATCH', 'song', { id: a.id, title_en: 'Peace 2' });
  assert.deepEqual(kept.data.song.tags, ['其他']);
  const cleared = await staff('PATCH', 'song', { id: a.id, tags: [] });
  assert.deepEqual(cleared.data.song.tags, []);
  await staff('PATCH', 'song', { id: b.id, tags: ['其他'] });
  const list = (await member('GET', 'list')).data;
  assert.deepEqual(list.tags, [{ name: '其他', count: 2 }, { name: '只有鼓譜', count: 1 }]);
  assert.deepEqual(list.songs.find(s => s.id === b.id).tags, ['其他']);
  assert.deepEqual((await member('GET', 'list?q=' + encodeURIComponent('鼓譜'))).data.songs.map(s => s.title_zh), ['鼓聲']);
  assert.deepEqual((await member('GET', 'list?q=' + encodeURIComponent('其他'))).data.songs.map(s => s.title_zh).sort(), ['讚美', '鼓聲'].sort());
  assert.deepEqual((await member('GET', 'song?id=' + b.id)).data.song.tags, ['其他']);
});

test('permissions live in one function: 會友 view, 同工／管理員 edit, only 管理員 connects Drive', () => {
  assert.deepEqual(songAccess(null), { view: false, edit: false, admin: false, who: '會友' });
  assert.deepEqual(songAccess({ role: 'member' }), { view: true, edit: false, admin: false, who: '會友' });
  assert.deepEqual(songAccess({ role: 'staff' }), { view: true, edit: true, admin: false, who: '傳道同工' });
  assert.deepEqual(songAccess({ role: 'admin' }), { view: true, edit: true, admin: true, who: '網站管理員' });
  // Google accounts: by their own permissions, whatever the role is called.
  assert.deepEqual(songAccess({ role: 'member', perms: ['songs'] }), { view: true, edit: true, admin: false, who: '傳道同工' });
  assert.deepEqual(songAccess({ role: 'member', perms: ['attendance', 'weekly'] }), { view: true, edit: false, admin: false, who: '會友' });
});

test('API: login needed, 會友 read-only, writes need Origin, 同工 make a song', async () => {
  const env = environment(); await asStaff(env);
  const anon = client(env), member = client(env, await cookieFor(env, 'member')), staff = client(env, await cookieFor(env, 'staff'));
  assert.equal((await anon('GET', 'list')).status, 401);
  const list = await member('GET', 'list');
  assert.equal(list.status, 200); assert.deepEqual(list.data.can, { edit: false, admin: false }); assert.equal(list.data.total, 0);
  assert.equal((await member('POST', 'song', { title_zh: '奇異恩典' })).status, 403);
  assert.equal((await member('POST', 'upload?song=1&kind=score&key=G', pdf('a'))).status, 403);
  assert.equal((await member('GET', 'scan')).status, 403);
  assert.equal((await staff('POST', 'song', { title_zh: '奇異恩典' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await staff('POST', 'song', { title_zh: '' })).data.error, 'title_required');
  assert.equal((await staff('POST', 'song', { title_zh: 'Amazing' })).data.error, 'invalid_title_zh');
  const made = await staff('POST', 'song', { title_zh: '奇異恩典', title_en: 'Amazing Grace', credits: { copyright: 'Public Domain' }, copyright_guess: true });
  assert.equal(made.status, 201); assert.equal(made.data.song.updated_role, '傳道同工'); assert.equal(made.data.song.copyright_guess, true);
  const dup = await staff('POST', 'song', { title_zh: '  奇異恩典！' });
  assert.equal(dup.status, 409); assert.equal(dup.data.song.id, made.data.song.id);
  assert.equal((await member('GET', 'song?id=' + made.data.song.id)).data.song.title_en, 'Amazing Grace');
  assert.equal((await member('GET', 'song?id=999')).status, 404);
});

test('upload, replace (舊版), view/download, photos (原檔), delete (已刪除), restore', async () => {
  const env = environment(); await asStaff(env);
  const member = client(env, await cookieFor(env, 'member')), staff = client(env, await cookieFor(env, 'staff')), admin = client(env, await cookieFor(env, 'admin'));
  const id = (await staff('POST', 'song', { title_zh: '0002 我心所慕' })).data.song.id;
  assert.equal((await staff('POST', `upload?song=${id}&kind=score&key=G`, jpeg(), { type: 'application/pdf' })).data.error, 'not_pdf');
  assert.equal((await staff('POST', `upload?song=${id}&kind=score&key=H`, pdf('a'))).data.error, 'invalid_key');
  assert.equal((await staff('POST', `upload?song=${id}&kind=lyrics&key=G`, pdf('a'))).data.error, 'invalid_kind');
  assert.equal((await staff('POST', `upload?song=${id}&kind=score&key=G`, pdf('a'), { headers: { 'Content-Length': String(MAX_UPLOAD + 1) } })).status, 413);
  const big = new Uint8Array(MAX_UPLOAD + 1); big.set(pdf('big'));
  assert.equal((await staff('POST', `upload?song=${id}&kind=score&key=G`, big)).status, 413);
  const first = await staff('POST', `upload?song=${id}&kind=score&key=G`, pdf('first'));
  assert.equal(first.status, 201); assert.equal(first.data.replaced, null);
  await staff('POST', `upload?song=${id}&kind=drum&key=`, pdf('drum'));
  const second = await admin('POST', `upload?song=${id}&kind=score&key=G&photos=2`, pdf('second'));
  assert.equal(second.data.replaced, first.data.file.id); assert.equal(second.data.file.created_role, '網站管理員');
  assert.equal((await admin('POST', `original?file=${second.data.file.id}&seq=1`, jpeg(), { type: 'image/jpeg' })).status, 201);
  assert.equal((await admin('POST', `original?file=${second.data.file.id}&seq=2`, jpeg(), { type: 'image/jpeg' })).status, 201);
  assert.equal((await admin('POST', `original?file=${second.data.file.id}&seq=3`, jpeg(), { type: 'image/jpeg' })).data.error, 'invalid_seq');
  assert.equal((await admin('POST', `original?file=${second.data.file.id}&seq=1`, pdf('x'), { type: 'image/jpeg' })).data.error, 'not_image');
  assert.deepEqual(drivePaths(env), ['網站', '網站/詩歌庫', '網站/詩歌庫/0002 我心所慕', '網站/詩歌庫/0002 我心所慕/原檔',
    '網站/詩歌庫/0002 我心所慕/原檔/樂譜（G調） 2026-11-06 相片1.jpg', '網站/詩歌庫/0002 我心所慕/原檔/樂譜（G調） 2026-11-06 相片2.jpg',
    '網站/詩歌庫/0002 我心所慕/樂譜（G調）.pdf', '網站/詩歌庫/0002 我心所慕/舊版', '網站/詩歌庫/0002 我心所慕/舊版/樂譜（G調） 2026-11-06 2215.pdf',
    '網站/詩歌庫/0002 我心所慕/鼓譜.pdf']);
  // 會友 see the shown files only; 同工 also see 舊版.
  const seen = await member('GET', 'song?id=' + id), seenStaff = await staff('GET', 'song?id=' + id);
  assert.deepEqual(seen.data.files.map(f => [f.kind, f.key]), [['score', 'G'], ['drum', '']]); assert.deepEqual(seen.data.old, []);
  assert.equal(seenStaff.data.old.length, 1);
  const view = await member('GET', `pdf/${second.data.file.id}/x.pdf`);
  assert.equal(view.status, 200); assert.equal(new TextDecoder().decode(view.data), new TextDecoder().decode(pdf('second')));
  assert.match(view.headers.get('Content-Disposition'), /^inline; filename="0002 [_G]+\.pdf"; filename\*=UTF-8''0002%20%E6%88%91/); // the title as typed
  const down = await member('GET', `download/${second.data.file.id}`);
  assert.match(down.headers.get('Content-Disposition'), /^attachment;/); assert.equal(down.headers.get('Content-Type'), 'application/pdf');
  assert.equal((await member('GET', `pdf/${first.data.file.id}/x.pdf`)).status, 404); // old version: 同工 only
  assert.equal((await staff('GET', `pdf/${first.data.file.id}/x.pdf`)).status, 200);
  assert.equal((await client(env)('GET', `download/${second.data.file.id}`)).status, 401);
  // Restore the old one: it is shown again and the newer one goes to 舊版.
  const back = await staff('POST', 'restore', { id: first.data.file.id });
  assert.equal(back.data.replaced, second.data.file.id);
  assert.equal(new TextDecoder().decode((await member('GET', `download/${first.data.file.id}`)).data), new TextDecoder().decode(pdf('first')));
  // Delete: moved to 已刪除, nothing erased.
  assert.equal((await member('DELETE', 'file', { id: first.data.file.id })).status, 403);
  assert.equal((await staff('DELETE', 'file', { id: first.data.file.id })).status, 200);
  assert.ok(drivePaths(env).includes('網站/詩歌庫/已刪除/0002 我心所慕－樂譜（G調） 2026-11-06 2215.pdf'));
  assert.equal((await member('GET', `download/${first.data.file.id}`)).status, 404);
  assert.equal(env.ATT_DB.raw.prepare('SELECT count(*) AS n FROM fake_drive_files').get().n, drivePaths(env).length);
  // Delete the song: every shown file to 已刪除, song hidden.
  const gone = await staff('DELETE', 'song', { id });
  assert.equal(gone.data.files, 1);
  assert.equal((await member('GET', 'list')).data.total, 0);
  assert.equal(drivePaths(env).filter(p => p.startsWith('網站/詩歌庫/已刪除/')).length, 2);
});

test('list: stroke order, English after, search over the API, 最近加入 newest first', async () => {
  const env = environment(); await asStaff(env);
  const staff = client(env, await cookieFor(env, 'staff')), member = client(env, await cookieFor(env, 'member'));
  for (const [zh, en] of [['讚美之泉', ''], ['', 'Amazing Grace'], ['一顆謙卑的心', ''], ['主啊賜下靈火', 'Lord send the fire']]) {
    const id = (await staff('POST', 'song', { title_zh: zh, title_en: en })).data.song.id;
    await staff('POST', `upload?song=${id}&kind=score&key=C`, pdf(zh || en));
  }
  const all = (await member('GET', 'list')).data;
  assert.deepEqual(all.songs.map(s => s.title_zh || s.title_en), ['一顆謙卑的心', '主啊賜下靈火', '讚美之泉', 'Amazing Grace']);
  assert.deepEqual(all.songs[0].keys, ['C']); assert.equal(all.songs[0].score, true); assert.equal(all.songs[0].drum, false);
  assert.deepEqual((await member('GET', 'list?q=' + encodeURIComponent('lord send'))).data.songs.map(s => s.title_zh), ['主啊賜下靈火']);
  assert.equal(all.recent.length, 4);
});

test('重新掃描: loose PDFs in 詩歌庫 are listed and can be filed under a song', async () => {
  const env = environment(); await asStaff(env);
  const staff = client(env, await cookieFor(env, 'staff'));
  const id = (await staff('POST', 'song', { title_zh: '我心所慕' })).data.song.id;
  assert.deepEqual((await staff('GET', 'scan')).data.files, []);
  // Someone puts a PDF straight into 網站／詩歌庫 (fake Drive).
  const { fakeDrive } = await import('../src/drive.js');
  const drive = fakeDrive(env.ATT_DB), root = env.ATT_DB.raw.prepare("SELECT drive_id FROM drive_folders WHERE path = '網站/詩歌庫'").get().drive_id;
  const loose = await drive.upload(root, 'scan 001.pdf', 'application/pdf', pdf('loose'));
  await drive.upload(root, 'photo.jpg', 'image/jpeg', jpeg());
  const found = (await staff('GET', 'scan')).data.files;
  assert.deepEqual(found.map(f => f.name), ['scan 001.pdf']);
  assert.deepEqual((await staff('POST', 'scan', { ids: [loose.id, 'fake-doesnotexist00000'] })).data.files.map(f => f.id), [loose.id]);
  const filed = await staff('POST', 'attach', { drive_id: loose.id, song: id, kind: 'score', key: 'D' });
  assert.equal(filed.status, 201);
  assert.ok(drivePaths(env).includes('網站/詩歌庫/我心所慕/樂譜（D調）.pdf'));
  assert.deepEqual((await staff('GET', 'scan')).data.files, []);
  assert.equal((await staff('POST', 'attach', { drive_id: loose.id, song: id, kind: 'score', key: 'D' })).data.error, 'already_filed');
});

test('連接 Google Drive (fake mode): admin only, state + Lax cookie, token sealed in D1', async () => {
  const env = environment(); await asStaff(env);
  const call = async (path, cookie) => googleApi(new Request(BASE + path, { headers: cookie ? { Cookie: cookie } : {} }), env, { now: NOW });
  assert.equal((await call('/api/google/connect')).status, 401);
  assert.equal((await call('/api/google/connect', await cookieFor(env, 'staff'))).status, 403);
  const start = await call('/api/google/connect', await cookieFor(env, 'admin'));
  assert.equal(start.status, 302);
  const location = start.headers.get('Location'), nonce = /__Host-fhcem_gstate=([a-f0-9]{32});.*SameSite=Lax/.exec(start.headers.get('Set-Cookie'))[1];
  assert.match(location, /^\/api\/google\/callback\?code=fake-local-code&state=/);
  assert.equal((await call(location)).status, 400); // no state cookie: not this browser
  assert.equal((await call(location.replace(/state=[^&]+/, 'state=' + 'f'.repeat(32) + '.9999999999.' + '0'.repeat(64)), `${STATE_COOKIE}=${nonce}`)).status, 400);
  const done = await call(location, `${STATE_COOKIE}=${nonce}`);
  assert.equal(done.status, 200); assert.match(await done.text(), /已連接 Google Drive.*url=\/members\/songs\/\?tab=admin&google=connected|url=\/members\/songs\/\?tab=admin&amp;google=connected|已連接/s);
  const stored = JSON.parse(env.ATT_DB.raw.prepare("SELECT value FROM settings WHERE key = 'google_drive'").get().value);
  assert.ok(!JSON.stringify(stored).includes('fake-refresh-')); // only the sealed form is stored
  assert.match((await refreshToken(env)).token, /^fake-refresh-/);
  const status = await client(env, await cookieFor(env, 'admin'))('GET', 'drive');
  assert.equal(status.data.mode, 'fake'); assert.equal(status.data.source, 'd1'); assert.equal(status.data.email, 'fake-drive@localhost');
  assert.equal((await client(env, await cookieFor(env, 'staff'))('GET', 'drive')).data.email, undefined);
  assert.equal((await client(env, await cookieFor(env, 'member'))('GET', 'drive')).status, 403);
});

test('sealed token: AES-GCM, wrong secret cannot read it', async () => {
  const sealed = await sealToken('1//refresh-token', 'k'.repeat(40));
  assert.equal(await unsealToken(sealed, 'k'.repeat(40)), '1//refresh-token');
  assert.equal(await unsealToken(sealed, 'x'.repeat(40)), null);
});

// A tiny stand-in for Google's token and Drive endpoints, to check the requests we make.
function mockGoogle() {
  const calls = [], files = new Map([['root', { id: 'root', name: 'My Drive', mimeType: 'application/vnd.google-apps.folder', parents: [] }]]);
  let n = 0, refreshes = 0;
  const fetcher = async (url, init = {}) => {
    const u = new URL(url), method = init.method || 'GET', auth = init.headers?.Authorization;
    calls.push({ method, url: u.origin + u.pathname, query: Object.fromEntries(u.searchParams), auth, headers: init.headers || {} });
    const ok = data => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
    if (u.href === 'https://oauth2.googleapis.com/token') {
      const body = new URLSearchParams(init.body);
      if (body.get('grant_type') === 'authorization_code') return ok({ refresh_token: 'new-refresh', access_token: 'a0', expires_in: 3600, scope: 'https://www.googleapis.com/auth/drive.file' });
      refreshes++; return ok({ access_token: 'access-' + refreshes, expires_in: 3600 });
    }
    if (auth !== 'Bearer access-' + refreshes && !u.pathname.startsWith('/upload-session')) return new Response('', { status: 401 });
    if (u.pathname === '/drive/v3/about') return ok({ user: { emailAddress: 'handler@church.example' } });
    if (u.pathname === '/drive/v3/files' && method === 'GET') {
      const m = /^name = '(.+)' and '(.+)' in parents/.exec(u.searchParams.get('q')) || [];
      const p = /^'(.+)' in parents/.exec(u.searchParams.get('q'));
      const list = [...files.values()].filter(f => m[1] ? f.name === m[1] && f.parents.includes(m[2]) : p && f.parents.includes(p[1]));
      return ok({ files: list });
    }
    if (u.pathname === '/drive/v3/files' && method === 'POST') { const b = JSON.parse(init.body), id = 'folder' + (++n) + 'xxxxxxxx'; files.set(id, { id, ...b }); return ok({ id }); }
    if (u.pathname === '/upload/drive/v3/files') { const b = JSON.parse(init.body), id = 'file' + (++n) + 'xxxxxxxxxx'; files.set(id, { id, ...b, mimeType: init.headers['X-Upload-Content-Type'] }); return new Response(null, { headers: { Location: 'https://www.googleapis.com/upload-session/' + id } }); }
    if (u.pathname.startsWith('/upload-session/')) { const f = files.get(u.pathname.split('/').pop()); f.bytes = new Uint8Array(init.body); return ok({ id: f.id, name: f.name, size: String(f.bytes.length) }); }
    const fm = /^\/drive\/v3\/files\/(.+)$/.exec(u.pathname);
    if (fm) {
      const f = files.get(decodeURIComponent(fm[1]));
      if (!f) return new Response('', { status: 404 });
      if (method === 'PATCH') {
        const b = JSON.parse(init.body); if (b.name) f.name = b.name;
        if (u.searchParams.get('addParents')) f.parents = [u.searchParams.get('addParents')];
        return ok({ id: f.id, name: f.name });
      }
      if (u.searchParams.get('alt') === 'media') return new Response(f.bytes, { headers: { 'Content-Type': f.mimeType, 'Content-Length': String(f.bytes.length) } });
      return ok({ id: f.id, name: f.name, mimeType: f.mimeType, size: String(f.bytes?.length || 0), parents: f.parents, trashed: false });
    }
    return new Response('unexpected ' + method + ' ' + url, { status: 500 });
  };
  return { fetcher, calls, files };
}

test('Google back end: consent URL, code exchange, refresh, resumable upload, move with parents', async () => {
  const env = environment({ SONGS_FAKE_DRIVE: '', GOOGLE_CLIENT_ID: 'client.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'not-a-secret' });
  await asStaff(env);
  const g = mockGoogle(), admin = await cookieFor(env, 'admin');
  const start = await googleApi(new Request(BASE + '/api/google/connect', { headers: { Cookie: admin } }), env, { now: NOW, fetcher: g.fetcher });
  const consent = new URL(start.headers.get('Location'));
  assert.equal(consent.origin + consent.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(consent.searchParams.get('scope'), 'https://www.googleapis.com/auth/drive.file');
  assert.equal(consent.searchParams.get('redirect_uri'), BASE + '/api/google/callback');
  assert.equal(consent.searchParams.get('access_type'), 'offline'); assert.equal(consent.searchParams.get('prompt'), 'consent');
  const nonce = /=([a-f0-9]{32});/.exec(start.headers.get('Set-Cookie'))[1];
  const back = await googleApi(new Request(`${BASE}/api/google/callback?code=4/abc&state=${consent.searchParams.get('state')}`, { headers: { Cookie: `${STATE_COOKIE}=${nonce}` } }), env, { now: NOW, fetcher: g.fetcher });
  assert.equal(back.status, 200);
  assert.equal((await refreshToken(env)).token, 'new-refresh');
  assert.equal(JSON.parse(env.ATT_DB.raw.prepare("SELECT value FROM settings WHERE key = 'google_drive'").get().value).email, 'handler@church.example');
  // Upload through the API with the Google back end.
  const staff = await cookieFor(env, 'staff');
  const api = (method, path, body, type) => songsApi(new Request(BASE + '/api/songs/' + path, { method, headers: { Cookie: staff, Origin: BASE, 'Content-Type': type || 'application/json' }, body }), env, { now: NOW, fetcher: g.fetcher });
  const id = (await (await api('POST', 'song', JSON.stringify({ title_zh: "主's 愛" }))).json()).song.id;
  const up1 = await (await api('POST', `upload?song=${id}&kind=score&key=G`, pdf('one'), 'application/pdf')).json();
  const up2 = await api('POST', `upload?song=${id}&kind=score&key=G`, pdf('two'), 'application/pdf');
  assert.equal(up2.status, 201);
  const start2 = g.calls.find(c => c.url.endsWith('/upload/drive/v3/files'));
  assert.equal(start2.query.uploadType, 'resumable'); assert.equal(start2.headers['X-Upload-Content-Type'], 'application/pdf');
  assert.ok(g.calls.some(c => c.method === 'GET' && /name = '主\\'s 愛'/.test(c.query.q || ''))); // quote escaped in the Drive query
  const move = g.calls.find(c => c.method === 'PATCH');
  assert.ok(move.query.addParents && move.query.removeParents);
  const old = g.files.get((env.ATT_DB.raw.prepare('SELECT drive_id FROM song_files WHERE id = ?').get(up1.file.id)).drive_id);
  assert.equal(old.name, '樂譜（G調） 2026-11-06 2215.pdf');
  assert.equal(g.calls.filter(c => c.url === 'https://oauth2.googleapis.com/token').length, 3); // exchange, refresh for about, one refresh reused for all uploads
  // Reading streams the Drive bytes back.
  const cur = env.ATT_DB.raw.prepare("SELECT id FROM song_files WHERE state = 'current'").get().id;
  const r = await api('GET', `download/${cur}`);
  assert.equal(new TextDecoder().decode(await r.arrayBuffer()), new TextDecoder().decode(pdf('two')));
  // Without any Google settings the library is shown but files say "not connected".
  const bare = environment({ SONGS_FAKE_DRIVE: '' }); await asStaff(bare);
  const s2 = client(bare, await cookieFor(bare, 'staff'));
  const sid = (await s2('POST', 'song', { title_zh: '測試' })).data.song.id;
  assert.equal((await s2('POST', `upload?song=${sid}&kind=score&key=`, pdf('x'))).data.error, 'drive_not_connected');
  assert.equal((await s2('GET', 'list')).status, 200);
});

test('router: /api/songs/* behind the login, /members/songs/ still the member page', async () => {
  const env = environment(), files = { memberScript: 'js', memberHTML: '<html>' };
  assert.equal((await respond(new Request(BASE + '/api/songs/list'), env, files)).status, 401);
  const member = await cookieFor(env, 'member');
  const r = await respond(new Request(BASE + '/api/songs/list', { headers: { Cookie: member } }), env, files);
  assert.equal(r.status, 200); assert.equal(r.headers.get('Cache-Control'), 'private, no-cache');
  assert.equal((await respond(new Request(BASE + '/members/songs/', { headers: { Cookie: member } }), env, files)).status, 200);
  assert.equal((await respond(new Request(BASE + '/api/google/connect', { headers: { Cookie: member } }), env, files)).status, 403);
});

test('GET /api/songs/picker: 同工 only, needs the Picker settings and a Drive connection, no-store', async () => {
  // Fake Drive: the page keeps its own demo picker.
  const fake = environment(); await asStaff(fake);
  assert.equal((await client(fake, await cookieFor(fake, 'member'))('GET', 'picker')).status, 403);
  assert.equal((await client(fake, null)('GET', 'picker')).status, 401);
  assert.deepEqual((await client(fake, await cookieFor(fake, 'staff'))('GET', 'picker')).data, { mode: 'fake' });
  assert.equal((await client(fake, await cookieFor(fake, 'staff'))('GET', 'drive')).data.picker, true);
  // Google mode.
  const google = { SONGS_FAKE_DRIVE: '', GOOGLE_CLIENT_ID: 'client.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'not-a-secret' };
  const call = async (env, role, fetcher) => {
    const r = await songsApi(new Request(BASE + '/api/songs/picker', { headers: { Cookie: await cookieFor(env, role) } }), env, { now: NOW, fetcher });
    return { status: r.status, headers: r.headers, data: await r.json() };
  };
  const g = mockGoogle();
  // No API key / project number → not configured (even with a token secret).
  for (const extra of [{}, { GOOGLE_PICKER_API_KEY: 'test-key' }, { GOOGLE_PROJECT_NUMBER: '123456789012' }, { GOOGLE_PICKER_API_KEY: 'test-key', GOOGLE_PROJECT_NUMBER: 'not-a-number' }]) {
    const env = environment({ ...google, GOOGLE_REFRESH_TOKEN: 'r', ...extra }); await asStaff(env);
    const r = await call(env, 'staff', g.fetcher);
    assert.equal(r.status, 409); assert.equal(r.data.error, 'picker_not_configured');
    assert.equal((await client(env, await cookieFor(env, 'staff'))('GET', 'drive')).data.picker, false);
  }
  const ready = { ...google, GOOGLE_PICKER_API_KEY: 'test-key', GOOGLE_PROJECT_NUMBER: '123456789012' };
  // Settings but no refresh token → Drive not connected.
  const bare = environment(ready); await asStaff(bare);
  assert.equal((await call(bare, 'staff', g.fetcher)).data.error, 'drive_not_connected');
  assert.equal((await call(bare, 'staff', g.fetcher)).status, 409);
  // A refresh token Google no longer accepts → also not connected.
  const revoked = environment({ ...ready, GOOGLE_REFRESH_TOKEN: 'revoked-' + randomBytes(4).toString('hex') }); await asStaff(revoked);
  const bad = async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
  assert.deepEqual([(await call(revoked, 'staff', bad)).status, (await call(revoked, 'staff', bad)).data.error], [409, 'drive_not_connected']);
  // Connected: key, App ID, a short-lived token, the 網站／詩歌庫 folder once known.
  const env = environment({ ...ready, GOOGLE_REFRESH_TOKEN: 'picker-' + randomBytes(4).toString('hex') }); await asStaff(env);
  assert.equal((await call(env, 'member', g.fetcher)).status, 403);
  const first = await call(env, 'admin', g.fetcher);
  assert.equal(first.status, 200); assert.equal(first.headers.get('Cache-Control'), 'no-store');
  assert.equal(first.data.apiKey, 'test-key'); assert.equal(first.data.appId, '123456789012'); assert.equal(first.data.mode, 'google');
  assert.match(first.data.token, /^access-\d+$/); assert.ok(Date.parse(first.data.expiresAt) > Date.now() + 50 * 60000);
  assert.equal(first.data.folderId, null);
  await env.ATT_DB.prepare("INSERT INTO drive_folders (path, drive_id) VALUES ('網站/詩歌庫', 'folder-root-xxxxxx')").run();
  const again = await call(env, 'staff', g.fetcher);
  assert.equal(again.data.token, first.data.token); // reused within the isolate
  assert.equal(again.data.folderId, 'folder-root-xxxxxx');
  assert.equal((await client(env, await cookieFor(env, 'staff'))('GET', 'drive')).data.picker, true);
  // Nothing about the token is written to D1.
  assert.ok(!JSON.stringify(env.ATT_DB.raw.prepare('SELECT * FROM settings').all()).includes(first.data.token));
});

test('CSP: Google Picker sources only on the 肢體專區 page', async () => {
  const env = environment(), files = { memberScript: 'js', memberHTML: '<html>' };
  const member = await cookieFor(env, 'member');
  const page = (await respond(new Request(BASE + '/members/songs/', { headers: { Cookie: member } }), env, files)).headers.get('Content-Security-Policy');
  assert.match(page, /script-src 'self' https:\/\/apis\.google\.com;/);
  assert.match(page, /frame-src https:\/\/docs\.google\.com https:\/\/drive\.google\.com https:\/\/www\.youtube-nocookie\.com$/);
  const pub = (await respond(new Request(BASE + '/'), env, files)).headers.get('Content-Security-Policy');
  assert.match(pub, /script-src 'self';/); assert.match(pub, /frame-src https:\/\/www\.youtube-nocookie\.com$/);
  const api = (await respond(new Request(BASE + '/api/songs/list', { headers: { Cookie: member } }), env, files)).headers.get('Content-Security-Policy');
  assert.ok(!api.includes('apis.google.com'));
});

// ---- 歌詞 (made-up test words) ----
const WORDS = '[主歌 Verse 1]\n測試第一行\n測試第二行\n\n下一張簡報\n\n[副歌 Chorus 1（推斷）]\n祢是測試，祂也是';
test('歌詞: sections, slides, 推斷 and search text', () => {
  assert.deepEqual(parseLyrics(WORDS), [{ name: '主歌 Verse 1', inferred: false, slides: [['測試第一行', '測試第二行'], ['下一張簡報']] }, { name: '副歌 Chorus 1', inferred: true, slides: [['祢是測試，祂也是']] }]);
  assert.deepEqual(parseLyrics('沒有標題\n第二行'), [{ name: '', inferred: false, slides: [['沒有標題', '第二行']] }]);
  assert.equal(lyricSearch(WORDS), '測試第一行測試第二行下一張簡報你是測試他也是');
  assert.equal(cleanLyrics(' \r\n'), null); assert.equal(cleanLyrics('[主歌 Verse 1]\n'), null); assert.equal(cleanLyrics('字'.repeat(8001)), null);
  assert.equal(cleanLyrics('一\r\n二  \n\n\n\n三'), '一\n二\n\n三');
});
test('歌詞: 同工 add, edit and delete; 會友 only read; every wording is kept; search finds a line', async () => {
  const env = environment(); await asStaff(env);
  const staff = client(env, await cookieFor(env, 'staff')), member = client(env, await cookieFor(env, 'member')), nobody = client(env, null);
  const song = (await staff('POST', 'song', { title_zh: '測試歌' })).data.song.id; await staff('POST', 'song', { title_zh: '第一行' });
  const body = { song, label: '中文', body: WORDS, sequence: ['主歌 Verse 1', '副歌 Chorus 1'], credits: { words: '測試作者', other: 'x' }, note: '第二行請核對' };
  assert.equal((await nobody('POST', 'lyrics', body)).status, 401); assert.equal((await member('POST', 'lyrics', body)).status, 403);
  assert.equal((await staff('POST', 'lyrics', body, { origin: 'https://evil.example' })).status, 403);
  const made = await staff('POST', 'lyrics', body); assert.equal(made.status, 201);
  const l = made.data.lyrics; assert.equal(l.checked, false); assert.deepEqual(l.credits, { words: '測試作者' }); assert.equal(l.version, 1);
  assert.equal((await staff('POST', 'lyrics', body)).data.error, 'duplicate_label');
  for (const [k, v, e] of [['label', '', 'invalid_label'], ['body', ' ', 'invalid_lyrics'], ['sequence', [''], 'invalid_sequence'], ['credits', [], 'invalid_credits'], ['note', '字'.repeat(301), 'invalid_note']])
    assert.equal((await staff('POST', 'lyrics', { ...body, label: '粵語', [k]: v })).data.error, e);
  assert.equal((await staff('POST', 'lyrics', { ...body, song: 999 })).status, 404);
  assert.equal((await staff('POST', 'lyrics', { ...body, label: '名'.repeat(41) })).data.error, 'invalid_label');
  const wide = (await staff('POST', 'lyrics', { ...body, label: '另一首歌（原曲　Song，檔案 806／304，節錄）', note: '「閃／閉」，請核對？' })).data.lyrics; // longer than 16, 全形標點 kept
  assert.deepEqual([wide.label, wide.note], ['另一首歌（原曲 Song，檔案 806／304，節錄）', '「閃／閉」，請核對？']);
  assert.equal((await staff('DELETE', 'lyrics', { id: wide.id, version: wide.version })).status, 200);
  assert.equal((await staff('POST', 'lyrics', { ...body, label: '長', body: '長'.repeat(8000) })).status, 201);
  const seen = (await member('GET', 'song?id=' + song)).data; assert.equal(seen.lyrics[0].sections.length, 2); assert.equal(seen.can.edit, false);
  assert.equal(seen.lyrics[0].note, '', '會友 do not get the 待核對 note');
  // search: title matches first, then lyric matches; 你 finds 祢; one character searches titles only
  const found = (await member('GET', 'list?q=' + encodeURIComponent('第一行'))).data.songs; assert.deepEqual(found.map(s => [s.title_zh, !!s.by_lyrics]), [['第一行', false], ['測試歌', true]]);
  assert.equal((await member('GET', 'list?q=' + encodeURIComponent('你是測試'))).data.songs.length, 1); assert.equal((await member('GET', 'list?q=' + encodeURIComponent('簡'))).data.songs.length, 0);
  const edit = { ...body, id: l.id, version: 1, body: '[主歌 Verse 1]\n改過的字', checked: true };
  assert.equal((await member('PATCH', 'lyrics', edit)).status, 403);
  const saved = await staff('PATCH', 'lyrics', edit); assert.equal(saved.data.lyrics.version, 2); assert.equal(saved.data.lyrics.checked, true);
  assert.equal((await staff('PATCH', 'lyrics', edit)).data.error, 'lyrics_changed');
  assert.equal((await member('GET', 'list?q=' + encodeURIComponent('第一行'))).data.songs.length, 1);
  assert.equal((await member('DELETE', 'lyrics', { id: l.id, version: 2 })).status, 403); assert.equal((await staff('DELETE', 'lyrics', { id: l.id, version: 1 })).data.error, 'lyrics_changed');
  assert.equal((await staff('DELETE', 'lyrics', { id: l.id, version: 2 })).status, 200);
  assert.deepEqual((await member('GET', 'song?id=' + song)).data.lyrics.map(x => x.label), ['長']);
  assert.deepEqual(env.ATT_DB.raw.prepare('SELECT version, action FROM song_lyric_versions WHERE lyric_id = ? ORDER BY version').all(l.id).map(r => r.version + r.action), ['1create', '2edit', '3delete']);
  assert.equal(JSON.parse(env.ATT_DB.raw.prepare('SELECT data FROM song_lyric_versions WHERE lyric_id = ? AND version = 1').get(l.id).data).body, WORDS);
});

test('作者及版權: kept with the song, shared by its 歌詞, unless one has its own set', async () => {
  const env = environment(); await asStaff(env); const staff = client(env, await cookieFor(env, 'staff')), member = client(env, await cookieFor(env, 'member'));
  const song = (await staff('POST', 'song', { title_zh: '測試歌', credits: { words: '甲', other: 'x' }, copyright_guess: true })).data.song, id = song.id;
  assert.deepEqual(song.credits, { words: '甲' }); assert.equal(song.copyright_guess, false, 'no 版權, so nothing to guess');
  const add = (label, more) => staff('POST', 'lyrics', { song: id, label, body: '第一行', ...more }).then(r => r.data.lyrics), of = async () => (await member('GET', 'song?id=' + id)).data.lyrics.map(l => [l.label, l.own_credits, l.credits]);
  const zh = await add('中文', { own_credits: false, credits: { words: '不會儲存' } }), en = await add('English', { own_credits: true, credits: { translator: '乙' } });
  assert.deepEqual(await of(), [['中文', false, { words: '甲' }], ['English', true, { translator: '乙' }]], 'the whole set is replaced');
  const s2 = (await staff('PATCH', 'song', { id, updated_at: song.updated_at, credits: { words: '丙', copyright: '某機構' }, copyright_guess: true })).data.song; assert.equal(s2.copyright_guess, true);
  assert.deepEqual(await of(), [['中文', false, { words: '丙' }], ['English', true, { translator: '乙' }]], '估計 stays with the song'); await staff('PATCH', 'song', { id, copyright_guess: false });
  assert.deepEqual((await of())[0][2], s2.credits);
  assert.deepEqual((await staff('PATCH', 'song', { id, title_en: 'Test' })).data.song.credits, s2.credits, 'kept when not sent');
  assert.equal((await staff('PATCH', 'song', { id, updated_at: '2020-01-01', title_en: 'Old' })).data.error, 'song_changed'); assert.equal((await staff('PATCH', 'song', { id, credits: [] })).data.error, 'invalid_credits');
  // a page opened before the change: no own_credits
  const old = (l, credits) => staff('PATCH', 'lyrics', { id: l.id, version: l.version, label: l.label, body: '改', credits }).then(r => r.data.lyrics);
  const same = await old(zh, s2.credits); assert.equal(same.own_credits, false); assert.equal((await old(same, { words: '丁' })).own_credits, true);
  assert.deepEqual((await staff('PATCH', 'lyrics', { ...en, own_credits: false })).data.lyrics.credits, s2.credits, 'back to those of the song');
});

test('網上資料: apart from the credits until 同工 accept, replace or drop it', async () => {
  const env = environment(); await asStaff(env); const staff = client(env, await cookieFor(env, 'staff')), member = client(env, await cookieFor(env, 'member')), { raw } = env.ATT_DB;
  const id = (await staff('POST', 'song', { title_zh: '測試歌', credits: { music: '蔡□□', copyright: '某機構' }, copyright_guess: true })).data.song.id;
  const own = (await staff('POST', 'lyrics', { song: id, label: 'English', body: 'A line', own_credits: true, credits: { words: '甲' } })).data.lyrics; await staff('POST', 'lyrics', { song: id, label: '中文', body: '第一行', own_credits: false });
  const found = (value, sure = '高') => ({ value, sure, from: [['某目錄', 'https://example.org/'], ['本庫樂譜', '']] }), web = { words: found('乙'), music: found('蔡某'), translator: found('丙', '中'), copyright: found('某機構') };
  raw.prepare('UPDATE songs SET web = ? WHERE id = ?').run(JSON.stringify(web), id); raw.prepare('UPDATE song_lyrics SET web = ? WHERE id = ?').run(JSON.stringify({ music: found('丁'), year: found('1999') }), own.id);
  const look = async () => (await member('GET', 'song?id=' + id)).data, left = x => Object.keys(x.web).join();
  const first = await look(); assert.deepEqual(first.song.web, web); assert.deepEqual(first.song.credits, { music: '蔡□□', copyright: '某機構' });
  assert.deepEqual(first.lyrics.map(l => [l.credits, left(l)]), [[{ words: '甲' }, 'music,year'], [{ music: '蔡□□' }, '']], 'not among the credits of the 歌詞, which 詩歌簡報 prints');
  // as the page saves: all the fields of the form
  const save = async more => { const { song: s } = await look(); return (await staff('PATCH', 'song', { id, title_zh: s.title_zh, title_en: s.title_en, tags: s.tags, updated_at: s.updated_at, copyright_guess: s.copyright_guess, ...more, credits: { ...s.credits, ...more?.credits } })).data.song; };
  assert.deepEqual((await save({ title_en: 'Test' })).web, web, 'a save that does not touch it accepts nothing');
  let s = await save({ credits: { words: '乙' } }); assert.equal(s.credits.words, '乙'); assert.equal(left(s), 'music,translator,copyright', 'accepted');
  s = await save({ credits: { music: '蔡另' } }); assert.equal(s.credits.music, '蔡另'); assert.equal(left(s), 'translator,copyright', 'replaced');
  s = await save({ web_drop: 'translator' }); assert.equal(s.credits.translator, undefined); assert.equal(left(s), 'copyright', 'dropped');
  s = await save({ copyright_guess: false }); assert.equal(s.credits.copyright, '某機構'); assert.equal(left(s), '', '版權 is no longer 估計');
  assert.deepEqual((await look()).lyrics[1].credits, s.credits);
  for (const path of ['song', 'lyrics']) assert.equal((await member('PATCH', path, { id, web_drop: 'words' })).status, 403);
  // a 歌詞 with its own set
  const edit = async more => { const l = (await look()).lyrics.find(x => x.id === own.id); return (await staff('PATCH', 'lyrics', { ...l, ...more })).data.lyrics; };
  assert.equal(left(await edit({ checked: true })), 'music,year'); let l = await edit({ credits: { words: '甲', music: '丁' } }); assert.equal(l.credits.music, '丁'); assert.equal(left(l), 'year');
  assert.equal(left(await edit({ web_drop: 'year' })), ''); raw.prepare('UPDATE song_lyrics SET web = ? WHERE id = ?').run(JSON.stringify({ year: found('1999') }), own.id);
  assert.equal(left(await edit({ own_credits: false })), '', 'not kept once it shares those of the song'); assert.equal(left(await edit({ own_credits: true })), '');
});

test('作者及版權: moving the earlier data to the song', async () => {
  const at = MIGRATIONS.findIndex(sql => sql.includes('-- [move]')), db = new DatabaseSync(':memory:'); for (const sql of MIGRATIONS.slice(0, at)) db.exec(sql);
  const song = (id, copyright = '', guess = 0) => db.prepare("INSERT INTO songs (id, title_zh, copyright, copyright_guess, created_at, updated_at, updated_role) VALUES (?, ?, ?, ?, '', '', '')").run(id, '歌' + id, copyright, guess);
  const lyric = (id, label, credits, state = 'active') => db.prepare("INSERT INTO song_lyrics (song_id, label, body, credits, search, state, created_at, updated_at, updated_role) VALUES (?, ?, '字', ?, '字', ?, '', '', '')").run(id, label, JSON.stringify(credits), state);
  song(1, '甲社', 1); lyric(1, '中文', { words: 'a', copyright: '© 1999 甲社' }); lyric(1, 'English', { words: 'a', copyright: '© 1999 甲社' }); lyric(1, '舊', { words: 'z' }, 'deleted'); // the same: shared
  song(2); lyric(2, 'English', { translator: 'b' }); lyric(2, '中文', { words: 'a' });                    // a pair: the Chinese set is that of the song
  song(3, '乙社', 1); lyric(3, '第一首', { words: 'a', copyright: '乙' }); lyric(3, '第二首', {});        // several songs: nothing is mixed up
  song(4, '丙社', 1); lyric(4, '中文', { words: 'a' }); song(5, '丁社', 0);                               // only the song had 版權
  song(6); lyric(6, '中文', { translator: 'a' }); lyric(6, '另一中文版本', { translator: 'b' });
  db.exec(MIGRATIONS[at]);
  assert.deepEqual(db.prepare('SELECT id, credits, copyright_guess AS g FROM songs ORDER BY id').all().map(r => [r.id, JSON.parse(r.credits), r.g]), [[1, { words: 'a', copyright: '© 1999 甲社' }, 0], [2, { words: 'a' }, 0], [3, {}, 0], [4, { words: 'a', copyright: '丙社' }, 1], [5, { copyright: '丁社' }, 0], [6, {}, 0]]);
  assert.deepEqual(db.prepare('SELECT song_id || label AS l FROM song_lyrics WHERE own_credits = 1 ORDER BY id').all().map(r => r.l), ['1舊', '2English', '3第一首', '3第二首', '6中文', '6另一中文版本']);
});

test('list: kept ready-made, never out of date', async () => {
  const env = environment(); await asStaff(env);
  const staff = client(env, await cookieFor(env, 'staff')), member = client(env, await cookieFor(env, 'member')), { prepare } = env.ATT_DB, raw = env.ATT_DB.raw;
  let reads = 0; env.ATT_DB.prepare = sql => { if (sql.includes('FROM songs s')) reads++; return prepare(sql); };
  // What the list says, and how many times all songs were read for it.
  const look = async (path = 'list') => { reads = 0; const r = await member('GET', path); assert.equal(r.status, 200); return [r.data, reads]; };
  // After each change: read again once, then ready-made and the same.
  const fresh = async what => { const [a, n] = await look(), [b, m] = await look(); assert.equal(n, 1, what + ': read again'); assert.equal(m, 0, what + ': kept'); assert.deepEqual(b, a, what); return a; };
  assert.equal((await fresh('empty')).total, 0);
  assert.deepEqual(Object.keys((await look())[0]).sort(), ['can', 'query', 'recent', 'songs', 'tags', 'total']);
  const id = (await staff('POST', 'song', { title_zh: '奇異恩典', title_en: '', tags: [] })).data.song.id; assert.equal((await fresh('new song')).songs[0].title_zh, '奇異恩典');
  await staff('PATCH', 'song', { id, title_zh: '奇異恩典頌', title_en: '', tags: ['其他'] }); assert.deepEqual((await fresh('edit')).tags, [{ name: '其他', count: 1 }]);
  await staff('POST', `upload?song=${id}&kind=score&key=G`, pdf('a')); assert.deepEqual((await fresh('upload')).songs[0].keys, ['G']);
  await staff('POST', `upload?song=${id}&kind=score&key=C`, pdf('c')); assert.deepEqual((await fresh('second key')).songs[0].keys, ['C', 'G'], 'by key, not by upload');
  const l = (await staff('POST', 'lyrics', { song: id, label: '中文', body: '第一行' })).data.lyrics; assert.equal((await fresh('歌詞')).songs[0].lyrics, true);
  // Correcting the words does not change the list; searching uses the kept list and finds the new words.
  await staff('PATCH', 'lyrics', { ...l, body: '新的字句', checked: true }); const [found, n] = await look('list?q=' + encodeURIComponent('新的字句')); assert.equal(n, 0); assert.equal(found.songs[0].by_lyrics, true);
  await staff('DELETE', 'lyrics', { id: l.id, version: 2 }); assert.equal((await fresh('歌詞 deleted')).songs[0].lyrics, false);
  for (const f of (await member('GET', 'song?id=' + id)).data.files) await staff('DELETE', 'file', { id: f.id }); assert.equal((await fresh('file deleted')).songs[0].score, false);
  raw.exec("INSERT INTO songs (title_zh, created_at, updated_at, updated_role) VALUES ('匯入', '2026-01-01', '2026-01-01', 'x')"); assert.equal((await fresh('SQL import')).total, 2);
  await staff('DELETE', 'song', { id }); assert.equal((await fresh('song deleted')).total, 1);
  // A change while the list is being made: that list is not kept.
  raw.exec('UPDATE song_list SET rev = rev + 1'); let once = true; const count = env.ATT_DB.prepare;
  env.ATT_DB.prepare = sql => { if (once && sql.startsWith('UPDATE song_list')) { once = false; raw.exec("UPDATE songs SET title_zh = '同時改' WHERE title_zh = '匯入'"); } return count(sql); };
  await look(); assert.equal((await fresh('change meanwhile')).songs[0].title_zh, '同時改');
  // The list is still shown when it cannot be kept.
  raw.exec('UPDATE song_list SET rev = rev + 1'); const log = console.error; console.error = () => {};
  env.ATT_DB.prepare = sql => sql.startsWith('UPDATE song_list') ? { bind: () => ({ run: async () => { throw new Error('limit'); } }) } : prepare(sql);
  assert.equal((await member('GET', 'list')).data.total, 1); console.error = log;
});

test('list: a browser that has it is only told that it is the same, and only while it is', async () => {
  const env = environment(); await asStaff(env);
  const cookie = {}; for (const role of ['member', 'staff', 'admin']) cookie[role] = await cookieFor(env, role);
  const ask = async (role, tag, path = 'list') => { const r = await respond(new Request(BASE + '/api/songs/' + path, { headers: { ...(cookie[role] ? { Cookie: cookie[role] } : {}), ...(tag ? { 'If-None-Match': tag } : {}) } }), env, {}); return { status: r.status, tag: r.headers.get('ETag'), kept: r.headers.get('Cache-Control'), text: await r.text() }; };
  const staff = client(env, cookie.staff), id = (await staff('POST', 'song', { title_zh: '甲' })).data.song.id, a = await ask('member');
  assert.deepEqual([a.status, a.kept], [200, 'private, no-cache']); assert.equal((await ask('member')).tag, a.tag, 'the same after it was made and kept');
  for (const t of [a.tag, 'W/' + a.tag]) { const same = await ask('member', t); assert.deepEqual([same.status, same.text, same.tag], [304, '', a.tag]); }
  // Another role, a changed list, another version or a wrong tag: the whole list.
  const s = await ask('staff', a.tag); assert.equal(s.status, 200); assert.equal(JSON.parse(s.text).can.edit, true); assert.equal((await ask('staff', s.tag)).status, 304); assert.equal((await ask('member', s.tag)).status, 200);
  for (const t of ['"view."', '""', '*', '"view.1:0"', '"view.%"']) assert.equal((await ask('member', t)).status, 200, t);
  await staff('PATCH', 'song', { id, title_zh: '乙', title_en: '', tags: [] }); const b = await ask('member', a.tag); assert.equal(b.status, 200); assert.equal(JSON.parse(b.text).songs[0].title_zh, '乙'); assert.notEqual(b.tag, a.tag); assert.equal((await ask('member', b.tag)).status, 304);
  // Nothing without a login; searches and 管理員 (whose answer has backup_problem) are never kept.
  assert.equal((await ask('nobody', b.tag)).status, 401); assert.deepEqual([(await ask('admin')).kept, (await ask('admin')).tag], ['no-store', null]); assert.equal((await ask('member', b.tag, 'list?q=' + encodeURIComponent('乙'))).kept, 'no-store');
});
test('the page of 詩歌庫 finds names itself and asks only for 歌詞: the same answer as the API', async () => {
  const env = environment(); await asStaff(env);
  const staff = client(env, await cookieFor(env, 'staff')), member = client(env, await cookieFor(env, 'member')), { searchWords, asksWords, find } = globalThis.songsFind;
  for (const [title_zh, title_en, tags, body] of [['0002 我心所慕', '', [], '主祢是我心所慕'], ['主愛', 'The Love of God', ['其他'], '神的愛何等偉大'], ['神的愛', '', [], '主愛何等長闊'], ['主愛長闊高深', '', ['只有鼓譜'], ''], ['', 'Amazing Grace', [], 'how sweet the sound'], ['奇異恩典', 'Amazing Grace', ['其他'], '奇異恩典何等甘甜']]) {
    const id = (await staff('POST', 'song', { title_zh, title_en, tags })).data.song.id; if (body) await staff('POST', 'lyrics', { song: id, label: '中文', body });
  }
  const songs = (await member('GET', 'list')).data.songs, words = songs.map(searchWords); let byWords = 0;
  for (const q of ['主', '主愛', '主 愛', '神的愛', '何等', '恩典', 'amazing', 'AMAZING  grace', 'sweet the', '其他', '只有', '袮是', '你是', '0002', '2 我心', '１２', '!!', '沒有這首', 'g', '。愛。']) {
    const api = (await member('GET', 'list?q=' + encodeURIComponent(q))).data.songs, ids = (await member('GET', 'list?only=words&q=' + encodeURIComponent(q))).data.ids;
    assert.deepEqual(find(songs, words, q, asksWords(q) ? ids : []), api, q); byWords += api.filter(s => s.by_lyrics).length;
    if (!asksWords(q)) assert.equal(api.some(s => s.by_lyrics), false, q + ': nothing to ask');
  }
  assert.ok(byWords > 5); assert.equal((await client(env, null)('GET', 'list?only=words&q=x')).status, 401);
});
test('歌詞 search: packed 100 songs to a row, made again only where something changed', async () => {
  const env = environment(); await asStaff(env);
  const staff = client(env, await cookieFor(env, 'staff')), raw = env.ATT_DB.raw, { batch } = env.ATT_DB;
  let made = 0; env.ATT_DB.batch = async list => { if (list.length === 2) { const r = await batch(list); if (r[0].meta && !r[0].results) made += r[0].meta.changes; return r; } return batch(list); };
  const find = async q => { made = 0; const r = await staff('GET', 'list?q=' + encodeURIComponent(q)); assert.equal(r.status, 200); return r.data.songs.sort((a, b) => a.id - b.id).map(s => s.id + (s.by_lyrics ? '*' : '')); };
  // Songs 1–250: three rows. As imported by SQL, without the website.
  for (let i = 1; i <= 250; i++) raw.prepare("INSERT INTO songs (title_zh, created_at, updated_at, updated_role) VALUES (?, '2026-01-01', '2026-01-01', 'x')").run('詩' + i);
  for (const [id, text] of [[5, '主愛長存'], [150, '主愛不變\n第二行'], [250, '另一首']]) raw.prepare("INSERT INTO song_lyrics (song_id, label, body, search, created_at, updated_at, updated_role) VALUES (?, '中文', ?, ?, 'a', 'a', 'x')").run(id, text, lyricSearch(text));
  assert.deepEqual(await find('主愛'), ['5*', '150*']); assert.equal(made, 3, 'every row the first time');
  assert.deepEqual(await find('不變第二'), ['150*'], 'across lines, as before'); assert.equal(made, 0, 'kept');
  const l = (await staff('POST', 'lyrics', { song: 7, label: '中文', body: '新的主愛' })).data.lyrics; assert.deepEqual(await find('主愛'), ['5*', '7*', '150*']); assert.equal(made, 1, 'one row');
  await staff('PATCH', 'lyrics', { ...l, checked: true }); assert.deepEqual(await find('主愛'), ['5*', '7*', '150*']); assert.equal(made, 0, 'ticking 已核對 changes no words');
  await staff('PATCH', 'lyrics', { ...l, version: 2, body: '改了' }); assert.deepEqual(await find('主愛'), ['5*', '150*']); assert.deepEqual(await find('改了'), ['7*']);
  await staff('DELETE', 'lyrics', { id: l.id, version: 3 }); assert.deepEqual(await find('改了'), []);
  raw.exec('UPDATE song_lyrics SET song_id = 151 WHERE song_id = 5'); assert.deepEqual(await find('主愛'), ['150*', '151*']); // both rows are made again
  raw.exec('DELETE FROM song_lyrics WHERE song_id = 150'); assert.deepEqual(await find('主愛'), ['151*']);
  await staff('DELETE', 'song', { id: 151 }); assert.deepEqual(await find('主愛'), [], 'a deleted song is not shown');
});

test('每晚備份: small steps, a copy only after changes, exact restore, problems shown', async () => {
  const env = environment(); await asStaff(env);
  const staff = client(env, await cookieFor(env, 'staff')), admin = client(env, await cookieFor(env, 'admin')), member = client(env, await cookieFor(env, 'member'));
  const real = (await import('../src/drive.js')).fakeDrive(env.ATT_DB), folders = async () => real.list(await real.folder(await real.folder('root', '網站'), '詩歌庫備份'));
  const step = (day, o = {}) => songsBackup(env, { now: NOW + day * 86400e3, ...o });
  const night = async day => { for (let i = 0; i < 60; i++) { const r = await step(day); if (r.done) return r; assert.ok(!r.failed); } assert.fail('not finished in 60 runs'); };
  const load = async f => { const list = await real.list(f.id), text = async x => (await real.read(x.id)).text(); return [JSON.parse(await text(list.find(x => x.name === '目錄.json'))), await Promise.all(list.filter(x => x.name.endsWith('.jsonl')).map(text))]; };
  const song = (await staff('POST', 'song', { title_zh: '奇異恩典', title_en: "O'Brien \"Amazing\"", tags: ['其他'] })).data.song.id;
  for (let i = 0; i < 1300; i++) env.ATT_DB.raw.prepare("INSERT INTO songs (title_zh, created_at, updated_at, updated_role) VALUES (?, '2026-01-01', '2026-01-01', 'x')").run('歌' + i); // several pieces
  env.ATT_DB.raw.prepare("UPDATE songs SET web = ? WHERE id = 5").run('{"words":{"value":"甲","sure":"高","from":[["乙",""]]}}');
  await staff('POST', `upload?song=${song}&kind=score&key=G`, pdf('a')); await staff('POST', `upload?song=${song}&kind=score&key=G`, pdf('b'));
  const l = (await staff('POST', 'lyrics', { song, label: '中文', body: "[主歌 Verse 1]\n祢的「愛」\\ it's\n第二行\n\n下一張 \u2028", credits: { words: '作者' }, note: '備註' })).data.lyrics;
  assert.deepEqual(await step(0), { done: false, step: 0, steps: 7 }); assert.equal((await folders())[0].name, '（未完成）2026-11-06 2215');
  assert.equal((await night(0)).saved, true); assert.deepEqual((await folders()).map(f => f.name), ['2026-11-06 2215']);
  assert.equal((await step(0)).saved, false); assert.equal((await night(1)).saved, false); assert.equal((await folders()).length, 1);
  await staff('PATCH', 'lyrics', { ...l, checked: true, body: l.body + '\n新一行' }); assert.equal((await night(2)).saved, true);
  // An edit in the middle: seen before finishing, the copy goes to the bin and a new one starts.
  const old = (await staff('GET', 'song?id=' + song)).data.old[0]; await staff('POST', 'restore', { id: old.id }); await step(3); await step(3); await step(3);
  await staff('PATCH', 'song', { id: song, title_zh: '奇異恩典', title_en: '', tags: [] });
  for (let i = 3; i <= 7; i++) assert.deepEqual(await step(3), { done: false, step: i, steps: 7 });
  assert.deepEqual(await step(3), { done: false, step: 0, steps: 7 });
  // Looking for changes reads every row, so a whole copy does it twice: to start (above) and to finish.
  const { prepare } = env.ATT_DB; let looks = 0; env.ATT_DB.prepare = sql => { if (sql.includes('AS signature')) looks++; return prepare(sql); };
  assert.equal((await night(3)).saved, true); env.ATT_DB.prepare = prepare; assert.equal(looks, 1); assert.equal((await folders()).length, 3); assert.ok((await folders()).every(f => !f.name.includes('未完成')));
  const [manifest, texts] = await load((await folders()).at(-1)), other = environment();
  other.ATT_DB.raw.exec("INSERT INTO songs (id, title_zh, created_at, updated_at, updated_role) VALUES (7777, '舊', '', '', '')"); other.ATT_DB.raw.exec(restoreSongsSql(manifest, [...texts, texts[0]])); // a piece uploaded twice
  for (const t of Object.keys(TABLES)) {
    const all = e => e.ATT_DB.raw.prepare(`SELECT * FROM ${t} ORDER BY ${TABLES[t][0]}`).all(); assert.deepEqual(all(other), all(env), t); // `search` included
    assert.deepEqual(new Set(env.ATT_DB.raw.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name).filter(c => t !== 'song_lyrics' || c !== 'search')), new Set(TABLES[t][2]), t + ': a new column must be added to the backup');
  }
  // copies from before 網上資料, and from before 作者及版權 moved to the song
  const three = environment(), edited = f => texts.map(t => t.trimEnd().split('\n').map(line => { const x = JSON.parse(line); f(x); return JSON.stringify(x); }).join('\n') + '\n'), rows = e => e.ATT_DB.raw.prepare('SELECT * FROM songs ORDER BY id').all().map(r => ({ ...r }));
  three.ATT_DB.raw.exec(restoreSongsSql({ ...manifest, format: 'fhcem-songs-3' }, edited(x => { delete x.r.web; }))); assert.deepEqual(rows(three), rows(env).map(r => ({ ...r, web: '{}' }))); assert.notDeepEqual(rows(three), rows(env));
  const before = environment(), past = edited(x => { delete x.r.web; if (x.t === 'songs') delete x.r.credits; if (x.t === 'song_lyrics') { delete x.r.own_credits; x.r.credits = '{"words":"作者"}'; } });
  before.ATT_DB.raw.exec(restoreSongsSql({ ...manifest, format: 'fhcem-songs-2' }, past)); assert.ok(before.ATT_DB.raw.prepare("SELECT 1 FROM songs WHERE credits = '{\"words\":\"作者\"}'").get());
  assert.throws(() => restoreSongsSql(manifest, texts.slice(1)), /incomplete/); assert.throws(() => restoreSongsSql(manifest, [texts[0].split('\n').slice(1).join('\n'), ...texts.slice(1)]), /incomplete/); assert.throws(() => restoreSongsSql({ items: [] }, texts), /Not a/);
  // Problems are kept for the 管理員 and the step is tried again; the last good copy stays on record.
  const log = console.error; console.error = () => {};
  await staff('DELETE', 'lyrics', { id: l.id, version: 2 }); await step(4);
  assert.equal((await step(4, { drive: { ...real, upload: async () => { throw new Error('revoked'); } } })).failed, true); assert.equal((await step(4, { drive: { ...real, upload: async () => ({ size: 3 }) } })).failed, true); console.error = log;
  let b = (await admin('GET', 'drive')).data.backup; assert.match(b.error, /Google Drive/); assert.equal(b.saved, new Date(NOW + 3 * 86400e3).toISOString()); assert.equal(b.signature, undefined);
  assert.equal((await admin('GET', 'list')).data.backup_problem, true); assert.equal((await staff('GET', 'list')).data.backup_problem, undefined);
  assert.equal((await step(4)).step, 1); assert.equal((await admin('GET', 'drive')).data.backup.error, null); assert.equal((await night(4)).saved, true);
  // 「立即備份」: 管理員 only, repeated until done, also without changes; two runs at once do no harm.
  for (const c of [staff, member]) assert.equal((await c('POST', 'backup', { start: true })).status, 403);
  let r = (await admin('POST', 'backup', { start: true })).data; assert.equal(r.done, false);
  for (let i = 0; i < 9 && !r.done; i++) { r = (await admin('POST', 'backup', {})).data; if (i === 1) await Promise.all([step(0), step(0)]); }
  assert.equal(r.saved ?? true, true); assert.equal(r.backup.counts.songs, 1301); assert.equal(r.backup.late, false); assert.equal((await admin('GET', 'list')).data.backup_problem, false);
  restoreSongsSql(...await load((await folders()).find(f => f.name === '2026-11-06 2215' && f.id !== undefined)));
  assert.ok(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').includes(`"${SONGS_CRON}"`));
});
