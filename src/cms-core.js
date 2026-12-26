// 內容管理: what each kind of content holds, and the checks before anything is published.
// The edit page draws its forms from TYPES, so the form and the checks cannot drift apart.
import { youtubeId, DAY_NAMES, CATEGORIES } from '../site/lib/live.mjs';

const NAME_HINT = '請勿寫會友全名。';
const VISIBILITY = { key: 'visibility', label: '誰可以看', type: 'choice', options: [['public', '公開'], ['members', '只限會友']], initial: 'public' };
const title = { key: 'title', label: '標題', type: 'text', max: 60, required: true };
const body = (label = '內容', max = 3000) => ({ key: 'body', label, type: 'lines', max, help: `空一行會分段；網址會自動變成連結。${NAME_HINT}` });
const imgs = (label = '圖片', max = 6) => ({ key: 'images', label, type: 'images', max });
const pdfs = { key: 'files', label: '附件 PDF', type: 'files', max: 5 };
const youtube = { key: 'youtube', label: 'YouTube 短片連結', type: 'youtube', help: '先把短片上載到教會 YouTube 頻道，再貼上連結。' };
const dates = [
  { key: 'start_date', label: '開始日期', type: 'date', required: true, half: true }, { key: 'start_time', label: '開始時間', type: 'time', half: true, help: '香港時間。' },
  { key: 'end_date', label: '結束日期', type: 'date', half: true, help: '只有一天可留空。' }, { key: 'end_time', label: '結束時間', type: 'time', half: true, help: '到時自動收起；留空則在最後一日完結後收起。' },
  { key: 'place', label: '地點', type: 'text', max: 80 },
];
const shownDates = [
  { key: 'starts', label: '開始顯示', type: 'date', half: true, help: '留空＝即時顯示。' }, { key: 'ends', label: '最後顯示日期', type: 'date', half: true, help: '留空＝一直顯示。' },
];
// 團契點名: whether a 聚會 has a name list, one number, or nothing (src/rolls.js).
const ROLLS = [['fellowship', '有名單'], ['headcount', '只填總人數'], ['none', '不用點名']];
const home = [
  { key: 'home', label: '在首頁顯示', type: 'bool', help: '只有「公開」的項目會在首頁出現。' },
  { key: 'home_from', label: '首頁開始日期', type: 'date', half: true, when: 'home', help: '留空＝即時顯示。' }, { key: 'home_to', label: '首頁最後日期', type: 'date', half: true, when: 'home' },
];

