// Turns one 詩歌庫備份 file (church Drive, 網站／詩歌庫備份) back into SQL. Replaces ALL songs, score
// records and 歌詞 in the target database. The PDFs stay on Drive; the copy keeps their Drive ids.
//
// usage: node scripts/songs-restore.mjs <詩歌庫備份.jsonl> > /tmp/songs-restore.sql
//        npx wrangler d1 execute ATT_DB --local --file /tmp/songs-restore.sql   (check first, then --remote)
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { TABLES, FORMAT } from '../src/songs-backup.js';
import { lyricSearch } from '../src/songs-core.js';

const q = v => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${(typeof v === 'object' ? JSON.stringify(v) : String(v)).replace(/'/g, "''")}'`;
export function restoreSongsSql(text) {
  const [head, ...rows] = text.trimEnd().split('\n').map(l => JSON.parse(l)), end = rows.pop(), names = Object.keys(TABLES);
  if (head?.format !== FORMAT) throw new Error('Not a 詩歌庫備份 file.');
  if (end?.end !== rows.length || names.some(t => rows.filter(r => r.t === t).length !== head.counts[t])) throw new Error('The file is incomplete.');
  if (!head.counts.songs) throw new Error('The backup has no songs.');
  const insert = ({ t, r }) => {
    if (!TABLES[t] || Object.keys(r).some(c => !TABLES[t][2].includes(c))) throw new Error('Unexpected data: ' + t);
    const row = t === 'song_lyrics' ? { ...r, search: lyricSearch(r.body) } : r, cols = Object.keys(row);
    return `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(c => q(row[c])).join(', ')});`;
  };
  return [...names.toReversed().map(t => `DELETE FROM ${t};`), ...names.flatMap(t => rows.filter(r => r.t === t).map(insert))].join('\n') + '\n';
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) { console.error('usage: node scripts/songs-restore.mjs <詩歌庫備份.jsonl>'); process.exit(2); }
  process.stdout.write(restoreSongsSql(readFileSync(process.argv[2], 'utf8')));
}
