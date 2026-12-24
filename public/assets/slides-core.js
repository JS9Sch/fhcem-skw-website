// 詩歌簡報: how 歌詞 become slides, the built-in backgrounds and the PPTX file. No lyrics are kept here.
// Used by /members/app.js (window.slidesCore) and by scripts/slides.test.mjs.
// 微軟正黑體 lines are 1.33 × their size apart: four lines of 66 pt fill BOX.
// Sizes are points on a 16:9 PowerPoint slide of 960 × 540 pt (13.333 × 7.5 inches).
globalThis.slidesCore = (() => {
const LINES = 4, MIN_SIZE = 32, FONT = 'Microsoft JhengHei'; // 微軟正黑體
const BOX = { x: 43, y: 38, w: 874, h: 366 }, FOOT = { x: 43, y: 414, w: 770, h: 104, size: 14 }, COUNT = { x: 817, y: 490, w: 100, h: 28, size: 14 };

// ---- text → slides ----
// Width of a line in em: Chinese characters and full-width marks 1, the rest about half.
const width = line => [...line].reduce((n, c) => n + (c.codePointAt(0) >= 0x2e80 ? 1 : c === ' ' ? 0.32 : /[A-ZMWmw]/.test(c) ? 0.72 : 0.56), 0);
// An empty line starts the next slide; a slide of more than four lines is divided evenly (5 → 3 + 2).
function pagesOf(text) {
  const pages = String(text).split(/\n\s*\n/).map(p => p.split('\n').map(l => l.trim()).filter(Boolean)).filter(p => p.length);
  return pages.flatMap(p => {
    const parts = Math.ceil(p.length / LINES), out = [];
    for (let i = 0, left = parts; left; left--) { const n = Math.ceil((p.length - i) / left); out.push(p.slice(i, i + n)); i += n; }
    return out;
  });
}
const sectionText = s => s.slides.map(x => x.join('\n')).join('\n\n');
// The sections in the order they are sung, repeats included. 前奏 and 間奏 have no words and make no slide.
function blocksOf(lyric) {
  const sung = lyric.sequence.flatMap(name => lyric.sections.filter(s => s.name === name));
  return (sung.length ? sung : lyric.sections).filter(s => s.slides.length).map(s => ({ name: s.name, text: sectionText(s) }));
}
// One size for the whole song: as asked, or smaller when its longest line would not fit on one line.
function sizeFor(pages, size) {
  const longest = Math.max(1, ...pages.flat().map(width));
  return Math.max(MIN_SIZE, Math.min(size, Math.floor(BOX.w / longest)));
}
const LANGUAGES = ['國語', '粵語'];
function footer(title, label, c) {
  const book = [c.hymnal, c.hymnal_no].filter(Boolean).join('，'), who = c.words && c.words === c.music ? [`曲、詞：${c.words}`] : [c.music && `曲：${c.music}`, c.words && `詞：${c.words}`];
  const own = c.copyright || '';
  return [`《${title}》${LANGUAGES.includes(label) ? `［${label}］` : ''}`, book && `詩集：${book}`, [...who, c.translator && `譯：${c.translator}`].filter(Boolean).join('　'),
    own && (/版權|copyright|©|公有領域|public domain/i.test(own) ? own : `版權：${own}`)].filter(Boolean);
}
// Every slide of the deck, in order; at = its place in the deck, n of `of` = its place in the song.
// item: {title, label, credits, blocks, bg, shade}.
function deckOf(items, size) {
  return items.flatMap((item, song) => {
    const pages = item.blocks.flatMap((b, block) => pagesOf(b.text).map(lines => ({ block, name: b.name, lines }))), title = item.title, fit = sizeFor(pages.map(p => p.lines), size), foot = footer(item.title, item.label, item.credits);
    return pages.map((p, i) => ({ ...p, song, title, size: fit, foot, n: i + 1, of: pages.length }));
  }).map((p, i) => ({ ...p, at: i + 1 }));
}

// ---- backgrounds, drawn here so no picture licence is needed ----
const hills = (g, w, h, top, height, seed, colour) => {
  g.fillStyle = colour; g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w; x += w / 160) { const t = x / w * Math.PI * 2; g.lineTo(x, h * top - h * height * (0.5 + 0.28 * Math.sin(t * 0.8 + seed) + 0.16 * Math.sin(t * 1.9 + seed * 2.3) + 0.06 * Math.sin(t * 4.3 + seed * 3.7))); }
  g.lineTo(w, h); g.fill();
};
const sky = (g, w, h, stops) => { const f = g.createLinearGradient(0, 0, 0, h); stops.forEach(([at, c]) => f.addColorStop(at, c)); g.fillStyle = f; g.fillRect(0, 0, w, h); };
const glow = (g, w, h, x, y, r, colour) => { const f = g.createRadialGradient(w * x, h * y, 0, w * x, h * y, w * r); f.addColorStop(0, colour); f.addColorStop(1, colour.replace(/[\d.]+\)$/, '0)')); g.fillStyle = f; g.fillRect(0, 0, w, h); };
const BACKGROUNDS = [
  { id: 'night', name: '夜空', draw(g, w, h) { sky(g, w, h, [[0, '#0B1530'], [0.6, '#1C3358'], [1, '#2B4A70']]); glow(g, w, h, 0.82, 0.62, 0.42, 'rgba(120,160,205,.30)'); hills(g, w, h, 0.86, 0.2, 1.1, '#13233F'); hills(g, w, h, 0.95, 0.16, 3.4, '#0A1429'); } },
  { id: 'dawn', name: '晨光', draw(g, w, h) { sky(g, w, h, [[0, '#2A2140'], [0.45, '#5A3550'], [0.72, '#84443A'], [1, '#8E4E34']]); glow(g, w, h, 0.78, 0.74, 0.3, 'rgba(255,180,100,.18)'); hills(g, w, h, 0.84, 0.16, 2.2, '#4A2636'); hills(g, w, h, 0.93, 0.18, 5.1, '#251526'); } },
  { id: 'green', name: '青山', draw(g, w, h) { sky(g, w, h, [[0, '#12352E'], [1, '#2F6656']]); hills(g, w, h, 0.78, 0.24, 0.4, '#235246'); hills(g, w, h, 0.87, 0.2, 2.8, '#183F36'); hills(g, w, h, 0.97, 0.18, 4.6, '#0D2822'); } },
  { id: 'wine', name: '深紅', draw(g, w, h) { sky(g, w, h, [[0, '#4A0E16'], [1, '#2A080D']]); glow(g, w, h, 0.85, 0.15, 0.6, 'rgba(190,60,60,.32)'); } },
  { id: 'black', name: '純黑', solid: '000000', draw(g, w, h) { g.fillStyle = '#000000'; g.fillRect(0, 0, w, h); } },
  { id: 'paper', name: '米白', draw(g, w, h) { sky(g, w, h, [[0, '#F7F3EA'], [1, '#EBE3D3']]); glow(g, w, h, 0.9, 0.95, 0.5, 'rgba(214,190,150,.35)'); } },
];
const SHADES = [['淺', 0.3], ['中', 0.5], ['深', 0.65], ['不調暗', 0]]; // how much a chosen photo is darkened behind white words
const cover = (g, w, h, image) => { const s = Math.max(w / image.width, h / image.height); g.drawImage(image, (w - image.width * s) / 2, (h - image.height * s) / 2, image.width * s, image.height * s); };

