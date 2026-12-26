import { page } from '../lib/layout.mjs';
import { mark } from '../lib/live.mjs';

// Protected member page. The Worker serves this (from src/member-index.txt) only
// after checking the session; /members/app.js renders the views.
export function memberIndex() {
  // <!--home-->: only 總覽 (/members/) needs it; the Worker takes it out of the other views (src/router.js).
  const body = `<div id="app"><div class="workspace member-loading"><p role="status">正在確認登入…</p></div></div>
<!--home--><template id="home-live">${mark('agenda')}${mark('members-new')}</template><!--/home-->
<div id="toast" class="ui-toasts" role="status" aria-live="polite"></div>
<dialog id="entry" aria-labelledby="unit-title"><form method="dialog" class="entry-form">
  <button class="close icon-button" aria-label="關閉">×</button>
  <h2 id="unit-title">選擇示範單位</h2>
  <p>房間預約仍在開發中，使用示範資料。將來各單位會有自己的權限。</p>
  <label>以哪個單位試用？<select id="unit"><option>大衛團</option><option>示羅團</option><option>傳道同工</option><option>網站管理員</option></select></label>
  <button type="button" id="enter-demo" class="btn">確定</button>
</form></dialog>`;
  return page({
    path: '/members/', title: '肢體專區', description: '信望愛福音會筲箕灣堂肢體專區。', body, bodyClass: 'members-page', slim: true,
    head: '<link rel="stylesheet" href="/assets/members.css">\n<link rel="stylesheet" href="/assets/ui.css">\n<link rel="stylesheet" href="/assets/library.css">\n<script src="/assets/pptxgen.bundle.js" defer></script>\n<script src="/assets/slides-core.js" defer></script>\n<script src="/assets/songs-find.js" defer></script>\n<script src="/assets/ui.js" defer></script>\n<script src="/assets/member-nav.js" defer></script>\n<script src="/assets/library.js" defer></script>\n<script src="/members/app.js" defer></script>\n',
  });
}
