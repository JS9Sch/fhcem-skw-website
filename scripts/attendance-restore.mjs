// Turns one finished 點名備份 folder (church Drive, 網站／點名備份／<日期時間>, downloaded and
// unzipped) back into SQL. Replaces ALL name lists, meetings and marks in the target database.
// Roll-call links and passwords are not in the copy: links already in the target keep working;
// in an empty database 同工 make new ones.
//
// usage: node scripts/attendance-restore.mjs <folder> > /tmp/attendance-restore.sql
//        npx wrangler d1 execute ATT_DB --local --file /tmp/attendance-restore.sql   (check first, then --remote)
import { pathToFileURL } from 'node:url';
import { TABLES, FORMAT } from '../src/attendance-backup.js';
import { copiedRows, insertSql, readCopy } from './songs-restore.mjs';

export function restoreAttendanceSql(manifest, texts) {
  const rows = copiedRows(manifest, texts, { format: FORMAT, tables: TABLES, name: '點名備份' }), names = Object.keys(TABLES);
  if (!manifest.counts.groups) throw new Error('The backup has no groups.');
  // Only what the copy has: one from before 2026-12-25 does not say which 聚會 a group follows.
  const keepLinks = r => ` ON CONFLICT (id) DO UPDATE SET ${Object.keys(r).slice(1).map(c => `${c} = excluded.${c}`).join(', ')};`;
  return [...names.filter(t => t !== 'groups').toReversed().map(t => `DELETE FROM ${t};`),
    ...names.flatMap(t => rows.filter(r => r.t === t).map(({ r }) => t === 'groups' ? insertSql(t, r).slice(0, -1) + keepLinks(r) : insertSql(t, r)))].join('\n') + '\n';
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) { console.error('usage: node scripts/attendance-restore.mjs <folder>'); process.exit(2); }
  process.stdout.write(restoreAttendanceSql(...readCopy(process.argv[2])));
}
