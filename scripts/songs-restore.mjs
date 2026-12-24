// Turns one finished 詩歌庫備份 folder (church Drive, 網站／詩歌庫備份／<日期時間>, downloaded and
// unzipped) back into SQL. Replaces ALL songs, score records and 歌詞 in the target database.
// The PDFs stay on Drive; the copy keeps their Drive ids.
//
// usage: node scripts/songs-restore.mjs <folder> > /tmp/songs-restore.sql
//        npx wrangler d1 execute ATT_DB --local --file /tmp/songs-restore.sql   (check first, then --remote)
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TABLES, FORMAT, MANIFEST } from '../src/songs-backup.js';
import { lyricSearch } from '../src/songs-core.js';

const q = v => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${(typeof v === 'object' ? JSON.stringify(v) : String(v)).replace(/'/g, "''")}'`;
// texts: the .jsonl files; a piece uploaded twice (a retry) is counted once.
export function restoreSongsSql(manifest, texts) {
  if (manifest?.format !== FORMAT) throw new Error('Not a 詩歌庫備份.');
  const pieces = [...new Set(texts)], rows = pieces.flatMap(t => t.trimEnd().split('\n').map(l => JSON.parse(l))), names = Object.keys(TABLES);
  if (pieces.length !== manifest.files || names.some(t => rows.filter(r => r.t === t).length !== manifest.counts[t])) throw new Error('The backup is incomplete.');
  if (!manifest.counts.songs) throw new Error('The backup has no songs.');
  const insert = ({ t, r }) => {
    if (!TABLES[t] || Object.keys(r).some(c => !TABLES[t][2].includes(c))) throw new Error('Unexpected data: ' + t);
    const row = t === 'song_lyrics' ? { ...r, search: lyricSearch(r.body) } : r, cols = Object.keys(row);
    return `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(c => q(row[c])).join(', ')});`;
  };
  return [...names.toReversed().map(t => `DELETE FROM ${t};`), ...names.flatMap(t => rows.filter(r => r.t === t).map(insert))].join('\n') + '\n';
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2];
  if (!dir) { console.error('usage: node scripts/songs-restore.mjs <folder>'); process.exit(2); }
  process.stdout.write(restoreSongsSql(JSON.parse(readFileSync(join(dir, MANIFEST), 'utf8')), readdirSync(dir).filter(f => f.endsWith('.jsonl')).sort().map(f => readFileSync(join(dir, f), 'utf8'))));
}
