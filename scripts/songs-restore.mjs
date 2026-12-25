// Turns one finished 詩歌庫備份 folder (church Drive, 網站／詩歌庫備份／<日期時間>, downloaded and
// unzipped) back into SQL. Replaces ALL songs, score records and 歌詞 in the target database.
// The PDFs stay on Drive; the copy keeps their Drive ids.
//
// usage: node scripts/songs-restore.mjs <folder> > /tmp/songs-restore.sql
//        npx wrangler d1 execute ATT_DB --local --file /tmp/songs-restore.sql   (check first, then --remote)
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TABLES, FORMAT } from '../src/songs-backup.js';
import { MANIFEST } from '../src/nightly-copy.js';
import { lyricSearch } from '../src/songs-core.js';

const q = v => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${(typeof v === 'object' ? JSON.stringify(v) : String(v)).replace(/'/g, "''")}'`;
export const insertSql = (t, row) => { const cols = Object.keys(row); return `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(c => q(row[c])).join(', ')});`; };
// The rows of a finished copy, checked against its 目錄.json; also used by attendance-restore.mjs.
// texts: the .jsonl files; a piece uploaded twice (a retry) is counted once.
export function copiedRows(manifest, texts, { format, tables, name }) {
  if (manifest?.format !== format) throw new Error(`Not a ${name}.`);
  const pieces = [...new Set(texts)], rows = pieces.flatMap(t => t.trimEnd().split('\n').map(l => JSON.parse(l)));
  if (pieces.length !== manifest.files || Object.keys(tables).some(t => rows.filter(r => r.t === t).length !== manifest.counts[t])) throw new Error('The backup is incomplete.');
  for (const { t, r } of rows) if (!tables[t] || Object.keys(r).some(c => !tables[t][2].includes(c))) throw new Error('Unexpected data: ' + t);
  return rows;
}
export const readCopy = dir => [JSON.parse(readFileSync(join(dir, MANIFEST), 'utf8')), readdirSync(dir).filter(f => f.endsWith('.jsonl')).sort().map(f => readFileSync(join(dir, f), 'utf8'))];

// Copies from before the last changes of the tables. Format 2, from before 作者及版權 moved to the song, is moved
// the same way as the live data was; format 3 only lacks 網上資料, which is then empty.
const OLD = { 'fhcem-songs-2': [readFileSync(new URL('../migrations/0012_song_credits.sql', import.meta.url), 'utf8').split('-- [move]\n')[1]], 'fhcem-songs-3': [] };
export function restoreSongsSql(manifest, texts) {
  const move = OLD[manifest?.format], rows = copiedRows(manifest, texts, { format: move ? manifest.format : FORMAT, tables: TABLES, name: '詩歌庫備份' }), names = Object.keys(TABLES);
  if (!manifest.counts.songs) throw new Error('The backup has no songs.');
  return [...names.toReversed().map(t => `DELETE FROM ${t};`),
    ...names.flatMap(t => rows.filter(r => r.t === t).map(({ r }) => insertSql(t, t === 'song_lyrics' ? { ...r, search: lyricSearch(r.body) } : r))), ...(move || [])].join('\n') + '\n';
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) { console.error('usage: node scripts/songs-restore.mjs <folder>'); process.exit(2); }
  process.stdout.write(restoreSongsSql(...readCopy(process.argv[2])));
}
