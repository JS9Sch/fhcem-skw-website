// Refreshes the text built into the pages (timetable, 同工, 颱風安排) from a nightly 內容備份 file, so
// a page is close to current even with no database and no live copy. Notices and events are left
// out: they have end dates, and members-only items must not enter this public repository.
//
// usage: node scripts/cms-refresh.mjs <backup.json> && npm run build    (then commit both)
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const BUILT_TYPES = ['meeting', 'staff', 'weather'];
export function builtCopy(backup) {
  const rows = backup.items.filter(r => r.state === 'active' && BUILT_TYPES.includes(r.type)).map(({ id, type, data, pos }) => ({ id, type, data, pos }));
  for (const t of BUILT_TYPES) if (!rows.some(r => r.type === t)) throw new Error('The backup has no ' + t);
  const settings = Object.fromEntries(backup.settings.filter(s => BUILT_TYPES.some(t => s.key === 'edited_' + t)).map(s => [s.key, JSON.parse(s.value)]));
  return { from: backup.exported_at, rows, settings };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) { console.error('usage: node scripts/cms-refresh.mjs <backup.json>'); process.exit(2); }
  writeFileSync(new URL('../site/data/cms-copy.json', import.meta.url), JSON.stringify(builtCopy(JSON.parse(readFileSync(process.argv[2], 'utf8'))), null, 1) + '\n');
  console.log('Wrote site/data/cms-copy.json. Now run: npm run build');
}