// ---- colours for the words, suggested from the background behind them ----
// The background is read as a small grid (COLS × ROWS, one cell = 10 × 10 pt). Contrast is the perceived kind
// (light words on a middle blue read far better than dark ones, which the plain WCAG ratio gets wrong), taken
// where the words really stand: `hard` for the hardest tenth of the cells, `mid` for the usual one. 0–100.
// bare = good enough without a shadow, hard / mid = the least that will do; the credits are small and want more.
const COLS = 96, ROWS = 54, WORDS = { bare: 58, hard: 48, mid: 40 }, CREDITS = { bare: 64, hard: 58, mid: 52 };
const rgbOf = hex => [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
const tone = (r, g, b) => { const y = 0.2126729 * (r / 255) ** 2.4 + 0.7151522 * (g / 255) ** 2.4 + 0.072175 * (b / 255) ** 2.4; return y < 0.022 ? y + (0.022 - y) ** 1.414 : y; };
// Signed: above 0 when words of tone t read on a background of tone b, in the way (light or dark words) asked for.
const reads = (t, b, light) => Math.max(0, light ? (t ** 0.62 - b ** 0.65) * 114 - 2.7 : (b ** 0.56 - t ** 0.57) * 114 - 2.7);
// OKLCH, so that tints and shades of a hue look equally light; the chroma is lowered until sRGB can show it.
const hexOf = (l, c, h) => {
  for (; ; c -= 0.005) {
    const a = Math.max(0, c) * Math.cos(h * Math.PI / 180), b = Math.max(0, c) * Math.sin(h * Math.PI / 180), L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3, M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S];
    if (c <= 0 || rgb.every(v => v > -0.001 && v < 1.001)) return rgb.map(v => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0'); }).join('').toUpperCase();
  }
};
const labOf = (r, g, b) => {
  const f = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; [r, g, b] = [f(r), f(g), f(b)];
  const L = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), M = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), S = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * L + 0.793617785 * M - 0.0040720468 * S, 1.9779984951 * L - 2.428592205 * M + 0.4505937099 * S, 0.0259040371 * L + 0.7827717662 * M - 0.808675766 * S];
};
const HUES = [[15, '粉紅'], [48, '紅'], [78, '橙'], [115, '黃'], [165, '綠'], [215, '青'], [282, '藍'], [328, '紫'], [361, '粉紅']], hueName = (h, dark) => dark && h >= 48 && h < 115 ? '啡' : HUES.find(([to]) => h < to)[1];
const apart = (a, b) => Math.abs((a - b + 540) % 360 - 180);
// The one or two main hues of a background, strongest first; none when it is close to grey.
function huesOf({ data }) {
  const bins = new Array(36).fill(0); let all = 0;
  for (let i = 0; i < data.length; i += 4) { const [, a, b] = labOf(data[i], data[i + 1], data[i + 2]), c = Math.hypot(a, b); if (c > 0.015) { bins[Math.floor((Math.atan2(b, a) * 180 / Math.PI + 360) % 360 / 10)] += c; all += c; } }
  if (all / (data.length / 4) < 0.015) return [];
  const smooth = bins.map((n, i) => n + 0.7 * (bins[(i + 1) % 36] + bins[(i + 35) % 36])), order = smooth.map((n, i) => [n, i * 10 + 5]).sort((a, b) => b[0] - a[0]), second = order.find(([n, h]) => n > order[0][0] * 0.3 && apart(h, order[0][1]) >= 50);
  return [order[0][1], ...(second ? [second[1]] : [])];
}
// Where the words of a song stand: as wide as its longest line and as high as its fullest slide; the credits and the number at the foot.
function zonesOf(pages, align) {
  const size = pages[0]?.size || 54, w = pages.length ? Math.min(BOX.w, Math.max(...pages.flatMap(p => p.lines.map(width))) * size) : BOX.w, h = pages.length ? Math.min(BOX.h, Math.max(...pages.map(p => p.lines.length)) * size * 1.33) : BOX.h;
  const foot = pages[0]?.foot || [], fw = Math.min(FOOT.w, Math.max(10, ...foot.map(width)) * FOOT.size), fh = Math.min(FOOT.h, Math.max(1, foot.reduce((n, l) => n + Math.ceil(width(l) * FOOT.size / FOOT.w), 0)) * FOOT.size * 1.33);
  return { words: [{ x: align === 'center' ? BOX.x + (BOX.w - w) / 2 : BOX.x, y: BOX.y, w, h }], foot: [{ x: FOOT.x, y: FOOT.y + FOOT.h - fh, w: fw, h: fh }, { x: COUNT.x + COUNT.w - 40, y: COUNT.y + 8, w: 40, h: 20 }] };
}
// Tones in a zone, sorted: as it is, and as a soft dark or light shadow round the letters leaves it.
function tonesOf({ data }, zones) {
  const plain = [], dark = [], light = [];
  for (const z of zones) for (let y = Math.floor(z.y / 10); y < Math.min(ROWS, Math.ceil((z.y + z.h) / 10)); y++) for (let x = Math.floor(z.x / 10); x < Math.min(COLS, Math.ceil((z.x + z.w) / 10)); x++) {
    const i = (y * COLS + x) * 4, [r, g, b] = [data[i], data[i + 1], data[i + 2]]; plain.push(tone(r, g, b)); dark.push(tone(r * 0.7, g * 0.7, b * 0.7)); light.push(tone(r * 0.7 + 76, g * 0.7 + 76, b * 0.7 + 76));
  }
  return [plain, dark, light].map(l => l.sort((a, b) => a - b));
}
// How a colour does in a zone. shadow = 'auto' adds one only when the colour needs it.
function judge([plain, dark, light], hex, want, shadow = 'auto') {
  const t = tone(...rgbOf(hex)), at = (l, q) => l[Math.round((l.length - 1) * q)], up = t > at(plain, 0.5), hard = l => reads(t, at(l, up ? 0.9 : 0.1), up), mid = reads(t, at(plain, 0.5), up), bare = hard(plain);
  const add = shadow === 'on' || (shadow === 'auto' && bare < want.bare), got = add ? hard(up ? dark : light) : bare;
  return { shadow: add, up, score: Math.min(got, 90) * (add ? 0.75 : 1) + mid, clear: got >= want.hard && mid >= want.mid };
}
// Everything a song needs: {ink, shadow, foot, footShadow, clear, inks: [{name, hex, shadow}]}. ink and shadow = the maker's own choice, if any.
function coloursFor(grid, pages, { align = 'left', ink, shadow = 'auto' } = {}) {
  const zones = zonesOf(pages, align), words = tonesOf(grid, zones.words), foot = tonesOf(grid, zones.foot), [h, h2] = huesOf(grid);
  const light = (hue, c = 0.075) => ({ name: '淺' + hueName(hue), hex: hexOf(0.91, c, hue) }), deep = (hue, c = 0.085) => ({ name: '深' + hueName(hue, true), hex: hexOf(0.29, c, hue) }), white = { name: '白', hex: 'FFFFFF' }, black = { name: '墨黑', hex: '1A1918' };
  const own = h === undefined ? [] : [light(h), deep(h), light((h + 180) % 360, 0.1), deep((h + 180) % 360)], other = h2 === undefined ? [] : [light(h2), deep(h2)];
  const all = [white, black, ...own, { name: '金黃', hex: 'FFD66B' }, ...other, { name: '米黃', hex: 'FFF1CF' }, { name: '深紅', hex: '7A0F16' }, { name: '深藍', hex: '14305A' }, { name: '淺藍', hex: 'CFE4FF' }, { name: '淺綠', hex: 'D2F0C8' }, { name: '深綠', hex: '12402F' }].map(c => ({ ...c, ...judge(words, c.hex, WORDS) }));
  const first = [...all.slice(0, 2)].sort((a, b) => b.score - a.score)[0], far = (a, b) => { const [p, q] = [a, b].map(x => labOf(...rgbOf(x.hex))); return Math.hypot(...p.map((v, i) => v - q[i])) > 0.045 && a.name !== b.name; }, inks = [first];
  // colours of the same kind (light or dark) as the first one, one of the other kind when it also reads well, then the best of the rest
  const take = (list, most) => { for (const c of list) if (inks.length < most && inks.every(x => far(c, x))) inks.push(c); }, good = all.filter(c => c.clear), kin = good.filter(c => c.up === first.up), rest = good.filter(c => c.up !== first.up);
  take(kin, rest.length ? 5 : 6); take(rest, 6); take(all.filter(c => !c.clear).sort((a, b) => b.score - a.score), 4);
  const hex = ink || first.hex, mine = judge(words, hex, WORDS, shadow), same = judge(foot, hex, CREDITS, shadow);
  // the credits keep the colour of the words unless another one is plainly easier to read down there
  const small = [white, ...own.filter(c => c.name[0] === '深').slice(0, 1), black].map(c => ({ ...c, ...judge(foot, c.hex, CREDITS, shadow) })), best = Math.max(...small.map(c => c.score)), low = same.clear && same.score > best - 25 ? { hex, ...same } : small.filter(c => c.score > best - 8).sort((a, b) => (b.name[0] === '深') - (a.name[0] === '深') || b.score - a.score)[0];
  return { ink: hex, shadow: mine.shadow, clear: mine.clear, foot: low.hex, footShadow: low.shadow, inks: inks.map(({ name, hex, shadow }) => ({ name, hex, shadow })) };
}
// The shadow: soft and close to the letters, dark behind light words and light behind dark ones. Sizes in points.
const shadowOf = (hex, small) => ({ colour: tone(...rgbOf(hex)) > 0.3 ? '000000' : 'FFFFFF', blur: small ? 4 : 8, down: small ? 0.5 : 1.5, alpha: 0.85 });

