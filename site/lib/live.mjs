// The parts of the public pages that 內容管理 can change. Pure functions, used twice:
// by site/build.mjs for the committed pages (the fallback) and by the Worker, which
// replaces each <!--live:name-->…<!--/live:name--> region with the content in D1.
import { esc, arrow, external } from './layout.mjs';
import { ICONS } from './icons.mjs';

export const mark = (name, html = '') => `<!--live:${name}-->${html}<!--/live:${name}-->`;
export const DAY_NAMES = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
export const CATEGORIES = ['崇拜', '學習', '禱告', '團契'];
const DAYS = [['星期日', '日', '主日'], ['星期一', '一'], ['星期二', '二'], ['星期三', '三'], ['星期四', '四'], ['星期五', '五'], ['星期六', '六']];

const NUM = '零一二三四五六七八九'.split('');
const zhDay = d => d === '星期日' ? '主日' : d.replace('星期', '週');

// ---- 聚會時間 ----
// item: {category, name, slots:[{day,time,weeks?,months?}], either, note, main}; main = the two main services.
// weeks: which weeks of the month (none = every week); months: 'odd' or 'even'; either: once a week, on one of the days.
const weeksText = s => s.weeks ? `${{ odd: '單月', even: '雙月' }[s.months] || '每月'}第${s.weeks.map(n => NUM[n]).join('、')}週` : '';
const eitherText = m => m.either ? (m.slots[0].weeks ? '' : '每週一次，') + [...new Set(m.slots.map(s => zhDay(s.day)))].join('或') : '';
// One line for each time on this day, with what to say beside it ("每月第三週及雙月第一週").
export function timesOn(m, day) {
  const at = new Map();
  for (const s of m.slots) if (s.day === day) at.set(s.time, [...(at.get(s.time) || []), weeksText(s)]);
  return [...at].map(([time, weeks]) => ({ time, note: [weeks.includes('') ? '' : weeks.join('及'), eitherText(m), m.note].filter(Boolean).join('・') }));
}
export function weekGrid(meetings, { id = '' } = {}) {
  const cols = DAYS.map(([day, short, sub]) => {
    // "also" marks the later columns of a meeting held on two days so the filter counts it once.
    const items = meetings.flatMap(m => timesOn(m, day).map(x => ({ ...m, ...x, also: m.slots[0].day !== day }))).sort((a, b) => a.time.localeCompare(b.time));
    const list = items.length
      ? `<ul>${items.map(m => `<li data-cat="${esc(m.category)}"${m.also ? ' data-also' : ''}${m.main ? ' class="worship"' : ''}><time>${esc(m.time)}</time><span>${esc(m.name)}</span>${m.note ? `<small>${esc(m.note)}</small>` : ''}</li>`).join('')}</ul>`
      : '';
    return `<div class="day" role="listitem" data-day="${DAY_NAMES.indexOf(day)}"><h3><span class="vh">${day}</span><span aria-hidden="true">${short}</span>${sub ? `<small aria-hidden="true">${sub}</small>` : ''}</h3>${list}</div>`;
  });
  const loose = meetings.filter(m => !m.slots.length);
  const extra = loose.length ? `<ul class="week-extra reveal"${id ? ` id="${id}-extra"` : ''}>${loose.map(m => `<li data-cat="${esc(m.category)}"><span>另有</span><b>${esc(m.name)}</b><small>${esc(m.note)}</small></li>`).join('')}</ul>` : '';
  return `<div class="week reveal" role="list"${id ? ` id="${id}"` : ''}>${cols.join('')}</div>${extra}`;
}
export function worshipCards(meetings) {
  const items = meetings.filter(m => m.main && m.slots.length).sort((a, b) => DAY_NAMES.indexOf(a.slots[0].day) - DAY_NAMES.indexOf(b.slots[0].day));
  return `<div class="wcards reveal">${items.map(m => { const [s] = m.slots, { note } = timesOn(m, s.day)[0]; return `<div class="wcard" data-day="${DAY_NAMES.indexOf(s.day)}"><span class="d">${esc(s.day.replace('星期', '週'))}</span><time>${esc(s.time)}</time><b>${esc(m.name)}</b>${note ? `<small>${esc(note)}</small>` : ''}</div>`; }).join('')}</div>`;
}
// "10:30" on 星期日 → 主日上午十時半, the wording of the church's own timetable.
const zhNum = n => n < 10 ? NUM[n] : (n >= 20 ? NUM[Math.floor(n / 10)] : '') + '十' + (n % 10 ? NUM[n % 10] : '');
export function zhTime(t) {
  const [h, m] = t.split(':').map(Number);
  return (h < 12 ? '上午' : h === 12 ? '中午' : h < 18 ? '下午' : '晚上') + zhNum(h % 12 || 12) + '時' + (m === 30 ? '半' : m ? (m < 10 ? '零' : '') + zhNum(m) + '分' : '');
}
const mains = meetings => meetings.filter(m => m.main && m.slots.length).sort((a, b) => DAY_NAMES.indexOf(a.slots[0].day) - DAY_NAMES.indexOf(b.slots[0].day) || a.slots[0].time.localeCompare(b.slots[0].time));
// Home headline: the first main service of the week.
export const heroTime = meetings => { const s = mains(meetings)[0]?.slots[0]; return s ? zhDay(s.day) + zhTime(s.time) : null; };
export const worshipLead = meetings => mains(meetings).length ? mains(meetings).map(m => `${esc(m.name)}在${m.slots.map(s => zhDay(s.day) + zhTime(s.time)).join('及')}`).join('，') + '。' : '';

