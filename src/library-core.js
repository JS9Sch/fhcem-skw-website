// 講道及資源: field rules, file kinds and Drive names (pure functions, tested in scripts/library.test.mjs).
import { youtubeId } from '../site/lib/live.mjs';
import { isPdf } from './songs-core.js';

export const TYPES = { sermon: '講道', weekly: '週刊', monthly: '月訊' };
// 奉獻明細表 has its own tab but is stored as a 月訊 with this 附加名稱: the type column of
// migrations/0007 allows only the three kinds above. Outside this server it is type 'offering'.
export const OFFERING = '奉獻明細表';
export const kindOf = r => r.type === 'monthly' && r.label === OFFERING ? 'offering' : r.type;
export const stored = kind => kind === 'offering' ? 'monthly' : kind;
// Parts must be multiples of 256 KB (Drive API). 2 MB: Workers Free allows 10 ms of CPU per request,
// and in workerd a 4 MB part took 6–9 ms in all, a 2 MB part about half (2026-12-24).
export const MB = 1024 * 1024, PART = 2 * MB;
export const SLOTS = {
  pdf: { max: 20 * MB, count: 1, kinds: ['pdf'], types: ['weekly', 'monthly'] },
  audio: { max: 300 * MB, count: 1, kinds: ['mp3', 'm4a'], types: ['sermon'] },
  handout: { max: 20 * MB, count: 3, kinds: ['pdf'], types: ['sermon'] },
};
export const MIME = { pdf: 'application/pdf', mp3: 'audio/mpeg', m4a: 'audio/mp4' };
export const extOf = name => { const e = /\.([a-z0-9]{2,4})$/i.exec(name || '')?.[1].toLowerCase(); return e === 'mp4' || e === 'm4b' ? 'm4a' : e; };
// What the first bytes say; the name alone is not trusted.
export function sniffKind(b) {
  if (isPdf(b)) return 'pdf';
  if (b.length > 11 && String.fromCharCode(...b.subarray(4, 8)) === 'ftyp') return 'm4a';
  if (b.length > 3 && ((b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) === 0x02))) return 'mp3';
  return null;
}

export class Invalid extends Error { constructor(field, message) { super(message); this.field = field; } }
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
export const validDay = d => typeof d === 'string' && DAY.test(d) && !Number.isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
const tidy = (v, lines) => {
  const t = String(v).normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ');
  return lines ? t.split('\n').map(l => l.replace(/[ \u3000]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim() : t.replace(/\s+/g, ' ').trim();
};
const TEXT = { label: ['附加名稱', 30], category: ['類別', 20], title: ['講題', 80], speaker: ['講員', 40], passage: ['經文', 120], points: ['內容重點', 1500, true], note: ['錄音備註', 80] };
export const FIELDS = ['day', 'label', 'category', 'title', 'speaker', 'passage', 'points', 'youtube', 'link', 'note', 'until'];
// The form → the columns of library_items. today: YYYY-MM-DD in Hong Kong.
export function cleanItem(kind, input, today) {
  const type = stored(kind);
  const out = Object.fromEntries(FIELDS.map(k => [k, '']));
  let day = input.day;
  if (type === 'monthly' && typeof day === 'string' && /^\d{4}-\d{2}$/.test(day)) day += '-01';
  if (!validDay(day)) throw new Invalid('day', type === 'monthly' ? '請選擇月份。' : '請選擇日期。');
  const last = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
  if (day < '1980-01-01' || day > last) throw new Invalid('day', '日期不正確，請檢查年份。');
  out.day = type === 'monthly' ? day.slice(0, 8) + '01' : day;
  for (const k of type === 'sermon' ? ['category', 'title', 'speaker', 'passage', 'points', 'note'] : ['label']) {
    const v = input[k] ?? '', [name, max, lines] = TEXT[k];
    if (typeof v !== 'string') throw new Invalid(k, `「${name}」不正確。`);
    out[k] = tidy(v, lines);
    if (out[k].length > max) throw new Invalid(k, `「${name}」最多 ${max} 字。`);
  }
  if (kind === 'offering') out.label = OFFERING;
  if (type !== 'sermon') return out;
  if (!out.title) throw new Invalid('title', '請填寫講題。');
  const video = typeof input.youtube === 'string' ? input.youtube.trim() : '';
  if (video) { out.youtube = /^[\w-]{11}$/.test(video) ? video : youtubeId(video) || ''; if (!out.youtube) throw new Invalid('youtube', '請貼上單條 YouTube 影片的連結。'); }
  const link = typeof input.link === 'string' ? input.link.trim() : '';
  if (link) { if (link.length > 500 || !/^https:\/\/(?:drive|docs)\.google\.com\/[^\s"'<>\\]+$/.test(link)) throw new Invalid('link', '這裏只接受 Google Drive 連結。'); out.link = link; }
  if (input.until) { if (!validDay(input.until)) throw new Invalid('until', '日期不正確。'); out.until = input.until; }
  return out;
}

// Name and folder on the church Drive. item: the library_items row.
const safe = s => s.replace(/[\u0000-\u001f\u007f\\/:*?"<>|#%]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
export function fileTitle(item, f) {
  const kind = Object.keys(MIME).find(k => MIME[k] === f.mime);
  const base = item.type === 'weekly' ? `${item.day} 週刊` : item.type === 'monthly' ? `${item.day.slice(0, 7)} 月訊` : `${item.day} ${safe(item.title || item.category)}${f.slot === 'handout' ? ' 講義' : ''}`;
  return [base, safe(item.label)].filter(Boolean).join(' ') + '.' + kind;
}
export function drivePlace(item, f) {
  const top = { pdf: TYPES[item.type], audio: '講道錄音', handout: '講道講義' }[f.slot], name = fileTitle(item, f);
  const away = item.state === 'deleted' ? '已刪除' : f.state === 'old' ? '舊版' : null;
  if (!away) return { folder: ['網站', top, item.day.slice(0, 4)], name };
  return { folder: ['網站', top, away], name: name.replace(/(\.\w+)$/, ` ${away} ${f.id.slice(0, 6)}$1`) };
}
