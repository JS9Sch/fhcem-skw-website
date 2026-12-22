import memberScript from './member-app.txt';
import memberHTML from './member-index.txt';
import editScript from './edit-app.txt';
import editHTML from './edit-index.txt';
import newsHTML from './news-index.txt';
import { respond } from './router.js';
import { cmsNightly } from './cms.js';
export { PreviewSession } from './session-store.js';
export default {
  fetch: (request, env, ctx) => respond(request, env, { memberScript, memberHTML, editScript, editHTML, newsHTML, waitUntil: ctx ? p => ctx.waitUntil(p) : undefined }),
  scheduled: (event, env) => cmsNightly(env),
};
