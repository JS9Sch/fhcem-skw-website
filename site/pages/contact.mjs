import { page, pagehead, sec, CHURCH, sourceNote, arrow, edit } from '../lib/layout.mjs';
import { mark, staffList } from '../lib/live.mjs';
import STAFF from '../data/staff.mjs';
import { factsBlock } from '../lib/blocks.mjs';

// The paper plane of the send button: adamgiebl/smart-moth-68. It takes off while the letter is being sent.
const plane = '<svg class="plane" viewBox="0 0 24 24" aria-hidden="true"><path d="M1.946 9.315c-.522-.174-.527-.455.01-.634l19.087-6.362c.529-.176.832.12.684.638l-5.454 19.086c-.15.529-.455.547-.679.045L12 14l6-8-8 6-8.054-2.685z"/></svg>';
const field = ({ name, label, max, note = '', attrs = 'type="text"', rows = 0 }) => `<div class="field"><${rows ? `textarea rows="${rows}"` : `input ${attrs}`} id="f-${name}" name="${name}" maxlength="${max}" placeholder=" " aria-describedby="e-${name}"${note ? '' : ' required'}>${rows ? '</textarea>' : ''}<label for="f-${name}">${label}${note}</label><span class="err" id="e-${name}"></span></div>`;

// 寫信給我們: a postcard to the church. site.js sends it to /api/letters (src/letters.js has the same limits).
const letter = `<form class="letter reveal needs-js" id="contact-form" novalidate>
      <div class="letter-to" aria-hidden="true">
        <span class="stamp"><img src="/assets/img/church-seal.png" alt="" width="78" height="76"><span class="postmark"><b>筲箕灣</b><i id="postmark-day"></i></span></span>
        <p><span>信望愛福音會筲箕灣堂</span><span>筲箕灣道 334–346 號</span><span>華寶商業中心 2 樓</span></p>
      </div>
      <div class="letter-write" id="letter-write">
        <div class="letter-two">
          ${field({ name: 'name', label: '稱呼', max: 40, attrs: 'type="text" autocomplete="name"' })}
          ${field({ name: 'contact', label: '電郵或電話', max: 120, attrs: 'type="text" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false"' })}
        </div>
        ${field({ name: 'subject', label: '主題', max: 80, note: '（可留空）' })}
        ${field({ name: 'body', label: '內容', max: 2000, rows: 7 })}
        <p class="letter-trap" aria-hidden="true"><label>請留空<input name="website" type="text" tabindex="-1" autocomplete="off"></label></p>
        <div class="letter-send"><button class="btn send" type="submit">${plane}<span>送出</span></button><p>資料只供負責的同工回覆你，一年後刪除。<a href="/privacy/">私隱政策</a></p></div>
        <p class="form-status" id="form-status" role="status"></p>
      </div>
      <div class="letter-write letter-done" id="letter-done" hidden>
        <h3 tabindex="-1">信已送出，多謝你。</h3>
        <p>如需回覆，同工會用 <b id="letter-contact"></b> 聯絡你。如有急事，請致電 <a class="link nw" href="tel:${CHURCH.tel}">${CHURCH.phone}</a>。</p>
        <p><button class="btn-line" type="button" id="letter-again">再寫一封</button></p>
      </div>
    </form>
    <noscript><p class="lead">這個表格需要啟用 JavaScript。你也可以電郵至 <a class="link" href="mailto:${CHURCH.email}">${CHURCH.email}</a>，或致電 <a class="link nw" href="tel:${CHURCH.tel}">${CHURCH.phone}</a>。</p></noscript>`;

export function contactPage() {
  const body = pagehead({ title: '聯絡我們', lead: `歡迎致電 <a class="link nw" href="tel:${CHURCH.tel}">${CHURCH.phone}</a>、<a class="link" href="#write">寫信給我們</a>，或在聚會時間前來。` }) +
    sec({ id: 'reach', label: '聯絡方法', body: `<div class="reach">
      <div class="reveal">${factsBlock({ address: true })}<div class="cta"><a class="btn" href="/#visit">怎樣來 ${arrow}</a><a class="link" href="/meetings/">聚會時間</a></div></div>
      <figure class="reach-photo reveal"><img src="/assets/img/wall-wide.jpg" alt="白色牆上，灰色石磚嵌着紅色「信望愛」三字，雙紅線沿牆伸向十字架" loading="lazy" width="1800" height="1350"><figcaption>2 樓本堂門外的紅字牆</figcaption></figure>
    </div>` }) +
    sec({ id: 'write', label: '寫信給我們', body: letter }) +
    sec({ id: 'staff', label: '傳道同工', body: `${mark('staff', staffList(STAFF.map(([role, name]) => ({ role, name }))))}
    ${sourceNote}${edit('staff', '同工名單')}` });
  return page({ path: '/contact/', title: '聯絡我們', description: '信望愛福音會筲箕灣堂電話、電郵、地址及傳道同工，也可以在這裏寫信給我們。', body });
}
