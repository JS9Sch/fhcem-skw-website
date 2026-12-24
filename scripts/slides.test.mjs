// 詩歌簡報: from the stored 歌詞 to slides and to a real PPTX (the browser libraries run in node). No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import '../public/assets/slides-core.js';
import { parseLyrics } from '../src/songs-core.js';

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
test('one size for a song, smaller for a long line, never under 32 pt', () => {
  assert.equal(C.sizeFor([['十個中文字寬的一行字']], 54), 54); assert.equal(C.sizeFor([['字'.repeat(20)], ['短']], 54), 43); assert.equal(C.sizeFor([['字'.repeat(60)]], 54), 32);
  const deck = C.deckOf([item({ blocks: [{ name: '', text: '短\n\n' + '字'.repeat(20) }] })], 54); assert.deepEqual(deck.map(p => p.size), [43, 43]);
  assert.ok(C.BOX.y + 4 * 66 * 1.33 <= C.FOOT.y, 'four lines of the largest size stay above the credits');
});
test('credits at the foot, and page numbers for each song', () => {
  assert.deepEqual(C.footer('測試歌', '國語', item().credits), ['《測試歌》［國語］', '詩集：測試集，7', '曲、詞：甲', '版權：某機構']);
  assert.deepEqual(C.footer('歌', '中文', { music: '甲', words: '乙', translator: '丙', copyright: '© 2001 X' }), ['《歌》', '曲：甲　詞：乙　譯：丙', '© 2001 X']); assert.deepEqual(C.footer('歌', '中文', {}), ['《歌》']);
  const deck = C.deckOf([item(), item({ blocks: [] }), item()], 54); assert.deepEqual(deck.map(p => `${p.song}:${p.n}/${p.of}`), [1, 2, 3, 4, 5, 6].map(n => `0:${n}/6`).concat([1, 2, 3, 4, 5, 6].map(n => `2:${n}/6`)));
});
test('PPTX: editable text, right font and sizes, one copy of each picture, every link in the file exists', async () => {
  const box = { console, setTimeout, clearTimeout, Promise, Blob, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, navigator: {}, setImmediate }; box.window = box.self = box; vm.createContext(box);
  vm.runInContext(readFileSync(new URL('../public/assets/pptxgen.bundle.js', import.meta.url), 'utf8') + ';this.P=PptxGenJS;this.Z=JSZip', box);
  const looks = ['AAAA', 'BBBB'].map((x, i) => ({ data: 'data:image/jpeg;base64,/9j/' + x, ink: i ? '1A1918' : 'FFFFFF' })), slides = C.deckOf([item({ title: `<A&B> "歌"` }), item()], 54);
  const zip = await box.Z.loadAsync(await C.pptx(box.P, box.Z, { slides, looks, title: '測試', align: 'center', type: 'uint8array' })), names = Object.keys(zip.files), text = n => zip.file(n).async('string');
  const pages = names.filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)); assert.equal(pages.length, 12); assert.deepEqual([...(await text('[Content_Types].xml')).matchAll(/PartName="\/([^"]+)"/g)].map(m => m[1]).filter(n => !zip.file(n)), [], 'no missing parts'); assert.equal(names.filter(n => /^ppt\/media\/.+\.jpeg$/.test(n)).length, 2); assert.ok(!names.some(n => n.endsWith('/') || /\.png$/.test(n)), 'no folder entries, pictures named for what they are'); assert.match(await text('[Content_Types].xml'), /Extension="jpeg" ContentType="image\/jpeg"/);
  for (const n of names.filter(n => /^ppt\/slides\/_rels\/.+\.rels$/.test(n))) for (const [, to] of (await text(n)).matchAll(/Target="\.\.\/([^"]+)"/g)) assert.ok(zip.file('ppt/' + to), n + ' → ' + to);
  const first = await text('ppt/slides/slide1.xml'), last = await text('ppt/slides/slide12.xml');
  for (const want of ['第一行', '第二行', '&lt;A&amp;B&gt;', 'type="slidenum"', '<a:t>1</a:t></a:fld>', 'typeface="Microsoft JhengHei"', 'sz="5400"', 'algn="ctr"', 'FFFFFF', 'lang="zh-HK"']) assert.ok(first.includes(want), want);
  assert.match(first, /<p:bg><p:bgPr><a:blipFill/, 'the slide’s own background'); assert.ok(!first.includes('<p:pic>')); const deck = await text('ppt/presentation.xml'); assert.ok(deck.includes('name="1. &lt;A&amp;B&gt;') && deck.includes('name="2. 測試歌"') && !deck.includes('Default')); assert.ok(!last.includes('6 / 6') && last.includes('1A1918')); assert.ok(!first.includes('未核對'));
  assert.equal([...first.matchAll(/<a:p>/g)].length, 1 + 2 + 4 + 1, 'the background, then each line is a line of its own');
  assert.match(first, /<\/p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="9001" name="背景">/, 'the background that stays when pasted lies behind everything'); assert.equal(new Set([...first.matchAll(/<a:blip r:embed="([^"]+)"/g)].map(m => m[1])).size, 1); assert.equal([...first.matchAll(/<a:blipFill/g)].length, 2);
  const made = async o => { const z = await box.Z.loadAsync(await C.pptx(box.P, box.Z, { slides, looks, title: '測試', type: 'uint8array', ...o })); return [await z.file('ppt/slides/slide1.xml').async('string'), Object.keys(z.files)]; };
  const [song] = await made({ number: 'song' }), [none] = await made({ number: 'none' }); assert.ok(song.includes('1 / 6') && !song.includes('slidenum')); assert.ok(!none.includes('1 / 6') && !none.includes('slidenum'));
  const [shaded] = await made({ number: 'auto', looks: looks.map(l => ({ ...l, shadow: true, foot: '1A1918', footShadow: false })) }), shapes = shaded.match(/<p:sp>[\s\S]*?<\/p:sp>/g), by = name => shapes.find(x => x.includes(`name="${name}"`));
  assert.equal([...by('歌詞').matchAll(/<\/a:solidFill><a:effectLst><a:outerShdw blurRad="101600" dist="19050" [^>]*><a:srgbClr val="000000"><a:alpha val="85000"\/><\/a:srgbClr><\/a:outerShdw><\/a:effectLst><a:latin /g)].length, 2, 'every line of the words'); assert.ok(!by('詩歌資料').includes('outerShdw') && !by('頁數').includes('outerShdw') && by('頁數').includes('slidenum')); assert.ok(by('詩歌資料').includes('1A1918') && by('頁數').includes('1A1918') && !first.includes('outerShdw'));
  const [black, parts] = await made({ looks: looks.map(l => ({ ...l, solid: '000000' })) }); assert.match(black, /<p:bg><p:bgPr><a:solidFill><a:srgbClr val="000000"/); assert.equal(parts.filter(n => /^ppt\/media\/./.test(n)).length, 0);
});
// A background as the grid the page makes: paint(x, y) → [r, g, b], x and y in points on the slide.
const grid = paint => { const data = new Uint8ClampedArray(C.COLS * C.ROWS * 4); for (let y = 0; y < C.ROWS; y++) for (let x = 0; x < C.COLS; x++) data.set([...paint(x * 10 + 5, y * 10 + 5), 255], (y * C.COLS + x) * 4); return { data, width: C.COLS, height: C.ROWS }; };
const wcag = (a, b) => { const l = c => { const [r, g, u] = c.map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * u + 0.05; }, [p, q] = [l(a), l(b)]; return Math.max(p, q) / Math.min(p, q); }, rgb = hex => [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
const dark = hex => rgb(hex)[1] < 110;
test('colours for the words: several, readable, with the plainest first, on any plain background', () => {
  for (const [colour, first] of [[[11, 21, 48], 'FFFFFF'], [[0, 0, 0], 'FFFFFF'], [[74, 14, 22], 'FFFFFF'], [[42, 105, 154], 'FFFFFF'], [[128, 128, 128], 'FFFFFF'], [[247, 243, 234], '1A1918'], [[255, 255, 255], '1A1918'], [[250, 215, 120], '1A1918']]) {
    const { inks, ...plan } = C.coloursFor(grid(() => colour), C.deckOf([item()], 54)); assert.equal(plan.ink, first, colour + ''); assert.equal(inks[0].hex, first); assert.ok(plan.clear && inks.length >= 4 && inks.length <= 6, `${colour}: ${inks.length}`);
    assert.equal(new Set(inks.map(x => x.hex)).size, inks.length); assert.equal(new Set(inks.map(x => x.name)).size, inks.length); for (const x of inks) { assert.match(x.hex, /^[0-9A-F]{6}$/); if (!x.shadow) assert.ok(wcag(rgb(x.hex), colour) >= 3, `${colour} ${x.name}`); }
  }
});
test('colours follow the place of the words: a blue sky over white clouds', () => {
  // the photo that went wrong: only black was offered, because the white at the foot was counted in
  const sky = k => grid((x, y) => (y > 400 ? [235, 243, 250] : (x + y) % 170 < 25 ? [175, 215, 245] : [58, 150, 220]).map(v => v * k)), pages = C.deckOf([item({ blocks: [{ name: '', text: '山邊無花果樹不發旺了\n殘留葉絮隨風輕飄' }] })], 60);
  for (const k of [1, 0.7, 0.5]) { const plan = C.coloursFor(sky(k), pages); assert.equal(plan.ink, 'FFFFFF', 'white words on blue'); assert.ok(plan.clear && plan.inks.length >= (k === 1 ? 4 : 6), k + ''); assert.ok(k === 1 || plan.inks.some(x => x.name === '淺藍'), 'a colour of the photo itself'); }
  const bright = C.coloursFor(sky(1), pages); assert.ok(bright.shadow, 'clouds behind the words: a shadow helps'); assert.ok(dark(bright.foot) && !bright.footShadow, 'the credits stand on white, so they are dark'); assert.equal(C.coloursFor(sky(0.35), pages).shadow, false);
  // the same picture with the words on the other half
  const half = grid(x => x < 480 ? [20, 20, 30] : [245, 245, 245]), short = C.deckOf([item({ blocks: [{ name: '', text: '短句' }] })], 54); assert.equal(C.coloursFor(half, short).ink, 'FFFFFF'); assert.equal(C.coloursFor(grid(x => x > 480 ? [20, 20, 30] : [245, 245, 245]), short).ink, '1A1918');
});
test('a colour or a shadow of the maker’s own choice is kept, with a warning when it is hard to read', () => {
  const blue = grid(() => [30, 80, 140]), pages = C.deckOf([item()], 54), own = o => C.coloursFor(blue, pages, o);
  assert.equal(own({ ink: '205090' }).clear, false); assert.equal(own({ ink: '205090' }).ink, '205090'); assert.equal(own({ ink: 'FFE0E0' }).clear, true); assert.deepEqual(own({ ink: '205090' }).inks, own().inks, 'the suggestions do not depend on it');
  assert.equal(own({ shadow: 'on' }).shadow, true); assert.equal(own({ shadow: 'on' }).footShadow, true); assert.equal(own().shadow, false); const stripes = grid(x => x % 100 < 50 ? [0, 0, 0] : [255, 255, 255]); assert.equal(C.coloursFor(stripes, pages).clear, false); assert.equal(C.coloursFor(stripes, pages, { shadow: 'off' }).shadow, false); assert.ok(C.coloursFor(stripes, pages).inks.length >= 4);
  assert.equal(C.shadowOf('FFFFFF').colour, '000000'); assert.equal(C.shadowOf('1A1918').colour, 'FFFFFF'); assert.ok(C.coloursFor(blue, []).inks.length, 'a song without words yet');
});
test('1 / 7 is written again after slides were moved, added or hidden in PowerPoint', async () => {
  const box = { console, setTimeout, clearTimeout, Promise, Blob, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, navigator: {}, setImmediate }; box.window = box.self = box; vm.createContext(box);
  vm.runInContext(readFileSync(new URL('../public/assets/pptxgen.bundle.js', import.meta.url), 'utf8') + ';this.P=PptxGenJS;this.Z=JSZip', box);
  const slides = C.deckOf([item(), item({ title: '另一首' })], 54), looks = [0, 1].map(() => ({ data: '', ink: 'FFFFFF', solid: '000000' })), P = 'ppt/presentation.xml', one = n => `ppt/slides/slide${n}.xml`;
  const numbers = async z => { const xs = []; for (const m of /<p:sldIdLst>.*?<\/p:sldIdLst>/s.exec(await z.file(P).async('string'))[0].matchAll(/r:id="rId(\d+)"/g)) xs.push(/name="頁數".*?<a:t>([^<]*)</s.exec(await z.file(one(m[1] - 1)).async('string'))?.[1]); return xs; };
  for (const number of ['song', 'auto']) {
    const zip = await box.Z.loadAsync(await C.pptx(box.P, box.Z, { slides, looks, title: '測試', number, type: 'uint8array' })), pres = await zip.file(P).async('string'), ids = pres.match(/<p:sldId id="\d+" r:id="rId\d+"\/>/g); assert.equal(ids.length, 12);
    // the second slide of the first song removed; one slide without a song between slides 4 and 5 of the other; the last one hidden
    const other = (await zip.file(one(12)).async('string')).replace('name="詩歌資料"', 'name="其他"'); zip.file(one(12), other); zip.file(one(11), (await zip.file(one(11)).async('string')).replace('<p:sld ', '<p:sld show="0" '));
    const list = [ids[0], ...ids.slice(2, 10), ids[11], ids[10]]; zip.file(P, pres.replace(/<p:sldIdLst>.*?<\/p:sldIdLst>/s, `<p:sldIdLst>${list.join('')}</p:sldIdLst>`));
    const before = await zip.file(one(12)).async('string'), r = await C.renumber(box.Z, await zip.generateAsync({ type: 'uint8array' }), 'uint8array'); assert.deepEqual([r.songs, r.pages], [2, 9]);
    const after = await box.Z.loadAsync(r.file); assert.ok(!Object.keys(after.files).some(n => n.endsWith('/')), 'no folder entries'); const got = await numbers(after); assert.deepEqual(got.slice(0, 9), ['1 / 5', '2 / 5', '3 / 5', '4 / 5', '5 / 5', '1 / 4', '2 / 4', '3 / 4', '4 / 4']); assert.equal(await after.file(one(12)).async('string'), before, 'other slides are left alone');
    const x = await after.file(one(1)).async('string'); assert.ok(!x.includes('slidenum') && x.includes('第一行')); assert.match(x, /name="頁數".*algn="r".*<a:r><a:rPr [^>]*sz="1400".*?<\/a:rPr><a:t>1 \/ 5<\/a:t><\/a:r>/s);
  }
  const empty = new box.Z(); empty.file('a.txt', 'a'); await assert.rejects(C.renumber(box.Z, await empty.generateAsync({ type: 'uint8array' })), /not_pptx/);
});