// `sections`: the parts of the form. The first is open; each of the others says in one line what
// will happen and opens with a tap. The page lists what is wrong in this order.
export const TYPES = {
  notice: { name: '最新消息及通告', one: '通告', page: '/notices/', sections: [
    ['通告內容', [title, body(), imgs(), pdfs, { key: 'url', label: '相關連結', type: 'url' }]], ['誰可以看及顯示日期', [VISIBILITY, ...shownDates]], ['首頁', home],
    ['緊急橫額', [{ key: 'urgent', label: '在全站頂部顯示紅色橫額', type: 'bool', help: '橫額會寫上這項通告的標題，時間到自動消失。' }, { key: 'urgent_until', label: '橫額消失時間', type: 'datetime', when: 'urgent', help: '香港時間。' }]]] },
  event: { name: '活動', one: '活動', page: '/activities/', sections: [['活動資料', [title, ...dates, body('簡介')]], ['海報、短片及附件', [imgs('海報'), youtube, pdfs, { key: 'signup', label: '報名連結', type: 'url' }]], ['誰可以看及首頁', [VISIBILITY, ...home]]] },
  spare: { name: '其他消息（備用區域）', one: '消息', page: '/', ordered: true, sections: [['內容', [title, body()]], ['圖片、短片及附件', [imgs(), youtube, pdfs]], ['誰可以看及顯示日期', [VISIBILITY, ...shownDates]]] },
  outside: { name: '堂外聚會推介', one: '堂外聚會', page: '/activities/', sections: [['聚會資料', [title, { key: 'host', label: '主辦機構', type: 'text', max: 60 }, ...dates, body('簡介', 1000)]], ['海報及連結', [{ key: 'url', label: '詳情連結', type: 'url' }, imgs('海報', 2)]], ['誰可以看', [VISIBILITY]]] },
  resource: { name: '信仰資源連結', one: '連結', page: '/activities/', ordered: true, sections: [['', [{ ...title, label: '名稱' }, { key: 'url', label: '連結', type: 'url', required: true }, { ...body('一句簡介', 100), type: 'text', help: '' }, VISIBILITY]]] },
  meeting: { name: '聚會時間', one: '聚會', page: '/meetings/', ordered: true, sections: [['聚會資料', [{ key: 'name', label: '聚會名稱', type: 'text', max: 30, required: true },
    { key: 'category', label: '類別', type: 'choice', options: CATEGORIES.map(c => [c, c]), initial: '團契' },
    { key: 'slots', label: '日子和時間', type: 'slots', max: 4, help: '沒有固定日子的聚會可以不加，並在備註說明。' },
    { key: 'either', label: '每次只在其中一日聚會', type: 'bool', help: '例如「週五或週六」。點名時當作同一次聚會。' },
    { key: 'note', label: '備註', type: 'text', max: 40, help: '例如「初中小組」。每月哪幾週會自動寫在時間表。' },
    { key: 'main', label: '主要崇拜（主頁顯示，時間表用紅字）', type: 'bool', help: '主頁大標題會用每週第一堂主要崇拜的時間，並自動更新。' }]],
    ['團契點名', [{ key: 'roll', label: '怎樣點名', type: 'choice', options: ROLLS, initial: 'none', help: '發佈後，「團契點名」會即時跟著更新。有名單的聚會，可在點名的「設定」選「記名」或「只記人數」。' },
      { key: 'report', label: '月訊人數表的名稱', type: 'text', max: 20, when: 'roll', help: '與聚會名稱相同可留空。' }]]] },
  staff: { name: '同工名單', one: '同工', page: '/contact/', ordered: true, sections: [['', [{ key: 'role', label: '職銜', type: 'text', max: 12, required: true }, { key: 'name', label: '姓名及稱謂', type: 'text', max: 20, required: true, help: '只限傳道同工及幹事。' }]]] },
  weather: { name: '颱風及暴雨安排', one: '颱風及暴雨安排', page: '/notices/weather/', single: true, sections: [['', [
    { key: 'sunday', label: '主日崇拜安排', type: 'lines', max: 600, required: true }, { key: 'cancel', label: '聚會取消', type: 'lines', max: 600, required: true }, { key: 'lowered', label: '訊號除下後', type: 'lines', max: 600, required: true }]]] },
};
for (const t of Object.values(TYPES)) { t.fields = t.sections.flatMap(s => s[1]); t.sections = t.sections.map(([name, fields]) => [name, fields.map(f => f.key)]); }
export const nameOf = (type, d) => type === 'weather' ? TYPES.weather.name : type === 'staff' ? `${d.role}　${d.name}` : d.title || d.name;

