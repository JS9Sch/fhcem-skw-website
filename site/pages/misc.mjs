import { page, pagehead, sec, esc, arrow, external, NAV, CHURCH } from '../lib/layout.mjs';
import { UIVERSE, SLIDE_PHOTOS } from '../data/credits.mjs';
import '../../public/assets/slides-core.js'; // the names of the photos, as the members see them

export function creditsPage() {
  const named = new Map(globalThis.slidesCore.PHOTOS.map(p => [p.id, p.name]));
  const row = (title, text) => `<div><dt>${title}</dt><dd>${text}</dd></div>`;
  const body = pagehead({ title: '鳴謝及授權', lead: '這個網站用到的相片、字型、地圖資料和開放源碼元件。' }) +
    sec({ id: 'images', label: '相片及插圖', body: `<dl class="facts credits reveal">
      ${row('本堂相片', '2 樓入口燈箱名牌及紅字牆，2026 年 10 月 31 日拍攝。相片：本堂提供。已移除位置等相片資料。')}
      ${row('堂印及書法字', '取自教會原網站。')}
      ${row('首屏插圖', '本網站按實景自繪的示意圖：華寶商業中心、香港賽馬會、電車站「南康街」及往筲箕灣的電車。')}
      ${row('活動圖示', '本網站自繪。')}
    </dl>` }) +
    sec({ id: 'slides', label: '簡報背景', body: `<p class="lead reveal">肢體專區「詩歌簡報」可選用以下 ${SLIDE_PHOTOS.length} 張背景相片。相片原載 Unsplash，在 2017 年 6 月 5 日前以 <a class="link" href="https://creativecommons.org/publicdomain/zero/1.0/deed.zh-hant" target="_blank" rel="noopener">CC0 1.0</a> 發佈，現存於維基共享資源。作者已放棄版權，任何人都可自由使用；我們仍列出作者，以表謝意。相片已裁切成 16:9，「${named.get('cross-clouds')}」另作左右反轉。</p>
      <details class="past reveal"><summary>${SLIDE_PHOTOS.length} 張相片的作者及出處</summary>
      <ul class="uiverse">${SLIDE_PHOTOS.map(p => `<li><b>${esc(named.get(p.id))}</b><span lang="en">${esc(p.title)}</span><small>作者 ${esc(p.by)}・<a class="link" href="${esc(p.url)}" target="_blank" rel="noopener">原相片 ${external}<span class="vh">（在新分頁開啟）</span></a></small></li>`).join('')}</ul></details>` }) +
    sec({ id: 'map', label: '地圖資料', body: `<dl class="facts credits reveal">
      ${row('附近地圖', '地圖資料 © <a class="link" href="https://www.openstreetmap.org/copyright" rel="noopener" target="_blank">OpenStreetMap 貢獻者</a>，以 Open Database License（ODbL）授權；2026 年 11 月 6 日下載，由本網站繪製成圖。')}
      ${row('交通資料', '電車站及港鐵出口取自 OpenStreetMap。巴士站及路線取自城巴、九巴及運輸署開放數據（資料一線通 DATA.GOV.HK，2026 年 11 月下載）。班次以運輸公司公布為準。')}
    </dl>` }) +
    sec({ id: 'fonts', label: '字型', body: `<dl class="facts credits reveal">
      ${row('昭源宋體 Chiron Sung HK', '標題字型。作者 Chiron（tamcy），以 SIL Open Font License 1.1 授權，經 Google Fonts 載入。')}
      ${row('昭源黑體 Chiron Hei HK', '內文字型。作者 Chiron（tamcy），以 SIL Open Font License 1.1 授權，經 Google Fonts 載入。')}
    </dl>` }) +
    sec({ id: 'uiverse', label: '介面元件', body: `<p class="lead reveal">以下元件改編自 <a class="link" href="https://github.com/uiverse-io/galaxy" target="_blank" rel="noopener">Uiverse Galaxy</a>，原作以 MIT 授權發佈。我們改了配色和字型，補回鍵盤操作、焦點提示及螢幕閱讀器標籤，並在「減少動態」設定下停用動畫。</p>
      <ul class="uiverse reveal">${UIVERSE.map(u => `<li><b>${esc(u.name)}</b><span>${esc(u.use)}</span><small>作者 ${esc(u.author)}・MIT・<a class="link" href="${u.url}" target="_blank" rel="noopener">原作 ${external}<span class="vh">（在新分頁開啟）</span></a></small></li>`).join('')}</ul>
      <p class="src"><a class="link" href="/assets/UIVERSE-LICENSE.txt">MIT 授權全文及作者列表</a></p>` }) +
    sec({ id: 'software', label: '其他軟件', body: `<dl class="facts credits reveal">
      ${row('PptxGenJS 4.0.1', '肢體專區「詩歌簡報」匯出 PowerPoint。MIT 授權（<a class="link" href="/assets/PPTXGENJS-LICENSE.txt">全文</a>）。')}
      ${row('JSZip', 'PptxGenJS 內含。MIT 或 GPLv3 雙授權（<a class="link" href="/assets/JSZIP-LICENSE.txt">全文</a>）。')}
    </dl>
    <p class="src">教會的文字、相片和文件屬信望愛福音會筲箕灣堂所有，不包括在上述開放源碼授權之內。</p>` });
  return page({ path: '/credits/', title: '鳴謝及授權', description: '信望愛福音會筲箕灣堂網站使用的相片、字型、地圖資料及開放源碼元件。', body });
}

