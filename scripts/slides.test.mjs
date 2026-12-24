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
  const pages = names.filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)); assert.equal(pages.length, 12); assert.equal(names.filter(n => /^ppt\/media\/./.test(n)).length, 2);
  for (const n of names.filter(n => /^ppt\/slides\/_rels\/.+\.rels$/.test(n))) for (const [, to] of (await text(n)).matchAll(/Target="\.\.\/([^"]+)"/g)) assert.ok(zip.file('ppt/' + to), n + ' → ' + to);
  const first = await text('ppt/slides/slide1.xml'), last = await text('ppt/slides/slide12.xml');
  for (const want of ['第一行', '第二行', '&lt;A&amp;B&gt;', '1 / 6', 'typeface="Microsoft JhengHei"', 'sz="5400"', 'algn="ctr"', 'FFFFFF', 'lang="zh-HK"']) assert.ok(first.includes(want), want);
  assert.ok(first.indexOf('<p:pic>') < first.indexOf('第一行'), 'the picture lies behind the words'); assert.ok(last.includes('6 / 6') && last.includes('1A1918')); assert.ok(!first.includes('未核對'));
  assert.equal([...first.matchAll(/<a:p>/g)].length, 2 + 4 + 1, 'each line is a line of its own');
});