export function activityCards(meetings) {
  return `<div class="acts">${CATEGORIES.map(cat => {
    const list = meetings.filter(m => m.category === cat);
    return `<article class="act reveal" aria-labelledby="act-${cat}">
      <div class="act-icon">${ICONS[cat]}</div>
      <h3 id="act-${cat}">${cat}</h3>
      <ul>${list.map(m => `<li>${esc(m.name)}</li>`).join('')}</ul>
      <a class="link more" href="/meetings/?cat=${encodeURIComponent(cat)}">看${cat}聚會時間</a>
    </article>`;
  }).join('')}</div>`;
}
export const staffList = staff => `<dl class="staff reveal">${staff.map(s => `<div><dt>${esc(s.role)}</dt><dd>${esc(s.name)}</dd></div>`).join('')}</dl>`;
export const stormList = w => `<dl>
    <div><dt>主日崇拜</dt><dd>${esc(w.sunday)}</dd></div>
    <div><dt>其他聚會</dt><dd>${esc(w.cancel)}</dd></div>
    <div><dt>訊號除下後</dt><dd>${esc(w.lowered)}</dd></div>
  </dl>`;

// ---- dates (all Hong Kong time) ----
export const hkNow = now => new Date(now + 8 * 3600e3).toISOString().slice(0, 16);
const dayText = (d, year = true) => `${year ? Number(d.slice(0, 4)) + ' 年 ' : ''}${Number(d.slice(5, 7))} 月 ${Number(d.slice(8, 10))} 日（${'日一二三四五六'[new Date(d + 'T00:00:00Z').getUTCDay()]}）`;
export function whenText(e) {
  const end = e.end_date && e.end_date !== e.start_date ? e.end_date : '';
  const first = dayText(e.start_date) + (e.start_time ? ' ' + e.start_time : '');
  if (end) return `${first} 至 ${dayText(end, end.slice(0, 4) !== e.start_date.slice(0, 4))}${e.end_time ? ' ' + e.end_time : ''}`;
  return first + (e.end_time ? `–${e.end_time}` : '');
}
// 'soon' | 'live' | 'past' for one item at this Hong Kong time. An event is over at its end time;
// without one, when its last day is over.
export function phase(type, d, hk) {
  const day = hk.slice(0, 10);
  if (type === 'event' || type === 'outside') return `${d.end_date || d.start_date}T${d.end_time || '24:00'}` <= hk ? 'past' : 'live';
  if (d.starts && d.starts > day) return 'soon';
  if (d.ends && d.ends < day) return 'past';
  return 'live';
}
export const onHome = (type, d, hk) => !!d.home && d.visibility === 'public' && phase(type, d, hk) === 'live'
  && (!d.home_from || d.home_from <= hk.slice(0, 10)) && (!d.home_to || d.home_to >= hk.slice(0, 10));
