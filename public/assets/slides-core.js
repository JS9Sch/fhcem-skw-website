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
// Every slide of the deck, in order. item: {title, label, credits, blocks, bg, shade}.
function deckOf(items, size) {
  return items.flatMap((item, song) => {
    const pages = item.blocks.flatMap((b, block) => pagesOf(b.text).map(lines => ({ block, name: b.name, lines }))), fit = sizeFor(pages.map(p => p.lines), size), foot = footer(item.title, item.label, item.credits);
    return pages.map((p, i) => ({ ...p, song, size: fit, foot, n: i + 1, of: pages.length }));
  });
}

// ---- backgrounds, drawn here so no picture licence is needed ----
const hills = (g, w, h, top, height, seed, colour) => {
  g.fillStyle = colour; g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w; x += w / 160) { const t = x / w * Math.PI * 2; g.lineTo(x, h * top - h * height * (0.5 + 0.28 * Math.sin(t * 0.8 + seed) + 0.16 * Math.sin(t * 1.9 + seed * 2.3) + 0.06 * Math.sin(t * 4.3 + seed * 3.7))); }
  g.lineTo(w, h); g.fill();
};
const sky = (g, w, h, stops) => { const f = g.createLinearGradient(0, 0, 0, h); stops.forEach(([at, c]) => f.addColorStop(at, c)); g.fillStyle = f; g.fillRect(0, 0, w, h); };
const glow = (g, w, h, x, y, r, colour) => { const f = g.createRadialGradient(w * x, h * y, 0, w * x, h * y, w * r); f.addColorStop(0, colour); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(0, 0, w, h); };
const BACKGROUNDS = [
  { id: 'night', name: '夜空', ink: 'FFFFFF', draw(g, w, h) { sky(g, w, h, [[0, '#0B1530'], [0.6, '#1C3358'], [1, '#2B4A70']]); glow(g, w, h, 0.82, 0.62, 0.42, 'rgba(120,160,205,.30)'); hills(g, w, h, 0.86, 0.2, 1.1, '#13233F'); hills(g, w, h, 0.95, 0.16, 3.4, '#0A1429'); } },
  { id: 'dawn', name: '晨光', ink: 'FFFFFF', draw(g, w, h) { sky(g, w, h, [[0, '#2A2140'], [0.45, '#5A3550'], [0.72, '#84443A'], [1, '#8E4E34']]); glow(g, w, h, 0.78, 0.74, 0.3, 'rgba(255,180,100,.18)'); hills(g, w, h, 0.84, 0.16, 2.2, '#4A2636'); hills(g, w, h, 0.93, 0.18, 5.1, '#251526'); } },
  { id: 'green', name: '青山', ink: 'FFFFFF', draw(g, w, h) { sky(g, w, h, [[0, '#12352E'], [1, '#2F6656']]); hills(g, w, h, 0.78, 0.24, 0.4, '#235246'); hills(g, w, h, 0.87, 0.2, 2.8, '#183F36'); hills(g, w, h, 0.97, 0.18, 4.6, '#0D2822'); } },
  { id: 'wine', name: '深紅', ink: 'FFFFFF', draw(g, w, h) { sky(g, w, h, [[0, '#4A0E16'], [1, '#2A080D']]); glow(g, w, h, 0.85, 0.15, 0.6, 'rgba(190,60,60,.32)'); } },
  { id: 'black', name: '純黑', ink: 'FFFFFF', draw(g, w, h) { g.fillStyle = '#000000'; g.fillRect(0, 0, w, h); } },
  { id: 'paper', name: '米白', ink: '1A1918', draw(g, w, h) { sky(g, w, h, [[0, '#F7F3EA'], [1, '#EBE3D3']]); glow(g, w, h, 0.9, 0.95, 0.5, 'rgba(214,190,150,.35)'); } },
];
const SHADES = [['淺', 0.3], ['中', 0.5], ['深', 0.65]]; // how much a chosen photo is darkened behind white words
const cover = (g, w, h, image) => { const s = Math.max(w / image.width, h / image.height); g.drawImage(image, (w - image.width * s) / 2, (h - image.height * s) / 2, image.width * s, image.height * s); };

// ---- PPTX ----
// slides: deckOf(); looks: per song {data: JPEG data URL, ink}. The background is an ordinary
// picture on each slide, so it stays when a slide is pasted into another deck with its own theme.
async function pptx(PptxGenJS, JSZip, { slides, looks, title, align = 'left', type = 'blob' }) {
  const deck = new PptxGenJS(), inch = b => ({ x: b.x / 72, y: b.y / 72, w: b.w / 72, h: b.h / 72 }), base = { fontFace: FONT, lang: 'zh-HK', margin: 0, fit: 'none' };
  deck.layout = 'LAYOUT_WIDE'; deck.title = title; deck.author = deck.company = '信望愛福音會筲箕灣堂'; deck.subject = '詩歌簡報'; deck.theme = { headFontFace: FONT, bodyFontFace: FONT };
  const para = lines => lines.map((text, i) => ({ text, options: { breakLine: i < lines.length - 1 } }));
  for (const s of slides) {
    const page = deck.addSlide(), { data, ink } = looks[s.song];
    page.background = { color: ink === 'FFFFFF' ? '000000' : 'FFFFFF' };
    page.addImage({ data, x: 0, y: 0, w: 960 / 72, h: 540 / 72, altText: '背景' });
    page.addText(para(s.lines), { ...base, ...inch(BOX), fontSize: s.size, bold: true, color: ink, align, valign: 'top', lineSpacingMultiple: 1, objectName: '歌詞' });
    page.addText(para(s.foot), { ...base, ...inch(FOOT), fontSize: FOOT.size, color: ink, align: 'left', valign: 'bottom', objectName: '詩歌資料' });
    page.addText(`${s.n} / ${s.of}`, { ...base, ...inch(COUNT), fontSize: COUNT.size, color: ink, align: 'right', valign: 'bottom', objectName: '頁數' });
  }
  // PptxGenJS writes the picture once per slide; keep one copy of each.
  const zip = await JSZip.loadAsync(await deck.write({ outputType: 'arraybuffer' })), kept = new Map(), same = new Map();
  for (const name of Object.keys(zip.files).filter(n => /^ppt\/media\/.+\./.test(n))) {
    const bytes = await zip.file(name).async('base64');
    if (kept.has(bytes)) { same.set(name.slice(4), kept.get(bytes)); zip.remove(name); } else kept.set(bytes, name.slice(4));
  }
  for (const name of Object.keys(zip.files).filter(n => /^ppt\/slides\/_rels\/.+\.rels$/.test(n))) zip.file(name, (await zip.file(name).async('string')).replace(/\.\.\/(media\/[^"]+)/g, (all, file) => same.has(file) ? '../' + same.get(file) : all));
  return zip.generateAsync({ type, compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
}
return { BOX, FOOT, COUNT, BACKGROUNDS, SHADES, cover, width, pagesOf, blocksOf, sectionText, sizeFor, footer, deckOf, pptx };
})();
