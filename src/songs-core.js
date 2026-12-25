// 詩歌庫 rules with no I/O: title clean-up, sort order, search, Drive file names.
// Shared by src/songs.js and the node:test suite.

// Chinese titles in stroke order (ICU zh-Hant / zh-HK default collation is stroke count),
// then songs with only an English title, A–Z.
const zh = new Intl.Collator('zh-HK');
const en = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const HAN = /\p{Script=Han}/u;

// Leading catalogue numbers and punctuation are not part of the name: "0002 我心所慕" → "我心所慕".
const LEADING = /^[\s\p{P}\p{S}\d０-９]+/u;
export const stripLeading = s => String(s ?? '').normalize('NFKC').replace(LEADING, '').trim();
// Search form: NFKC (full-width → half-width), lower case, no spaces / punctuation / symbols.
export const searchForm = s => stripLeading(s).toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

export function cleanTitle(s, max = 60) {
  if (typeof s !== 'string') return '';
  const t = s.normalize('NFKC').replace(/\s+/g, ' ').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return t.length > max ? null : t;
}
// Folder names on Drive: no slashes or control characters (Drive allows most others).
export const folderName = s => String(s).replace(/[\\/]/g, '／').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80);

export const hasChinese = song => HAN.test(song.title_zh || '');
// The name a song is sorted by is worked out once for each song, not at every comparison.
const sortKey = song => { const han = hasChinese(song); return { song, han, name: stripLeading(han ? song.title_zh : song.title_en || song.title_zh) }; };
const byKey = (a, b) => a.han !== b.han ? (a.han ? -1 : 1) : (a.han ? zh : en).compare(a.name, b.name) || a.song.id - b.song.id;
export const compareSongs = (a, b) => byKey(sortKey(a), sortKey(b));
export const sortSongs = list => list.map(sortKey).sort(byKey).map(k => k.song);

// Exact name first, then names that start with the query, then names containing it;
// within each group the normal (stroke) order. Matches Chinese and English titles, then tags.
export function searchSongs(list, query) {
  const q = searchForm(query);
  if (!q) return sortSongs(list);
  return list.map(s => [rank(searchWords(s), q), s]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0] || compareSongs(a[1], b[1])).map(([, s]) => s);
}
// What a search looks at in a song: its titles and its tags. The song list keeps them ready-made.
export const searchWords = song => [[song.title_zh, song.title_en].map(searchForm).filter(Boolean), (song.tags || []).map(searchForm)];
function rank([titles, tags], q) {
  let best = 9;
  for (const f of titles) {
    if (f === q) best = Math.min(best, 0);
    else if (f.startsWith(q)) best = Math.min(best, 1);
    else if (f.includes(q)) best = Math.min(best, 2);
  }
  // A tag that matches (「其他」, 「只有鼓譜」) puts the song after every title match.
  return best === 9 && tags.some(t => t.includes(q)) ? 3 : best;
}
// The same search on the ready-made words of a list already in order: the places of the songs found.
export function findPlaces(words, query) {
  const q = searchForm(query), found = [];
  words.forEach((w, i) => { const r = rank(w, q); if (r < 9) found.push([r, i]); });
  return found.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, i]) => i);
}