// Says what the code does. Change it whenever the site starts or stops keeping something.
export function privacyPage() {
  const row = (title, text) => `<div><dt>${title}</dt><dd>${text}</dd></div>`;
  const out = (href, text) => `<a class="link" href="${href}" target="_blank" rel="noopener">${text}</a>`;
  const body = pagehead({ title: '私隱政策', lead: '這個網站會收集甚麼資料、用來做甚麼，以及如何聯絡我們查詢。', note: '<p class="src">最後更新：2026 年 12 月 22 日・<a class="link" href="#english">English</a></p>' }) +
    sec({ id: 'visit', label: '瀏覽網站', body: `<dl class="facts credits reveal">
      ${row('公開頁面', '不需登入，也不需提供個人資料。網站沒有廣告，也沒有使用訪客分析工具。')}
      ${row('聯絡我們', '「聯絡我們」頁的表格不會把內容傳送給本堂或儲存。如以電郵、電話或 WhatsApp 聯絡，本堂會用你提供的資料回覆。')}
      ${row('Cookie', '只在登入後使用，用來保持登入狀態。會友登入最長 8 小時，其他登入最長 90 日；登出後即失效。')}
      ${row('瀏覽器內的儲存', '肢體專區的部分功能會在你的裝置上記住設定、未送出的點名記錄或未發布的草稿。')}
    </dl>` }) +
    sec({ id: 'members', label: '肢體專區', body: `<dl class="facts credits reveal">
      ${row('團契點名', '儲存組員在團契內使用的簡稱、出席狀況和日期，供團契負責人及同工關顧和統計之用。不儲存全名、電話或生日。')}
      ${row('誰可以查看', '點名記錄只供持有該團契點名連結的人及同工查看，不會公開。每晚另存一份備份到教會的 Google Drive，只供本堂獲授權管理該帳戶的人在需要時還原資料。')}
      ${row('保留時間', '點名記錄及備份目前沒有自動刪除期限。如想更正或刪除自己的記錄，請聯絡本堂。')}
    </dl>` }) +
    sec({ id: 'google', label: 'Google 帳戶', body: `<dl class="facts credits reveal">
      ${row('同工登入', '獲授權更新網站的同工、執事及幹事如以 Google 帳戶登入，網站只會取得電郵地址和 Google 帳戶編號，用來核對身分，並記錄最後登入時間和內容修改記錄。')}
      ${row('Google Drive', '詩歌庫的歌譜、講道錄音及講義、週刊、月訊，以及編輯上載的圖片和 PDF，都存放在教會的 Google Drive。講道錄音、週刊和月訊只供已登入肢體專區的人查閱。網站只可存取由網站建立，或由同工親自選取的檔案。')}
      ${row('不會用作', '從 Google 取得的資料不會出售、不會用於廣告，也不會用於上述以外的用途。')}
      ${row('撤回權限', `可隨時在 ${out('https://myaccount.google.com/connections', 'Google 帳戶的連結設定')} 移除本網站的權限，或請本堂把你從編輯名單移除。`)}
    </dl>` }) +
    sec({ id: 'services', label: '其他服務', body: `<dl class="facts credits reveal">
      ${row('Cloudflare', `網站及資料庫由 Cloudflare 託管。Cloudflare 會處理 IP 位址等連線資料；網站亦會用 IP 位址限制登入次數，防止他人試密碼。${out('https://www.cloudflare.com/privacypolicy/', '私隱政策')}`)}
      ${row('Google', `網站字型由 Google Fonts 載入，部分頁面會顯示 Google Drive、Google 試算表或 YouTube 的內容。載入時，Google 會收到你的 IP 位址等連線資料。${out('https://policies.google.com/privacy?hl=zh-HK', '私隱政策')}`)}
    </dl>` }) +
    sec({ id: 'ask', label: '查詢及更正', body: `<p class="lead reveal">如想查閱、更正或刪除本網站所存的個人資料，請聯絡本堂：電話 <a class="link nw" href="tel:${CHURCH.tel}">${CHURCH.phone}</a>，電郵 <a class="link" href="mailto:${CHURCH.email}">${CHURCH.email}</a>。</p>` }) +
    sec({ id: 'english', label: 'English', body: `<div class="prose reveal" lang="en">
      <p>This is the website of Faith Hope Charity Evangelical Mission, Shau Kei Wan (信望愛福音會筲箕灣堂). Public pages need no login. The site has no advertising and no visitor analytics.</p>
      <p><b>Google sign-in.</b> When church staff, deacons or office staff who are authorised to update this website sign in with Google, the site receives only their email address and Google account ID. It uses them to check that the person is an authorised editor, and keeps the last sign-in time and a history of edits.</p>
      <p><b>Google Drive.</b> Song sheets, sermon recordings and handouts, weekly and monthly bulletins, and the pictures and PDFs that editors upload, are kept in the church’s Google Drive. Recordings and bulletins are open only to people signed in to the members’ area. The site can open only files that it created or that church staff picked for it.</p>
      <p>Data received from Google is not sold, not used for advertising, and not used for any other purpose. You can remove the site’s access at any time in your ${out('https://myaccount.google.com/connections', 'Google Account connections')}.</p>
      <p><b>Other data.</b> Fellowship attendance is kept under the short names used within each group and is not public. A backup is saved to the church’s Google Drive each night. Login cookies only keep you signed in. The site is hosted by Cloudflare, and fonts and some embedded content are loaded from Google; both receive connection data such as your IP address.</p>
      <p>To see, correct or delete your data, contact <a class="link" href="mailto:${CHURCH.email}">${CHURCH.email}</a> or <a class="link nw" href="tel:${CHURCH.tel}">${CHURCH.phone}</a>.</p>
    </div>` });
  return page({ path: '/privacy/', title: '私隱政策', description: '信望愛福音會筲箕灣堂網站收集的資料、用途及查詢方法。', body });
}

