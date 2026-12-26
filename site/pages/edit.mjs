import { page } from '../lib/layout.mjs';
import { mark } from '../lib/live.mjs';

// The 肢體專區 frame: path, 登出 and the menu, which /assets/member-nav.js fills in.
const frame = (view, title, main) => `<div class="member-shell"><div class="member-head"><nav class="crumbs" id="member-crumbs" aria-label="位置"><ol><li><a href="/">主頁</a></li><li><a href="/members/">肢體專區</a></li><li aria-current="page">${title}</li></ol></nav><div class="work-actions"><button id="member-logout" class="logout-button" type="button">登出</button></div></div>
<div class="work-grid"><aside class="sidebar"><nav class="side-nav" data-view="${view}" aria-label="肢體專區功能"></nav></aside><script src="/assets/member-nav.js"></script>
<div class="work-main">${main}</div></div></div>`;
const css = '<link rel="stylesheet" href="/assets/members.css">\n';

// 內容管理 (/members/edit/). The Worker serves it only to editors; /members/edit/app.js draws it.
export function editIndex() {
  const body = frame('edit', '內容管理', `<header id="cms-top" class="cms-top"><h1>內容管理</h1></header><div id="cms-note" role="status" aria-live="polite"></div>
<div id="cms" class="cms"><p role="status">正在讀取內容管理…</p></div>`) + `<div id="cms-toast" class="ui-toasts" role="status" aria-live="polite"></div>`;
  return page({ path: '/members/edit/', title: '內容管理', description: '信望愛福音會筲箕灣堂網站內容管理。', body, bodyClass: 'cms-page', slim: true,
    head: css + '<link rel="stylesheet" href="/assets/ui.css">\n<link rel="stylesheet" href="/assets/cms.css">\n<script src="/assets/ui.js" defer></script>\n<script src="/members/edit/app.js" defer></script>\n' });
}
// 會友消息 (/members/news/): items marked 只限會友. Drawn by the Worker after the login check.
export function newsIndex() {
  const body = frame('news', '會友消息', '<div class="work-title"><div><h1>會友消息</h1><p>只供會友查看的通告、活動和資源。</p></div></div>' + mark('members'));
  return page({ path: '/members/news/', title: '會友消息', description: '信望愛福音會筲箕灣堂會友消息。', body, bodyClass: 'news-page', slim: true, head: css + '<link rel="stylesheet" href="/assets/ui.css">\n<script src="/assets/ui.js" defer></script>\n' });
}
