// Public site behaviour. Pages work without this script; it adds reveal motion, the meetings
// filter, copy buttons, the member login, and sends 寫信給我們 (which shows other ways without it).
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  document.documentElement.classList.add('js');

  // Reveal on scroll. Elements already on screen are shown at once so nothing flickers.
  const els = $$('.reveal,.week,.stops');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still || !('IntersectionObserver' in window)) els.forEach(e => e.classList.add('in'));
  else {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0 });
    els.forEach(e => { const r = e.getBoundingClientRect(); if (r.top < innerHeight) e.classList.add('in'); else io.observe(e); });
  }

  // Editors (browsers that have opened 內容管理) see 「編輯」 links beside what they can change.
  // The links hold no data; 內容管理 itself checks the login.
  let may = []; try { may = (localStorage.getItem('fhcem-editor') || '').split(','); } catch {}
  $$('.edit-link').forEach(e => { const type = $('a', e).hash.split('/')[1]; e.hidden = !(may[0] === '1' || may.includes(type) || (type === 'home' && (may.includes('notice') || may.includes('event')))); });

  // Mobile menu: close with Escape or when tapping elsewhere.
  const menu = $('.menu');
  if (menu) {
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.open) { menu.open = false; $('summary', menu).focus(); } });
    document.addEventListener('click', e => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
  }


  // 今日 in the week and on the service times (Hong Kong time).
  const today = new Date(Date.now() + 8 * 3600e3).getUTCDay();
  $$('[data-day]').forEach(e => { const n = (Number(e.dataset.day) - today + 7) % 7, card = e.matches('.wcard'); if (n === 0 || (card && n === 1)) $(card ? '.d' : 'h3', e).dataset.when = n ? '明日' : '今日'; });

  // Meetings: filter the week grid by category; /meetings/?cat=團契 preselects a category.
  const filter = $('.filter');
  if (filter) {
    const items = $$('#week-grid li[data-cat], #week-grid-extra li[data-cat]'), days = $$('#week-grid .day'), status = $('.filter-status');
    const apply = cat => {
      let n = 0;
      items.forEach(li => { const show = !cat || li.dataset.cat === cat; li.hidden = !show; if (show && !('also' in li.dataset)) n++; });
      days.forEach(d => d.classList.toggle('dim', !!cat && !d.querySelector('li[data-cat]:not([hidden])')));
      status.textContent = `顯示 ${n} 項${cat || ''}聚會`;
    };
    filter.addEventListener('change', e => apply(e.target.value));
    const want = new URLSearchParams(location.search).get('cat');
    const radio = want && $$('input[name="cat"]', filter).find(r => r.value === want);
    if (radio) { radio.checked = true; apply(want); }
  }

  // 怎樣來: tap a stop name (in the list or on the map) to draw its walking route to the church.
  // Tapping the same stop again hides it. Without this script the names stay plain text.
  const map = $('.mapwrap svg'), note = $('#walk-note');
  if (map && note) {
    const wrap = map.parentElement;
    const lines = Object.fromEntries($$('.walk', map).map(g => [g.dataset.walk, g]));
    const buttons = $$('.ways b[data-walk]').filter(b => lines[b.dataset.walk]).map(b => {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'walk-btn'; btn.textContent = b.textContent;
      btn.dataset.walk = b.dataset.walk; btn.dataset.note = b.dataset.note;
      btn.setAttribute('aria-pressed', 'false'); btn.setAttribute('aria-controls', 'walk-note');
      b.replaceWith(btn); return btn;
    });
    let shown = null;
    const show = (id, fromList) => {
      shown = shown === id ? null : id;
      for (const [k, g] of Object.entries(lines)) g.classList.toggle('on', k === shown);
      $$('.hit', map).forEach(m => m.classList.toggle('sel', m.dataset.walk === shown));
      buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.walk === shown)));
      note.textContent = shown ? buttons.find(b => b.dataset.walk === shown).dataset.note : '';
      if (!shown) return;
      // Bring the route into view: scroll the narrow map sideways, and the page up to the map if needed.
      const box = lines[shown].getBBox(), scale = map.clientWidth / map.viewBox.baseVal.width;
      wrap.scrollLeft = (box.x + box.width / 2) * scale - wrap.clientWidth / 2;
      const r = wrap.getBoundingClientRect();
      if (fromList && (r.top < 0 || r.bottom > innerHeight)) wrap.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
    };
    buttons.forEach(b => b.addEventListener('click', () => show(b.dataset.walk, true)));
    $$('.hit', map).forEach(m => { if (lines[m.dataset.walk]) m.addEventListener('click', () => show(m.dataset.walk, false)); });
  }

  // Copy buttons and 回到頁頂.
  if (navigator.clipboard) $$('.copy').forEach(b => {
    const tip = $('i', b), words = $('.vh', b), was = [tip.textContent, words.textContent]; let timer; b.hidden = false;
    words.setAttribute('role', 'status');
    b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(b.dataset.copy); } catch { return; }
      clearTimeout(timer); b.classList.add('done'); tip.textContent = '已複製'; words.textContent = '已' + was[1];
      timer = setTimeout(() => { b.classList.remove('done'); tip.textContent = was[0]; words.textContent = was[1]; }, 2200);
    });
  });
  const up = $('.to-top');
  if (up) {
    const show = () => { up.hidden = scrollY < innerHeight * 1.5; };
    addEventListener('scroll', show, { passive: true }); show();
    up.addEventListener('click', e => { e.preventDefault(); scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' }); $('.brand').focus({ preventScroll: true }); });
  }

  // 寫信給我們. The server checks everything again (src/letters.js) and names the boxes to correct.
  const form = $('#contact-form');
  if (form) {
    const status = $('#form-status'), go = $('.send', form), EMPTY = { name: '請填寫稱呼。', contact: '請填寫電郵或電話，方便回覆。', body: '請填寫內容。' }, box = name => form.elements[name];
    const uuid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
    const mark = (name, text) => { box(name).setAttribute('aria-invalid', String(!!text)); $('#e-' + name).textContent = text; };
    const wrong = list => { list.forEach(x => mark(x.field, x.message)); status.textContent = '請改正以上的欄位。'; box(list[0].field).focus(); };
    let sent = '', key = '', busy = false;
    form.addEventListener('input', e => { if (e.target.getAttribute('aria-invalid') === 'true') { mark(e.target.name, ''); status.textContent = ''; } });
    form.addEventListener('submit', async e => {
      e.preventDefault(); if (busy) return;
      const letter = Object.fromEntries(new FormData(form)), empty = Object.keys(EMPTY).filter(k => !letter[k].trim());
      ['name', 'contact', 'subject', 'body'].forEach(k => mark(k, ''));
      if (empty.length) return wrong(empty.map(field => ({ field, message: EMPTY[field] })));
      // The same letter sent again after a broken connection keeps its key, so the church gets it once.
      if (JSON.stringify(letter) !== sent) { sent = JSON.stringify(letter); key = uuid(); }
      busy = true; go.setAttribute('aria-disabled', 'true'); status.textContent = '正在送出…';
      let r = null, answer = {};
      try { r = await fetch('/api/letters', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...letter, key }) }); answer = await r.json(); } catch {}
      busy = false; go.removeAttribute('aria-disabled'); status.textContent = '';
      if (answer.sent) {
        $('#letter-contact').textContent = letter.contact.trim(); $('#postmark-day').textContent = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10).replaceAll('-', '.');
        form.reset(); sent = ''; $('#letter-write').hidden = true; $('#letter-done').hidden = false; form.classList.add('sent'); $('#letter-done h3').focus({ preventScroll: true });
        const top = form.getBoundingClientRect().top; if (top < 0) form.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
        return;
      }
      if (answer.all?.length) return wrong(answer.all);
      // What was written stays in the form. A short letter also goes along into the visitor's own mail program.
      const mail = '&body=' + encodeURIComponent(`${letter.body.trim()}\n\n${letter.name.trim()}\n${letter.contact.trim()}`), a = document.createElement('a');
      a.className = 'link'; a.textContent = '改用電郵寄出'; a.href = `mailto:fhcem@yahoo.com.hk?subject=${encodeURIComponent(letter.subject.trim() || '來信')}${mail.length < 1800 ? mail : ''}`;
      status.append(r?.status === 429 ? '剛才送出太多次，請一分鐘後再試。' : `未能送出，${r ? '請稍後再試' : '請檢查網絡後再試'}。你寫的內容仍在這裏。`, a);
      go.focus();
    });
    $('#letter-again').addEventListener('click', () => { form.classList.remove('sent'); $('#letter-done').hidden = true; $('#letter-write').hidden = false; box('name').focus(); });
  }

  // Member login. Only same-site member paths are accepted as the return address.
  const login = $('#login-form');
  if (login) {
    // The whole address: also the song or tab in ?…, and the screen of 內容管理 in #…, which the browser
    // carries over from the page that sent it here. The same rule is in src/google-login.js.
    let next = new URLSearchParams(location.search).get('next') || '';
    if (!next.includes('#')) next += location.hash;
    if (!/^\/members\/(?:[a-z-]+\/)*(?:\?[\w.~%&=+-]*)?(?:#[\w.~%&=+/-]*)?$/.test(next) || next.length > 500) next = '/members/';
    const google = $('.login-alt a');
    if (google && next !== '/members/') google.href += '?next=' + encodeURIComponent(next);
    fetch('/api/session', { cache: 'no-store' }).then(r => r.ok && r.json()).then(s => { if (s && s.authenticated) location.replace(next); }).catch(() => {});
    const input = $('#password'), error = $('#login-error'), button = $('#login-submit'), peek = $('.peek'), look = on => { input.type = on ? 'text' : 'password'; peek.setAttribute('aria-pressed', String(on)); };
    peek.hidden = false; peek.addEventListener('click', () => { look(input.type === 'password'); input.focus(); });
    login.addEventListener('submit', async e => {
      e.preventDefault();
      if (!input.value) { error.textContent = '請輸入密碼。'; input.focus(); return; }
      button.disabled = true; error.textContent = ''; look(false);
      try {
        const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: input.value }) });
        input.value = '';
        if (r.ok) { location.assign(next); return; }
        error.textContent = r.status === 429 ? '嘗試次數太多，請一分鐘後再試。' : r.status === 503 || r.status === 404 || r.status === 405 ? '登入暫時未能使用，請稍後再試。' : '密碼不正確，請重新輸入。';
        input.focus();
      } catch {
        input.value = ''; error.textContent = '連線未完成，請檢查網絡後再試。';
      } finally { button.disabled = false; }
    });
  }
})();
