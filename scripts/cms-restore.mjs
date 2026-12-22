// Turns one nightly 內容備份 file (church Drive, 網站／內容備份) back into SQL. Replaces ALL
// 內容管理 content and versions in the target database; 准許名單 is not in the backup and is left alone.
// Pictures and PDFs stay in 網站／圖片及文件; the backup keeps their Drive ids.
//
// usage: node scripts/cms-restore.mjs <backup.json> > /tmp/cms-restore.sql
//        npx wrangler d1 execute ATT_DB --local --file /tmp/cms-restore.sql   (check first, then --remote)
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const TABLES = { cms_versions: 'versions', cms_items: 'items', cms_files: 'files', cms_settings: 'settings' };
const q = v => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${(typeof v === 'object' ? JSON.stringify(v) : String(v)).replace(/'/g, "''")}'`;
export function restoreSql(copy) {
  for (const k of Object.values(TABLES)) if (!Array.isArray(copy?.[k])) throw new Error('Not a 內容備份 file: ' + k);
  if (!copy.items.length) throw new Error('The backup has no items.');
  const insert = t => copy[TABLES[t]].map(r => { const cols = Object.keys(r); if (cols.some(c => !/^[a-z_]+$/.test(c))) throw new Error('Unexpected column'); return `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(c => q(r[c])).join(', ')});`; });
  return [...Object.keys(TABLES).map(t => `DELETE FROM ${t};`), ...['cms_items', 'cms_versions', 'cms_files', 'cms_settings'].flatMap(insert)].join('\n') + '\n';
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) { console.error('usage: node scripts/cms-restore.mjs <backup.json>'); process.exit(2); }
  process.stdout.write(restoreSql(JSON.parse(readFileSync(process.argv[2], 'utf8'))));
}