// all = every field that needs a change, in the order of the form; field and message are the first.
export class Invalid extends Error { constructor(field, message, all = [{ field, message }]) { super(message); this.field = field; this.all = all; } }
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/, TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const validDay = d => DAY_RE.test(d) && !Number.isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
export const FILE_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function cleanField(f, v) {
  const bad = m => { throw new Invalid(f.key, `「${f.label}」${m}`); };
  if (f.type === 'bool') return v === true;
  if (f.type === 'choice') { const c = v ?? f.initial; return f.options.some(([k]) => k === c) ? c : bad('請重新選擇。'); }
  if (f.type === 'images' || f.type === 'files') {
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v) || v.some(x => !FILE_ID.test(x?.id || ''))) bad('檔案資料不正確。');
    const ids = [...new Set(v.map(x => x.id))];
    if (ids.length > f.max) bad(`最多 ${f.max} 個檔案。`);
    return ids; // details are filled in from the database by withFiles()
  }
  if (f.type === 'slots') {
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v) || v.length > f.max) bad(`最多 ${f.max} 個時段。`);
    return v.map(s => {
      if (!DAY_NAMES.includes(s?.day) || !TIME_RE.test(s?.time || '')) bad('每個時段都要選日子和時間。');
      if (s.weeks === undefined && s.months === undefined) return { day: s.day, time: s.time };
      const weeks = [1, 2, 3, 4, 5].filter(n => Array.isArray(s.weeks) && s.weeks.includes(n));
      if (!weeks.length) bad('請選擇每月哪幾週。');
      return { day: s.day, time: s.time, ...(weeks.length < 5 || s.months ? { weeks } : {}), ...(['odd', 'even'].includes(s.months) ? { months: s.months } : {}) };
    });
  }
  if (v !== undefined && v !== null && typeof v !== 'string') bad('格式不正確。');
  let t = (v || '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ');
  t = f.type === 'lines' ? t.split('\n').map(l => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim() : t.replace(/\s+/g, ' ').trim();
  if (!t) return f.required ? bad('必須填寫。') : '';
  if (f.max && t.length > f.max) bad(`最多 ${f.max} 個字（現時 ${t.length} 個）。`);
  if (f.type === 'date' && !validDay(t)) bad('日期不正確。');
  if (f.type === 'time' && !TIME_RE.test(t)) bad('時間不正確。');
  if (f.type === 'datetime' && !(validDay(t.slice(0, 10)) && t[10] === 'T' && TIME_RE.test(t.slice(11)))) bad('日期或時間不正確。');
  if (f.type === 'youtube' && !youtubeId(t)) bad('請貼上單條 YouTube 短片的連結。');
  if (f.type === 'url') {
    let u; try { u = new URL(t); } catch { bad('請貼上完整網址，以 https:// 開頭。'); }
    if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password || t.length > 600) bad('請貼上完整網址，以 https:// 開頭。');
    return u.href;
  }
  return t;
}
// Returns the tidy data for one item, or throws Invalid with everything that is wrong.
export function clean(type, input) {
  const d = {}, wrong = new Map(), no = (field, message) => { if (!wrong.has(field)) wrong.set(field, message); };
  for (const f of TYPES[type].fields) {
    try { d[f.key] = cleanField(f, input[f.key]); }
    catch (e) { if (!(e instanceof Invalid)) throw e; no(f.key, e.message); d[f.key] = ['images', 'files', 'slots'].includes(f.type) ? [] : ''; }
  }
  if (d.end_date && d.end_date < d.start_date) no('end_date', '結束日期不可以早過開始日期。');
  if (d.end_time && !d.start_time) no('start_time', '有結束時間時，請同時填開始時間。');
  if (d.end_time && (!d.end_date || d.end_date === d.start_date) && d.end_time <= d.start_time) no('end_time', '結束時間要遲過開始時間。');
  if (d.starts && d.ends && d.ends < d.starts) no('ends', '最後顯示日期不可以早過開始顯示日期。');
  if (d.home && d.visibility !== 'public') no('home', '「只限會友」的項目不能在首頁顯示。');
  if (!d.home && 'home' in d) d.home_from = d.home_to = '';
  if (d.home && type === 'notice' && !d.home_to && !d.ends) no('home_to', '請填首頁最後日期，時間到會自動收起。');
  if (d.home_from && d.home_to && d.home_to < d.home_from) no('home_to', '首頁最後日期不可以早過開始日期。');
  if (d.urgent && d.visibility !== 'public') no('urgent', '緊急通告必須是「公開」。');
  if (d.urgent && !d.urgent_until) no('urgent_until', '請填橫額消失時間。');
  if (!d.urgent && 'urgent' in d) d.urgent_until = '';
  if (type === 'meeting') {
    if (d.main && !d.slots.length) no('slots', '主要崇拜要有日子和時間。');
    if (d.roll !== 'none' && !d.slots.length) no('slots', '要點名的聚會要有日子和時間。');
    if (new Set(d.slots.map(s => s.day)).size < 2) d.either = false;
    if (d.either && new Set(d.slots.map(s => JSON.stringify([s.weeks, s.months]))).size > 1) no('slots', '每次只在其中一日聚會時，各日的週次要相同。');
    if (d.roll === 'none' || d.report === d.name) d.report = '';
  }
  const all = TYPES[type].fields.filter(f => wrong.has(f.key)).map(f => ({ field: f.key, message: wrong.get(f.key) }));
  if (all.length) throw new Invalid(all[0].field, all[0].message, all);
  return d;
}
// A banner time that has already passed would publish with no banner at all. An old notice
// that keeps its earlier time can still be corrected.
export function checkUrgent(d, hk, before) {
  if (d.urgent && d.urgent_until <= hk && !(before?.urgent && before.urgent_until === d.urgent_until)) throw new Invalid('urgent_until', '橫額消失時間已經過去，橫額不會出現。請選擇較後的時間。');
  return d;
}
export const fileIds = (type, d) => TYPES[type].fields.filter(f => f.type === 'images' || f.type === 'files').flatMap(f => (d[f.key] || []).map(x => x.id || x));

// File type from the first bytes, never from the name or the browser's word.
export function sniff(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { mime: 'image/png', ext: 'png' };
  const s = String.fromCharCode(...b.slice(0, 12));
  if (s.startsWith('RIFF') && s.slice(8) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  if (s.startsWith('%PDF-')) return { mime: 'application/pdf', ext: 'pdf' };
  return null;
}
