// Interface parts shared by 內容管理 and the other 肢體專區 tools. Adapted from Uiverse Galaxy
// (MIT, see /credits/ and UIVERSE-LICENSE.txt); the looks are in ui.css:
//   message — kennyotsu/short-ape-5 (done), wise-rattlesnake-92 (what to correct), fast-emu-70 (reminder)
//   question before something happens — Yaya12085/grumpy-fox-39
//   work list — zanina-yassine/serious-lizard-22; upload bar — dylanharriscameron/ancient-falcon-18
//   search — satyamchaudharydev/slippery-parrot-22; sliding block — Pradeepsaranbishnoi/heavy-dragonfly-92
//   ticked tiles — Yaya12085/silent-liger-85; switch — Galahhad/modern-quail-75; file drop — escannord/good-insect-28
//   waiting — AqFox/silent-quail-21, arshshaikh06/purple-sheep-4 (grey lines)
// Nothing here knows about church data.
window.ui = (() => {
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PATHS = {
  notice: 'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7 9h7M7 13h7', event: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5', spare: 'M4 5h16v6H4zM4 15h10M4 19h7',
  outside: 'M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', resource: 'M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  meeting: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', staff: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0', weather: 'M7 15a4 4 0 0 1-.6-8A6 6 0 0 1 18 6.5 4.3 4.3 0 0 1 17 15zM8 18l-1 3M12.5 18l-1 3M17 18l-1 3',
  letters: 'M3 5.5h18v13H3zM3.5 6l8.5 7 8.5-7',
  library: 'M7 18a4 4 0 0 1-.6-8A6 6 0 0 1 18 9.5a4.3 4.3 0 0 1-1 8.5M12 20v-8m-3 3 3-3 3 3', people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M18 8v6M15 11h6',
  home: 'm3 11 9-7 9 7v9H3zM9.5 20v-6h5v6', history: 'M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4v4.5h4.5M12 8v4.5l3 1.5', guide: 'M4 5a3 3 0 0 1 3-1h5v16H7a3 3 0 0 0-3 1zM20 5a3 3 0 0 0-3-1h-5v16h5a3 3 0 0 1 3 1z',
  plus: 'M12 5v14M5 12h14', tick: 'm5 12.5 4.5 4.5L19 7.5', bang: 'M12 6v7M12 17.5v.1', alert: 'M12 9v4M12 16.5v.1M10.3 4 2.7 17.5a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0z',
  find: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM16 16l5 5', pen: 'm4 20 1-4L16 5l3 3L8 19zM14 7l3 3', more: 'M5 12h.1M12 12h.1M19 12h.1', back: 'm15 5-7 7 7 7', x: 'm6 6 12 12M18 6 6 18',
  menu: 'M4 7h16M4 12h16M4 17h16', exit: 'M10 4H4v16h6M9 12h11M16 8l4 4-4 4',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', bin: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5', undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  up: 'm6 14 6-6 6 6', down: 'm6 10 6 6 6-6', grip: 'M9 6h.1M15 6h.1M9 12h.1M15 12h.1M9 18h.1M15 18h.1', image: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4L15 13l5 4.5M15.5 9.5h.1', file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', stop: 'M5 5h14v14H5z',
};
const icon = name => `<svg class="ui-ic${['more', 'grip'].includes(name) ? ' dots' : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${PATHS[name] || PATHS.tick}"/></svg>`;

// An action is { label, href, newTab } or { label, data } (data: the attribute a listener looks for).
const action = (a, cls = 'ui-act') => a.href ? `<a class="${cls}" href="${esc(a.href)}"${a.newTab ? ' target="_blank" rel="noopener"' : ''}>${esc(a.label)}${a.newTab ? '<span class="vh">（在新分頁開啟）</span>' : ''}</a>` : `<button type="button" class="${cls}" ${a.data}>${esc(a.label)}</button>`;
// tone: good | bad | warn. `lines` are lists of [text, action…].
const message = ({ tone = 'good', title, text = '', lines = [], actions = [], sign }) => `<div class="ui-msg ${tone}"><span class="ui-dot">${icon(sign || { good: 'tick', bad: 'bang', warn: 'pen' }[tone])}</span><div><b>${esc(title)}</b>${text ? `<p>${esc(text)}</p>` : ''}${lines.length ? `<ul>${lines.map(([t, ...acts]) => `<li>${t ? `<span>${esc(t)}</span>` : ''}${acts.map(a => action(a)).join('')}</li>`).join('')}</ul>` : ''}${actions.length ? `<p class="ui-acts">${actions.map(a => action(a)).join('')}</p>` : ''}</div></div>`;

// After a tap the dialog itself takes the focus, so nothing in it looks chosen already; from the keyboard its first control does.
let keys = false; addEventListener('keydown', () => { keys = true; }, true); addEventListener('pointerdown', () => { keys = false; }, true);
const open = d => { d.tabIndex = -1; document.body.append(d); d.showModal(); if (!keys) d.focus({ preventScroll: true }); };

// Resolves true only when the main button is pressed; Esc, 取消 and a tap outside are false.
function ask({ title, text = '', ok, cancel = '取消' }) {
  if (!window.HTMLDialogElement) return Promise.resolve(window.confirm([title, text].filter(Boolean).join('\n')));
  return new Promise(done => {
    const d = document.createElement('dialog'); d.className = 'ui-ask'; d.setAttribute('aria-labelledby', 'ui-ask-t'); if (text) d.setAttribute('aria-describedby', 'ui-ask-p');
    d.innerHTML = `<form method="dialog"><span class="ui-ask-sign">${icon('alert')}</span><h2 id="ui-ask-t">${esc(title)}</h2>${text ? `<p id="ui-ask-p">${esc(text)}</p>` : ''}<button class="ui-b primary" value="ok">${esc(ok)}</button><button class="ui-b" value="" autofocus>${esc(cancel)}</button></form>`;
    d.addEventListener('close', () => { d.remove(); done(d.returnValue === 'ok'); });
    d.addEventListener('click', e => { if (e.target === d) d.close(''); });
    open(d);
  });
}
// 「⋯」 of one row: from the bottom of a phone, beside the button on a computer.
// list: [{ icon (or svg), label, note, href, newTab, current } or { icon, label, run, danger }]
function menu(button, title, list) {
  const d = document.createElement('dialog'), inside = x => `${x.svg || icon(x.icon)}<span>${esc(x.label)}${x.note ? `<small>${esc(x.note)}</small>` : ''}</span>`; d.className = list.length > 8 ? 'ui-menu two' : 'ui-menu'; d.setAttribute('aria-label', title);
  d.innerHTML = `<p>${esc(title)}</p><ul>${list.map((x, i) => `<li>${x.href ? `<a href="${esc(x.href)}"${x.newTab ? ' target="_blank" rel="noopener"' : ''}${x.current ? ' aria-current="page"' : ''}>${inside(x)}</a>` : `<button type="button" data-i="${i}"${x.danger ? ' class="danger"' : ''}>${inside(x)}</button>`}</li>`).join('')}</ul><button type="button" class="ui-b" data-close>關閉</button>`;
  d.addEventListener('close', () => { d.remove(); button.setAttribute('aria-expanded', 'false'); });
  d.addEventListener('click', e => { const hit = e.target.closest('a,button'); if (e.target !== d && !hit) return; d.close(); if (hit?.dataset.i) list[hit.dataset.i].run(); });
  button.setAttribute('aria-expanded', 'true'); open(d);
  if (matchMedia('(min-width:700px)').matches) {
    d.classList.add('near'); const r = button.getBoundingClientRect(), w = d.offsetWidth, h = d.offsetHeight, below = r.bottom + 6 + h < innerHeight - 8;
    d.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px'; d.style.top = Math.max(8, below ? r.bottom + 6 : r.top - 6 - h) + 'px';
  }
}

// ---- parts of a form or list ----
const bar = (name, part = 0) => { const n = Math.round(part * 100); return `<div class="ui-up"><p><span>${esc(name)}</span><b>${n}%</b></p><div class="ui-bar" role="progressbar" aria-label="上載 ${esc(name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${n}"><i style="width:${n}%"></i></div></div>`; };
function setBar(box, part, text) {
  const n = Math.round(part * 100), track = box?.querySelector('.ui-bar'); if (!track) return;
  track.setAttribute('aria-valuenow', n); track.firstElementChild.style.width = n + '%'; box.querySelector('b').textContent = text || n + '%';
}
// The input covers the whole box, so choosing and dropping both reach it as an ordinary change.
const drop = ({ attrs = '', title, hint = '按這裏選擇檔案', far = '，或把檔案拖到這裏', sign = 'library' }) => `<label class="ui-drop"><input type="file" ${attrs}>${icon(sign)}<span><b>${esc(title)}</b><small>${esc(hint)}<span class="ui-far">${esc(far)}</span></small></span></label>`;
// Without `label` the page has its own label for the field.
const find = ({ id, label, placeholder, value = '', max = 80 }) => `<div class="ui-find">${label ? `<label class="vh" for="${id}">${esc(label)}</label>` : ''}<input type="search" id="${id}" placeholder="${esc(placeholder)}" value="${esc(value)}" maxlength="${max}" autocomplete="off" enterkeyhint="search">${icon('find')}<button type="button" aria-label="清除搜尋"${value ? '' : ' hidden'}>${icon('x')}</button></div>`;
function bindFind(id, update) {
  const input = document.getElementById(id), clear = input.parentElement.querySelector('button'), sync = () => { clear.hidden = !input.value; update(input.value.trim()); };
  input.addEventListener('input', sync); clear.addEventListener('click', () => { input.value = ''; sync(); input.focus(); });
}
// options: [value, text]; buttons with data-<attr>="value".
const seg = (label, attr, options, value) => `<div class="ui-seg" role="group" aria-label="${esc(label)}" style="--n:${options.length};--at:${Math.max(0, options.findIndex(o => o[0] === value))}">${options.map(([v, t]) => `<button type="button" data-${attr}="${esc(v)}" aria-pressed="${v === value}">${esc(t)}</button>`).join('')}</div>`;
const toggle = ({ attrs = '', label, note = '', on = false, off = false }) => `<label class="ui-switch"><span>${esc(label)}${note ? `<small>${esc(note)}</small>` : ''}</span><input type="checkbox" role="switch" ${attrs}${on ? ' checked' : ''}${off ? ' disabled' : ''}><i aria-hidden="true"></i></label>`;
const tile = ({ attrs = '', label, note = '', on = false }) => `<label class="ui-tile"><input type="checkbox" ${attrs}${on ? ' checked' : ''}><span><b>${esc(label)}</b><small>${esc(note)}</small></span></label>`;

// The open part of a row of tabs that is wider than the screen.
const seeTab = nav => { const on = nav?.querySelector('[aria-current]'); if (on) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2; };
// Grey lines where a list is about to appear.
const skeleton = (rows = 4) => `<div class="ui-skel" role="status"><span class="vh">正在讀取…</span>${'<i></i>'.repeat(rows)}</div>`;
const wait = (text = '正在讀取…') => `<p class="ui-wait" role="status"><span class="ui-spin" aria-hidden="true"></span>${esc(text)}</p>`;

// A short message at the bottom of the screen (box: a .ui-toasts, made here when there is none).
// tone: good | bad | '' (no sign). A failure stays until it is closed.
let timer;
function toast(box, text, tone = 'good') {
  if (!box) { box = document.createElement('div'); box.className = 'ui-toasts'; box.setAttribute('role', 'alert'); document.body.append(box); }
  clearTimeout(timer); box.innerHTML = text ? `<div class="ui-toast ${tone}">${tone ? icon(tone === 'bad' ? 'bang' : 'tick') : ''}<span>${esc(text)}</span><button type="button" aria-label="關閉訊息">${icon('x')}</button></div>` : '';
  box.querySelector('button')?.addEventListener('click', () => { box.innerHTML = ''; });
  if (text && tone !== 'bad') timer = setTimeout(() => { box.innerHTML = ''; }, Math.max(4000, text.length * 220));
}

// fetch cannot tell how much of a file has been sent.
const send = (url, headers, body, progress, method = 'POST') => new Promise((done, failed) => {
  const x = new XMLHttpRequest(); x.open(method, url); for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
  x.upload.onprogress = e => { if (e.lengthComputable) progress(e.loaded / e.total); };
  x.onload = () => { let json = {}; try { json = JSON.parse(x.responseText); } catch {} done({ status: x.status, json }); };
  x.onerror = x.ontimeout = () => failed(new Error('offline')); x.send(body);
});

// A file dropped beside the box would otherwise open in this tab and take the form away.
const holdsFiles = e => e.dataTransfer?.types?.includes('Files');
for (const [type, over] of [['dragenter', true], ['dragover', true], ['dragleave', false], ['drop', false]]) document.addEventListener(type, e => {
  const box = e.target.closest?.('.ui-drop'); box?.classList.toggle('over', over);
  if (!box && holdsFiles(e) && !e.defaultPrevented && !e.target.closest?.('input[type=file]') && (type === 'dragover' || type === 'drop')) { e.preventDefault(); if (type === 'dragover') e.dataTransfer.dropEffect = 'none'; }
});
return { esc, icon, action, message, ask, menu, bar, setBar, drop, find, bindFind, seg, toggle, tile, wait, skeleton, seeTab, toast, send };
})();
