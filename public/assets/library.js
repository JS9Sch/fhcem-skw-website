// 講道及資源 in 肢體專區 (/members/resources/): 講道, 週刊, 月訊, 奉獻明細表 and 相片集. Everyone signed in reads
// and listens; editors also upload, one item at a time or several on one page. Drawn inside the member app (src/member-app.txt), which gives
// $, title, workShell, toast, go, routeSequence and sgLoadPicker; the boxes, bars and questions are
// in ui.js. No church data is in this file.
window.library = (() => {
const API = '/api/library/', NAMES = { sermon: '講道', weekly: '週刊', monthly: '月訊', offering: '奉獻明細表', photos: '相片集' }, ONE = { sermon: '講道', weekly: '週刊', monthly: '月訊', offering: '奉獻明細表' };
const byMonth = t => t === 'monthly' || t === 'offering', OLD = ['weekly', 'monthly']; // OLD: has an older Google folder
const PRIVACY = '請尊重個別講員的要求，勿轉寄講道錄音或連結。', INSIDE = '內有會友資料，只供本堂會友閱讀，請勿外傳。', GIVING = '內有奉獻紀錄，只供本堂會友閱讀，請勿外傳。';
const ERR = { offline: '網絡未連接。恢復網絡後再試。', forbidden: '你的帳戶沒有這個權限。', not_found: '找不到這一項，可能已被刪除。', changed: '另一人剛剛修改了這一項。請重新開啟後再改。', drive_not_connected: '網站未連接教會 Google Drive，暫時不能上載。請通知網站管理員。', drive_unavailable: '教會 Google Drive 暫時未能回應，請稍後再試。', drive_file_missing: '在教會 Google Drive 找不到這個檔案。', not_pdf: '這不是 PDF 檔案。Word 檔請先另存為 PDF。', not_audio: '只接受 MP3 或 M4A 錄音檔。', empty_file: '這個檔案沒有內容。', invalid_files: '檔案資料不正確，請移除後重新上載。', too_many_files: '檔案數目太多。', upload_expired: '這次上載已過期，請重新選擇檔案。' };
const FINAL = ['not_pdf', 'not_audio', 'empty_file', 'too_large', 'forbidden', 'login', 'drive_not_connected', 'invalid_slot'];
const WEEK = '日一二三四五六', esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const size = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const weekday = d => WEEK[dow(d)];
const dayText = (d, year) => `${year ? Number(d.slice(0, 4)) + ' 年 ' : ''}${dateOnly(d)}（${weekday(d)}）`;
const monthText = d => `${Number(d.slice(0, 4))} 年 ${Number(d.slice(5, 7))} 月`;
const issueName = i => byMonth(i.type) ? monthText(i.day) : dayText(i.day, true);
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const dow = d => new Date(d + 'T00:00:00Z').getUTCDay(), coming = d => addDays(d, (7 - dow(d)) % 7); // coming: the next Sunday, or that day itself
const dateOnly = d => `${Number(d.slice(5, 7))} 月 ${Number(d.slice(8, 10))} 日`;
const url = p => { const q = new URLSearchParams(Object.entries(p).filter(([, v]) => v)); return '/members/resources/' + (String(q) ? '?' + q : ''); };
const params = () => Object.fromEntries(new URLSearchParams(location.search));
let S = null; // the last list answer, with .type

async function api(method, path, body, progress) {
  let r, d;
  try {
    if (body instanceof Blob) { r = await ui.send(API + path, { 'Content-Type': 'application/octet-stream' }, body, progress, method); d = r.json; }
    else { r = await fetch(API + path, { method, cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) }); d = await r.json().catch(() => ({})); }
  } catch { throw Object.assign(new Error(ERR.offline), { code: 'offline' }); }
  if (r.status === 401) throw Object.assign(new Error('登入已過期。請在另一個分頁重新登入，再回到這一頁繼續。'), { code: 'login' });
  if (r.status < 200 || r.status > 299) throw Object.assign(new Error(d.message || (d.error === 'too_large' ? `檔案太大${d.max ? `，上限是 ${d.max / 1048576} MB` : ''}。` : ERR[d.error]) || '未能完成，請稍後再試。'), { code: d.error, field: d.field, item: d.item, day: d.day });
  return d;
}

// The date in a file name: 「2025-10-26」, 「20251026」, 「26年10月份」, 「10月25日」 (year from the
// chosen one). Returns YYYY-MM-DD (月訊: the first of the month) or ''.
function guessDay(name, type, year) {
  let s = name.normalize('NFKC').replace(/\.[a-z0-9]+$/i, '').replace(/十([一二])?(?=\s*月)/g, (_, x) => x === '一' ? '11' : x === '二' ? '12' : '10').replace(/([一二三四五六七八九])(?=\s*月)/g, x => '一二三四五六七八九'.indexOf(x) + 1);
  const make = (y, m, d) => { const t = `${String(y).length === 2 ? '20' + y : y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, v = new Date(t + 'T00:00:00Z'); return !Number.isNaN(+v) && v.toISOString().slice(0, 10) === t ? t : ''; };
  const tries = byMonth(type)
    ? [[/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-_. ]*((?:19|20)?\d\d)(?!\d)/i, m => make(m[2], 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[1].toLowerCase()) / 3 + 1, 1)], [/((?:19|20)?\d\d)\s*年\s*(\d{1,2})\s*月/, m => make(m[1], m[2], 1)], [/((?:19|20)\d\d)[-_. ]?(\d{1,2})(?!\d)/, m => make(m[1], m[2], 1)], [/(?<!\d)(\d{1,2})[-_. /]((?:19|20)\d\d)/, m => make(m[2], m[1], 1)], [/(?<!\d)(\d{1,2})\s*月/, m => make(year, m[1], 1)]]
    : [[/((?:19|20)\d\d)\s*[-_./年 ]?\s*(\d{1,2})\s*[-_./月 ]?\s*(\d{1,2})(?!\d)/, m => make(m[1], m[2], m[3])], [/(?<!\d)(\d\d)\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})/, m => make(m[1], m[2], m[3])], [/(?<!\d)(\d{1,2})[-_./](\d{1,2})[-_./]((?:19|20)\d\d)/, m => make(m[3], m[2], m[1])], [/(?<!\d)(\d\d)(\d\d)(\d\d)(?!\d)/, m => make(m[1], m[2], m[3])], [/(?<!\d)(\d{1,2})\s*月\s*(\d{1,2})/, m => make(year, m[1], m[2])]];
  for (const [re, f] of tries) { const m = re.exec(s), d = m && f(m); if (d) return d; }
  return '';
}

// Sends one file in parts. A lost connection is tried again from where Google has it; choosing
// the same file again later also continues.
async function send(slot, file, progress, alive) {
  const begin = () => api('POST', 'upload', { slot, name: file.name, size: file.size, modified: file.lastModified });
  let r = await begin(), tries = 0, lock = null;
  try { lock = await navigator.wakeLock?.request('screen'); } catch {}
  try {
    while (!r.done) {
      if (!alive()) throw Object.assign(new Error('已停止上載。'), { code: 'stopped' });
      progress(r.sent / r.size, tries);
      try { const at = r.sent, part = file.slice(at, at + r.part); r = await api('PUT', `upload?id=${r.id}&at=${at}`, part, p => progress((at + p * part.size) / file.size, 0)); tries = 0; }
      catch (e) {
        if (FINAL.includes(e.code) || ++tries > 5) throw e;
        progress(r.sent / r.size, tries);
        await new Promise(ok => setTimeout(ok, Math.min(500 * 2 ** tries, 8000)));
        try { r = e.code === 'upload_expired' || e.code === 'upload_not_found' ? await begin() : await api('GET', 'upload?id=' + r.id); } catch (x) { if (FINAL.includes(x.code)) throw x; }
      }
    }
    return r.file;
  } finally { lock?.release().catch(() => {}); }
}

// ---- pages ----
const spinner = t => `<p class="resource-status" role="status"><span class="spinner" aria-hidden="true"></span>${t}</p>`;
const tabs = tab => `<nav class="att-tabs" aria-label="講道及資源">${Object.entries(NAMES).map(([k, n]) => `<a href="${url({ tab: k === 'sermon' ? '' : k })}"${k === tab ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>`;
const backLink = (href, tab) => `<p><a class="text-link sg-back" href="${href}">← 返回${NAMES[tab]}</a></p>`;
const screen = () => workShell('resources', title('講道及資源', '重溫講道、閱讀週刊和月訊。') + `<div id="lib-root" aria-live="polite">${spinner('正在讀取…')}</div>`);
async function load(sequence) {
  const root = $('#lib-root'); if (!root) return;
  const p = params(), tab = Object.hasOwn(NAMES, p.tab || '') ? p.tab : 'sermon', here = () => root.isConnected && sequence === routeSequence;
  try {
    if (tab === 'photos') return await photos(root, here);
    const wants = p.new || p.edit || p.import || p.deleted;
    if (p.edit) { const d = await api('GET', 'item?id=' + Number(p.edit)); if (!here()) return; if (d.can.edit) return form(root, d.item.type, d.item); }
    S = { type: tab, ...await api('GET', 'list?' + new URLSearchParams({ type: tab, year: p.year || '', q: p.q || '', deleted: p.deleted || '' })) };
    if (!here()) return;
    if (p.new === 'all' && kinds().length > 1) return together(root, tab);
    if (wants && S.can.edit) return p.new ? form(root, tab) : p.import && OLD.includes(tab) ? importer(root, tab) : deleted(root, tab);
    list(root, tab, p);
  } catch (e) {
    if (!here()) return;
    if (e.code === 'login') { location.replace('/login/?next=' + encodeURIComponent(location.pathname + location.search)); return; }
    root.innerHTML = `${tabs(tab)}<section class="panel"><h2 class="att-h2">未能讀取</h2><p class="att-help">${esc(e.message)}</p><button type="button" class="att-btn" id="lib-retry">重新讀取</button></section>`;
    $('#lib-retry').addEventListener('click', () => { root.innerHTML = spinner('正在讀取…'); load(sequence); });
  }
}
const yearPick = (tab, y) => S.years.length > 1 && !S.query ? `<label class="att-pick lib-year">年份<select id="lib-year">${S.years.map(x => `<option value="${x.year}"${x.year === y ? ' selected' : ''}>${x.year} 年（${x.n}）</option>`).join('')}</select></label>` : '';
const editBar = tab => S.can.edit ? `<div class="att-actions lib-tools">${kinds().length > 1 ? `<a class="att-btn primary" href="${url({ tab: tab === 'sermon' ? '' : tab, new: 'all' })}">一次過加入多項</a>` : ''}<a class="att-btn${kinds().length > 1 ? '' : ' primary'}" href="${url({ tab, new: 1 })}">${tab === 'sermon' ? '新增講道' : '上載' + ONE[tab]}</a>${!OLD.includes(tab) ? '' : `<a class="att-btn" href="${url({ tab, import: 1 })}">加入舊${ONE[tab]}</a>`}<a class="att-btn" href="${url({ tab, deleted: 1 })}">已刪除</a></div>${S.files_ready ? '' : `<p class="lib-warn">${ERR.drive_not_connected}</p>`}${S.backup && (S.backup.error || (S.backup.late && S.backup.ok)) ? `<p class="lib-warn"><b>每晚備份需要處理。</b>${esc(S.backup.error || '超過兩日沒有成功備份。')}</p>` : ''}` : '';

function list(root, tab, p) {
  S.query = p.q || '';
  const items = S.items, newest = tab !== 'sermon' && S.year === S.years[0]?.year ? items[0] : null, rest = newest ? items.slice(1) : items;
  const search = tab === 'sermon' ? `<form class="lib-search" role="search"><label for="lib-q">搜尋所有年份的講道</label><div>${ui.find({ id: 'lib-q', placeholder: '講題、講員或經文', value: S.query, max: 80 })}<button class="att-btn">搜尋</button></div></form>` : '';
  const heading = S.query ? `「${esc(S.query)}」：${S.more ? '多於 200' : items.length} 篇` : `${S.year} 年${tab === 'sermon' ? '講道' : ONE[tab]}`;
  root.innerHTML = `${tabs(tab)}${editBar(tab)}<p class="lib-notice">${tab === 'sermon' ? PRIVACY : tab === 'offering' ? GIVING : INSIDE}</p>
    ${newest ? `<section class="panel lib-newest" aria-labelledby="lib-new"><p>最新一期</p><h2 class="att-h2" id="lib-new">${issueName(newest)}</h2>${newest.label ? `<p>${esc(newest.label)}</p>` : ''}${issueButtons(newest, true)}</section>` : ''}
    <section class="panel" aria-labelledby="lib-h">${search}<div class="att-panel-head"><h2 class="att-h2" id="lib-h">${heading}</h2>${S.query ? `<a class="att-btn" href="${url({ tab: tab === 'sermon' ? '' : tab })}">清除搜尋</a>` : yearPick(tab, S.year)}</div>
    ${rest.length ? `<ul class="lib-list">${rest.map(tab === 'sermon' ? sermonRow : issueRow).join('')}</ul>` : `<p class="att-empty">${S.query ? '找不到符合的講道。可以試試較短的字詞。' : newest ? '這一年沒有其他期數。' : `未有${ONE[tab]}。`}</p>`}</section>
    ${tab === 'sermon' ? '' : '<div id="lib-old"></div>'}`;
  $('#lib-year')?.addEventListener('change', e => go(url({ tab: tab === 'sermon' ? '' : tab, year: e.target.value })));
  $('.lib-search')?.addEventListener('submit', e => { e.preventDefault(); go(url({ q: $('#lib-q').value.trim() })); });
  if (tab === 'sermon') ui.bindFind('lib-q', v => { if (!v && S.query) go(url({})); }); // cleared: the whole list again
  root.querySelectorAll('.lib-sermon').forEach(d => d.addEventListener('toggle', () => {
    const box = $('.lib-body', d), i = items.find(x => x.id === Number(d.dataset.id));
    if (!d.open) { box.innerHTML = ''; return; } // closing stops the sound
    root.querySelectorAll('.lib-sermon[open]').forEach(o => { if (o !== d) o.open = false; });
    box.innerHTML = sermonBody(i); bindAudio(box, i);
  }));
  if (OLD.includes(tab)) oldFolder(tab);
  // From a 週刊 to its 講道 (?day=), and with 「上一頁」 back to the same row.
  root.querySelectorAll('[data-sermon]').forEach(a => a.addEventListener('click', () => history.replaceState(null, '', url({ tab, year: S.year, day: a.dataset.sermon }))));
  const there = /^\d{4}-\d\d-\d\d$/.test(p.day || '') ? root.querySelectorAll(`[data-day="${p.day}"]`) : [];
  if (!there.length) return;
  if (tab === 'sermon' && there.length === 1) there[0].open = true;
  there[0].scrollIntoView(); $('summary,[data-sermon]', there[0])?.focus({ preventScroll: true });
}
const audioOf = i => i.files.find(f => f.slot === 'audio'), handouts = i => i.files.filter(f => f.slot === 'handout');
const tag = t => `<span class="lib-tag">${t}</span>`;
function sermonRow(i) {
  const has = [i.youtube && '影片', audioOf(i) && '錄音', i.link && '錄音連結', handouts(i).length && '講義'].filter(Boolean);
  return `<li><details class="lib-sermon" data-id="${i.id}" data-day="${i.day}"><summary><time datetime="${i.day}">${dayText(i.day, !!S.query)}</time><span class="lib-main"><b>${esc(i.title || i.category || '（沒有講題）')}</b><small>${[i.speaker, i.passage].filter(Boolean).map(esc).join('・')}</small></span><span class="lib-tags">${has.map(tag).join('')}</span></summary><div class="lib-body"></div></details></li>`;
}
function sermonBody(i) {
  const a = audioOf(i), none = !i.youtube && !a && !i.link, extra = [i.category && i.category !== '崇拜講道' ? ['類別', i.category] : 0, i.points ? ['內容重點', i.points] : 0].filter(Boolean);
  return `${extra.length ? `<dl class="lib-facts">${extra.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
    ${a ? `<audio class="lib-audio" aria-label="${esc(i.title)}錄音" controls preload="metadata" controlslist="nodownload" src="${esc(a.url)}">這個瀏覽器不能播放錄音。</audio><p class="error" role="alert"></p>` : ''}
    ${i.youtube ? `<div class="lib-video"><iframe src="https://www.youtube-nocookie.com/embed/${esc(i.youtube)}" title="${esc(i.title)}影片" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>` : ''}
    ${i.link ? `<p><a class="att-btn" href="${esc(i.link)}" target="_blank" rel="noopener noreferrer">在 Google Drive 開啟錄音</a></p>` : ''}
    ${none ? `<p class="att-help">${i.ended ? '錄音的開放日期已過。' : '未有錄音。'}</p>` : ''}${i.note ? `<p class="att-help">${esc(i.note)}</p>` : ''}
    ${S.can.edit && i.until ? `<p class="att-help">錄音只開放至 ${dayText(i.until, true)}${i.until < S.today ? '，會友現在看不到。' : '。'}</p>` : ''}
    ${handouts(i).length || S.can.edit ? `<div class="att-actions">${handouts(i).map((f, n, all) => `<a class="att-btn" href="${esc(f.url)}" target="_blank" rel="noopener">開啟講義${all.length > 1 ? n + 1 : ''}（${size(f.size)}）</a>`).join('')}${S.can.edit ? `<a class="att-btn" href="${url({ edit: i.id })}">修改</a>` : ''}</div>` : ''}`;
}
function bindAudio(box, i) {
  const a = $('audio', box); if (!a) return;
  a.addEventListener('contextmenu', e => e.preventDefault());
  a.addEventListener('error', () => { $('.error', box).textContent = '未能播放錄音。請檢查網絡，或重新開啟這一頁再試。'; });
  a.addEventListener('play', () => { if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: i.title, artist: i.speaker, album: '信望愛福音會筲箕灣堂' }); });
}
const issueButtons = (i, main) => `<div class="att-actions">${i.files.map(f => `<a class="att-btn${main ? ' primary' : ''}" href="${esc(f.url)}" target="_blank" rel="noopener" aria-label="開啟 ${issueName(i)}${ONE[i.type]}">開啟</a><a class="att-btn" href="${esc(f.url)}?download" aria-label="下載 ${issueName(i)}${ONE[i.type]}，${size(f.size)}">下載</a>`).join('')}${S.can.edit ? `<a class="att-btn lib-fix" href="${url({ tab: i.type, edit: i.id })}" aria-label="修改 ${issueName(i)}${ONE[i.type]}">修改</a>` : ''}${i.sermons ? `<a class="att-btn" data-sermon="${i.day}" href="${url({ year: i.day.slice(0, 4), day: i.day })}" aria-label="${issueName(i)}的講道：${esc(i.sermons.join('；'))}">講道</a>` : !main && S.items.some(x => x.sermons) ? '<span class="att-btn lib-gap" aria-hidden="true">講道</span>' : ''}</div>`;
const issueRow = i => `<li class="lib-issue" data-day="${i.day}"><span class="lib-main"><b>${byMonth(i.type) ? monthText(i.day) : `<span>${dateOnly(i.day)}</span>${dow(i.day) ? `（${weekday(i.day)}）` : '<i>（日）</i>'}`}</b>${i.label ? `<small>${esc(i.label)}</small>` : ''}</span>${issueButtons(i)}</li>`;

// The church's own Google folders: older issues not yet on the website, and 相片集.
let sources = null;
const getSources = async () => { if (!sources) { const r = await fetch('/api/member-resources', { cache: 'no-store' }); if (!r.ok) throw Object.assign(new Error('暫時未能讀取資料入口，請稍後再試。'), { code: r.status === 401 ? 'login' : 'sources' }); sources = await r.json(); } return sources; };
const entry = (label, note, href, action) => `<section class="panel"><div class="resource-entry"><div><h2 class="att-h2">${label}</h2><p>${note}</p></div><a class="att-btn" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${action} <span aria-hidden="true">↗</span></a></div></section>`;
async function oldFolder(tab) { try { const s = await getSources(), box = $('#lib-old'); if (box) box.innerHTML = entry(`較早的${ONE[tab]}`, '未加入網站的舊檔案在教會原有的 Google 資料夾，要用獲授權的 Google 帳戶開啟。', s[tab].url, '開啟資料夾'); } catch {} }
async function photos(root, here) { const s = await getSources(); if (here()) root.innerHTML = tabs('photos') + entry('相片集', '可查閱原相片索引；舊相簿連結目前失效，相片原檔仍待整理。', s.photos.url, '開啟相片索引'); }

// ---- the form ----
const row = (id, label, control, help = '') => `<div class="lib-f" data-f="${id}"><label for="lib-${id}">${label}</label>${control}${help ? `<small>${help}</small>` : ''}<p class="error" id="lib-${id}-e"></p></div>`;
const text = (id, v, max, extra = '') => `<input id="lib-${id}" value="${esc(v)}" maxlength="${max}" autocomplete="off" aria-describedby="lib-${id}-e" ${extra}>`;
const monthPick = (id, day, today, unknown) => { const y = Number(day.slice(0, 4)), last = Number(today.slice(0, 4)) + 1; return `<span class="lib-month"><select id="lib-${id}" aria-label="年份">${Array.from({ length: Math.max(last - 2000, last - y) + 1 }, (_, n) => last - n).map(n => `<option value="${n}"${n === y ? ' selected' : ''}>${n} 年</option>`).join('')}</select><select id="lib-${id}-m" aria-label="月份">${unknown ? '<option value="">月份</option>' : ''}${Array.from({ length: 12 }, (_, n) => `<option value="${String(n + 1).padStart(2, '0')}"${!unknown && n + 1 === Number(day.slice(5, 7)) ? ' selected' : ''}>${n + 1} 月</option>`).join('')}</select></span>`; };
const readMonth = id => $(`#lib-${id}-m`).value && `${$('#lib-' + id).value}-${$(`#lib-${id}-m`).value}-01`;
const WORDS = ['title', 'speaker', 'passage', 'points', 'youtube', 'link', 'until', 'note', 'category'];

// One item: its fields and files, how it is checked and saved. The page of one item has one part;
// 一次過加入多項 has up to four (brief), with `p` in front of every id so that they do not mix.
function part(type, item, today, { p = '', brief = false } = {}) {
  const i = item || {}, sermon = type === 'sermon', key = crypto.randomUUID(), need = brief ? '' : ' <i>必填</i>';
  // A new 週刊 is for the coming Sunday, a new 講道 for the last one.
  const day = i.day || (byMonth(type) ? today.slice(0, 8) + '01' : type === 'weekly' ? coming(today) : addDays(today, -dow(today)));
  const files = { pdf: [], audio: [], handout: [] }, state = { busy: 0, dirty: false, dayTouched: !!item, failed: new Map() };
  for (const f of i.files || []) files[f.slot].push(f);
  const at = k => $(`#lib-${p}${k}`), R = (k, ...a) => row(p + k, ...a), T = (k, ...a) => text(p + k, ...a);
  const pick = slot => slot === 'audio' ? '選擇錄音檔' : slot === 'handout' ? '選擇講義' : brief ? `選擇${ONE[type]} PDF` : '選擇 PDF 檔案';
  const upload = (slot, label, accept, help) => `<div class="lib-f lib-up" data-slot="${slot}" role="group" aria-labelledby="lib-${p}${slot}-l"><b id="lib-${p}${slot}-l"${brief && slot === 'pdf' ? ' class="vh"' : ''}>${label}</b><ul></ul>${ui.drop({ attrs: `id="lib-${p}${slot}" accept="${accept}" aria-describedby="lib-${p}${slot}-e"`, title: pick(slot), hint: help, far: '可以把檔案拖到這裏。' })}<div class="lib-progress" hidden></div><p class="error" id="lib-${p}${slot}-e" role="alert"></p></div>`;
  const date = `<input type="date" id="lib-${p}day" value="${day}" required aria-describedby="lib-${p}day-e">`;
  const issue = () => `${upload('pdf', `${ONE[type]} PDF${need}`, '.pdf,application/pdf', 'PDF，最大 20 MB。Word 檔請先另存為 PDF。')}
    ${byMonth(type) ? R('day', '月份' + need, monthPick(p + 'day', day, today, brief && type === 'offering')) : R('day', '日期' + need, date, '週刊所屬的主日。')}
    ${brief || type === 'offering' ? '' : R('label', '附加名稱（通常留空）', T('label', i.label, 30), '同一期有多於一份檔案時才填，例如「附件」。')}`;
  const talk = () => {
    const title = R('title', '講題' + need, T('title', i.title, 80, brief ? '' : 'required')), points = R('points', '內容重點', `<textarea id="lib-${p}points" rows="4" maxlength="1500">${esc(i.points)}</textarea>`);
    const who = `<div class="lib-two">${R('speaker', '講員', T('speaker', i.speaker, 40))}${R('passage', '經文', T('passage', i.passage, 120, 'placeholder="例如：約 3:16-21"'))}</div>`;
    const sound = `<p class="lib-notice">兩種方法可選一種。YouTube 連結可以被轉寄；講員不想外傳的，請上載錄音檔，不要貼 YouTube。</p>
      ${R('youtube', '方法一：YouTube 連結', T('youtube', i.youtube ? 'https://youtu.be/' + i.youtube : '', 200, 'type="url" inputmode="url" autocapitalize="off" placeholder="https://"'))}
      ${upload('audio', '方法二：上載錄音檔', '.mp3,.m4a,audio/mpeg,audio/mp4,audio/x-m4a', 'MP3 或 M4A，最大 300 MB。會友只可在網站收聽，不設下載按鈕。')}
      ${i.link ? R('link', '舊有的 Google Drive 連結', T('link', i.link, 500, 'type="url"')) : ''}`;
    const limits = `<div class="lib-two">${R('until', '錄音只開放至（可留空）', `<input type="date" id="lib-${p}until" value="${esc(i.until)}">`, '過了這一天，會友便看不到錄音。')}${R('note', '錄音備註（可留空）', T('note', i.note, 80), '例如沒有錄音的原因。')}</div>`;
    const handout = upload('handout', '講義或簡報（可留空）', '.pdf,application/pdf', 'PDF，每份最大 20 MB，最多 3 份。');
    const category = R('category', '類別', T('category', item ? i.category : '崇拜講道', 20, `list="lib-${p}cats"`) + `<datalist id="lib-${p}cats"><option>崇拜講道<option>差傳年會<option>聖經講座<option>見證分享</datalist>`);
    return brief ? `${title}${who}<fieldset class="lib-rec"><legend>錄音</legend>${sound}</fieldset><details class="lib-more"><summary>更多：內容重點、講義、開放日期、備註、類別</summary><div class="lib-form">${points}${handout}${limits}${category}</div></details>`
      : `${R('day', '日期' + need, date)}${title}${who}${points}<fieldset class="lib-rec"><legend>錄音</legend>${sound}${limits}</fieldset>${handout}${category}`;
  };
  const html = `${sermon ? talk() : issue()}<p class="error" id="lib-${p}form-e" role="alert"></p>`;

  let box = null, tell = () => {}; // set by start(); tell: something changed
  const alive = () => box.isConnected, err = (k, m) => { (at(k + '-e') || at('form-e')).textContent = m; };
  // Goes to a field that needs attention (also one inside 「更多」).
  const show = k => { const x = at(k === 'day' && byMonth(type) ? 'day-m' : k) || at('form-e'); x.closest('details')?.setAttribute('open', ''); if (x.matches('p')) x.tabIndex = -1; x.scrollIntoView({ block: 'center' }); x.focus({ preventScroll: true }); };
  const setDay = d => { if (byMonth(type)) { const y = at('day'); if ([...y.options].some(o => o.value === d.slice(0, 4))) y.value = d.slice(0, 4); at('day-m').value = d.slice(5, 7); } else at('day').value = d; };
  const busy = n => { state.busy += n; tell(); };
  const paint = slot => {
    const up = $(`[data-slot=${slot}]`, box), all = files[slot], old = (i.old || []).filter(o => o.slot === slot && !all.some(x => x.id === o.id));
    $('ul', up).innerHTML = all.map((x, n) => `<li><span>${esc(x.name)}<small>${size(x.size)}</small></span>${slot === 'audio' ? '' : `<a class="att-btn" href="${esc(x.url)}" target="_blank" rel="noopener">開啟</a>`}<button type="button" class="att-btn" data-drop="${n}" aria-label="移除 ${esc(x.name)}">移除</button></li>${slot === 'audio' ? `<li><audio controls preload="metadata" controlslist="nodownload" src="${esc(x.url)}"></audio></li>` : ''}`).join('')
      + (old.length ? `<li class="lib-olds"><details><summary>舊檔（${old.length}）</summary>${old.map(x => `<p><span>${esc(x.name)}<small>${size(x.size)}</small></span><button type="button" class="att-btn" data-use="${x.id}">用回這個</button></p>`).join('')}</details></li>` : '');
    $('.ui-drop b', up).textContent = !all.length ? pick(slot) : slot === 'handout' ? '加入另一份講義' : '更換檔案'; $('.ui-drop', up).hidden = slot === 'handout' && all.length >= 3;
    const changed = () => { state.dirty = true; paint(slot); tell(); };
    up.querySelectorAll('[data-drop]').forEach(b => b.addEventListener('click', () => { all.splice(Number(b.dataset.drop), 1); changed(); }));
    up.querySelectorAll('[data-use]').forEach(b => b.addEventListener('click', () => { const x = old.find(o => o.id === b.dataset.use); if (slot === 'handout') all.push(x); else files[slot] = [x]; changed(); }));
  };
  function start(el, changed) {
    box = el; tell = changed;
    el.querySelectorAll('.lib-up').forEach(up => {
      const slot = up.dataset.slot, bar = $('.lib-progress', up), input = $('input', up), zone = $('.ui-drop', up); paint(slot);
      input.addEventListener('change', async () => {
        const file = input.files[0]; input.value = ''; if (!file) return;
        err(slot, ''); state.failed.delete(slot); if (slot === 'handout' && files.handout.length >= 3) return err(slot, '最多 3 份講義。');
        if (!sermon && !state.dayTouched) { const d = guessDay(file.name, type, today.slice(0, 4)); if (d) setDay(d); }
        state.dirty = true; busy(1); zone.hidden = true; bar.hidden = false; bar.innerHTML = ui.bar(`${file.name}（${size(file.size)}）`);
        const how = (done, tries) => ui.setBar(bar, done, tries ? `連線中斷，正在重試（${Math.floor(done * 100)}%）` : done < 1 ? '' : '正在存到 Drive…');
        try { const x = await send(slot, file, how, alive); if (slot === 'handout') files.handout.push(x); else files[slot] = [x]; }
        catch (e) { const m = FINAL.includes(e.code) ? e.message : `${e.message}再選擇同一個檔案，會由中斷的位置繼續。`; state.failed.set(slot, m); if (alive()) err(slot, m); }
        if (!alive()) return;
        bar.hidden = true; zone.hidden = false; busy(-1); paint(slot); if (document.activeElement === document.body) input.focus({ preventScroll: true });
      });
    });
    el.addEventListener('input', e => {
      state.dirty = true; if (e.target.id?.startsWith(`lib-${p}day`)) state.dayTouched = true;
      const f = e.target.closest('[data-f]'); if (f) $('.error', f).textContent = '';
      tell();
    });
  }
  const values = () => ({ day: byMonth(type) ? readMonth(p + 'day') : at('day').value, ...Object.fromEntries((sermon ? WORDS : ['label']).map(k => [k, at(k)?.value ?? ''])), files: Object.values(files).flat().map(x => x.id) });
  // → [[field, what to do, the same in a few words]]
  const missing = () => [sermon ? !at('title').value.trim() && ['title', '請填寫講題。', '未填講題'] : !files.pdf.length && ['pdf', '請選擇 PDF 檔案。', '未選檔案'], !values().day && ['day', ...byMonth(type) ? ['請選擇月份。', '未選月份'] : ['請選擇日期。', '未選日期']]].filter(Boolean);
  const used = () => item ? state.dirty : Object.values(files).some(x => x.length) || sermon && WORDS.some(k => k !== 'category' && at(k)?.value.trim());
  // The saved item, or null when the 週刊 already there is not to be replaced.
  async function save() {
    try { return (item ? await api('PATCH', 'item', { ...values(), id: item.id, version: item.version }) : await api('POST', 'item', { ...values(), type, key })).item; }
    catch (x) {
      if (x.code !== 'exists' || item) throw x;
      if (!await ui.ask({ title: `${issueName(x.item)}已有${ONE[type]}`, text: '要用新檔案更換嗎？舊檔會保留。', ok: '用新檔案更換', cancel: brief ? '不更換' : '取消' })) return null;
      return (await api('PATCH', 'item', { ...values(), id: x.item.id, version: x.item.version })).item;
    }
  }
  const refuse = x => { err(x.field || 'form', x.code === 'exists' ? `${issueName(x.item)}已有${ONE[type]}，請改日期或附加名稱。` : x.message); show(x.field || 'form'); };
  return { item, html, files, state, start, values, missing, used, save, err, show, refuse, setDay };
}
// Leaving with something not saved: ask, both inside the website and when closing the page.
function guard(el, dirty) {
  let off = false;
  const leave = e => {
    if (!el.isConnected) { removeEventListener('beforeunload', leave); removeEventListener('click', leave, true); return; }
    const a = e.type === 'click' && e.target.closest?.('a[href]');
    if (off || !dirty() || (e.type === 'click' && (!a || a.target === '_blank' || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey))) return;
    e.preventDefault(); if (!a) return;
    e.stopPropagation(); const to = a.getAttribute('href'); a.closest('dialog')?.close(); // the phone menu
    ui.ask({ title: '有未儲存的內容', text: '離開這一頁，未儲存的內容便會失去。', ok: '離開', cancel: '留在這裏' }).then(yes => { if (!yes) return; off = true; if (a.isConnected) a.click(); else location.assign(to); });
  };
  addEventListener('beforeunload', leave); addEventListener('click', leave, true);
}
const clear = f => f.querySelectorAll('.error').forEach(x => { x.textContent = ''; });
const headline = root => { const h = $('h2', root); h.tabIndex = -1; h.focus({ preventScroll: true }); };

function form(root, type, item) {
  const i = item || {}, one = part(type, item, S?.today || new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10)), back = url({ tab: type === 'sermon' ? '' : type, year: i.day?.slice(0, 4) });
  root.innerHTML = `${backLink(back, type)}<section class="panel"><h2 class="att-h2">${item ? `修改${ONE[type]}` : type === 'sermon' ? '新增講道' : '上載' + ONE[type]}</h2><form class="lib-form" novalidate>${one.html}
    <div class="att-actions lib-save"><button class="att-btn primary" type="submit">${item ? '儲存' : '發佈'}</button><a class="att-btn" href="${back}">取消</a>${item ? '<button type="button" class="att-btn sg-danger" id="lib-delete">刪除</button>' : ''}</div><p class="att-help">${item ? `上次修改：${esc(i.updated_by)}，${new Date(i.updated_at).toLocaleString('zh-HK', { timeZone: 'Asia/Hong_Kong', hour12: false, dateStyle: 'medium', timeStyle: 'short' })}` : '發佈後，會友即時可以看到。'}</p></form></section>`;
  const f = $('.lib-form', root), submit = $('[type=submit]', f); let saving = false;
  const button = () => { submit.disabled = saving || one.state.busy > 0; submit.textContent = one.state.busy ? '上載中，請稍候' : item ? '儲存' : '發佈'; };
  one.start(f, button); guard(f, () => one.state.dirty);
  f.addEventListener('submit', async e => {
    e.preventDefault(); if (saving || one.state.busy) return;
    clear(f); const miss = one.missing(); for (const m of miss) one.err(...m);
    if (miss.length) return one.show(miss[0][0]);
    saving = true; button();
    try {
      const r = await one.save(); saving = false; if (!r) return button();
      one.state.dirty = false; toast(item ? '已儲存' : `已發佈${type === 'sermon' ? `「${r.title}」` : ` ${issueName(r)}${ONE[type]}`}，會友現在可以看到。`, 'good'); go(url({ tab: type === 'sermon' ? '' : type, year: r.day.slice(0, 4) }));
    } catch (x) { saving = false; button(); one.refuse(x); }
  });
  $('#lib-delete')?.addEventListener('click', async e => {
    if (!await ui.ask({ title: `刪除${type === 'sermon' ? `「${i.title || dayText(i.day, true)}」` : issueName(i) + ONE[type]}？`, text: '會友將看不到，但可以在「已刪除」還原。', ok: '刪除' })) return;
    e.target.disabled = true;
    try { await api('DELETE', 'item', { id: i.id, version: i.version }); one.state.dirty = false; toast('已刪除，可在「已刪除」還原。', 'good'); go(back); } catch (x) { e.target.disabled = false; one.err('form', x.message); }
  });
  headline(root);
}

// ---- 一次過加入多項: 週刊, 講道, 月訊 and 奉獻明細表 on one page ----
// One press publishes every part with something in it. Each is saved by itself, so what is refused
// stays on the page and the rest is done.
const kinds = () => ['weekly', 'sermon', 'monthly', 'offering'].filter(t => S.can.types?.includes(t === 'offering' ? 'monthly' : t));
function together(root, tab) {
  const today = S.today, back = url({ tab: tab === 'sermon' ? '' : tab }), parts = kinds().map(type => ({ type, one: null, done: null })), of = t => parts.find(x => x.type === t);
  let saving = false, when = 'same', looked = '', turn = 0;
  root.innerHTML = `${backLink(back, tab)}<section class="panel"><h2 class="att-h2">一次過加入多項</h2><p class="att-help">選擇檔案、填寫講道，再按一次「發佈」。留空的部分不會加入。</p>${S.files_ready ? '' : `<p class="lib-warn">${ERR.drive_not_connected}</p>`}
    <form class="lib-all" novalidate>${parts.map(x => `<section class="lib-part" data-part="${x.type}" aria-labelledby="lib-${x.type}-h"><div class="lib-part-head"><h3 id="lib-${x.type}-h">${ONE[x.type]}</h3><span class="ui-tag"></span></div><div class="lib-part-in"></div></section>`).join('')}
    <div class="att-savebar lib-bar"><p><span role="status"></span><span class="error" role="alert"></span></p><div class="att-actions"><a class="att-btn" href="${back}">取消</a><button class="att-btn primary" type="submit"></button></div></div></form></section>`;
  const f = $('.lib-all', root), submit = $('[type=submit]', f), box = x => $(`[data-part=${x.type}]`, f), todo = () => parts.filter(x => !x.done && x.one.used());
  const set = (el, t) => { if (el.textContent !== t) el.textContent = t; }; // so that a screen reader hears it once
  const lack = x => x.one.state.busy ? '' : x.one.missing()[0]?.[2] || '';
  const named = x => { const d = x.one.values().day; return ONE[x.type] + (d ? ` ${byMonth(x.type) ? monthText(d) : dayText(d)}` : '') + (x.one.item ? '補充' : '') + (lack(x) && `（${lack(x)}）`); };
  function update() {
    dates();
    const busy = parts.some(x => x.one.state.busy), list = todo();
    for (const x of parts) { const t = $('.ui-tag', box(x)), on = list.includes(x), not = on && lack(x); set(t, x.done ? '已發佈' : x.one.state.busy ? '上載中' : on ? not || (x.one.item ? '會儲存' : '會發佈') : '未填寫'); t.classList.toggle('on', !!x.done || on && !not); t.classList.toggle('due', !!not); }
    submit.disabled = saving || busy; set(submit, busy ? '上載中，請稍候' : saving ? '正在發佈…' : list.length > 1 ? `發佈 ${list.length} 項` : '發佈');
    set($('.lib-bar [role=status]', f), list.length ? '會發佈：' + list.map(named).join('、') : ''); if (list.length) set($('.lib-bar .error', f), '');
  }
  function draw(x, item = null) {
    const el = document.createElement('div'); el.className = 'lib-form'; x.one = part(x.type, item, today, { p: x.type + '-', brief: true });
    el.innerHTML = (x.type === 'sermon' ? dayOf(item) : '') + x.one.html; $('.lib-part-in', box(x)).replaceChildren(el); x.one.start(el, update);
  }

  // The date of the 講道: usually that of the 週刊 beside it, or the Sunday before when its
  // recording is added now. A 講道 already there on that day can be completed instead.
  const week = () => { const w = of('weekly'); return w && (w.done?.day || w.one.values().day) || coming(today); };
  const choices = () => { const d = week(), before = addDays(d, -(dow(d) || 7)); return [['same', `${dateOnly(d)}\n${of('weekly') ? '與週刊同日' : '這個主日'}`, d], ['before', `${dateOnly(before)}\n上一個主日`, before], ['other', '其他日期']]; };
  const dayOf = item => item ? `<div class="lib-f lib-old-one"><p>正在補充 ${dayText(item.day, true)}的講道「${esc(item.title || item.category)}」。</p><button type="button" class="att-btn" id="lib-fresh">改為新增一篇</button><input type="hidden" id="lib-sermon-day" value="${item.day}"><p class="error" id="lib-sermon-day-e"></p></div>`
    : `<div class="lib-f lib-when" data-f="sermon-day"><b>日期</b>${ui.seg('講道日期', 'when', choices(), when)}<input type="date" id="lib-sermon-day" aria-label="講道日期" aria-describedby="lib-sermon-day-e" hidden><p class="error" id="lib-sermon-day-e"></p><div id="lib-found" role="status"></div></div>`;
  function dates() {
    const s = of('sermon'), seg = $('.lib-when .ui-seg', f); if (!seg) return;
    const list = choices(), n = list.findIndex(c => c[0] === when); seg.style.setProperty('--at', n);
    seg.querySelectorAll('button').forEach((b, k) => { set(b, list[k][1]); b.setAttribute('aria-pressed', k === n); });
    $('#lib-sermon-day').hidden = when !== 'other'; if (list[n][2]) s.one.setDay(list[n][2]);
    look(s.one.values().day);
  }
  async function look(d) {
    if (d === looked) return;
    looked = d; const now = ++turn, el = $('#lib-found'); el.innerHTML = ''; if (!d) return;
    let had; try { had = (await api('GET', 'list?type=sermon&q=' + d)).items.filter(i => i.day === d); } catch { return; }
    if (now !== turn || !el.isConnected) return;
    el.innerHTML = had.map(i => `<p><span>${dateOnly(d)}已有講道「${esc(i.title || i.category)}」${i.youtube || i.link || audioOf(i) ? '' : '，未有錄音'}。</span><button type="button" class="att-btn" data-old="${i.id}">補充這一篇</button></p>`).join('');
    el.querySelectorAll('[data-old]').forEach(b => b.addEventListener('click', () => swap(had.find(i => i.id === Number(b.dataset.old)))));
  }
  async function swap(item) {
    const s = of('sermon');
    if ((s.one.used() || s.one.state.busy) && !await ui.ask({ title: item ? '改為補充這一篇？' : '改為新增一篇？', text: '剛才在「講道」填寫的內容會失去。', ok: '繼續' })) return;
    looked = ''; draw(s, item); update(); $(item ? '#lib-sermon-title' : '.lib-when [aria-pressed=true]', f).focus();
  }
  f.addEventListener('click', e => {
    const b = e.target.closest('[data-when],#lib-fresh'); if (!b) return;
    if (b.id) return swap(null);
    when = b.dataset.when; update(); if (when === 'other') $('#lib-sermon-day').focus();
  });

  // Enter in a field must not publish the whole page.
  f.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input:not([type=file])')) e.preventDefault(); });

  const place = i => url({ tab: i.type === 'sermon' ? '' : i.type, year: i.day.slice(0, 4), day: i.type === 'sermon' ? i.day : '' });
  const said = i => i.type === 'sermon' ? `講道「${i.title || i.category}」` : issueName(i) + ONE[i.type];
  f.addEventListener('submit', async e => {
    e.preventDefault(); if (saving || parts.some(x => x.one.state.busy)) return;
    clear(f); const list = todo(), say = t => set($('.lib-bar .error', f), t);
    if (!list.length) return say('未有可發佈的項目。請選擇檔案，或填寫講題。');
    const miss = list.flatMap(x => x.one.missing().map(m => [x, ...m])); for (const [x, ...m] of miss) x.one.err(...m);
    if (miss.length) return miss[0][0].one.show(miss[0][1]);
    const failed = parts.filter(x => !x.done && x.one.state.failed.size), s = of('sermon'), talk = list.includes(s) && s.one.values();
    if (failed.length && !await ui.ask({ title: `${failed.map(x => ONE[x.type]).join('、')}有檔案未能上載`, text: '那個檔案不會加入。要先發佈其他內容嗎？', ok: '先發佈其他內容' })) {
      for (const x of failed) for (const [slot, m] of x.one.state.failed) x.one.err(slot, m);
      return failed[0].one.show([...failed[0].one.state.failed.keys()][0]);
    }
    if (talk && talk.day > today && (s.one.files.audio.length || talk.youtube.trim()) && !await ui.ask({ title: `${dateOnly(talk.day)}還未到`, text: '已有錄音的講道，日期通常是過去的主日。日期正確嗎？', ok: '日期正確', cancel: '更改日期' })) return $('.lib-when [aria-pressed=true]', f)?.focus();
    saving = f.inert = true; update();
    let first = null; const wrong = (x, go) => { first ||= [x, go]; };
    for (const x of list) {
      try {
        const r = await x.one.save();
        if (!r) { x.one.err('form', `沒有更換。這一期已有${ONE[x.type]}；如要另加附件，請用「上載${ONE[x.type]}」。`); wrong(x, () => x.one.show('form')); continue; }
        x.done = r; $('.lib-part-in', box(x)).innerHTML = ui.message({ title: `已${x.one.item ? '更新' : '發佈'}${said(r)}`, actions: [{ label: '查看', href: place(r) }] });
      } catch (z) { wrong(x, () => x.one.refuse(z)); x.one.err(z.field || 'form', z.message); if (['login', 'offline', 'forbidden', 'drive_not_connected'].includes(z.code)) break; }
    }
    saving = f.inert = false; if (!f.isConnected) return;
    if (first) { update(); const n = list.filter(x => x.done).length; say(`${n ? `已發佈 ${n} 項。` : ''}${todo().map(x => ONE[x.type]).join('、')}未能發佈，請看該部分的說明。`); return first[1](); }
    const made = parts.filter(x => x.done).map(x => x.done);
    root.innerHTML = `${backLink(back, tab)}<section class="panel"><h2 class="att-h2">已發佈 ${made.length} 項</h2><p class="att-help">會友現在可以看到。</p><ul class="lib-list">${made.map(i => `<li class="lib-issue"><span class="lib-main"><b>${i.type === 'sermon' ? esc(said(i)) : ONE[i.type]}</b><small>${[byMonth(i.type) ? monthText(i.day) : dayText(i.day, true), i.speaker, i.passage].filter(Boolean).map(esc).join('・')}</small></span><div class="att-actions"><a class="att-btn" href="${place(i)}" aria-label="查看${esc(said(i))}">查看</a></div></li>`).join('')}</ul><div class="att-actions lib-after"><a class="att-btn primary" href="${back}">返回${NAMES[tab]}</a><a class="att-btn" href="${url({ tab: tab === 'sermon' ? '' : tab, new: 'all' })}">再加入</a></div></section>`;
    headline(root); scrollTo(0, 0);
  });
  parts.forEach(x => draw(x)); update(); guard(f, () => parts.some(x => !x.done && (x.one.used() || x.one.state.busy))); headline(root);
}

// ---- 已刪除 ----
function deleted(root, tab) {
  root.innerHTML = `${backLink(url({ tab: tab === 'sermon' ? '' : tab }), tab)}<section class="panel"><h2 class="att-h2">已刪除的${ONE[tab]}</h2><p class="att-help">檔案仍在教會 Google Drive 的「已刪除」資料夾。</p>${S.items.length ? `<ul class="lib-list">${S.items.map(i => `<li class="lib-issue"><span class="lib-main"><b>${i.type === 'sermon' ? esc(i.title) : issueName(i)}</b><small>${i.type === 'sermon' ? dayText(i.day, true) + '・' : ''}${esc(i.updated_by)}刪除</small></span><button type="button" class="att-btn" data-back="${i.id}">還原</button></li>`).join('')}</ul>` : '<p class="att-empty">沒有已刪除的項目。</p>'}</section>`;
  root.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', async () => {
    const i = S.items.find(x => x.id === Number(b.dataset.back)); b.disabled = true;
    try { await api('POST', 'restore', { id: i.id, version: i.version }); toast('已還原', 'good'); go(url({ tab: tab === 'sermon' ? '' : tab, year: i.day.slice(0, 4) })); }
    catch (e) { b.disabled = false; toast(e.code === 'exists' ? '這一期已有另一份檔案，未能還原。' : e.message, 'bad'); }
  }));
}

// ---- 加入舊週刊／月訊 (Google Picker) ----
function importer(root, tab) {
  const today = S.today, thisYear = Number(today.slice(0, 4));
  root.innerHTML = `${backLink(url({ tab }), tab)}<section class="panel"><h2 class="att-h2">加入舊${ONE[tab]}</h2><ol class="lib-steps"><li>選擇這批檔案的年份。檔名沒有寫年份時，會用這一年。</li><li>在 Google 視窗開啟原有資料夾，選取 PDF，每次最多 50 份。</li><li>核對${tab === 'monthly' ? '月份' : '日期'}，再按「加入」。原有檔案不會移動或更改，網站會另存一份。</li></ol>
    <div class="lib-pick"><label class="att-pick">這批檔案的年份<select id="lib-iy">${Array.from({ length: thisYear - 1999 }, (_, n) => `<option>${thisYear - n}</option>`).join('')}</select></label><button type="button" class="att-btn primary" id="lib-pick">從 Google Drive 選取</button></div><p class="att-help" id="lib-pick-note" role="status">${matchMedia('(max-width: 700px)').matches ? '建議用電腦做這一步。' : ''}</p><div id="lib-batch"></div></section>`;
  const say = t => { $('#lib-pick-note').textContent = t; };
  $('#lib-pick').addEventListener('click', async e => {
    const b = e.currentTarget; b.disabled = true; say('正在開啟 Google 視窗…');
    try { const files = await pick(tab); say(files === null ? '沒有選取檔案。' : ''); if (files?.length) batch(files); } catch (x) { say(x.message); }
    b.disabled = false;
  });
  function batch(files) {
    // said: the last answer for this file. end: nothing more to do for it (added now, or added before).
    const rows = files.map(f => { const pdf = f.mimeType === 'application/pdf'; return { ...f, pdf, on: pdf, day: guessDay(f.name, tab, $('#lib-iy').value), key: crypto.randomUUID(), said: '', end: '' }; }).sort((a, b) => (a.day || '9').localeCompare(b.day || '9'));
    const box = $('#lib-batch'), ready = () => rows.filter(r => r.on && r.day && !r.end), line = r => $(`[data-n="${rows.indexOf(r)}"]`, box);
    const note = r => r.said || (!r.pdf ? '不是 PDF，不能加入。Word 檔請先另存為 PDF。' : !r.day ? `檔名沒有${tab === 'monthly' ? '月份' : '日期'}，請填寫。` : r.on && rows.some(x => x !== r && x.on && x.day === r.day) ? '日期與另一份重複。' : tab === 'weekly' && new Date(r.day + 'T00:00:00Z').getUTCDay() ? `這天是星期${weekday(r.day)}，不是主日。` : '');
    const paint = busy => {
      for (const r of rows) {
        const li = line(r); li.classList.toggle('ok', r.end === 'added'); $('.lib-note', li).textContent = note(r); $('[type=checkbox]', li).checked = r.on;
        li.querySelectorAll('input, select').forEach(e => { e.disabled = !r.pdf || !!r.end || !!busy; });
      }
      const b = $('#lib-add'), n = ready().length; b.textContent = busy || (n ? `加入 ${n} 份` : '沒有可加入的檔案'); b.disabled = !!busy || !n;
    };
    box.innerHTML = `<ul class="lib-batch">${rows.map((r, n) => `<li data-n="${n}"><label class="lib-on"><input type="checkbox"><span>${esc(r.name)}</span></label>${tab === 'monthly' ? monthPick('b' + n, r.day || $('#lib-iy').value + '-01-01', today, !r.day) : `<input type="date" aria-label="${esc(r.name)}的日期" value="${r.day}">`}<p class="lib-note"></p></li>`).join('')}</ul><div class="att-actions"><button type="button" class="att-btn primary" id="lib-add"></button></div>`;
    rows.forEach((r, n) => line(r).addEventListener('input', () => { r.on = $('[type=checkbox]', line(r)).checked; r.day = tab === 'monthly' ? readMonth('b' + n) : $('[type=date]', line(r)).value; r.said = ''; paint(); }));
    $('#lib-add').addEventListener('click', async () => {
      const todo = ready(); let added = 0;
      for (const [n, r] of todo.entries()) {
        paint(`正在加入 ${n + 1}／${todo.length}…`);
        try { await api('POST', 'import', { type: tab, drive_id: r.id, day: r.day, key: r.key }); r.end = 'added'; r.said = '已加入'; added++; }
        catch (e) {
          if (e.code === 'already_added') r.end = 'before'; else if (e.code === 'exists') r.on = false; // another date may be chosen
          r.said = e.code === 'already_added' ? '這個檔案之前已加入。' : e.code === 'exists' ? '這一期已在網站，沒有再加入。如日期有誤，請更改後再選。' : e.message;
          if (['login', 'offline', 'forbidden', 'drive_not_connected'].includes(e.code)) break;
        }
        if (!box.isConnected) return;
      }
      paint(); say(`已加入 ${added} 份。${added < todo.length ? '其餘請看各行的說明。' : '可以再選另一批。'}`);
    });
    paint();
  }
}
// → [{id, name, mimeType}], or null when nothing was chosen.
async function pick(tab) {
  const demo = await api('GET', 'picker'); if (demo.mode === 'fake') return demo.files.length ? demo.files : null;
  const r = await fetch('/api/songs/picker', { cache: 'no-store' }), g = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(g.error === 'picker_not_configured' ? '未設定 Google 選取視窗，請通知網站管理員。' : ERR.drive_not_connected);
  try { await sgLoadPicker(); } catch { throw new Error('未能載入 Google 視窗。請檢查網絡，或稍後再試。'); }
  const P = google.picker, folder = /\/folders?\/(?:d\/)?([\w-]+)/.exec((await getSources().catch(() => null))?.[tab]?.url || '')?.[1];
  const view = () => new P.DocsView(P.ViewId.DOCS).setIncludeFolders(true).setSelectFolderEnabled(false).setMode(P.DocsViewMode.LIST);
  const builder = new P.PickerBuilder(); if (folder) builder.addView(view().setParent(folder));
  return new Promise((ok, no) => builder.addView(view()).enableFeature(P.Feature.MULTISELECT_ENABLED).setMaxItems(50).setOAuthToken(g.token).setDeveloperKey(g.apiKey).setAppId(g.appId).setOrigin(location.origin).setLocale('zh-HK').setTitle(`選取舊${ONE[tab]}（最多 50 份）`)
    .setCallback(x => { const a = x[P.Response.ACTION]; if (a === P.Action.PICKED) ok((x[P.Response.DOCUMENTS] || []).map(d => ({ id: d[P.Document.ID], name: d[P.Document.NAME], mimeType: d[P.Document.MIME_TYPE] }))); else if (a === P.Action.CANCEL) ok(null); else if (a === 'error') no(new Error('Google 視窗出錯，請再試一次。')); }).build().setVisible(true));
}
return { screen, load, guessDay, send };
})();
