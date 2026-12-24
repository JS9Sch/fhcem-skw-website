import memberScript from './member-app.txt';
import memberHTML from './member-index.txt';
import editScript from './edit-app.txt';
import editHTML from './edit-index.txt';
import newsHTML from './news-index.txt';
import { respond } from './router.js';
import { cmsNightly } from './cms.js';
import { songsBackup, SONGS_CRON } from './songs-backup.js';
import { ATTENDANCE_CRON } from './attendance-backup.js';
import { earlyMorning } from './early-morning.js';
export { PreviewSession } from './session-store.js';
export default {
  fetch: (request, env, ctx) => respond(request, env, { memberScript, memberHTML, editScript, editHTML, newsHTML, waitUntil: ctx ? p => ctx.waitUntil(p) : undefined }),
  scheduled: (event, env) => event.cron === SONGS_CRON ? songsBackup(env) : event.cron === ATTENDANCE_CRON ? earlyMorning(event, env) : cmsNightly(env),
};
