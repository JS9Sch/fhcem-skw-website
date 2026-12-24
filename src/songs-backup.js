// 詩歌庫 nightly copy: songs, which Drive file is which score, and all 歌詞 with their earlier
// wordings, to a dated folder in the church Drive 網站／詩歌庫備份. The PDFs are already on Drive.
// scripts/songs-restore.mjs turns such a folder back into SQL.
//
// The church account is on the Workers Free plan: 10 ms of CPU per run, and the whole copy (3 MB)
// takes about 50. So D1 writes the JSON text and each run uploads one piece of about 200 KB. The
// cron runs every minute for an hour; 「立即備份」 calls the same step until it is done.
import { hkNow } from '../site/lib/live.mjs';
import { openDrive, driveMode, refreshToken } from './drive.js';

export const SONGS_CRON = '* 20 * * *'; // also in wrangler.jsonc: 04:00–04:59 Hong Kong, after 內容備份
export const BACKUP_FOLDER = '詩歌庫備份', FORMAT = 'fhcem-songs-2', MANIFEST = '目錄.json', UNFINISHED = '（未完成）';
const REST = 3 * 3600e3, STALE = 20 * 3600e3; // no new copy so soon after one; give up an unfinished copy
// Table → order, rows per piece and columns, copied exactly as stored.
// song_lyrics.search is left out: the restore works it out from the text.
export const TABLES = {
  songs: ['id', 600, ['id', 'title_zh', 'title_en', 'copyright', 'copyright_guess', 'note', 'folder_id', 'state', 'created_at', 'updated_at', 'updated_role', 'tags']],
  song_files: ['id', 600, ['id', 'song_id', 'kind', 'song_key', 'version', 'drive_id', 'size', 'photos', 'state', 'created_at', 'created_role', 'changed_at', 'changed_role']],
  song_originals: ['id', 1000, ['id', 'file_id', 'drive_id', 'seq', 'created_at']],
  song_lyrics: ['id', 120, ['id', 'song_id', 'label', 'body', 'sequence', 'credits', 'note', 'checked', 'version', 'state', 'created_at', 'updated_at', 'updated_role']],
  song_lyric_versions: ['lyric_id, version', 160, ['lyric_id', 'version', 'data', 'action', 'at', 'role']],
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

const piecesOf = counts => Object.keys(TABLES).flatMap(t => Array.from({ length: Math.ceil(counts[t] / TABLES[t][1]) }, (_, i) => [t, i]));

const read = async env => (await env.ATT_DB.prepare("SELECT value FROM settings WHERE key = 'songs_backup'").first())?.value || null;
export async function backupStatus(env, now = Date.now()) {
  const s = JSON.parse(await read(env) || '{}');
  return { ok: s.ok || null, saved: s.saved || null, counts: s.counts || null, error: s.error || null, late: !s.ok || now - Date.parse(s.ok) > 2 * 86400e3 };
}

// One short step: start a copy if something changed, upload the next piece, or finish. Throws
// only when D1 itself cannot be read; any other problem is kept for the 管理員 and the same step is tried again next time.
// Status in settings.songs_backup: ok (last check), saved, counts, signature, error, and run = the
// unfinished copy {signature, counts, at, name, folder, next, rows}. force = 「立即備份」.
export async function songsBackup(env, { now = Date.now(), drive, force = false } = {}) {
  const db = env.ATT_DB, at = new Date(now).toISOString(), stored = await read(env), s = JSON.parse(stored || '{}');
  // Saved only if no other run (cron and button together) moved on meanwhile.
  const keep = async next => {
    const value = JSON.stringify(next);
    const r = stored === null ? await db.prepare("INSERT INTO settings (key, value) VALUES ('songs_backup', ?) ON CONFLICT(key) DO NOTHING").bind(value).run() : await db.prepare("UPDATE settings SET value = ? WHERE key = 'songs_backup' AND value = ?").bind(value, stored).run();
    return r.meta.changes > 0;
  };
  try {
    if (!s.run && !force && s.ok && !s.error && now - Date.parse(s.ok) < REST) return { done: true, saved: false };
    if (!drive && !(driveMode(env) === 'fake' || (driveMode(env) && await refreshToken(env)))) { await keep({ ...s, error: '網站未連接教會 Google Drive。' }); return { failed: true }; }
    const d = drive || openDrive(env), { counts: size, signature } = await db.prepare(SIGNATURE).first(), counts = JSON.parse(size);
    let run = s.run;
    // The pieces must all show the same moment: after any change, or a long stop, begin again.
    if (run && (run.signature !== signature || now - Date.parse(run.at) > STALE)) { await d.trash(run.folder).catch(e => { if (e?.code !== 'drive_file_missing') throw e; }); run = null; force = true; }
    if (!run) {
      if (!force && signature === s.signature) { await keep({ ...s, ok: at, error: null }); return { done: true, saved: false }; }
      const name = hkNow(now).replace('T', ' ').replace(':', ''), folder = await d.folder(await d.folder(await d.folder(d.rootId, '網站'), BACKUP_FOLDER), UNFINISHED + name);
      await keep({ ...s, run: { signature, counts, at, name, folder, next: 0, rows: 0 } });
      return { done: false, step: 0, steps: piecesOf(counts).length };
    }
    const pieces = piecesOf(counts), steps = pieces.length;
    const put = async (name, mime, text) => { const bytes = new TextEncoder().encode(text); if ((await d.upload(run.folder, name, mime, bytes)).size !== bytes.byteLength) throw new Error('short upload'); };
    if (run.next < steps) {
      const [table, i] = pieces[run.next], p = await db.prepare(piece(table, i)).first();
      await put(`${String(run.next + 1).padStart(3, '0')} ${table}.jsonl`, 'application/x-ndjson', p.text + '\n');
      await keep({ ...s, error: null, run: { ...run, next: run.next + 1, rows: run.rows + p.n } });
      return { done: false, step: run.next + 1, steps };
    }
    if (run.rows !== Object.values(counts).reduce((a, b) => a + b, 0)) { await keep({ ...s, run: { ...run, at: new Date(0).toISOString() } }); throw new Error('incomplete copy'); }
    await put(MANIFEST, 'application/json', JSON.stringify({ format: FORMAT, exported_at: run.at, counts, files: steps }));
    await d.rename(run.folder, run.name);
    await keep({ ok: at, saved: run.at, counts, signature, error: null });
    return { done: true, saved: true, step: steps, steps };
  } catch (e) { console.error('songs: backup failed', e?.message); await keep({ ...s, error: '未能寫入教會 Google Drive。' }); return { failed: true }; }
}
