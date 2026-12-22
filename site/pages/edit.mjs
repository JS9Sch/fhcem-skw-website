import { page, pagehead } from '../lib/layout.mjs';
import { mark } from '../lib/live.mjs';

// 內容管理 (/members/edit/). The Worker serves it only to editors; /members/edit/app.js draws it.
export function editIndex() {
  const body = `<div id="cms" class="cms"><p role="status">正在讀取內容管理…</p></div><div id="cms-toast" role="status" aria-live="polite"></div>`;
  return page({ path: '/members/edit/', title: '內容管理', description: '信望愛福音會筲箕灣堂網站內容管理。', body, bodyClass: 'cms-page',
    head: '<link rel="stylesheet" href="/assets/cms.css">\n<script src="/members/edit/app.js" defer></script>\n' });
}
// 會友消息 (/members/news/): items marked 只限會友. Drawn by the Worker after the login check.
export function newsIndex() {
  const body = pagehead({ crumbs: [['/members/', '肢體專區']], title: '會友消息', lead: '只供會友查看的通告、活動和資源。' }) + mark('members');
  return page({ path: '/members/news/', title: '會友消息', description: '信望愛福音會筲箕灣堂會友消息。', body });
}
