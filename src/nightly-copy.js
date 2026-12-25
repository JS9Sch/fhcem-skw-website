// Nightly copies to the church Drive, shared by 詩歌庫 (songs-backup.js) and 團契點名
// (attendance-backup.js): some D1 tables, exactly as stored, to a dated folder 網站／<folder>／<日期時間>.
//
// The church account is on the Workers Free plan: 10 ms of CPU per run, and a whole copy can take
// more. So D1 writes the JSON text and each run uploads one piece of about 200 KB. The cron runs
// every minute for an hour; 「立即備份」 calls the same step until it is done.
import { hkNow } from '../site/lib/live.mjs';
import { openDrive, driveMode, refreshToken } from './drive.js';

export const MANIFEST = '目錄.json', UNFINISHED = '（未完成）';
const REST = 3 * 3600e3, STALE = 20 * 3600e3; // no new copy so soon after one; give up an unfinished copy

// key: the row in settings that keeps the status. folder: under 網站 on Drive. format: name and
// version of the copy, checked by the restore. tables: table → order, rows per piece and columns.
// changes: SQL that gives another value whenever anything in the tables is added, edited or deleted.
export function nightlyCopy({ key, folder: FOLDER, format: FORMAT, tables: TABLES, changes }) {
  const counts = Object.keys(TABLES).map(t => `'${t}', (SELECT COUNT(*) FROM ${t})`).join(', ');
  const SIGNATURE = `SELECT json_object(${counts}) AS counts, (${changes}) AS signature`;
  const piece = (table, i) => {
    const [order, size, cols] = TABLES[table];
    return `SELECT COUNT(*) AS n, group_concat(line, char(10)) AS text FROM (SELECT json_object('t', '${table}', 'r', json_object(${cols.map(c => `'${c}', ${c}`).join(', ')})) AS line FROM ${table} ORDER BY ${order} LIMIT ${size} OFFSET ${size * i})`;
  };

  const piecesOf = counts => Object.keys(TABLES).flatMap(t => Array.from({ length: Math.ceil(counts[t] / TABLES[t][1]) }, (_, i) => [t, i]));

  const read = async env => (await env.ATT_DB.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first())?.value || null;
  async function status(env, now = Date.now()) {
    const s = JSON.parse(await read(env) || '{}');
    return { ok: s.ok || null, saved: s.saved || null, counts: s.counts || null, error: s.error || null, late: !s.ok || now - Date.parse(s.ok) > 2 * 86400e3 };
  }

  // One short step: start a copy if something changed, upload the next piece, or finish. Throws
  // only when D1 itself cannot be read; any other problem is kept for the 管理員 and the same step is tried again next time.
  // Status in settings[key]: ok (last check), saved, counts, signature, error, and run = the
  // unfinished copy {signature, counts, at, name, folder, next, rows}. force = 「立即備份」.
  async function step(env, { now = Date.now(), drive, force = false } = {}) {
    const db = env.ATT_DB, at = new Date(now).toISOString(), stored = await read(env), s = JSON.parse(stored || '{}');
    // Saved only if no other run (cron and button together) moved on meanwhile.
    const keep = async next => {
      const value = JSON.stringify(next);
      const r = stored === null ? await db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING').bind(key, value).run() : await db.prepare('UPDATE settings SET value = ? WHERE key = ? AND value = ?').bind(value, key, stored).run();
      return r.meta.changes > 0;
    };
    try {
      if (!s.run && !force && s.ok && !s.error && now - Date.parse(s.ok) < REST) return { done: true, saved: false };
      if (!drive && !(driveMode(env) === 'fake' || (driveMode(env) && await refreshToken(env)))) { await keep({ ...s, error: '網站未連接教會 Google Drive。' }); return { failed: true }; }
      const d = drive || openDrive(env);
      // SIGNATURE reads every row, and D1 Free allows 5,000,000 a day: only to start and to finish.
      const look = async () => { const r = await db.prepare(SIGNATURE).first(); return { signature: r.signature, counts: JSON.parse(r.counts) }; };
      let run = s.run, seen = null;
      if (run && run.next >= piecesOf(run.counts).length) seen = await look();
      // The pieces must all show the same moment: after any change, or a long stop, begin again.
      if (run && ((seen && run.signature !== seen.signature) || now - Date.parse(run.at) > STALE)) { await d.trash(run.folder).catch(e => { if (e?.code !== 'drive_file_missing') throw e; }); run = null; force = true; }
      if (!run) {
        const { signature, counts } = seen || await look();
        if (!force && signature === s.signature) { await keep({ ...s, ok: at, error: null }); return { done: true, saved: false }; }
        const name = hkNow(now).replace('T', ' ').replace(':', ''), folder = await d.folder(await d.folder(await d.folder(d.rootId, '網站'), FOLDER), UNFINISHED + name);
        await keep({ ...s, run: { signature, counts, at, name, folder, next: 0, rows: 0 } });
        return { done: false, step: 0, steps: piecesOf(counts).length };
      }
      const { signature, counts } = run, pieces = piecesOf(counts), steps = pieces.length;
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
    } catch (e) { console.error(key + ': failed', e?.message); await keep({ ...s, error: '未能寫入教會 Google Drive。' }); return { failed: true }; }
  }
  return { step, status };
}