// 調: one of the 12 major keys written the usual way (B♭, F♯…), optional minor "m"; '' = none.
const KEY = /^([A-Ga-g])([b♭#♯]?)(m?)$/;
export function cleanKey(s) {
  if (s === undefined || s === null) return '';
  if (typeof s !== 'string') return null;
  const t = s.normalize('NFKC').trim().replace(/\s*調$/, '').trim();
  if (!t) return '';
  const m = KEY.exec(t);
  return m ? m[1].toUpperCase() + ({ b: '♭', '♭': '♭', '#': '♯', '♯': '♯' }[m[2]] || '') + m[3] : null;
}
export const KINDS = { score: '樂譜', drum: '鼓譜' };
// Drive layout: 網站／詩歌庫／<歌名>／樂譜（G調）.pdf, 樂譜（簡譜）（G調）.pdf, 鼓譜.pdf, 原檔／, 舊版／;
// 網站／詩歌庫／已刪除／.
export const ROOT_PATH = ['網站', '詩歌庫'];
export const OLD_FOLDER = '舊版', ORIGINALS_FOLDER = '原檔', DELETED_FOLDER = '已刪除';
// 版本: '' is 標準; others name a second file of the same 類型 and 調 (簡譜, 鋼琴, 前奏…).
// 樂譜.pdf, 樂譜（G調）.pdf, 樂譜（簡譜）（G調）.pdf.
export const STANDARD = '標準';
export function cleanVersion(s) {
  if (s === undefined || s === null) return '';
  if (typeof s !== 'string') return null;
  const t = s.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!t || t === STANDARD) return '';
  if ([...t].length > 16 || /[\\/\u0000-\u001f\u007f]/.test(t)) return null;
  return t;
}
// 標籤: up to 5, each 1–12 characters, no repeats (after NFKC). null = not valid.
export const MAX_TAGS = 5, MAX_TAG_LENGTH = 12;
export function cleanTags(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const x of list) {
    if (typeof x !== 'string') return null;
    const t = x.normalize('NFKC').replace(/\s+/g, ' ').trim();
    if (!t || [...t].length > MAX_TAG_LENGTH || /[\u0000-\u001f\u007f]/.test(t)) return null;
    if (!out.includes(t)) out.push(t);
  }
  return out.length > MAX_TAGS ? null : out;
}
export function parseTags(text) {
  try { const v = JSON.parse(text || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; }
}
export const fileLabel = (kind, key, version = '') => KINDS[kind] + (version ? `（${version}）` : '') + (key ? `（${key}調）` : '');
export const fileName = (kind, key, version = '') => fileLabel(kind, key, version) + '.pdf';
// "2026-11-06 2215" in Hong Kong time, used to keep moved copies apart.
export function stamp(now) {
  const t = new Date(now + 8 * 3600 * 1000).toISOString();
  return `${t.slice(0, 10)} ${t.slice(11, 13)}${t.slice(14, 16)}`;
}
export const oldName = (kind, key, now, version = '') => `${fileLabel(kind, key, version)} ${stamp(now)}.pdf`;
export const deletedName = (title, kind, key, now, version = '') => `${folderName(title)}－${fileLabel(kind, key, version)} ${stamp(now)}.pdf`;
// What the member sees when downloading: "奇異恩典－樂譜（G調）.pdf", "奇異恩典－樂譜（簡譜）（G調）.pdf".
export const downloadName = (title, kind, key, version = '') => `${folderName(title)}－${fileName(kind, key, version)}`;

export const MAX_UPLOAD = 20 * 1024 * 1024, MAX_PHOTOS = 10;
export const isPdf = bytes => bytes.length > 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d; // %PDF-
// Phone photos kept in 原檔/: JPEG, PNG, HEIC/HEIF, WebP.
export function imageType(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { mime: 'image/png', ext: 'png' };
  const tag = String.fromCharCode(...bytes.slice(4, 12));
  if (/^ftyp(heic|heix|mif1|msf1|hevc)/.test(tag)) return { mime: 'image/heic', ext: 'heic' };
  if (String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}
// RFC 6266 / 5987 header for non-ASCII names.
export function disposition(type, name) {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

// ---- 歌詞 ----
// Plain text the 同工 can edit: 「[主歌 Verse 1]」 starts a section, an empty line starts the next slide.
export const MAX_LYRICS = 8000, CREDITS = ['words', 'music', 'arranger', 'translator', 'hymnal', 'hymnal_no', 'year', 'copyright'];
const HEADING = /^\[([^\[\]]{1,40})\]$/, INFERRED = /\s*[（(]推斷[）)]$/;
// Names and notes of 歌詞 are only shown, never matched, so full-width 標點（） stay as typed.
export const MAX_LABEL = 40;
export function cleanText(s, max) {
  if (typeof s !== 'string') return '';
  const t = s.normalize('NFC').replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim();
  return t.length > max ? null : t;
}
export function cleanLyrics(s) {
  if (typeof s !== 'string') return null;
  const t = s.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').split('\n').map(l => l.replace(/[ \u3000]+$/, '')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return t && t.length <= MAX_LYRICS && lyricSearch(t) ? t : null;
}
export function parseLyrics(body) {
  const sections = [];
  let now = null;
  for (const line of String(body).split('\n')) {
    const h = HEADING.exec(line.trim());
    if (h) { now = { name: h[1].replace(INFERRED, '').trim(), inferred: INFERRED.test(h[1]), slides: [] }; now.open = false; sections.push(now); continue; }
    if (!line.trim()) { if (now) now.open = false; continue; }
    if (!now) { now = { name: '', inferred: false, slides: [], open: false }; sections.push(now); }
    if (!now.open) { now.slides.push([]); now.open = true; }
    now.slides.at(-1).push(line.trim());
  }
  return sections.map(({ name, inferred, slides }) => ({ name, inferred, slides }));
}
// 祢／你, 祂／他, 爲／為… count as the same character when searching.
const SAME = { 祢: '你', 袮: '你', 妳: '你', 祂: '他', 爲: '為', 裏: '裡', 着: '著', 衆: '眾', 啓: '啟', 恒: '恆', 惟: '唯', 哪: '那' };
export const lyricForm = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '').replace(/[祢袮妳祂爲裏着衆啓恒惟哪]/g, c => SAME[c]);
export const lyricSearch = body => lyricForm(String(body).split('\n').filter(l => !HEADING.test(l.trim())).join(''));
export function cleanSequence(list) {
  if (!Array.isArray(list) || list.length > 40) return null;
  const out = list.map(x => typeof x === 'string' ? x.normalize('NFC').replace(/\s+/g, ' ').trim() : null);
  return out.every(x => x && x.length <= 40) ? out : null;
}
export function cleanCredits(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const out = {};
  for (const k of CREDITS) { const v = typeof o[k] === 'string' ? o[k].normalize('NFC').replace(/\s+/g, ' ').trim() : ''; if (v.length > 400) return null; if (v) out[k] = v; }
  return out;
}
