// 詩歌簡報: from the stored 歌詞 to slides and to a real PPTX (the browser libraries run in node). No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import '../public/assets/slides-core.js';
import { parseLyrics } from '../src/songs-core.js';
import { SLIDE_PHOTOS } from '../site/data/credits.mjs';

const C = globalThis.slidesCore;
const BODY = '[主歌 Verse 1（推斷）]\n第一行\n第二行\n\n第三行\n\n[副歌 Chorus 1]\n一\n二\n三\n四\n五\n\n[附加段 Extra]\n不唱的';
const lyric = (body, sequence) => ({ sections: parseLyrics(body), sequence });
const item = (o = {}) => ({ title: '測試歌', label: '國語', credits: { words: '甲', music: '甲', hymnal: '測試集', hymnal_no: '7', copyright: '某機構' }, blocks: C.blocksOf(lyric(BODY, ['前奏 Intro', '主歌 Verse 1', '副歌 Chorus 1', '間奏 Interlude', '副歌 Chorus 1'])), ...o });

test('sections follow the sung order, repeats are written out, 前奏／間奏 make no slide', () => {
  assert.deepEqual(item().blocks.map(b => b.name), ['主歌 Verse 1', '副歌 Chorus 1', '副歌 Chorus 1']);
  assert.deepEqual(C.blocksOf(lyric(BODY, [])).map(b => b.name), ['主歌 Verse 1', '副歌 Chorus 1', '附加段 Extra'], 'no order given: every section once');
  assert.deepEqual(C.blocksOf(lyric('沒有段落名稱', ['前奏 Intro'])), [{ name: '', text: '沒有段落名稱' }]);
});
test('at most four lines a slide, divided evenly', () => {
  assert.deepEqual(C.pagesOf('一\n二\n三\n四\n五').map(p => p.length), [3, 2]); assert.deepEqual(C.pagesOf('a\n'.repeat(9)).map(p => p.length), [3, 3, 3]);
  assert.deepEqual(C.pagesOf(' 一 \n\n \n二\n\n\n'), [['一'], ['二']]); assert.deepEqual(C.pagesOf(' \n\n'), []);
});
test('one size for a song, from PowerPoint’s own list: smaller for a long line, never under 32 pt', () => {
  assert.equal(C.sizeFor([['十個中文字寬的一行字']], 54), 54); assert.equal(C.sizeFor([['字'.repeat(20)], ['短']], 54), 40); assert.equal(C.sizeFor([['字'.repeat(60)]], 54), 32);
  const deck = C.deckOf([item({ blocks: [{ name: '', text: '短\n\n' + '字'.repeat(20) }] })], { size: 54 }); assert.deepEqual(deck.map(p => p.size), [40, 40]);
  for (let n = 1; n < 40; n++) for (const size of C.SIZES) { const got = C.sizeFor([['字'.repeat(n)]], size); assert.ok(C.SIZES.includes(got) && got <= size && (got === 32 || n * got <= C.BOX.w), `${n} characters at ${size}: ${got}`); }
  const most = C.SIZES.at(-1); assert.ok(most === 72 && 4 * most * C.LINE <= C.BOX.h && C.BOX.y + C.BOX.h <= C.FOOT.y, 'four lines of the largest size stay above the credits');
  assert.deepEqual([58, 66, 20, 200].map(n => C.listed(C.SIZES, n)), [54, 66, 32, 72], 'a size from an older draft becomes one in the list');
});
test('the credits: 18 pt unless another size is asked for, smaller only when they do not fit', () => {
  const small = (credits, ask) => C.deckOf([item({ credits })], { small: ask })[0].small, lines = n => ({ words: '甲', music: '乙', hymnal: '集', copyright: '版權'.repeat(n) });
  assert.equal(small(item().credits), 18); assert.equal(small(item().credits, 14), 14); assert.equal(small(item().credits, 20), 20, 'four lines, the usual number, fit at every size on offer');
  assert.deepEqual([10, 20, 30, 60, 400].map(n => small(lines(n), 20)), [20, 18, 16, 14, 12]);
});
test('size and alignment for the whole deck, or for one song', () => {
  const both = (one, deck) => C.deckOf([item(one), item()], deck).filter(p => p.n === 1).map(p => `${p.size} ${p.align}`);
  assert.deepEqual(both({}, {}), ['60 left', '60 left'], 'as the church usually has them'); assert.deepEqual(both({}, { size: 48, align: 'center' }), ['48 center', '48 center']);
  assert.deepEqual(both({ size: 72, align: 'left' }, { size: 48, align: 'center' }), ['72 left', '48 center']); assert.deepEqual(both({ size: 40 }, { align: 'center' }), ['40 center', '60 center'], 'the rest still follows the deck');
});
test('fonts: for the words of the whole deck or of one song, and for the credits', () => {
  const faces = (one, deck) => C.deckOf([item(one), item()], deck).filter(p => p.n === 1).map(p => `${p.font} ${p.footFont}`);
  assert.deepEqual(faces({}, {}), ['hei hei', 'hei hei'], '微軟正黑體, as before there was a choice'); assert.deepEqual(faces({ font: 'ming' }, { font: 'kai' }), ['ming ming', 'kai kai'], 'credits follow the words'); assert.deepEqual(faces({ font: 'ming' }, { font: 'kai', footFont: 'hei' }), ['ming hei', 'kai hei'], 'or have a font of their own'); assert.deepEqual(faces({ font: 'gone' }, {}), ['hei hei', 'hei hei']);
  const place = font => { const { boxes, size, small } = C.deckOf([item({ font })], {})[0]; return { boxes, size, small }; }; for (const f of C.FONTS) assert.deepEqual(place(f.id), place('hei'), 'another font leaves everything in its place');
});
test('text boxes: where they usually stand, moved for a song or for the deck, never off the slide', () => {
  const at = (deck, o) => C.deckOf([item(o)], deck)[0].boxes, spot = b => [b.x, b.y, b.w, b.h].map(Math.round), usual = at({});
  for (const [k, box] of [['words', C.BOX], ['foot', C.FOOT], ['count', C.COUNT]]) { assert.deepEqual(spot(usual[k]), [box.x, box.y, box.w, box.h], k); assert.deepEqual(spot(at({ align: 'center' })[k]), spot(usual[k]), k + ' centred'); }
  const moved = { words: [100, 40], foot: [0, -20], count: [-30, 0] }; assert.deepEqual([at({ moved }).words.x, at({ moved }).words.y], [143, 66]); assert.deepEqual(at({}, { moved }), at({ moved })); assert.deepEqual(at({ moved }, { moved: {} }), usual, 'a song put back in its usual place'); assert.equal(at({ moved }).foot.y, C.FOOT.y - 20); assert.equal(at({ moved }).count.x, C.COUNT.x - 30);
  let seed = 7; const r = n => (seed = seed * 16807 % 2147483647) % n, far = () => [r(2400) - 1200, r(1600) - 800], tiny = 1e-6;
  for (let i = 0; i < 3000; i++) {
    const words = Array.from({ length: 1 + r(4) }, () => '字'.repeat(1 + r(16))).join('\n'), o = { size: C.SIZES[1 + r(8)], align: ['left', 'center'][r(2)], moved: { words: far(), foot: far(), count: far() }, blocks: [{ name: '', text: words }] }, small = C.SMALL[1 + r(4)], now = at({ small }, o), home = at({ small }, { ...o, moved: {} });
    const kept = Object.fromEntries(Object.entries(now).map(([k, b]) => [k, [b.text.x - home[k].text.x, b.text.y - home[k].text.y]])), again = at({ small }, { ...o, moved: kept }); for (const k in now) assert.ok(Math.abs(again[k].text.x - now[k].text.x) < tiny && Math.abs(again[k].text.y - now[k].text.y) < tiny, 'the place as shown, kept by the page, gives the same place again');
    const turned = { left: 'center', center: 'left' }[o.align], after = at({ small }, { ...o, align: turned, moved: C.realign(C.deckOf([item(o)], { small })[0].need, o.align, turned, o.moved) }).words.text; assert.ok((!o.moved.words[0] || Math.abs(after.x - now.words.text.x) < 1) && Math.abs(after.y - now.words.text.y) < tiny, 'another alignment leaves moved words where they are');
    for (const [k, b] of Object.entries(now)) assert.ok(b.x > -tiny && b.y > -tiny && b.x + b.w < 960 + tiny && b.y + b.h < 540 + tiny && b.text.x > 14 - tiny && b.text.y > 14 - tiny && b.text.x + b.text.w < 946 + tiny && b.text.y + b.text.h < 526 + tiny && b.text.w < b.w + tiny && b.text.h < b.h + tiny, `${k} ${JSON.stringify([o, b])}`);
  }
});
test('credits at the foot, and page numbers for each song', () => {
  assert.deepEqual(C.footer('測試歌', '國語', item().credits), ['《測試歌》［國語］', '詩集：測試集，7', '曲、詞：甲', '版權：某機構']);
  assert.deepEqual(C.footer('歌', '中文', { music: '甲', words: '乙', translator: '丙', copyright: '© 2001 X' }), ['《歌》', '曲：甲　詞：乙　譯：丙', '© 2001 X']); assert.deepEqual(C.footer('歌', '中文', {}), ['《歌》']);
  const deck = C.deckOf([item(), item({ blocks: [] }), item()], { size: 54 }); assert.deepEqual(deck.map(p => `${p.song}:${p.n}/${p.of}`), [1, 2, 3, 4, 5, 6].map(n => `0:${n}/6`).concat([1, 2, 3, 4, 5, 6].map(n => `2:${n}/6`)));
});
test('PPTX: editable text, right font and sizes, one copy of each picture, every link in the file exists', async () => {
  const box = { console, setTimeout, clearTimeout, Promise, Blob, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, navigator: {}, setImmediate }; box.window = box.self = box; vm.createContext(box);
  vm.runInContext(readFileSync(new URL('../public/assets/pptxgen.bundle.js', import.meta.url), 'utf8') + ';this.P=PptxGenJS;this.Z=JSZip', box);
  const looks = ['AAAA', 'BBBB'].map((x, i) => ({ data: 'data:image/jpeg;base64,/9j/' + x, ink: i ? '1A1918' : 'FFFFFF' })), slides = C.deckOf([item({ title: `<A&B> "歌"`, align: 'center' }), item({ size: 48, moved: { words: [100, 40] } })], { size: 54 });
  const zip = await box.Z.loadAsync(await C.pptx(box.P, box.Z, { slides, looks, title: '測試', type: 'uint8array' })), names = Object.keys(zip.files), text = n => zip.file(n).async('string');
  const pages = names.filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)); assert.equal(pages.length, 12); assert.deepEqual([...(await text('[Content_Types].xml')).matchAll(/PartName="\/([^"]+)"/g)].map(m => m[1]).filter(n => !zip.file(n)), [], 'no missing parts'); assert.equal(names.filter(n => /^ppt\/media\/.+\.jpeg$/.test(n)).length, 2); assert.ok(!names.some(n => n.endsWith('/') || /\.png$/.test(n)), 'no folder entries, pictures named for what they are'); assert.match(await text('[Content_Types].xml'), /Extension="jpeg" ContentType="image\/jpeg"/);
  for (const n of names.filter(n => /^ppt\/slides\/_rels\/.+\.rels$/.test(n))) for (const [, to] of (await text(n)).matchAll(/Target="\.\.\/([^"]+)"/g)) assert.ok(zip.file('ppt/' + to), n + ' → ' + to);
  const first = await text('ppt/slides/slide1.xml'), last = await text('ppt/slides/slide12.xml');
  for (const want of ['第一行', '第二行', '&lt;A&amp;B&gt;', 'type="slidenum"', '<a:t>1</a:t></a:fld>', 'typeface="微軟正黑體"', 'sz="5400"', 'algn="ctr"', 'FFFFFF', 'lang="zh-HK"']) assert.ok(first.includes(want), want);
  assert.match(first, /<p:bg><p:bgPr><a:blipFill/, 'the slide’s own background'); assert.ok(!first.includes('<p:pic>')); const deck = await text('ppt/presentation.xml'); assert.ok(deck.includes('name="1. &lt;A&amp;B&gt;') && deck.includes('name="2. 測試歌"') && !deck.includes('Default')); assert.ok(!last.includes('6 / 6') && last.includes('1A1918'));
  assert.ok(last.includes('sz="4800"') && !last.includes('sz="5400"') && !last.includes('algn="ctr"'), 'each song has its own size and alignment'); const off = (x, name) => /<a:off x="(\d+)" y="(\d+)"/.exec(x.slice(x.indexOf(`name="${name}"`))).slice(1).map(n => n / 12700); assert.deepEqual([first, last].map(x => off(x, '歌詞')), [[43, 26], [143, 66]]); assert.deepEqual(off(last, '詩歌資料'), [43, 411]); assert.ok(!first.includes('未核對'));
  const theme = await text('ppt/theme/theme1.xml'), layout = await text('ppt/slideLayouts/slideLayout1.xml'); assert.ok(/<a:theme [^>]*name="詩歌簡報"/.test(theme) && layout.includes('<p:cSld name="詩歌歌詞">') && !(await text('docProps/app.xml')).includes('Office Theme') && deck.includes('<p:notesSz cx="6858000" cy="9144000"/>'), 'names in PowerPoint’s own menus, notes pages of the usual size');
  assert.equal([...first.matchAll(/<a:normAutofit\/>/g)].length, 1); assert.match(first, /name="歌詞"(?:(?!<\/p:sp>).)*<a:normAutofit\/>/s, 'words made longer in PowerPoint shrink'); assert.equal([...first.matchAll(/sz="1800"/g)].length, 2 * 4 + 1 + 1, 'credits and number');
  assert.equal([...first.matchAll(/<a:p>/g)].length, 1 + 1 + 4 + 1, 'the background, the words, four lines of credits and the number');
  // the words are the title of their slide (大綱模式) and the number is PowerPoint's own (頁首及頁尾); the credits stay a plain text box
  const shape = (x, name) => x.match(/<p:sp>[\s\S]*?<\/p:sp>/g).find(y => y.includes(`name="${name}"`)), words = shape(first, '歌詞'), count = shape(first, '頁數'), credits = shape(first, '詩歌資料');
  assert.ok(words.includes('<p:nvPr><p:ph type="title"/></p:nvPr>') && !words.includes('txBox') && count.includes('<p:ph type="sldNum" sz="quarter" idx="12"/>') && !count.includes('txBox') && credits.includes('txBox="1"') && !credits.includes('<p:ph'));
  assert.equal([...words.matchAll(/<a:p>/g)].length, 1); assert.match(words, /<a:t>第一行<\/a:t><\/a:r><a:br><a:rPr [^>]*sz="5400"(?:(?!<a:r>).)*<\/a:br><a:r>(?:(?!<a:t>).)*<a:t>第二行</s, 'one title, a line break between its lines');
  for (const x of [words, count]) for (const [tag] of x.matchAll(/<a:rPr\b[^>]*>/g)) assert.ok(['i="0"', 'u="none"', 'cap="none"', 'spc="0"', 'sz='].every(y => tag.includes(y)), tag);
  assert.ok(/<a:xfrm>/.test(words) && /<a:spcBef><a:spcPts val="0"\/><\/a:spcBef>/.test(words) && [...words.matchAll(/<a:effectLst\/>/g)].length === 3, 'nothing is left for another deck’s master to decide');
  for (const part of ['slideMasters/slideMaster1', 'slideLayouts/slideLayout1']) { const x = await text(`ppt/${part}.xml`); assert.ok(x.includes('<p:ph type="title"/>') && x.includes('<p:ph type="sldNum"') && !x.includes('<p:hf'), part); }
  assert.match(first, /<\/p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="9001" name="背景">/, 'the background that stays when pasted lies behind everything'); assert.equal(new Set([...first.matchAll(/<a:blip r:embed="([^"]+)"/g)].map(m => m[1])).size, 1); assert.equal([...first.matchAll(/<a:blipFill/g)].length, 2);
  const made = async o => { const z = await box.Z.loadAsync(await C.pptx(box.P, box.Z, { slides, looks, title: '測試', type: 'uint8array', ...o })); return [await z.file('ppt/slides/slide1.xml').async('string'), Object.keys(z.files)]; };
  const [song] = await made({ number: 'song' }), [none] = await made({ number: 'none' }); assert.ok(song.includes('1 / 6') && !song.includes('slidenum')); assert.ok(!none.includes('1 / 6') && !none.includes('slidenum'));
  assert.ok(shape(song, '頁數').includes('txBox="1"') && !song.includes('sldNum') && !none.includes('sldNum') && [song, none].every(x => shape(x, '歌詞').includes('<p:ph type="title"/>')), '1 / 6 is plain text');
  // 取代字型 lists the fonts by these names; each is described as PowerPoint does, for a computer that has to stand in for it
  const [mixed, all] = await made({ slides: C.deckOf([item({ font: 'ming' }), item()], { font: 'kai', footFont: 'hei' }), font: 'kai', footFont: 'hei' }), run = (x, name) => [...new Set([...shape(x, name).matchAll(/<a:(latin|ea|cs) (typeface="[^"]*"[^>]*?)\/>/g)].map(m => m[2]))], face = id => { const f = C.fontOf(id); return [`typeface="${f.name}" ${f.about}`]; };
  assert.deepEqual([run(mixed, '歌詞'), run(mixed, '詩歌資料'), run(mixed, '頁數')], [face('ming'), face('hei'), face('hei')]); assert.ok(all.length && !mixed.includes('JhengHei') && !mixed.includes('charset="-122"') && !mixed.includes('charset="0"')); for (const n of ['歌詞', '詩歌資料', '頁數']) assert.deepEqual(run(first, n), face('hei'), n);
  const zipped = await box.Z.loadAsync(await C.pptx(box.P, box.Z, { slides, looks, title: '測試', type: 'uint8array', font: 'kai', footFont: 'hei' })), look = await zipped.file('ppt/theme/theme1.xml').async('string'), fonts = kind => new RegExp(`<a:${kind}Font><a:latin typeface="([^"]+)"[^>]*/><a:ea typeface="([^"]+)"`).exec(look).slice(1); assert.deepEqual([fonts('major'), fonts('minor')], [['標楷體', '標楷體'], ['微軟正黑體', '微軟正黑體']], 'the theme has the fonts of the deck, for words typed on a new slide');
  const [shaded] = await made({ number: 'auto', looks: looks.map(l => ({ ...l, shadow: true, foot: '1A1918', footShadow: false })) }), shapes = shaded.match(/<p:sp>[\s\S]*?<\/p:sp>/g), by = name => shapes.find(x => x.includes(`name="${name}"`));
  assert.equal([...by('歌詞').matchAll(/<\/a:solidFill><a:effectLst><a:outerShdw blurRad="101600" dist="19050" [^>]*><a:srgbClr val="000000"><a:alpha val="85000"\/><\/a:srgbClr><\/a:outerShdw><\/a:effectLst><a:latin /g)].length, 3, 'both lines of the words and the break between them'); assert.ok(!by('詩歌資料').includes('outerShdw') && !by('頁數').includes('outerShdw') && by('頁數').includes('slidenum')); assert.ok(by('詩歌資料').includes('1A1918') && by('頁數').includes('1A1918') && !first.includes('outerShdw'));
  const [black, parts] = await made({ looks: looks.map(l => ({ ...l, solid: '000000' })) }); assert.match(black, /<p:bg><p:bgPr><a:solidFill><a:srgbClr val="000000"/); assert.equal(parts.filter(n => /^ppt\/media\/./.test(n)).length, 0);
  // a darkened photo: the photo as it was, partly see-through over black, so that PowerPoint can still change it
  const [dim, files] = await made({ looks: looks.map(l => ({ ...l, data: looks[0].data, dim: 0.65 })) }), layers = dim.match(/<p:sp>[\s\S]*?<\/p:sp>/g); assert.match(dim, /<p:bg><p:bgPr><a:solidFill><a:srgbClr val="000000"\/><\/a:solidFill><a:effectLst\/><\/p:bgPr>/);
  assert.deepEqual(layers.map(x => /name="([^"]*)"/.exec(x)[1]), ['底色', '背景', '歌詞', '詩歌資料', '頁數']); assert.ok(layers[0].includes('<a:solidFill><a:srgbClr val="000000"/>') && /<a:blip r:embed="rId\d+"><a:alphaModFix amt="35000"\/><\/a:blip>/.test(layers[1])); assert.equal(files.filter(n => /^ppt\/media\/./.test(n)).length, 1, 'one copy, however dark'); assert.ok(!first.includes('底色') && !first.includes('alphaModFix'));
});
// A background as the grid the page makes: paint(x, y) → [r, g, b], x and y in points on the slide.
const grid = paint => { const data = new Uint8ClampedArray(C.COLS * C.ROWS * 4); for (let y = 0; y < C.ROWS; y++) for (let x = 0; x < C.COLS; x++) data.set([...paint(x * 10 + 5, y * 10 + 5), 255], (y * C.COLS + x) * 4); return { data, width: C.COLS, height: C.ROWS }; };
const wcag = (a, b) => { const l = c => { const [r, g, u] = c.map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * u + 0.05; }, [p, q] = [l(a), l(b)]; return Math.max(p, q) / Math.min(p, q); }, rgb = hex => [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
const dark = hex => rgb(hex)[1] < 110;
// Width and height of a JPEG, and whether it still carries camera data (Exif).
const jpeg = file => { const d = readFileSync(file); let at = 2, exif = false; assert.equal(d.readUInt16BE(0), 0xffd8, file); for (;;) { const mark = d.readUInt16BE(at), size = d.readUInt16BE(at + 2); if (mark >= 0xffc0 && mark <= 0xffc2) return { w: d.readUInt16BE(at + 7), h: d.readUInt16BE(at + 5), exif, kb: d.length / 1024 }; exif ||= mark === 0xffe1; at += 2 + size; } };
test('photos to choose from: each has its two files, a name, a maker and a licence page', () => {
  const ids = C.PHOTOS.map(p => p.id), dir = new URL('../public/assets/slides/', import.meta.url), files = sub => readdirSync(new URL(sub, dir)).filter(n => n !== 'small').sort();
  assert.ok(ids.length > 20); for (const list of [ids, C.PHOTOS.map(p => p.name)]) assert.equal(new Set(list).size, list.length); assert.deepEqual(files('.'), ids.map(id => id + '.jpg').sort()); assert.deepEqual(files('small/'), files('.'));
  assert.ok(!C.BACKGROUNDS.some(b => ids.includes(b.id))); for (const p of C.PHOTOS) assert.ok(p.name && p.group && C.SHADES[p.shade], p.id);
  for (const id of ids) { const big = jpeg(new URL(id + '.jpg', dir)), small = jpeg(new URL('small/' + id + '.jpg', dir)); assert.deepEqual([big.w, big.h, small.w, small.h, big.exif || small.exif], [1920, 1080, 320, 180, false], id); assert.ok(big.kb < 700 && small.kb < 20, `${id}: ${big.kb} KB, ${small.kb} KB`); }
  assert.deepEqual(SLIDE_PHOTOS.map(p => p.id), ids, 'a credit for each, in the same order'); for (const p of SLIDE_PHOTOS) assert.ok(p.title && p.by && /^https:\/\/commons\.wikimedia\.org\/wiki\/File:\S+$/.test(p.url), p.id);
});
test('colours for the words: several, readable, with the plainest first, on any plain background', () => {
  for (const [colour, first] of [[[11, 21, 48], 'FFFFFF'], [[0, 0, 0], 'FFFFFF'], [[74, 14, 22], 'FFFFFF'], [[42, 105, 154], 'FFFFFF'], [[128, 128, 128], 'FFFFFF'], [[247, 243, 234], '1A1918'], [[255, 255, 255], '1A1918'], [[250, 215, 120], '1A1918']]) {
    const { inks, ...plan } = C.coloursFor(grid(() => colour), C.deckOf([item()], { size: 54 })); assert.equal(plan.ink, first, colour + ''); assert.equal(inks[0].hex, first); assert.ok(plan.clear && inks.length >= 4 && inks.length <= 6, `${colour}: ${inks.length}`);
    assert.equal(new Set(inks.map(x => x.hex)).size, inks.length); assert.equal(new Set(inks.map(x => x.name)).size, inks.length); for (const x of inks) { assert.match(x.hex, /^[0-9A-F]{6}$/); if (!x.shadow) assert.ok(wcag(rgb(x.hex), colour) >= 3, `${colour} ${x.name}`); }
  }
});
test('colours follow the place of the words: a blue sky over white clouds', () => {
  // the photo that went wrong: only black was offered, because the white at the foot was counted in
  const sky = k => grid((x, y) => (y > 400 ? [235, 243, 250] : (x + y) % 170 < 25 ? [175, 215, 245] : [58, 150, 220]).map(v => v * k)), pages = C.deckOf([item({ blocks: [{ name: '', text: '山邊無花果樹不發旺了\n殘留葉絮隨風輕飄' }] })], 60);
  for (const k of [1, 0.7, 0.5]) { const plan = C.coloursFor(sky(k), pages); assert.equal(plan.ink, 'FFFFFF', 'white words on blue'); assert.ok(plan.clear && plan.inks.length >= (k === 1 ? 4 : 6), k + ''); assert.ok(k === 1 || plan.inks.some(x => x.name === '淺藍'), 'a colour of the photo itself'); }
  const bright = C.coloursFor(sky(1), pages); assert.ok(bright.shadow, 'clouds behind the words: a shadow helps'); assert.ok(dark(bright.foot) && !bright.footShadow, 'the credits stand on white, so they are dark'); assert.equal(C.coloursFor(sky(0.35), pages).shadow, false);
  // the same picture with the words on the other half
  const half = grid(x => x < 480 ? [20, 20, 30] : [245, 245, 245]), short = C.deckOf([item({ blocks: [{ name: '', text: '短句' }] })], { size: 54 }); assert.equal(C.coloursFor(half, short).ink, 'FFFFFF'); assert.equal(C.coloursFor(grid(x => x > 480 ? [20, 20, 30] : [245, 245, 245]), short).ink, '1A1918');
});
test('a colour or a shadow of the maker’s own choice is kept, with a warning when it is hard to read', () => {
  const blue = grid(() => [30, 80, 140]), pages = C.deckOf([item()], { size: 54 }), own = o => C.coloursFor(blue, pages, o);
  assert.equal(own({ ink: '205090' }).clear, false); assert.equal(own({ ink: '205090' }).ink, '205090'); assert.equal(own({ ink: 'FFE0E0' }).clear, true); assert.deepEqual(own({ ink: '205090' }).inks, own().inks, 'the suggestions do not depend on it');
  assert.equal(own({ shadow: 'on' }).shadow, true); assert.equal(own({ shadow: 'on' }).footShadow, true); assert.equal(own().shadow, false); const stripes = grid(x => x % 100 < 50 ? [0, 0, 0] : [255, 255, 255]); assert.equal(C.coloursFor(stripes, pages).clear, false); assert.equal(C.coloursFor(stripes, pages, { shadow: 'off' }).shadow, false); assert.ok(C.coloursFor(stripes, pages).inks.length >= 4);
  assert.equal(C.shadowOf('FFFFFF').colour, '000000'); assert.equal(C.shadowOf('1A1918').colour, 'FFFFFF'); assert.ok(C.coloursFor(blue, []).inks.length, 'a song without words yet');
});
test('1 / 7 is written again after slides were moved, added or hidden in PowerPoint', async () => {
  const box = { console, setTimeout, clearTimeout, Promise, Blob, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, navigator: {}, setImmediate }; box.window = box.self = box; vm.createContext(box);
  vm.runInContext(readFileSync(new URL('../public/assets/pptxgen.bundle.js', import.meta.url), 'utf8') + ';this.P=PptxGenJS;this.Z=JSZip', box);
  const slides = C.deckOf([item(), item({ title: '另一首' })], { size: 54 }), looks = [0, 1].map(() => ({ data: '', ink: 'FFFFFF', solid: '000000' })), P = 'ppt/presentation.xml', one = n => `ppt/slides/slide${n}.xml`;
  const numbers = async z => { const xs = []; for (const m of /<p:sldIdLst>.*?<\/p:sldIdLst>/s.exec(await z.file(P).async('string'))[0].matchAll(/r:id="rId(\d+)"/g)) xs.push(/name="頁數".*?<a:t>([^<]*)</s.exec(await z.file(one(m[1] - 1)).async('string'))?.[1]); return xs; };
  for (const number of ['song', 'auto']) {
    const zip = await box.Z.loadAsync(await C.pptx(box.P, box.Z, { slides, looks, title: '測試', number, type: 'uint8array' })), pres = await zip.file(P).async('string'), ids = pres.match(/<p:sldId id="\d+" r:id="rId\d+"\/>/g); assert.equal(ids.length, 12);
    // the second slide of the first song removed; one slide without a song between slides 4 and 5 of the other; the last one hidden
    const other = (await zip.file(one(12)).async('string')).replace('name="詩歌資料"', 'name="其他"'); zip.file(one(12), other); zip.file(one(11), (await zip.file(one(11)).async('string')).replace('<p:sld ', '<p:sld show="0" '));
    const list = [ids[0], ...ids.slice(2, 10), ids[11], ids[10]]; zip.file(P, pres.replace(/<p:sldIdLst>.*?<\/p:sldIdLst>/s, `<p:sldIdLst>${list.join('')}</p:sldIdLst>`));
    const before = await zip.file(one(12)).async('string'), r = await C.renumber(box.Z, await zip.generateAsync({ type: 'uint8array' }), 'uint8array'); assert.deepEqual([r.songs, r.pages], [2, 9]);
    const after = await box.Z.loadAsync(r.file); assert.ok(!Object.keys(after.files).some(n => n.endsWith('/')), 'no folder entries'); const got = await numbers(after); assert.deepEqual(got.slice(0, 9), ['1 / 5', '2 / 5', '3 / 5', '4 / 5', '5 / 5', '1 / 4', '2 / 4', '3 / 4', '4 / 4']); assert.equal(await after.file(one(12)).async('string'), before, 'other slides are left alone');
    const x = await after.file(one(1)).async('string'); assert.ok(!x.includes('slidenum') && x.includes('第一行')); assert.match(x, /name="頁數".*algn="r".*<a:r><a:rPr [^>]*sz="1800".*?<\/a:rPr><a:t>1 \/ 5<\/a:t><\/a:r>/s);
  }
  const empty = new box.Z(); empty.file('a.txt', 'a'); await assert.rejects(C.renumber(box.Z, await empty.generateAsync({ type: 'uint8array' })), /not_pptx/);
});
