// The 05:00–05:59 Hong Kong cron (ATTENDANCE_CRON), one short step a minute: the 團契點名 copy
// first, then the 講道及資源 copy once 團契點名 has nothing left to do, and in the last minute
// the tidying of 講道及資源 files. One cron for all, because Workers Free allows five.
import { attendanceBackup } from './attendance-backup.js';
import { libraryBackup } from './library-backup.js';
import { libraryTidy } from './library.js';

export async function earlyMorning(event, env) {
  const now = event.scheduledTime;
  if (new Date(now).getUTCMinutes() === 59) return libraryTidy(env, { now });
  const r = await attendanceBackup(env, { now });
  return r.saved || r.done === false ? r : libraryBackup(env, { now });
}
