// Turns one finished 講道及資源備份 folder (church Drive, 網站／講道及資源備份／<日期時間>, downloaded
// and unzipped) back into SQL. Replaces ALL 講道, 週刊 and 月訊 entries in the target database.
// The files stay on Drive; the copy keeps their Drive ids.
//
// usage: node scripts/library-restore.mjs <folder> > /tmp/library-restore.sql
//        npx wrangler d1 execute ATT_DB --local --file /tmp/library-restore.sql   (check first, then --remote)
import { pathToFileURL } from 'node:url';
import { TABLES, FORMAT } from '../src/library-backup.js';
import { copiedRows, insertSql, readCopy } from './songs-restore.mjs';

export function restoreLibrarySql(manifest, texts) {
  const rows = copiedRows(manifest, texts, { format: FORMAT, tables: TABLES, name: '講道及資源備份' }), names = Object.keys(TABLES);
  if (!manifest.counts.library_items) throw new Error('The backup has no entries.');
  return [...names.toReversed().map(t => `DELETE FROM ${t};`), ...names.flatMap(t => rows.filter(r => r.t === t).map(({ r }) => insertSql(t, r)))].join('\n') + '\n';
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) { console.error('usage: node scripts/library-restore.mjs <folder>'); process.exit(2); }
  process.stdout.write(restoreLibrarySql(...readCopy(process.argv[2])));
}
