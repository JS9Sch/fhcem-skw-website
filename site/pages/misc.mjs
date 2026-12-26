import { page, pagehead, arrow, NAV, CHURCH } from '../lib/layout.mjs';

const out = (href, text) => `<a class="link" href="${href}" target="_blank" rel="noopener">${text}</a>`;
const rows = list => `<dl class="facts credits reveal">${list.map(([title, text]) => `<div><dt>${title}</dt><dd>${text}</dd></div>`).join('')}</dl>`;

export function creditsPage() {
  const file = (name, text) => `<a class="link" href="/assets/${name}">${text}</a>`;
  const body = pagehead({ title: '鳴謝及授權' }) + `<div class="plain">${rows([
    ['相片及插圖', '相片、堂印及書法字由本堂提供；插圖及圖示為本網站自繪。'],
    ['地圖', `地圖資料 © ${out('https://www.openstreetmap.org/copyright', 'OpenStreetMap 貢獻者')}，以 ODbL 授權。`],
    ['交通資料', `巴士資料由城巴、九巴及運輸署經${out('https://data.gov.hk/', '資料一線通')}提供。`],
    ['字型', '昭源宋體及昭源黑體，作者 tamcy，以 SIL Open Font License 1.1 授權。'],
    ['簡報背景', `相片取自 Unsplash，以 CC0 1.0 發佈。${file('SLIDE-PHOTOS.txt', '作者及出處')}`],
    ['介面元件', `部分改編自 ${out('https://github.com/uiverse-io/galaxy', 'Uiverse Galaxy')}，以 MIT 授權。${file('UIVERSE-LICENSE.txt', '作者及授權全文')}`],
    ['匯出簡報', `使用 PptxGenJS（${file('PPTXGENJS-LICENSE.txt', 'MIT 授權')}）及 JSZip（${file('JSZIP-LICENSE.txt', 'MIT 授權')}）。`],
  ])}<p class="src">教會的文字、相片和文件屬信望愛福音會筲箕灣堂所有。</p></div>`;
  return page({ path: '/credits/', title: '鳴謝及授權', description: '信望愛福音會筲箕灣堂網站使用的相片、地圖、字型及介面元件。', body });
}

// Says what the code does. Change it whenever the site starts or stops keeping something. Google's
// check of the login needs: what is taken from a Google account, what for, and how to end it.
export function privacyPage() {
  const call = `<a class="link nw" href="tel:${CHURCH.tel}">${CHURCH.phone}</a>`, mail = `<a class="link nw" href="mailto:${CHURCH.email}">${CHURCH.email}</a>`, google = 'https://myaccount.google.com/connections';
  const body = pagehead({ title: '私隱政策', note: '<p class="src">最後更新：2026 年 12 月 26 日・<a class="link" href="#english">English</a></p>' }) + `<div class="plain">${rows([
    ['瀏覽網站', '不需登入，網站沒有廣告，也沒有訪客分析工具。Cookie 只在登入肢體專區後使用，用來保持登入。'],
    ['寫信給我們', '你填寫的稱呼、聯絡方法和內容，只供負責的同工回覆你。信會寄到教會的 Yahoo 電郵信箱；網站上的一份在一年後刪除。'],
    ['團契點名', '只記錄組員在團內用的簡稱和出席情況，供團契負責人及同工關顧之用，不會公開。'],
    ['Google 登入', `獲授權的同工用 Google 帳戶登入時，網站只取得電郵地址和帳戶編號，用來核對身分及記錄修改。可隨時在 ${out(google, 'Google 帳戶的連結設定')}撤回。`],
    ['Google Drive', '網站的檔案存放在教會的 Google Drive。網站只可以存取由網站建立，或由同工親自選取的檔案。從 Google 取得的資料不會出售、用於廣告或作其他用途。'],
    ['其他服務', `網站由 Cloudflare 託管；字型、影片及部分文件由 Google 提供。兩者會收到 IP 位址等連線資料。私隱政策：${out('https://www.cloudflare.com/privacypolicy/', 'Cloudflare')}、${out('https://policies.google.com/privacy?hl=zh-HK', 'Google')}`],
    ['查詢及更正', `如想查閱、更正或刪除你的個人資料，請致電 ${call}，或電郵至 ${mail}。`],
  ])}
  <section class="prose" id="english" lang="en" aria-labelledby="english-h"><h2 id="english-h">English</h2>
    <p>Public pages of this website of Faith Hope Charity Evangelical Mission, Shau Kei Wan, need no login. There is no advertising and no visitor analytics. Letters sent through the contact form are used only to reply to you. They are e-mailed to the church’s Yahoo mailbox; the copy on this website is deleted after one year. Fellowship attendance is kept under short names and is not public.</p>
    <p><b>Google sign-in.</b> When authorised church staff sign in with Google, the site receives only their email address and Google account ID. It uses them to check who they are and to record their edits.</p>
    <p><b>Google Drive.</b> Files of the site are kept in the church’s Google Drive. The site can open only files that it created or that church staff picked for it.</p>
    <p>Data received from Google is not sold, not used for advertising, and not used for any other purpose. Access can be removed at any time in ${out(google, 'Google Account connections')}.</p>
    <p>The site is hosted by Cloudflare; fonts, videos and some documents are loaded from Google. Both receive connection data such as your IP address.</p>
    <p>To see, correct or delete your data, call ${call} or write to ${mail}.</p>
  </section></div>`;
  return page({ path: '/privacy/', title: '私隱政策', description: '信望愛福音會筲箕灣堂網站收集的資料、用途及查詢方法。', body });
}

export function loginPage() {
  const body = pagehead({ title: '肢體專區登入', lead: '供本堂弟兄姊妹查閱講道、週刊、月訊及詩歌，並為團契點名。' }) +
    `<div class="login-wrap">
      <form class="login reveal" id="login-form" novalidate>
        <div class="field"><input id="password" name="password" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" required maxlength="128" placeholder=" " aria-describedby="login-error"><label for="password">密碼</label><button type="button" class="peek" aria-pressed="false" aria-label="顯示密碼" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M4 4l16 16"/></svg></button></div>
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
    `<div class="nf"><ul class="cards">${[['/', '主頁'], ...NAV].map(([href, label]) => `<li><a href="${href}"><b>${label}</b>${arrow}</a></li>`).join('')}</ul></div>`;
  return page({ path: '/404', title: '找不到這一頁', description: '找不到這一頁。', body });
}