export function loginPage() {
  const body = pagehead({ title: '肢體專區登入', lead: '肢體專區提供講道集、週刊、月訊及相片集入口，以及試用中的團契工具。' }) +
    `<div class="login-wrap">
      <form class="login reveal" id="login-form" novalidate>
        <div class="field"><input id="password" name="password" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" required maxlength="128" placeholder=" " aria-describedby="login-error"><label for="password">密碼</label></div>
        <p id="login-error" class="err" role="alert"></p>
        <button class="btn" type="submit" id="login-submit">登入 ${arrow}</button>
        <p class="form-note">忘記密碼請向傳道同工查詢。</p>
        <!--google-login-->
      </form>
    </div>`;
  return page({ path: '/login/', title: '肢體專區登入', description: '信望愛福音會筲箕灣堂肢體專區登入。', body, bodyClass: 'login-page' });
}

// Opens a fellowship's roll-call link, /attendance/#<token>. The token stays in the
// fragment (never sent to the server in the URL); /assets/att-link.js posts it once,
// the phone keeps that group's cookie, and the roll call opens without the member password.
export function attendanceLinkPage() {
  const body = pagehead({ title: '團契點名', lead: '用團契的點名連結開啟，不用肢體專區密碼。' }) +
    `<div class="login-wrap">
      <div class="login link-open">
        <p id="link-status" class="link-status" role="status" aria-live="polite">正在打開點名…</p>
        <p id="link-help" class="form-note" hidden></p>
        <p class="form-note">傳道同工可<a href="/login/?next=%2Fmembers%2Fattendance%2F">用同工密碼登入</a>。</p>
      </div>
    </div>`;
  return page({ path: '/attendance/', title: '團契點名', description: '信望愛福音會筲箕灣堂團契點名連結。', body, bodyClass: 'login-page', head: '<script src="/assets/att-link.js" defer></script>\n' });
}

export function notFoundPage() {
  const body = pagehead({ title: '找不到這一頁', lead: '網址可能已經更改，請由以下頁面再找。' }) +
    `<div class="nf"><ul class="cards">${[['/', '主頁'], ...NAV].map(([href, label]) => `<li><a href="${href}"><b>${label}</b><i>前往 ${arrow}</i></a></li>`).join('')}</ul></div>`;
  return page({ path: '/404', title: '找不到這一頁', description: '找不到這一頁。', body });
}