// ---- PPTX ----
// The number at the foot: PowerPoint's own 投影片編號 (a field, right again after slides are added
// or pasted), or the place in the song (plain text: PowerPoint has no field for that), or none.
const NUMBERS = [['auto', '自動'], ['song', '每首歌'], ['none', '不顯示']];
const numberOf = (p, number) => number === 'none' ? '' : number === 'song' ? `${p.n} / ${p.of}` : String(p.at);
// slides: deckOf(); looks: per song {data: JPEG data URL, solid?, ink, shadow, foot, footShadow}. Made for Microsoft PowerPoint:
// each song is a section, and the words are plain text boxes that carry their own font, size and colour, so
// another deck's theme does not move or recolour them. The background is there twice, with one copy of the
// picture: as the slide's own (設定背景格式), which PowerPoint drops when a slide is pasted with 使用目的地佈景主題,
// and as a full-slide rectangle 「背景」 over it, which stays. Its 填滿 has the same choices.
async function pptx(PptxGenJS, JSZip, { slides, looks, title, align = 'left', number = 'auto', type = 'blob' }) {
  const deck = new PptxGenJS(), inch = b => ({ x: b.x / 72, y: b.y / 72, w: b.w / 72, h: b.h / 72 }), base = { fontFace: FONT, lang: 'zh-HK', margin: 0, fit: 'none', isTextBox: true };
  deck.layout = 'LAYOUT_WIDE'; deck.title = title; deck.author = deck.company = '信望愛福音會筲箕灣堂'; deck.subject = '詩歌簡報'; deck.theme = { headFontFace: FONT, bodyFontFace: FONT };
  const para = lines => lines.map((text, i) => ({ text, options: { breakLine: i < lines.length - 1 } }));
  const sections = new Map();
  for (const s of slides) {
    if (!sections.has(s.song)) { sections.set(s.song, `${sections.size + 1}. ${s.title}`); deck.addSection({ title: sections.get(s.song) }); }
    const page = deck.addSlide({ sectionTitle: sections.get(s.song) }), { data, ink, foot = ink, solid } = looks[s.song];
    page.background = solid ? { color: solid } : { data };
    page.addText(para(s.lines), { ...base, ...inch(BOX), fontSize: s.size, bold: true, color: ink, align, valign: 'top', lineSpacingMultiple: 1, objectName: '歌詞' });
    page.addText(para(s.foot), { ...base, ...inch(FOOT), fontSize: FOOT.size, color: foot, align: 'left', valign: 'bottom', objectName: '詩歌資料' });
    if (number !== 'none') page.addText(number === 'auto' ? `[[${s.at}]]` : numberOf(s, number), { ...base, ...inch(COUNT), fontSize: COUNT.size, color: foot, align: 'right', valign: 'bottom', objectName: '頁數' });
  }
  // PptxGenJS writes the picture once per slide and calls every one PNG; keep one copy of each, named for what it is.
  const zip = await JSZip.loadAsync(await deck.write({ outputType: 'arraybuffer' })), kept = new Map(), same = new Map();
  for (const name of Object.keys(zip.files).filter(n => /^ppt\/media\/.+\./.test(n))) {
    const bytes = await zip.file(name).async('base64');
    if (kept.has(bytes)) { same.set(name.slice(4), kept.get(bytes)); zip.remove(name); continue; }
    const jpeg = bytes.startsWith('/9j/') ? name.replace(/\.\w+$/, '.jpeg') : name;
    if (jpeg !== name) { zip.file(jpeg, bytes, { base64: true }); zip.remove(name); same.set(name.slice(4), jpeg.slice(4)); }
    kept.set(bytes, jpeg.slice(4));
  }
  for (const name of Object.keys(zip.files).filter(n => /^ppt\/slides\/_rels\/.+\.rels$/.test(n))) zip.file(name, (await zip.file(name).async('string')).replace(/\.\.\/(media\/[^"]+)/g, (all, file) => same.has(file) ? '../' + same.get(file) : all));
  // It also lists parts that are not in the file and leaves the theme without a Chinese font.
  const types = '[Content_Types].xml', theme = 'ppt/theme/theme1.xml', edit = async (name, change) => zip.file(name, change(await zip.file(name).async('string')));
  await edit(types, x => (/Extension="jpeg"/.test(x) ? x : x.replace(/(<Types[^>]*>)/, '$1<Default Extension="jpeg" ContentType="image/jpeg"/>')).replace(/<Override PartName="\/([^"]+)"[^>]*\/>/g, (all, part) => zip.file(part) ? all : ''));
  await edit(theme, x => x.replace(/(<a:(?:major|minor)Font><a:latin [^>]*\/>)<a:ea typeface=""\/>/g, `$1<a:ea typeface="${FONT}"/>`));
  // The number becomes PowerPoint's 投影片編號 field, in an ordinary text box so that it keeps its place when pasted.
  if (number === 'auto') for (const name of slideNames(zip)) await edit(name, x => x.replace(/<a:r>((?:(?!<\/a:r>).)*)<a:t>\[\[(\d+)\]\]<\/a:t><\/a:r>(?!.*\[\[)/s, '<a:fld id="{F7021451-1387-4CA6-816F-3879F97B5CBC}" type="slidenum">$1<a:t>$2</a:t></a:fld>'));
  // The shadow, a text effect PowerPoint can change; it belongs right after the colour of the letters.
  const effect = (hex, small) => { const q = shadowOf(hex, small); return `<a:effectLst><a:outerShdw blurRad="${q.blur * 12700}" dist="${q.down * 12700}" dir="5400000" algn="ctr" rotWithShape="0"><a:srgbClr val="${q.colour}"><a:alpha val="${q.alpha * 100000}"/></a:srgbClr></a:outerShdw></a:effectLst>`; };
  for (const [i, s] of slides.entries()) {
    const { ink, foot = ink, shadow, footShadow } = looks[s.song]; if (!shadow && !footShadow) continue;
    await edit(`ppt/slides/slide${i + 1}.xml`, x => x.replace(SHAPE, sp => { const words = named(sp, '歌詞'), on = words ? shadow : footShadow && (named(sp, '詩歌資料') || named(sp, '頁數')); return on ? sp.replace(/(<a:rPr\b[^>]*>\s*<a:solidFill>[\s\S]*?<\/a:solidFill>)/g, `$1${effect(words ? ink : foot, !words)}`) : sp; }));
  }
  const sheet = fill => `<p:sp><p:nvSpPr><p:cNvPr id="9001" name="背景"><a:extLst><a:ext uri="{C183D7F6-B498-43B3-948B-1728B52AA6E4}"><adec:decorative xmlns:adec="http://schemas.microsoft.com/office/drawing/2017/decorative" val="1"/></a:ext></a:extLst></p:cNvPr><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noMove="1" noResize="1"/></p:cNvSpPr><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="12192000" cy="6858000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fill}<a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="zh-HK"/></a:p></p:txBody></p:sp>`;
  for (const name of slideNames(zip)) await edit(name, x => x.replace('</p:grpSpPr>', all => all + sheet(/<p:bgPr>(<a:(blipFill|solidFill)[\s\S]*?<\/a:\2>)/.exec(x)[1])));
  noFolders(zip);
  return zip.generateAsync({ type, compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
}
// JSZip adds folder entries when it writes a file; they can stop a deck from opening in the cloud.
const noFolders = zip => { for (const name of Object.keys(zip.files)) if (zip.files[name].dir) delete zip.files[name]; };
const SHAPE = /<p:sp\b[^>]*>[\s\S]*?<\/p:sp>/g, named = (sp, name) => /<p:cNvPr\b[^>]*\bname="([^"]*)"/.exec(sp)?.[1] === name;
const slideNames = zip => Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n));

// ---- 1 / 7 again after the slides were changed or pasted in PowerPoint ----
// PowerPoint has no field for the place in a song, so this rewrites the 「頁數」 boxes of a finished deck and
// touches nothing else. Slides next to each other with the same first credit line are one song; hidden slides do not count.
async function renumber(JSZip, file, type = 'blob') {
  const zip = await JSZip.loadAsync(file), read = name => zip.file(name)?.async('string'), pres = await read('ppt/presentation.xml'), rels = await read('ppt/_rels/presentation.xml.rels');
  if (!pres || !rels) throw new Error('not_pptx');
  const target = new Map([...rels.matchAll(/<Relationship\b[^>]*>/g)].map(([t]) => [/\bId="([^"]+)"/.exec(t)?.[1], /\bTarget="([^"]+)"/.exec(t)?.[1]]));
  const order = [...(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/.exec(pres)?.[0] || '').matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)].map(m => target.get(m[1])).map(t => t?.startsWith('/') ? t.slice(1) : 'ppt/' + t);
  const runs = []; let last = null;
  for (const name of order) {
    const xml = await read(name), shapes = xml?.match(SHAPE) || [], foot = shapes.find(s => named(s, '詩歌資料')), song = foot && [.../<a:p>[\s\S]*?<\/a:p>/.exec(foot)[0].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(m => m[1]).join('').trim();
    if (xml && /<p:sld\b[^>]*\bshow="0"/.test(xml)) continue;
    if (!song || !shapes.some(s => named(s, '頁數'))) { last = null; continue; }
    if (last?.song !== song) runs.push(last = { song, pages: [] });
    last.pages.push([name, xml]);
  }
  const tag = (x, t) => new RegExp(`<a:${t}\\b[^>]*/>|<a:${t}\\b[^>]*>[\\s\\S]*?</a:${t}>`).exec(x)?.[0] || '';
  for (const { pages } of runs) pages.forEach(([name, xml], i) => zip.file(name, xml.replace(SHAPE, sp => !named(sp, '頁數') ? sp : sp.replace(/<a:p>([\s\S]*?)<\/a:p>/, (all, p) => `<a:p>${/^\s*<a:pPr/.test(p) ? tag(p, 'pPr') : ''}<a:r>${tag(p, 'rPr')}<a:t>${i + 1} / ${pages.length}</a:t></a:r>${tag(p, 'endParaRPr')}</a:p>`))));
  noFolders(zip);
  return { songs: runs.length, pages: runs.reduce((n, r) => n + r.pages.length, 0), file: runs.length ? await zip.generateAsync({ type, compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }) : null };
}
return { NUMBERS, numberOf, COLS, ROWS, coloursFor, shadowOf, renumber, BOX, FOOT, COUNT, BACKGROUNDS, SHADES, cover, width, pagesOf, blocksOf, sectionText, sizeFor, footer, deckOf, pptx };
})();
