# 信望愛福音會筲箕灣堂 · 新站原型

[開啟展示網站](https://fhcem-skw-preview.pages.dev)

信望愛福音會筲箕灣堂新網站（試行版，內容待教會審閱）：公開頁面有真正的網址（主頁、認識我們、聚會時間、教會活動、教會通告、聯絡我們、鳴謝及授權）；肢體專區有原 Google 講道表格及資料入口，另有團契點名、詩歌庫（試行），以及開發中的房間預約及詩歌簡報工具。

## 公開與私人資料

這個公開 repo 只包含程式、示範資料，以及原網站已公開的照片、文字和四份文件。公開 repo 的所有檔案及歷史都可以被任何人下載。

- 臨時密碼的驗證雜湊與 session 簽署金鑰只存於 Cloudflare Secrets，不在前端或此 repo。
- `.env`、`.dev.vars`、API 金鑰、登入 cookies、盤點原檔、上傳壓縮檔、私人講道／會友文件及測試證據不納入版本控制。
- 真正私人資料將來需使用受後端權限保護的儲存空間。`.gitignore` 不能刪除已上傳的秘密，也不能代替資料授權。
- 團契點名存於 Cloudflare D1（只存團內稱呼）；詩歌庫的歌曲資料存於同一個 D1，樂譜 PDF 存於教會的 Google Drive（網站代讀寫）；詩歌簡報的草稿只存在當前瀏覽器；房間預約仍是示範資料，只存在當前瀏覽器 localStorage。

## 臨時登入

肢體專區的 HTML 和程式檔由 Worker 驗證 session 後提供。登入頁只有一個密碼欄：會友密碼換取有效 8 小時的 HttpOnly、Secure、SameSite=Strict cookie；全體傳道同工共用的同工密碼（由網站管理員在點名「設定」設定，PBKDF2 雜湊存於 D1）及網站管理員密碼（Worker secret `ATTENDANCE_ADMIN_CODE_HASH`）換取同類 cookie，但記住 90 日。更改同工密碼會即時登出所有同工；更換管理員雜湊會登出管理員。每次登入另有 Durable Object 有效記錄；登出會先持久撤銷該 session，再刪除 cookie，已複製的 cookie 亦隨即失效。其他裝置的獨立登入不受影響；更換密碼雜湊會令既有 session 失效。登入有 Cloudflare 每個位置的速率限制，並非全域精確鎖定。

團契點名：每個團契有一條點名連結 `/attendance/#<token>`，由同工建立或重設後發到該團群組。token 只在網址 fragment（不會送到伺服器記錄），頁面讀取後即從網址列移除，經 `POST /api/attendance/link` 換取只限該團的 HttpOnly cookie（90 日）；D1 只存 token 的 SHA-256。持連結即有該團的全部點名功能（點名、改期／取消、名單、該團月訊一行及統計），但不能開啟肢體專區其他內容；每次修改記下「<團名>連結」。名單可「刪除」一個人：連同其點名紀錄永久移除，過去人數會隨之減少；持連結的人只可刪除未有點名紀錄的人，其餘由同工或管理員刪除（只是離團應按「已離團」）。重設連結會令舊連結及記住它的手機即時失效。每按一次即儲存一個人的出席狀態或一個人數，幾部手機同時點名不會互相覆蓋。

詩歌庫（試行）：已登入的會友可搜尋歌曲、在瀏覽器檢視或下載樂譜／鼓譜 PDF（歌頁及下載均提示「只供本堂聚會及練習使用，請勿外傳」）；同工及管理員可上載（一個 PDF，或最多 10 張相片在瀏覽器按次序合成一個 PDF，上限 20 MB）、取代（舊檔移到該歌的「舊版」）、刪除（移到「已刪除」，不會真正刪除）及修改歌曲資料。權限只在 `src/songs.js` 的 `songAccess()` 判斷，日後改為個人登入時只改這一處。PDF 由 Worker 驗證登入後從 Google Drive 轉送，Drive 檔案不公開分享。Drive 版面：`網站／詩歌庫／<中文歌名>／樂譜（X調）.pdf`、`樂譜（簡譜）（X調）.pdf`、`鼓譜.pdf`、`原檔／`、`舊版／`，以及 `網站／詩歌庫／已刪除／`。

版本及標籤（`0003_song_versions.sql`）：同一首歌同一類型及調可有多個**版本**（`song_files.version`，'' 或「標準」＝標準；例如 簡譜、鋼琴、前奏、和弦、和音），上載同一版本才會取代（舊檔移到舊版），還原亦只換回同一版本。上載 API：`POST /api/songs/upload?song=&kind=&key=&version=&photos=`（`version` 可省略）；`attach` 亦接受 `version`。歌曲有**標籤**（`songs.tags`，JSON 陣列，最多 5 個，每個 1–12 字），`POST`／`PATCH /api/songs/song` 可帶 `tags`，不帶則不變；`GET /api/songs/list` 每首歌附 `tags`，另回傳 `tags: [{name, count}]`。搜尋亦比對標籤（排在歌名相符之後）；按標籤篩選在歌單頁面進行（list 已包含全部歌曲及標籤，不必再發請求）。

Google Drive 連接：Worker secrets `GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET`（OAuth Web client，scope 只有 `drive.file`：網站只看到自己建立或用 Google Picker 選取的檔案）。管理員在詩歌庫「管理」按「連接 Google Drive」，用教會帳戶按「允許」；refresh token 以 AES-GCM 加密存於 D1（金鑰由 `PREVIEW_SESSION_SECRET` 導出），亦可改用 secret `GOOGLE_REFRESH_TOKEN`。OAuth redirect URI：`https://fhcem-skw-preview.pages.dev/api/google/callback`（可用 `GOOGLE_REDIRECT_URI` 覆蓋）。「重新掃描 Drive」列出直接放在「網站／詩歌庫」而未歸入的 PDF；「從 Drive 選取檔案」用 Google Picker：有人直接放進 Drive 的 PDF（網站的 `drive.file` 權限看不到），同工在 Picker 選取後網站才看到，再按「歸入」。要另設 Worker secrets `GOOGLE_PICKER_API_KEY`（Google Cloud → APIs & Services → Credentials 建立 API key：API restrictions 只限 Google Picker API；Application restrictions 選 Websites，加網站網址 `https://fhcem-skw-preview.pages.dev/*` **及 `https://docs.google.com/*`**——Picker 的 iframe 在 docs.google.com，缺少會出現「API developer key is invalid」）及 `GOOGLE_PROJECT_NUMBER`（同一個 Cloud project 的 project number，即 Picker 的 App ID；要與 OAuth client 同一 project，Google Picker API 要在該 project 啟用）。`GET /api/songs/picker`（只限同工／管理員，`no-store`）回傳 API key、App ID、由網站 refresh token 換來的短期 access token（scope 仍只是 `drive.file`，只在 Worker 記憶體短暫重用，不存 D1）及「網站／詩歌庫」資料夾 id；未設定 → 409 `picker_not_configured`，未連接 → 409 `drive_not_connected`。頁面按下按鈕才載入 `https://apis.google.com/js/api.js`；肢體專區頁的 CSP 因此多了 `script-src https://apis.google.com` 及 `frame-src https://docs.google.com https://drive.google.com`（公開頁面不變）。手機上 Picker 可能不好用，建議用電腦。本機假 Drive 模式用示範選取視窗，不載入 Google。本機開發在 `.dev.vars` 加 `SONGS_FAKE_DRIVE=1`，改用本機 D1 內的假 Drive，不會連接 Google；`node scripts/songs-seed.mjs <核對表.csv> 20` 產生假資料 SQL（`wrangler d1 execute ATT_DB --local --file …`）。上線前：GitHub variable `D1_MIGRATIONS=local` 時，先在已授權的本機執行 `npx wrangler d1 migrations apply ATT_DB --remote`（`0002_songs.sql`、`0003_song_versions.sql`），再設定上述 Google secrets；不要在 Cloudflare 設 `SONGS_FAKE_DRIVE`。

網站更新（`/members/updates/`，2026-11-08）：肢體專區內的網站更新紀錄，所有已登入會友可看，只有網站管理員可新增、修改及刪除（權限只在 `src/updates.js` 的 `updatesAccess()`）；團契點名連結不能開啟。資料在 D1 `site_updates`（migration `0004_site_updates.sql`，刪除只標記 `deleted`），不放在 repo。`GET /api/updates` 回傳全部（`no-store`）；`POST`、`PUT ?id=`、`DELETE ?id=` 要同源 Origin。「新」標記用瀏覽器 localStorage（只限該部裝置）。總覽頁顯示最近三項。本機測試：`scripts/check-updates.py`。

房間預約的示範單位（「網站管理員」、傳道同工及團契）仍只是展示資料分類。密碼只交給獲邀試用的人，不寫進公開 README 或 issue。

## 本機開發

需要 Node.js 22 或以上。瀏覽器測試另需 Python、Playwright 和 Chromium。

```sh
npm ci
cp .dev.vars.example .dev.vars
# 用本機編輯器填入測試密碼的 SHA-256 雜湊及隨機 session key
npm run dev
```

本機網址為 `https://localhost:8787`。Wrangler 使用本機憑證；瀏覽器測試腳本只對精確的 `localhost`、`127.0.0.1`、`::1` 主機忽略憑證錯誤；遠端 HTTPS 強制驗證憑證，HTTP、含帳密及路徑的測試網址會拒絕。正式網址使用 Cloudflare HTTPS。

```sh
npm run build        # 由 site/ 產生 public/ 的靜態頁面
npm test
npm run check
npm run check:public
python scripts/check-pages.py https://localhost:8787 --shots --members
python scripts/check-auth.py https://localhost:8787
python scripts/check-session-revocation.py https://localhost:8787
python scripts/check-resources.py https://localhost:8787
python scripts/check-doc-layout.py https://localhost:8787
python scripts/check-ui-controls.py https://localhost:8787
python scripts/check-walks.py https://localhost:8787
python scripts/check-songs.py https://localhost:8787   # 詩歌庫；要先清空本機 D1 並匯入假資料（見腳本說明）
python scripts/check-library.py https://localhost:8787 # 講道、週刊及月訊上載；要先清空本機 D1 並匯入假資料（見腳本說明）
python scripts/check-preview.py https://localhost:8787
```

密碼測試從隱藏的互動輸入讀取，不放在命令參數或檔案。驗收使用 Chromium 模擬 1440×1000、390×844 及 320×740，並非 iPhone／Android 真機認證。

## 程式結構

- `site/`：公開頁面的來源（版面、頁面、內容資料）。`npm run build` 產生 `public/**/index.html` 及 `src/member-index.txt`；產生的檔案一併提交，`npm test` 會檢查是否最新。部署流程不需另加 build 步驟。
- `public/`：產生的公開頁面、`assets/site.css`／`site.js`、肢體專區樣式 `assets/members.css`、相片及 PDF。這裡的每個檔案皆可公開存取。
- `src/worker.js`（入口）、`src/router.js`（路由，可在 node:test 測試）、`src/auth.js`、`src/session-store.js`：登入與可撤銷 session。`src/attendance.js`、`src/attendance-core.js`、`src/unit-access.js`：團契點名 API、規則及月訊表、同工／管理員密碼與點名連結 cookie；`src/rolls.js`：聚會時間 → 團契點名。`src/letters.js`：寫信給我們及來信。`src/songs.js`、`src/songs-core.js`、`src/drive.js`：詩歌庫 API、排序／搜尋規則、Google Drive（及本機假 Drive）存取。`SESSIONS` 綁定 SQLite Durable Objects，每個登入只保存到期時間，登出／到期清除；不存密碼、cookie、會友或點名資料。
- `src/member-app.txt`、`src/member-index.txt`：由 Worker bundle 載入的肢體區程式與頁面，部署端受 session 保護；repo 裡的程式本身不是秘密。
- `site/data/documents.mjs`：四份原 PDF 的結構化閱讀版（/notices/<slug>/）。`site/data/bus.mjs`：「怎樣來」巴士下車資料（城巴、九巴及運輸署開放數據，2026 年 11 月）。
- `preview-address/`：Pages 網址透過 Service Binding 呼叫 Worker；不公開帳戶子網域。

## GitHub Actions 部署選項

CI 會在 push／pull request 驗證程式、測試及公開檔案檢查。`AUTO_DEPLOY=true` 時，main 的 push 通過檢查後會部署；其他分支及 pull request 不部署。此 repo 已設定 `AUTO_DEPLOY=true` 及所需 Actions secrets；2026-10-27 已完成首次 GitHub → Worker → Pages 部署與線上驗收。

以下步驟供日後更換 token 或重新設定時使用；目前不需要重做：

1. 開啟 [Cloudflare → My Profile → API Tokens](https://dash.cloudflare.com/profile/api-tokens)，按 **Create Token → Create Custom Token → Get started**。
2. 名稱可填 `fhcem-skw-github-deploy`；加入三項帳戶權限：**Account → Workers Scripts → Edit**、**Account → Cloudflare Pages → Edit**、**Account → Account Settings → Read**。在 **Account Resources** 選 **Include → Specific account**，只選本網站的 Cloudflare 帳戶。這個專用 token 不需 DNS、Wix 或 token 管理權限。
3. GitHub hosted runner 的 IP 會變動，不設定固定 Client IP 篩選。選擇合適到期日，按 **Continue to summary → Create Token**。複製新 token；Cloudflare 只會顯示一次。
4. 開啟 [此 repo 的 Actions Secrets](https://github.com/JS9Sch/fhcem-skw-website/settings/secrets/actions)，按 **New repository secret**。Name 填 `CLOUDFLARE_API_TOKEN`，Secret 貼上 token，按 **Add secret**。不要將 token 貼在聊天、issue、程式或截圖中。不要使用 Global API Key 或複製本機 Wrangler OAuth token。
5. 開啟 [Validate and deploy preview](https://github.com/JS9Sch/fhcem-skw-website/actions/workflows/deploy.yml)，按 **Run workflow → main → Run workflow** 驗證第一次部署。新增 secret 本身不會觸發 workflow。

`CLOUDFLARE_ACCOUNT_ID` 已配置為 secret。自動部署的開關在 [Actions Variables](https://github.com/JS9Sch/fhcem-skw-website/settings/variables/actions)：`AUTO_DEPLOY=true` 開啟；改成 `false` 或刪除即關閉。手動 Run workflow 仍可部署 main。

部署順序為 CI → Worker → Pages → 線上檢查。最後會檢查首頁、Pages 到 Worker 的連接、匿名肢體區拒絕存取，以及四份 PDF 的瀏覽器閱讀標頭。線上檢查不需要密碼、不送聯絡表格，也不會登入肢體區。檢查失敗會標記 workflow 失敗，不會自動回滾已部署內容。

缺少 token 時，部署會在寫入前停止並說明缺少憑證；不能把 CI 成功當作已部署成功。其他 fork 若要部署，須另設自己的帳戶、專案及 secrets。

首次部署 `session-v1` migration 會建立 session 儲存；舊的無狀態登入沒有有效記錄，需要重新登入一次。儲存服務不可用時登入／驗證／撤銷會拒絕，不會退回只驗簽章。

既有 Worker 已配置臨時登入秘密；部署 workflow 不會重設密碼。另建環境時，須在 Cloudflare Worker 的 Variables and Secrets 設定 `PREVIEW_PASSWORD_HASH` 與 `PREVIEW_SESSION_SECRET`，缺少時登入會拒絕。正式部署憑證不需要放在 Pages，因它使用 Service Binding。

不透過 Actions 也可在已授權的本機使用 `npm run deploy`，再於 `preview-address/` 執行 `wrangler pages deploy dist --project-name fhcem-skw-preview --branch main`。

## 內容及範圍

公開內容按 2026-10-27 原站盤點搬入，沒有原站或 Wix 圖片服務的載入依賴。2011 年文件及 2023 年疫情通告清楚標明歷史性質；現行條款、價格、人事與聚會安排仍需教會確認。活動圖片原頁沒有日期或名稱，沒有補造活動。

「聯絡我們」的「寫信給我們」會把信存入 D1，由有權限的同工在內容管理的「來信」回覆（見「內容管理」）。講道、週刊及月訊在登入後閱讀和收聽（見「講道、週刊及月訊」）；未加入網站的舊週刊、月訊及相片索引提供原入口，需獲授權的 Google 帳戶。相片索引中的舊相簿連結已失效，原檔待整理。Wix 和正式 DNS 未改動。

第三方元件授權見 `public/assets/*LICENSE*` 和站內「元件來源」。教會照片、文件及文字不包含在第三方套件的 MIT 授權內。

## Google 肢體資源設定

原來源 URL 只存於 Worker 的 `MEMBER_RESOURCES` secret，不寫進公開 repo、HTML 或前端程式。`GET /api/member-resources` 在驗證可撤銷 session 後提供資料，所有回應均 `no-store`；匿名／已登出 session 回 401，設定缺少或不符格式回 503。頁面用當中的 `weekly`、`monthly` 和 `photos` 作舊資料的入口；`sermons`（原講道集表格）自講道移到網站後不再顯示，但格式檢查仍然需要。

secret 的 JSON 結構為 `sermons: {url, embedUrl, tabs: [{label, url}]}` 及 `weekly: {url}`、`monthly: {url}`、`photos: {url}`。入口只接受 HTTPS 的 `docs.google.com`／`drive.google.com`。原站提供的來源已配置；Google 的 resource key 會保留。新環境可在 Cloudflare Worker → Settings → Variables and Secrets 加入此 secret，或使用 `wrangler secret put MEMBER_RESOURCES` 的私密輸入。請勿把實際來源貼進 issue 或提交 `.dev.vars`。

站內登入只保護這個網站提供的入口；已取得的 Google URL 是否能直接開啟，仍取決於 Google 原有分享設定。

`check-resources.py` 只讀不寫，本機和正式網站都可以用：檢查未登入和登出後讀不到資料、各分頁與 API 相符、最新的 PDF 和錄音可以讀取、會友沒有修改功能、失敗後可重試，以及三種畫面尺寸。輸出只有數目，沒有名字和連結。

## 介面元件

二十四個元件改編自 Uiverse Galaxy（MIT）：箭嘴按鈕、搜尋欄、點名分段選擇、勾選框、聚會分類選項、浮動標籤輸入欄及載入動畫；公開頁面另有紙飛機「送出」、複製、手機選單及返回頁頂按鈕；肢體專區讀取資料時顯示灰線（`ui.skeleton()`）；詩歌簡報另有滑動選擇、選項方格、開關、加減按鈕、拖放檔案及下載按鈕；內容管理另有工作清單、完成／更正／提醒訊息、確認方格及上載進度。內容管理和其他肢體專區工具共用的部分在 `public/assets/ui.js` 及 `ui.css`（`ui.ask` 確認、`ui.menu` 選單、`ui.toast` 短訊息、`ui.send` 有百分比的上載等）；要問使用者時用 `ui.ask`，不用瀏覽器的 `confirm()`（詩歌簡報仍有三處）。手機和平板上，總覽以外的肢體專區頁面頂部只有一行，按「功能」轉到其他工具（`public/assets/member-nav.js`）。作者和原始連結列於 `/credits/`，完整授權位於 `/assets/UIVERSE-LICENSE.txt`。使用原生 HTML/CSS/JavaScript，沒有新增 UI 套件。動態只在系統沒有開啟「減少動態」時播放；正式版不設動態開關。

`check-pages.py` 檢查所有公開頁面（加 `--members` 亦檢查六個肢體專區畫面）在 1440、390、320 寬的 JS 錯誤、橫向溢出、壞圖、短連結換行及減少動態；`check-ui-controls.py` 驗證搜尋、點名、分類選項、提示框、寫信給我們（只在本機真正送出一封）及主要按鈕的鍵盤操作。`check-walks.py` 驗證「怎樣來」地圖的六條步行路線（按站名或地圖標記顯示、一次一條、再按收起、說明文字、手機上自動捲到路線、減少動態、未載入程式時保持純文字）。截圖保存在忽略版本控制的 `evidence/`。

## 網址

公開：`/`、`/about/`（`faith/`、`history/`、`churches/`）、`/meetings/`、`/activities/`、`/notices/`（`weather/`、`song-copyright/`、`recreation/`、`weddings-funerals/`、`covid-2023/`）、`/contact/`、`/credits/`、`/privacy/`、`/login/`、`/attendance/`（打開團契點名連結）。不存在的網址顯示 404 頁；舊 Wix 網址不再轉向。

肢體專區：`/members/`（總覽：未來七日聚會、最新三則會友消息、講道及資源、最近網站更新）、`/members/resources/`、`/members/attendance/`、`/members/songs/`（`?song=<id>` 歌頁、`?tab=upload`、`?tab=admin`）、`/members/rooms/`、`/members/ppt/`。未登入會 302 到 `/login/?next=…`；`/members/app.js` 未登入回 401。只持團契點名連結的手機只可開 `/members/attendance/` 及其程式檔。

## 內容管理（CMS）

- 編輯頁 `/members/edit/`，API `/api/cms`，會友消息 `/members/news/`，檔案 `/files/<id>/<name>`。
- 誰可以做甚麼：准許名單（`cms_editors`，用 Google 登入）內每個帳戶各有自己的權限，共 14 項（內容 8、講道及資源 3、同工工具 2、可以加入 Google 帳戶 1），網站管理員有全部。權限和範本只在 `src/access.js` 定義，各部分用 `can(session, key)` 查問；每次請求都讀一次名單，更改即時生效。共用同工密碼只有點名和詩歌庫。
- 有「可以加入 Google 帳戶」的人可以加入、修改和移除名單上的人，但不能更改網站管理員和自己的帳戶，也不能給予或收回「網站管理員」和「可以加入 Google 帳戶」。每次更改記在 `cms_log`，在「准許名單」的「名單紀錄」可以看到和改回，紀錄沒有電郵。
- `migrations/0008_permissions.sql` 要先套用到正式資料庫，才可以發佈這個版本的程式。舊帳戶不用改：「編輯＋同工」等於「幹事」範本，「只同工」等於點名加詩歌庫。退回 0008 之前的版本時留意：舊程式不認得細分權限，沒有全部權限的帳戶會變成「只同工」（點名及詩歌庫）。
- 聚會時間與團契點名是同一份資料（migration `0013_meeting_rolls.sql`）：每個聚會選「有名單」、「只填總人數」或「不用點名」，`src/rolls.js` 在同一個 batch 寫入 `groups`（`item_id` 指向該聚會）。新增、改名、改時間、移除和還原聚會，點名即時跟隨；移除或改為不用點名只停用該組，名單和紀錄保留。新的團契按大部分團契現用的方式記名或只記人數，同工可在點名的「設定」更改。時段可以選每月第幾週、單月或雙月，也可以選「每次只在其中一日聚會」，網頁的文字由這些資料寫出，不用在備註再寫。`groups.since` 是現行規則開始的日子，之前的日子不算「未點名」。不要直接修改 `groups` 的名稱、規則或次序。
- 來信（`src/letters.js`，migration `0014_letters.sql`）：訪客在「聯絡我們」寫的信。只有「來信」權限的帳戶可以看到；舊帳戶不會自動得到，要在准許名單開啟。同一個 IP 位址每分鐘最多 5 封，全站每日最多 100 封；同一封信重送只存一次。信不會備份，一年後由每日 03:00 的工作刪除。有未處理的信時，選單的「內容管理」旁會寫出數目。
- 來信寄到教會信箱（`CHURCH_MAIL`，`wrangler.jsonc`）：每封新來信會同時寄到教會的 Yahoo 信箱。訪客留下電郵時，在信箱直接回覆便會寄給訪客；回覆後要在「來信」標示已處理，以免重複回覆。一日最多寄 10 封，其後的信只在網站查看。寄不出時信照樣存好，內容管理會顯示提示。信箱內的一份不會自動刪除，私隱政策已寫明。這個 binding 只可以寄到教會信箱。首次使用前要在 Cloudflare 控制台做兩件事：在 Email Sending 加入寄件網域 `notice.fhcem-skw.org`（不要選 `fhcem-skw.org`，否則會改變教會原有電郵的驗證規則）；在 Email Routing 的 Destination addresses 加入教會信箱，再在該信箱按確認信內的連結。
- `migrations/0013` 和 `0014` 要先套用到正式資料庫，才可以發佈這個版本的程式。0013 把備註「每月第二週」等改為時段的資料並清空備註，所以退回舊版本時，時間表會沒有這些字。
- 總覽的聚會和會友消息隨頁面一同送出（`site/lib/live.mjs` 的 `agenda` 和 `members-new`），不多用請求或 D1 列；其他肢體專區頁面不包括這部分。
- 內容在 D1（`migrations/0005_cms.sql`），每次儲存都在 `cms_versions` 留下一個版本；圖片和 PDF 在教會 Drive「網站／圖片及文件」（用詩歌庫的 Drive 連接），前面有 Cloudflare 快取。未連接 Drive 時其他功能照常，只是不能上載。Drive 內的檔案是唯一一份：可以移到其他資料夾，但不要刪除。
- 每日 03:00（香港時間）把內容備份到教會 Drive「網站／內容備份」，把一年沒有使用的檔案放進 Drive 垃圾桶，並檢查使用中的檔案有沒有被刪除。
- Google 登入：在 Google Cloud 的 OAuth client 加入 `https://www.fhcem-skw.org/api/auth/google/callback`，同意畫面設為 In production，再設 Worker 變數 `GOOGLE_LOGIN=on`。
- 資料庫中斷時，公開網頁改用最後一份已發佈內容（存在 Durable Object，不經 D1），通告和橫額照常顯示；圖片只限 Cloudflare 仍有快取的。
- 內建內容（時間表、同工、颱風安排）可用備份檔更新：`node scripts/cms-refresh.mjs <內容備份.json> && npm run build`。上線後不要退回 CMS 之前的版本；要退回時，選有 CMS 的上一個版本。
- 日期和時間全部按香港時間（UTC+8）計算和顯示，不受伺服器或裝置的時區影響（`hkNow()`，`site/lib/live.mjs`）。活動到了結束時間便移到「過往活動」；沒有填結束時間的，在最後一日完結後才移。
- 草稿存在編輯者的瀏覽器（每個表格一份），發佈後刪除，不會送到伺服器。
- 圖解使用指南在 `/members/edit/#/guide`，各人只見到自己有權限的題目。畫面有改動時，在本機用示範內容重拍圖片：`python3 scripts/make-guide.py https://localhost:8787 [題目…]`（全新的本機資料庫；`GUIDE_CHROME=<完整版 Chrome 路徑>` 會令日期欄顯示中文），圖片在 `public/assets/guide/`。
- 測試：`scripts/cms.test.mjs`（`npm test`）及 `scripts/check-cms.py`（只限本機；`--part write|lists|people` 可以分開執行，`--shots <資料夾>` 保存截圖）。

## 講道、週刊及月訊

- 頁面 `/members/resources/`（`?tab=weekly`、`monthly`、`offering`、`photos`），程式 `public/assets/library.js`；API `/api/library/*`，程式 `src/library.js`，欄位及檔案規則在 `src/library-core.js`。所有已登入的會友可以閱讀和收聽；上載、修改和刪除按准許名單的「講道及錄音」、「週刊」和「月訊」三項權限（奉獻明細表跟隨「月訊」），由 `libraryAccess()` 決定。只有同工密碼不可以上載。
- 資料在 D1（`migrations/0007_library.sql`：`library_items`、`library_versions`、`library_files`），檔案在教會 Drive「網站／週刊、月訊、講道錄音、講道講義／<年份>」，用詩歌庫的 Drive 連接。更換後舊檔移到「舊版」，刪除移到「已刪除」，都可以還原。網站按 Drive 檔案編號讀取，改名或移動不影響網站。
- 上載分段進行，每段 2 MB（Workers 免費方案每次只有 10 毫秒運算時間），由 Google 的可續傳上載接收；中斷後再選同一個檔案會繼續。未儲存的上載在「網站／上載中」，兩日後清理。上限：PDF 20 MB，錄音（MP3、M4A）300 MB。
- 錄音支援 `Range`，手機可以拖動。沒有下載按鈕，單獨開啟錄音網址會被拒絕，但不能完全防止別人錄下。「錄音只開放至」過後，會友看不到錄音和影片。講員不想外傳的，請用錄音檔，不要用 YouTube 連結。
- 奉獻明細表：獨立分頁（`?tab=offering`），API 的類別是 `offering`；資料庫存為附加名稱是「奉獻明細表」的月訊，檔案同在「網站／月訊／<年份>」（`src/library-core.js` 的 `OFFERING`）。
- 一次過加入多項（`?tab=weekly&new=all`）：週刊、講道、月訊和奉獻明細表同在一頁，按一次「發佈」。只顯示帳戶可以上載的部分；少於兩項便沒有這個按鈕。每部分各自儲存（`part()`，與單項表格共用），未能儲存的部分留在頁上，其餘照常發佈。
- 週刊清單的「講道」按鈕：`list?type=weekly` 為同日有講道的每一期加上 `sermons`（講題），按鈕連到 `?year=<年>&day=<日期>` 並展開該篇；當日沒有講道便沒有按鈕。
- 舊週刊和月訊：編輯者按「加入舊週刊」，在 Google 視窗選取 PDF，核對日期後加入；網站另存一份，原檔不變。
- 每晚備份：與點名同一個排程，點名完成後把三個表分段備份到「網站／講道及資源備份／<日期時間>」，最後一分鐘整理檔案（`src/early-morning.js`）。Drive 內的 PDF 和錄音是唯一一份，備份只有資料，沒有檔案。還原（會取代目標資料庫的全部講道、週刊及月訊資料）：`node scripts/library-restore.mjs <資料夾> > /tmp/library-restore.sql`，先用 `--local` 試，再用 `--remote`。

## 歌詞 (詩歌庫)

`song_lyrics` (migration 0006) keeps lyrics as text; a song can have several (中文, 國語, 粵語, English). `[主歌 Verse 1]` starts a section, an empty line starts the next slide, and `（推斷）` at the end of a heading marks a section name that is not printed on the score. `/api/songs/lyrics` (POST／PATCH／DELETE) is for 同工 and 管理員; any signed-in 會友 can read. PATCH and DELETE send the `version` they loaded, so nobody overwrites newer text. Every wording is kept in `song_lyric_versions`. The 詩歌庫 search also looks inside the lyrics (`search` column, 祢＝你).

作者及版權 are kept once, with the song (`songs.credits`, migration 0012); a 歌詞 has its own set only when it differs (`own_credits`). What was found on the web for a field that is empty or unclear is kept apart, in `web` of `songs` and `song_lyrics` (migration 0015). The page of the song shows it as 「網上資料」, or 「推斷」 when none of its sources is a web page, with 信心高 or 中 and the sources; 詩歌簡報 does not print it. 同工 press 「確認」 to move it to `credits`, type another value in 「修改歌曲資料」, or press 「不採用」 (`web_drop` in the PATCH) to remove it. New values are added with SQL only.

### 每晚備份

每日 04:00–04:59（香港時間，`SONGS_CRON`）每分鐘一小段，把 `songs`、`song_files`、`song_originals`、`song_lyrics`、`song_lyric_versions` 備份到教會 Drive「網站／詩歌庫備份／<日期時間>」；沒有改動就不新增。Workers 免費方案每次執行只有 10 毫秒運算時間，所以要分段；備份途中有改動會重新開始，未完成的資料夾名稱有「（未完成）」。樂譜 PDF 本身已在 Drive，備份只記錄檔案編號。狀態及「立即備份」（只限網站管理員）在詩歌庫的「管理」頁。這些資料表加入新欄位時，要同時加到 `src/songs-backup.js` 的 `TABLES`（測試會檢查）。分段程式在 `src/nightly-copy.js`，與點名備份共用。

還原（會取代目標資料庫的全部詩歌及歌詞）：從 Drive 下載已完成的資料夾並解壓，`node scripts/songs-restore.mjs <資料夾> > /tmp/songs-restore.sql`，先用 `--local` 試，再用 `--remote`。

## 點名每晚備份

每日 05:00–05:59（香港時間，`ATTENDANCE_CRON`）用同一分段程式把 `groups`、`members`、`meetings`、`attendance` 備份到教會 Drive「網站／點名備份／<日期時間>」；沒有改動就不新增，舊備份不會自動刪除。點名連結（`link_hash`、`link_secret`、`link_version`）及 `settings` 內的密碼**不備份**。狀態在團契點名的「設定」頁（同工可看，只有網站管理員可「立即備份」）。加入新欄位時，要同時加到 `src/attendance-backup.js` 的 `TABLES`（測試會檢查）。備份有團友的團內稱呼，不可放進 repo 或分享「點名備份」資料夾；會友要求刪除自己的記錄時，要同時處理舊備份。

還原（會取代目標資料庫的全部名單、聚會及點名）：從 Drive 下載已完成的資料夾並解壓，`node scripts/attendance-restore.mjs <資料夾> > /tmp/attendance-restore.sql`，先用 `--local` 試，再用 `--remote`，之後刪除本機檔案。目標資料庫原有的點名連結會保留；空的資料庫要由同工重新建立連結。

## 詩歌簡報

`/members/ppt/`：所有已登入會友可用。從詩歌庫選歌（或在歌頁按「加入詩歌簡報」），按「唱的次序」逐頁展開，在瀏覽器製成可修改的 PPTX；伺服器不處理也不儲存簡報。分頁、字型大小、頁底資料、文字位置、內置背景及 PPTX 在 `public/assets/slides-core.js`（只有程式，沒有歌詞；這個檔案是公開的），畫面在 `src/member-app.txt` 的「詩歌簡報」一段。

- 檔案以 Microsoft PowerPoint 為準：每首歌一個章節。歌詞放在「標題」版面配置區，所以在「大綱模式」看得到，可以一次選取全部歌詞改字型、大小或顏色；投影片編號放在它自己的版面配置區，可在「頁首及頁尾」開關；頁底資料是普通文字方塊，不會在大綱模式出現（`holders`）。三者都自帶位置、字型、大小及顏色，貼到別的簡報也不受對方的母片影響。版面配置名為「詩歌歌詞」，佈景主題名為「詩歌簡報」。在 PowerPoint 加長歌詞時，字會自動縮小（「溢位時縮小文字」）。
- 每頁最多 4 行。字型大小只用 PowerPoint 選單有的數字：歌詞 36 至 72 pt（預設 60），頁底資料 14 至 20 pt（預設 18）。所選大小是上限：句子太長時，整首歌改用小一級的字，最小 32 pt；頁底資料放不下時最小 12 pt。
- 歌詞（畫面：每首歌一張卡，分「歌詞／字型／背景」三部分，`slTab` 只重畫打開的一部分）：「唱的次序」是一行按鈕，按一下便在下面改該段。名稱及歌詞都相同的段落會一併修改；開啟「只改這一段」（草稿的 `own`）便只改一段，例如最後一次副歌（`slTwins`、`slWrite`）。「加尾句」在該段之後加入一段「尾句 Tag」，先填上該段最後一句；另可加入空白段落。改動只存在草稿，不會寫回詩歌庫。
- 字型（`FONTS`）：微軟正黑體（預設）、標楷體、新細明體，即教會簡報用過的三款。歌詞字型可以為全份簡報或個別詩歌設定；頁底資料及頁碼可以另選一款（`footFont`）。檔案內用 PowerPoint 自己寫的中文字型名稱及屬性，所以「常用」→「取代」→「取代字型」會把每款列為一項。頁底資料不在大綱模式，要在網站選字型，或在兩款字型不同時用「取代字型」。預覽優先用裝置上的字型，沒有標楷體時改用 Google Fonts 的 LXGW WenKai TC（`slKai`，只作預覽，不放進檔案）。
- 行距：PowerPoint 的單行間距在各款字型都是字級的 1.2 倍（由教會簡報量度），所以轉字型不會改變版面（`LINE`）。
- 歌詞字型、字型大小、對齊及文字位置可以為全份簡報設定，也可以為個別詩歌另設（`deckOf`）。位置在預覽上直接拖曳：滑鼠即時拖動；觸控要先按住約 ¼ 秒，快速掃動仍是捲動頁面。不設「移動」按鈕，只用滑鼠或手指。位置用於該首歌的每一頁；文字不會超出投影片，靠近原位或投影片中線時會自動對準（`boxesOf`、`slGrab`）。
- 背景放兩次（圖片只存一份）：投影片本身的背景，以及一個鎖定位置、名為「背景」的全頁長方形；前者在貼上時選「使用目的地佈景主題」會消失，後者會保留，可在「設定圖形格式」的「填滿」更換。相片調暗是把相片以「透明度」疊在黑色之上，相片本身不變，在 PowerPoint 仍可再調。
- 內置背景相片在 `public/assets/slides/`（1920 × 1080 JPG，另有 320 × 180 縮圖在 `small/`），名稱、類別及預設調暗程度在 `slides-core.js` 的 `PHOTOS`；第一張是新簡報的預設背景。全部是 CC0 1.0：2017 年 6 月 5 日前在 Unsplash 發佈，並由維基共享資源保存。加相片時：先確定授權，移除相片資料，在 `PHOTOS` 及 `site/data/credits.mjs` 的 `SLIDE_PHOTOS` 各加一行，再執行 `npm run build` 更新鳴謝頁；`npm test` 會檢查檔案、尺寸及鳴謝是否齊全，`check-slides.py` 會檢查歌詞在每張相片上是否清楚。
- 文字顏色（`coloursFor`）：只看歌詞及頁底資料實際所在的位置，按觀感對比（不是整張相片的最差一點）建議 4 至 6 款：黑白、相片本身色系的深淺色及對比色，最分明的排第一。背景光暗不一時，自動加上柔和的文字陰影（PowerPoint 原生陰影效果；可改為「加上」或「不加」）；頁底小字如與歌詞同色會看不清楚，便另選深色或淺色。亦可自選顏色，不夠分明時會提醒。
- 頁碼：「投影片編號」（PowerPoint 的欄位，預設）、「每首歌」（1 / 7，固定文字）或「不顯示」。PowerPoint 的欄位只有投影片編號及日期時間，沒有章節內頁碼或總頁數，所以另有「更新每首歌的頁碼」：選擇改好的 PPTX，在瀏覽器內按「詩歌資料」及「頁數」兩個方塊的名稱重新編號，其他內容不變，不會上載。
- 草稿（歌詞副本及修改）在 localStorage `fhcem-slides-v1`，自選相片在 IndexedDB `fhcem-slides`，不會上載；按「登出」清除。同工其後修改了歌詞，頁面會提示可改用最新歌詞。
- 「未核對」的歌詞可以用，下載前列出提醒；投影頁不顯示。
- 測試：`scripts/slides.test.mjs`（`npm test`）及 `scripts/check-slides.py`（只限本機，全新 D1）。