export const isUrgent = (d, hk) => !!d.urgent && d.visibility === 'public' && phase('notice', d, hk) === 'live' && d.urgent_until > hk;

// ---- free text: escaped, blank line = new paragraph, web addresses become links ----
const URL_RE = /https?:\/\/[^\s<>"'（）「」，。；、]+/g;
export function richText(s) {
  const link = line => {
    let out = '', at = 0;
    for (const m of line.matchAll(URL_RE)) { out += esc(line.slice(at, m.index)) + `<a href="${esc(m[0])}" target="_blank" rel="noopener">${esc(m[0])}</a>`; at = m.index + m[0].length; }
    return out + esc(line.slice(at));
  };
  return String(s || '').split(/\n{2,}/).filter(p => p.trim()).map(p => `<p>${p.split('\n').map(link).join('<br>')}</p>`).join('');
}
const fileUrl = f => `/files/${f.id}/${encodeURIComponent(f.name)}`;
export const youtubeId = u => (/^https:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#/]|$)/.exec(u || '') || [])[1] || '';
const newTab = '<span class="vh">（在新分頁開啟）</span>';
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const images = d => (d.images || []).length ? `<div class="post-imgs${d.images.length > 1 ? ' many' : ''}">${d.images.map((f, i) => `<a href="${esc(fileUrl(f))}" target="_blank" rel="noopener"><img src="${esc(fileUrl(f))}" alt="${esc(d.title)}圖片${d.images.length > 1 ? i + 1 : ''}"${f.w && f.h ? ` width="${Number(f.w)}" height="${Number(f.h)}"` : ''} loading="lazy">${newTab}</a>`).join('')}</div>` : '';
// YouTube refuses to play without a referrer, so the frame sets its own policy.
const video = d => youtubeId(d.youtube) ? `<div class="post-video"><iframe src="https://www.youtube-nocookie.com/embed/${youtubeId(d.youtube)}" title="${esc(d.title)}短片" loading="lazy" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen"></iframe></div><p class="post-alt"><a href="https://www.youtube.com/watch?v=${youtubeId(d.youtube)}" target="_blank" rel="noopener">在 YouTube 觀看${newTab}</a></p>` : '';
const files = d => (d.files || []).length ? `<ul class="pdfs">${d.files.map(f => `<li><a href="${esc(fileUrl(f))}" target="_blank" rel="noopener"><b>${esc(f.name.replace(/\.pdf$/i, ''))}</b><small>PDF・${Math.max(1, Math.round(f.size / 1024))} KB</small>${external}${newTab}</a></li>`).join('')}</ul>` : '';
const button = (href, label) => href ? `<div class="cta"><a class="btn" href="${esc(href)}" target="_blank" rel="noopener">${label} ${arrow}${newTab}</a></div>` : '';

// One notice, event, outside meeting or spare block in full.
function post(row, cls = '') {
  const d = row.data, dated = d.start_date;
  const meta = [dated && whenText(d), d.place, d.host && `主辦：${d.host}`].filter(Boolean);
  return `<article class="post ${cls}" id="item-${Number(row.id)}" aria-labelledby="item-${Number(row.id)}-h">
    <div class="post-text"><h3 id="item-${Number(row.id)}-h">${esc(d.title)}</h3>${meta.length ? `<ul class="post-meta">${meta.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}${richText(d.body)}${button(d.signup, '報名')}${button(d.url, '詳情')}${files(d)}</div>
    ${images(d) || video(d) ? `<div class="post-media">${images(d)}${video(d)}</div>` : ''}
  </article>`;
}
const posts = (rows, cls) => `<div class="posts">${rows.map(r => post(r, cls)).join('')}</div>`;
const section = (id, label, body) => `<section class="sec" id="${id}" aria-labelledby="${id}-h">
  <h2 class="vlabel" id="${id}-h">${label}</h2>
  <div class="sec-body">${body}</div>
</section>`;
const linkCards = rows => `<ul class="cards">${rows.map(r => `<li id="item-${Number(r.id)}"><a href="${esc(r.data.url)}" target="_blank" rel="noopener"><b>${esc(r.data.title)}</b><span>${esc(r.data.body || host(r.data.url))}</span><i>前往 ${arrow}</i>${newTab}</a></li>`).join('')}</ul>`;

// ---- 肢體專區 總覽: the next seven days, and the newest 會友消息 ----
// Which week of the month a day is in follows 點名 (weekOfMonth in src/attendance-core.js): days 1–7 are the first.
const heldOn = (s, day) => s.day === DAY_NAMES[new Date(day + 'T00:00:00Z').getUTCDay()] && (!s.weeks || s.weeks.includes(Math.ceil(Number(day.slice(8)) / 7)))
  && (!s.months || s.months === (Number(day.slice(5, 7)) % 2 ? 'odd' : 'even'));
const itemUrl = r => `${r.data.visibility === 'members' ? '/members/news/' : '/activities/'}#item-${Number(r.id)}`;
export function agendaDays(meetings, events, hk) {
  const from = Date.parse(hk.slice(0, 10) + 'T00:00:00Z');
  return Array.from({ length: 7 }, (_, n) => {
    const day = new Date(from + n * 864e5).toISOString().slice(0, 10);
    const items = [...meetings.flatMap(m => [...new Set(m.slots.filter(s => heldOn(s, day)).map(s => s.time))].map(time => ({ time, name: m.name, note: [eitherText(m), m.note].filter(Boolean).join('・'), main: m.main }))),
      ...events.filter(r => r.data.start_date <= day && day <= (r.data.end_date || r.data.start_date)).map(r => ({ time: r.data.start_date === day ? r.data.start_time || '' : '', name: r.data.title, note: r.data.place || '', href: itemUrl(r) }))];
    return { day, items: items.sort((a, b) => a.time.localeCompare(b.time)) };
  });
}
function agenda(days) {
  const near = ['今天', '明天', '後天'], at = Math.max(0, days.findIndex(d => d.items.length)), week = d => '日一二三四五六'[new Date(d + 'T00:00:00Z').getUTCDay()];
  const row = x => `<li${x.main ? ' class="main"' : ''}><time>${esc(x.time || '活動')}</time><span>${x.href ? `<a href="${x.href}">${esc(x.name)}</a>` : `<b>${esc(x.name)}</b>`}${x.note ? `<small>${esc(x.note)}</small>` : ''}</span>${x.href && x.time ? '<em>活動</em>' : ''}</li>`;
  return `<section class="panel agenda" aria-labelledby="agenda-h"><div class="panel-title"><h2 id="agenda-h">未來七日聚會</h2><a class="text-link ui-action" href="/meetings/">聚會時間表 ${arrow}</a></div>
  <div class="agenda-days" role="group" aria-label="選擇日子" style="--at:${at}">${days.map((d, i) => `<button type="button" aria-pressed="${i === at}" data-n="${d.items.length}"><span class="vh">${near[i] ? near[i] + '，' : ''}${dayText(d.day, false)}，${d.items.length ? d.items.length + ' 個聚會' : '沒有聚會'}</span><span aria-hidden="true"><small>${i ? week(d.day) : '今天'}</small><b>${Number(d.day.slice(8))}</b></span></button>`).join('')}</div>
  ${days.map((d, i) => `<div class="agenda-day"${i === at ? '' : ' hidden'}><h3>${near[i] ? near[i] + '・' : ''}${dayText(d.day, false)}</h3>${d.items.length ? `<ul>${d.items.map(row).join('')}</ul>` : '<p>這天暫時沒有聚會。</p>'}</div>`).join('\n  ')}</section>`;
}
const KINDS = { notice: '通告', outside: '堂外聚會', resource: '信仰資源', spare: '其他消息' };
const newsLinks = rows => `<section class="panel home-news" aria-labelledby="home-news-h"><div class="panel-title"><h2 id="home-news-h">會友消息</h2><a class="text-link ui-action" href="/members/news/">全部 ${arrow}</a></div>
  <ul>${rows.map(r => `<li><a href="/members/news/#item-${Number(r.id)}"><span><b>${esc(r.data.title)}</b><small>${r.type === 'event' ? esc(whenText(r.data)) : KINDS[r.type]}</small></span>${arrow}</a></li>`).join('')}</ul></section>`;

export const noEvents = `<div class="first reveal"><p>暫時未有特別活動消息。查詢近期活動，請致電教會。</p><div class="cta"><a class="btn" href="tel:+85225609640">致電 2560 9640 ${arrow}</a><a class="link" href="/meetings/">看聚會時間</a></div></div>`;
export const PAST_SHOWN = 12;

// ---- regions: which item types each needs, and how it is drawn ----
const byStart = (a, b) => (a.data.start_date + (a.data.start_time || '')).localeCompare(b.data.start_date + (b.data.start_time || '')) || a.id - b.id;
const byNew = (a, b) => (b.data.starts || b.created_day).localeCompare(a.data.starts || a.created_day) || b.id - a.id;
const byPos = (a, b) => a.pos - b.pos || a.id - b.id;
const shown = (c, type, visibility = 'public') => c.rows.filter(r => r.type === type && r.data.visibility === visibility && phase(type, r.data, c.hk) === 'live');
const list = (c, type) => c.rows.filter(r => r.type === type).sort(byPos).map(r => r.data);
const weather = c => c.rows.find(r => r.type === 'weather')?.data;

// Home cards in the order set in 內容管理; items not placed yet come first, newest first.
export function homeCards(rows, order, hk) {
  const place = r => { const i = order.indexOf(r.id); return i < 0 ? -1 : i; };
  return rows.filter(r => (r.type === 'notice' || r.type === 'event') && onHome(r.type, r.data, hk)).sort((a, b) => place(a) - place(b) || b.id - a.id);
}
const newsCard = r => {
  const d = r.data, img = d.images?.[0], href = `${r.type === 'event' ? '/activities/' : '/notices/'}#item-${Number(r.id)}`;
  return `<li><a class="news${img ? ' has-img' : ''}" href="${href}">${img ? `<img src="${esc(fileUrl(img))}" alt=""${img.w && img.h ? ` width="${Number(img.w)}" height="${Number(img.h)}"` : ''}>` : ''}<span class="news-text"><small>${r.type === 'event' ? esc(whenText(d)) : '通告'}</small><b>${esc(d.title)}</b>${!img && d.body ? `<span class="news-body">${esc(d.body.replace(/\s+/g, ' ').slice(0, 90))}${d.body.length > 90 ? '…' : ''}</span>` : ''}<i>詳情 ${arrow}</i></span></a></li>`;
};

const REGIONS = {
  banner: [['notice'], c => shown(c, 'notice').filter(r => isUrgent(r.data, c.hk)).sort(byNew).map(r => `<aside class="urgent" aria-label="緊急通告"><p><b>緊急通告</b><span>${esc(r.data.title)}</span><a href="/notices/#item-${Number(r.id)}">詳情</a></p></aside>`).join('')],
  news: [['notice', 'event'], c => { const cards = homeCards(c.rows, c.settings.home_order, c.hk).slice(0, c.settings.home_max); return cards.length ? section('news', '最新消息', `<ul class="newscards" data-count="${cards.length}">${cards.map(newsCard).join('')}</ul>`) : ''; }],
  spare: [['spare'], c => { const rows = shown(c, 'spare').sort(byPos); return rows.length ? section('more', '其他消息', posts(rows)) : ''; }],
  worship: [['meeting'], c => worshipCards(list(c, 'meeting'))],
  'hero-time': [['meeting'], c => heroTime(list(c, 'meeting'))],
  'worship-lead': [['meeting'], c => worshipLead(list(c, 'meeting'))],
  week: [['meeting'], c => weekGrid(list(c, 'meeting'), { id: 'week-grid' })],
  acts: [['meeting'], c => activityCards(list(c, 'meeting'))],
  storm: [['weather'], c => weather(c) ? stormList(weather(c)) : null],
  'weather-cancel': [['weather'], c => weather(c) ? esc(weather(c).cancel) : null],
  'weather-lowered': [['weather'], c => weather(c) ? esc(weather(c).lowered) : null],
  'weather-sunday': [['weather'], c => weather(c) ? esc(weather(c).sunday) : null],
  staff: [['staff'], c => staffList(list(c, 'staff'))],
  events: [['event'], c => { const rows = shown(c, 'event').sort(byStart); return rows.length ? posts(rows) : noEvents; }],
  past: [['event'], c => { const rows = c.rows.filter(r => r.type === 'event' && r.data.visibility === 'public' && phase('event', r.data, c.hk) === 'past').sort(byStart).reverse().slice(0, PAST_SHOWN); return rows.length ? `<details class="past"><summary>過往活動（${rows.length}）</summary>${posts(rows)}</details>` : ''; }],
  outside: [['outside'], c => { const rows = shown(c, 'outside').sort(byStart); return rows.length ? section('outside', '堂外聚會', posts(rows)) : ''; }],
  resources: [['resource'], c => { const rows = shown(c, 'resource').sort(byPos); return rows.length ? section('resources', '信仰資源', linkCards(rows)) : ''; }],
  noticelist: [['notice'], c => { const rows = shown(c, 'notice').sort(byNew); return rows.length ? section('latest', '最新通告', posts(rows)) : ''; }],
  // 肢體專區 → 總覽. Served only after the login check, like the next one.
  agenda: [['meeting', 'event'], c => agenda(agendaDays(list(c, 'meeting'), [...shown(c, 'event'), ...shown(c, 'event', 'members')], c.hk))],
  'members-new': [['notice', 'event', 'outside', 'resource', 'spare'], c => { const rows = ['notice', 'event', 'outside', 'spare', 'resource'].flatMap(t => shown(c, t, 'members')).sort(byNew).slice(0, 3); return rows.length ? newsLinks(rows) : ''; }],
  // 肢體專區 → 會友消息.
  members: [['notice', 'event', 'outside', 'resource', 'spare'], c => {
    const m = type => shown(c, type, 'members');
    const parts = [['通告', m('notice').sort(byNew)], ['活動', m('event').sort(byStart)], ['堂外聚會', m('outside').sort(byStart)], ['其他消息', m('spare').sort(byPos)]].filter(([, r]) => r.length).map(([label, r], i) => section('m' + i, label, posts(r)));
    const res = m('resource').sort(byPos); if (res.length) parts.push(section('m-res', '信仰資源', linkCards(res)));
    return parts.join('\n') || section('m0', '消息', '<p>暫時未有只限會友的消息。</p>');
  }],
};
const MARK_RE = /<!--live:([a-z-]+)-->([\s\S]*?)<!--\/live:\1-->/g;
// The banner is left out: its notices are always fetched.
export const typesFor = html => [...new Set([...html.matchAll(MARK_RE)].filter(m => m[1] !== 'banner').flatMap(m => REGIONS[m[1]]?.[0] || []))];
// Used by the build: fills only the regions drawn from these types and keeps the marks.
export function applyBuilt(html, { rows, settings }, types) {
  const c = { rows: rows.map(r => ({ ...r, version: 1 })), settings, hk: '' };
  return html.replace(MARK_RE, (all, name, fallback) => { const r = REGIONS[name]; return r && r[0].every(t => types.includes(t)) ? mark(name, r[1](c) ?? fallback) : all; });
}
// A region whose function returns null keeps the committed text.
export function applyLive(html, { rows, settings, now }) {
  const c = { rows, settings, hk: hkNow(now) };
  return html.replace(MARK_RE, (all, name, fallback) => { const r = REGIONS[name]; return r ? r[1](c) ?? fallback : all; });
}
