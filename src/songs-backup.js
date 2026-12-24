// 詩歌庫 nightly copy: songs, which Drive file is which score, and all 歌詞 with their earlier
// wordings, to the church Drive 網站／詩歌庫備份. The PDFs are already on Drive.
// scripts/songs-restore.mjs turns a copy back into SQL.
//
// It has its own cron and lets D1 write the JSON text, because a run may use only about 10 ms of
// CPU on the Workers Free plan: parsing every row here took three times as long.
import { hkNow } from '../site/lib/live.mjs';
import { openDrive, driveMode, refreshToken } from './drive.js';

export const SONGS_CRON = '30 19 * * *'; // also in wrangler.jsonc: 03:30 Hong Kong, after 內容備份
export const BACKUP_FOLDER = '詩歌庫備份', FORMAT = 'fhcem-songs-1';
// Table → order, rows per piece (a D1 text value holds 2 MB) and columns, copied exactly as stored.
// song_lyrics.search is left out: the restore works it out from the text.
export const TABLES = {
  songs: ['id', 1000, ['id', 'title_zh', 'title_en', 'copyright', 'copyright_guess', 'note', 'folder_id', 'state', 'created_at', 'updated_at', 'updated_role', 'tags']],
  song_files: ['id', 1500, ['id', 'song_id', 'kind', 'song_key', 'version', 'drive_id', 'size', 'photos', 'state', 'created_at', 'created_role', 'changed_at', 'changed_role']],
  song_originals: ['id', 1500, ['id', 'file_id', 'drive_id', 'seq', 'created_at']],
  song_lyrics: ['id', 200, ['id', 'song_id', 'label', 'body', 'sequence', 'credits', 'note', 'checked', 'version', 'state', 'created_at', 'updated_at', 'updated_role']],
  song_lyric_versions: ['lyric_id, version', 200, ['lyric_id', 'version', 'data', 'action', 'at', 'role']],
};
const counts = Object.keys(TABLES).map(t => `'${t}', (SELECT COUNT(*) FROM ${t})`).join(', ');
// Changes whenever anything above is added, edited, replaced, deleted or put back.
const SIGNATURE = `SELECT json_object(${counts}) AS counts, json_array(
  (SELECT json_array(COUNT(*), MAX(updated_at), SUM(id * (state = 'active')), SUM(length(title_zh) + length(title_en) + length(copyright) + length(note) + length(tags))) FROM songs),
  (SELECT json_array(COUNT(*), MAX(created_at), MAX(changed_at), SUM(id * (state = 'current')), SUM(length(song_key) + length(version))) FROM song_files),
  (SELECT COUNT(*) FROM song_originals),
  (SELECT json_array(COUNT(*), MAX(updated_at), SUM(version), SUM(checked), SUM(length(label) + length(body) + length(sequence) + length(credits) + length(note))) FROM song_lyrics),
  (SELECT json_array(COUNT(*), MAX(at)) FROM song_lyric_versions)) AS signature`;
const piece = (table, i) => {
  const [order, size, cols] = TABLES[table];
  return `SELECT COUNT(*) AS n, group_concat(line, char(10)) AS text FROM (SELECT json_object('t', '${table}', 'r', json_object(${cols.map(c => `'${c}', ${c}`).join(', ')})) AS line FROM ${table} ORDER BY ${order} LIMIT ${size} OFFSET ${size * i})`;
};

export async function backupStatus(env, now = Date.now()) {
  const row = await env.ATT_DB.prepare("SELECT value FROM settings WHERE key = 'songs_backup'").first();
  const s = row?.value ? JSON.parse(row.value) : {};
  return { ok: s.ok || null, saved: s.saved || null, counts: s.counts || null, signature: s.signature || null, error: s.error || null, late: !s.ok || now - Date.parse(s.ok) > 2 * 86400e3 };
}
const remember = (env, s) => env.ATT_DB.prepare("INSERT INTO settings (key, value) VALUES ('songs_backup', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1").bind(JSON.stringify(s)).run();

// Never throws: a problem is kept in the status for the 管理員. force = 「立即備份」.
export async function songsBackup(env, { now = Date.now(), drive, force = false } = {}) {
  const at = new Date(now).toISOString(), { late, ...before } = await backupStatus(env, now);
  const failed = async error => { await remember(env, { ...before, error }); return { failed: true, error }; };
  try {
    if (!drive && !(driveMode(env) === 'fake' || (driveMode(env) && await refreshToken(env)))) return await failed('網站未連接教會 Google Drive。');
    const db = env.ATT_DB, first = await db.prepare(SIGNATURE).first();
    if (!force && first.signature === before.signature) { await remember(env, { ...before, ok: at, error: null }); return { saved: false }; }
    // One batch is one transaction, so an edit made meanwhile is either fully in the copy or not at all.
    const size = JSON.parse(first.counts), pieces = Object.keys(TABLES).flatMap(t => Array.from({ length: Math.floor(size[t] / TABLES[t][1]) + 1 }, (_, i) => piece(t, i)));
    const [head, ...parts] = (await db.batch([SIGNATURE, ...pieces].map(sql => db.prepare(sql)))).map(r => r.results[0]);
    const total = JSON.parse(head.counts), rows = Object.values(total).reduce((a, b) => a + b, 0);
    if (parts.reduce((n, p) => n + p.n, 0) !== rows) throw new Error('incomplete copy');
    const text = [JSON.stringify({ format: FORMAT, exported_at: at, counts: total }), ...parts.filter(p => p.n).map(p => p.text), JSON.stringify({ end: rows })].join('\n') + '\n';
    const d = drive || openDrive(env), folder = await d.folder(await d.folder(d.rootId, '網站'), BACKUP_FOLDER), bytes = new TextEncoder().encode(text);
    const f = await d.upload(folder, `詩歌庫備份 ${hkNow(now).slice(0, 16).replace('T', ' ').replace(':', '')}.jsonl`, 'application/x-ndjson', bytes);
    if (f.size !== bytes.byteLength) throw new Error('short upload');
    await remember(env, { ok: at, saved: at, counts: total, signature: head.signature, error: null });
    return { saved: true, counts: total };
  } catch (e) { console.error('songs: backup failed', e?.message); return failed('未能寫入教會 Google Drive。'); }
}
