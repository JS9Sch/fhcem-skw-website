import { page, pagehead, sec, arrow, scheduleNote, edit } from '../lib/layout.mjs';
import { mark, weekGrid, worshipLead, mainNames } from '../lib/live.mjs';
import { meetings, count } from '../lib/blocks.mjs';

const CATS = ['崇拜', '學習', '禱告', '團契'];

export function meetingsPage() {
  const filter = `<fieldset class="filter needs-js" aria-controls="week-grid">
    <legend>只看</legend>
    <span class="pills">${['全部', ...CATS].map((c, i) => `<label class="pill"><input type="radio" name="cat" value="${i ? c : ''}"${i ? '' : ' checked'}><span>${c}</span></label>`).join('')}</span>
  </fieldset>
  <p class="filter-status vh" role="status" aria-live="polite"></p>`;
  const body = pagehead({ title: '聚會時間', lead: mark('worship-lead', worshipLead(meetings)) + '歡迎第一次來的朋友。' }) +
    sec({ id: 'week', label: '每週聚會', body: `<p class="lead reveal">一星期共 <b>${count}</b> 項恆常聚會，按日子排列。紅色是${mark('main-names', mainNames(meetings))}；可按類別只看崇拜、學習、禱告或團契。</p>${filter}${mark('week', weekGrid(meetings, { id: 'week-grid' }))}<div class="weeknote"><span class="key">崇拜</span><a class="link" href="/notices/weather/">颱風及暴雨時的安排</a></div>${mark('week-note', scheduleNote)}${edit('meeting', '聚會時間')}` }) +
    sec({ id: 'first', label: '第一次來', body: `<div class="first reveal"><p>崇拜在<b>筲箕灣道 334–346 號華寶商業中心 2 樓</b>，地下是香港賽馬會。出升降機見到直排燈箱名牌就是本堂。</p><div class="cta"><a class="btn" href="/#visit">怎樣來 ${arrow}</a><a class="link" href="tel:+85225609640">致電 2560 9640</a></div></div>` });
  return page({ path: '/meetings/', title: '聚會時間', description: `信望愛福音會筲箕灣堂每週恆常聚會：主日崇拜、週六晚崇拜、主日學、祈禱會和團契。`, body });
}
