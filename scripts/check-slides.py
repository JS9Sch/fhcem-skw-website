"""詩歌簡報 end to end against a LOCAL `wrangler dev` with a fresh local D1 and SONGS_FAKE_DRIVE=1.
It makes invented songs (測試歌…), so it refuses anything but localhost.

usage: python3 scripts/check-slides.py https://localhost:8787 [--shots DIR]
Reads the member password and the local admin password hidden (getpass); neither is printed.
Covers: a 會友 finds a song by title or words and adds it (also from the song page); sung order,
move / repeat / delete / add a section, changing words here only; versions; backgrounds and an
own photo that never leaves the device; the 未核對 reminder; the PPTX; the draft after a reload;
corrected 歌詞 announced; 登出 clears the draft; 320/390/1440: no overflow, targets ≥ 44px, and
the words stay readable (contrast ≥ 4.5) on every built-in background.
"""
import getpass, io, re, sys, zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from browser_target import browser_target, browser_context

argv = sys.argv[1:]
SHOTS = Path(__file__).resolve().parents[1] / 'evidence/slides'
if '--shots' in argv:
    i = argv.index('--shots'); SHOTS = Path(argv[i + 1]); del argv[i:i + 2]
BASE, LOCAL = browser_target(argv[0] if argv else 'https://localhost:8787')
if not LOCAL:
    raise SystemExit('Refusing to write test data outside localhost.')
password, admin_code = getpass.getpass('Member password (hidden): '), getpass.getpass('Local admin password (hidden): ')
SHOTS.mkdir(parents=True, exist_ok=True)
A = '[主歌 Verse 1]\n晨早的光照遍山崗\n我們同心歡喜歌唱\n\n微風輕輕吹過田野\n小鳥也在枝頭和應\n\n[副歌 Chorus 1]\n一起唱 一起唱\n每天都有新的盼望\n一起唱 一起唱\n直到日落星光滿天\n\n[附加段 Extra]\n這段平日不唱'
B = '[主歌 Verse 1]\n' + '長' * 24 + '\n第二行'
checks, errors, sent = [], [], []
ok = lambda t: (checks.append(t), print('ok', t))
SMALL = '''[...document.querySelectorAll('#sl-root button,#sl-root summary,#sl-root input:not([hidden]),#sl-root select,#sl-root a')].filter(e=>e.getClientRects().length&&!e.classList.contains('ui-search-clear')&&!e.classList.contains('link-button'))
 .map(e=>{const r=e.getBoundingClientRect();return [e.textContent.trim().slice(0,12)||e.id,Math.round(r.width),Math.round(r.height)]}).filter(([,w,h])=>w<44||h<44)'''
CONTRAST = '''()=>{const lum=(r,g,b)=>{const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(r)+.7152*f(g)+.0722*f(b)},C=slidesCore,out={};
 for(const b of C.BACKGROUNDS){const c=document.createElement('canvas');c.width=960;c.height=540;const g=c.getContext('2d');b.draw(g,960,540);const m=document.createElement('canvas');m.width=C.COLS;m.height=C.ROWS;const s=m.getContext('2d');s.drawImage(c,0,0,C.COLS,C.ROWS);
  const plan=C.coloursFor(s.getImageData(0,0,C.COLS,C.ROWS),[]),of=h=>lum(...[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)));let worst=99;
  for(const [z,ink] of [[C.BOX,of(plan.ink)],[C.FOOT,of(plan.foot)],[C.COUNT,of(plan.foot)]]){const d=g.getImageData(z.x,z.y,z.w,z.h).data;for(let i=0;i<d.length;i+=4*37){const l=lum(d[i],d[i+1],d[i+2]);worst=Math.min(worst,(Math.max(l,ink)+.05)/(Math.min(l,ink)+.05))}}out[b.id]=Math.round(worst*10)/10;if(plan.shadow||plan.footShadow||plan.inks.length<4)out[b.id]=0}return out}'''


def login(ctx, pw):
    assert ctx.request.post(BASE + '/api/login', headers={'Origin': BASE}, data={'password': pw}).status == 200


def api(ctx, method, path, data):
    r = ctx.request.fetch(BASE + '/api/songs/' + path, method=method, headers={'Origin': BASE}, data=data); assert r.ok, (path, r.status, r.text()); return r.json()


def pptx(page):
    with page.expect_download(timeout=30000) as d:
        page.locator('#sl-check [data-ok]').click()
    return d.value.suggested_filename, zipfile.ZipFile(io.BytesIO(Path(d.value.path()).read_bytes())), Path(d.value.path()).read_bytes()


def words(z):
    n = len([x for x in z.namelist() if re.fullmatch(r'ppt/slides/slide\d+\.xml', x)])
    return [re.findall(r'<a:t>(.*?)</a:t>', z.read(f'ppt/slides/slide{i + 1}.xml').decode()) for i in range(n)]


with sync_playwright() as p:
    b = p.chromium.launch()
    admin = browser_context(b, BASE, locale='zh-HK'); login(admin, admin_code)
    song = lambda zh, en='': api(admin, 'POST', 'song', {'title_zh': zh, 'title_en': en, 'tags': []})['song']['id']
    lyr = lambda s, label, body, seq, **c: api(admin, 'POST', 'lyrics', {'song': s, 'label': label, 'body': body, 'sequence': seq, 'credits': c})['lyrics']
    a, c, none = song('測試歌晨光', 'Morning Test'), song('測試歌長句'), song('測試歌沒有歌詞')
    la = lyr(a, '國語', A, ['前奏 Intro', '主歌 Verse 1', '副歌 Chorus 1', '間奏 Interlude', '副歌 Chorus 1'], words='測試作者', music='測試作者', hymnal='測試集', hymnal_no='7', copyright='測試機構')
    lyr(a, 'English', '[Verse 1]\nA morning test\nfor everyone', []); lyr(c, '中文', B, ['主歌 Verse 1'])

    ctx = browser_context(b, BASE, viewport={'width': 1440, 'height': 1000}, locale='zh-HK', accept_downloads=True); login(ctx, password)
    page = ctx.new_page(); page.set_default_timeout(8000); page.on('pageerror', lambda e: errors.append(str(e))); page.on('dialog', lambda d: d.accept())
    page.on('request', lambda r: sent.append(r.url) if r.method != 'GET' else None)
    page.goto(BASE + '/members/ppt/'); expect(page.locator('#sl-songs')).to_contain_text('未選詩歌'); expect(page.locator('#sl-save')).to_be_disabled(); expect(page.locator('.dev-note')).to_have_count(0)
    page.fill('#sl-search', '同心歡喜'); expect(page.locator('#sl-found li')).to_have_count(1); expect(page.locator('#sl-found')).to_contain_text('歌詞相符'); page.click(f'[data-sl-add="{a}"]')
    page.fill('#sl-search', '測試歌'); expect(page.locator('#sl-found li')).to_have_count(3); expect(page.locator('#sl-found')).to_contain_text('未有歌詞'); page.click(f'[data-sl-add="{c}"]')
    expect(page.locator('.sl-song')).to_have_count(2); expect(page.locator('.sl-song').nth(0)).to_contain_text('4 頁'); expect(page.locator('#sl-view')).to_contain_text('第 5／5 頁')
    ok('會友: search by words and title, add songs, songs without 歌詞 cannot be added')

    one = page.locator('.sl-song').nth(0); one.get_by_text('段落及歌詞', exact=True).click(); names = lambda: one.locator('.sl-block>b').all_inner_texts()
    assert names() == ['主歌 Verse 1', '副歌 Chorus 1', '副歌 Chorus 1'], names()
    one.locator('[data-sl="copy"][data-k="0"]').click(); one.locator('[data-sl="down"][data-k="1"]').click(); assert names() == ['主歌 Verse 1', '副歌 Chorus 1', '主歌 Verse 1', '副歌 Chorus 1'], names()
    assert page.evaluate('document.activeElement.dataset.sl') == 'down', 'focus follows the moved section'
    one.locator('[data-sl-more]').select_option(label='附加段 Extra'); assert names()[-1] == '附加段 Extra'; one.locator('[data-sl="drop"][data-k="4"]').click(); assert len(names()) == 4
    one.locator('.sl-blocks details').nth(1).locator('summary').click(); box = one.locator('textarea[data-k="1"]'); box.fill(box.input_value().replace('新的盼望', '改過的盼望'))
    assert '改過的盼望' in one.locator('textarea[data-k="3"]').input_value(), 'the repeated 副歌 changes too'; expect(page.locator('#sl-view .sl-words')).to_contain_text('改過的盼望'); box.blur()
    assert '新的盼望' in api(admin, 'GET', f'song?id={a}', None)['lyrics'][0]['body'], 'the 詩歌庫 is not changed'
    ok('sections: sung order, repeat, move, delete, add; words changed here only, in every repeat')

    one.get_by_text('背景', exact=True).click(); page.wait_for_function("[...document.querySelectorAll('.sl-bg span')].every(s=>s.style.backgroundImage)")
    one.locator('[data-bg="paper"]').click(); expect(one.locator('[data-bg="paper"]')).to_have_attribute('aria-pressed', 'true')
    photo = page.evaluate("()=>{const c=document.createElement('canvas');c.width=1200;c.height=1200;const g=c.getContext('2d');g.fillStyle='#d8c060';g.fillRect(0,0,1200,1200);g.fillStyle='#3a7';g.fillRect(0,700,1200,500);return c.toDataURL('image/png').split(',')[1]}")
    import base64
    with page.expect_file_chooser() as fc:
        page.locator('.sl-song').nth(0).locator('[data-sl="photo"]').click()
    fc.value.set_files({'name': 'photo.png', 'mimeType': 'image/png', 'buffer': base64.b64decode(photo)}); expect(one.locator('[data-bg^="photo:"]')).to_have_attribute('aria-pressed', 'true')
    one.locator('[data-shade="2"]').click(); expect(one.locator('[data-shade="2"]')).to_have_attribute('aria-pressed', 'true'); assert not sent, sent
    page.wait_for_selector('[data-sl-inks="0"] [data-ink]'); inks = one.locator('[data-ink]'); assert 4 <= inks.count() <= 6 and inks.nth(0).get_attribute('aria-pressed') == 'true', inks.count()
    one.locator('[data-shade="3"]').click(); expect(one.locator('[data-shade="3"]')).to_have_attribute('aria-pressed', 'true'); expect(one.locator('[data-ink="1A1918"]')).to_have_attribute('aria-pressed', 'true')  # words on the light part of a photo that is not darkened: dark
    one.locator('input[type=color]').evaluate("e=>{e.value='#e0c870';e.dispatchEvent(new Event('change',{bubbles:true}))}"); expect(one.locator('[data-sl-inks] .ly-note')).to_contain_text('不夠分明'); expect(one.locator('label.sl-ink')).to_have_class(re.compile(r'\bon\b'))
    one.locator('[data-shade="2"]').click(); expect(one.locator('[data-sl-inks] .ly-note')).to_be_hidden(); page.wait_for_function("getComputedStyle(document.querySelector('#sl-view .sl-words')).color==='rgb(224, 200, 112)'")
    shade = lambda: page.evaluate("getComputedStyle(document.querySelector('#sl-view .sl-words')).textShadow"); assert shade() == 'none', shade(); one.locator('[data-shadow="on"]').click(); expect(one.locator('[data-shadow="on"]')).to_have_attribute('aria-pressed', 'true'); page.wait_for_function("getComputedStyle(document.querySelector('#sl-view .sl-words')).textShadow!=='none'")
    pick = one.locator('[data-ink]').nth(1); chosen = pick.get_attribute('data-ink'); pick.click(); expect(pick).to_have_attribute('aria-pressed', 'true'); expect(pick).to_be_focused(); assert not sent, sent
    con = page.evaluate(CONTRAST); print('  contrast', con); assert min(con.values()) >= 4.5, con
    ok('backgrounds: built-in and an own photo; nothing uploaded; words readable on all of them; colours suggested, own colour with a warning')

    page.set_viewport_size({'width': 1440, 'height': 1000}); expect(page.locator('#sl-view .sl-count')).to_have_text('1'); page.click('[data-sl-number="song"]'); expect(page.locator('#sl-view .sl-count')).to_have_text('1 / 6')
    page.locator('#sl-size').fill('60'); page.fill('#sl-name', '主日:詩歌/測試'); page.click('#sl-save'); expect(page.locator('#sl-check')).to_contain_text('《測試歌晨光》'); expect(page.locator('#sl-check')).to_contain_text('以下 2 首'); page.screenshot(path=str(SHOTS / 'reminder-1440.png'))
    for w, h in ((1440, 1000), (390, 844)):
        page.set_viewport_size({'width': w, 'height': h}); r = page.evaluate("()=>{const d=document.querySelector('#sl-check'),r=d.getBoundingClientRect(),l=d.querySelector('li').getBoundingClientRect();return [r.left-(document.documentElement.clientWidth-r.right),r.top-(innerHeight-r.bottom),l.left-r.left]}")
        assert abs(r[0]) <= 2 and abs(r[1]) <= 2 and r[2] >= 40, ('reminder centred, bullets inside', w, r); page.screenshot(path=str(SHOTS / f'reminder-{w}.png'))
    page.set_viewport_size({'width': 1440, 'height': 1000}); assert page.locator('#sl-songs button:disabled').first.evaluate('e=>getComputedStyle(e).cursor') == 'not-allowed'
    page.click('#sl-check [data-back]'); expect(page.locator('#sl-check')).to_be_hidden(); expect(page.locator('.sl-thumbs button')).to_have_count(7)
    page.click('#sl-save'); name, z, raw = pptx(page); w = words(z); (SHOTS / 'deck.pptx').write_bytes(raw)
    assert name == '主日 詩歌 測試.pptx', name; assert len(w) == 7 and w[0][:2] == ['晨早的光照遍山崗', '我們同心歡喜歌唱'] and w[0][-1] == '1 / 6', w[0]  # 頁碼 set to 每首歌 above
    assert '每天都有改過的盼望' in w[2] and '《測試歌晨光》［國語］' in w[0] and '詩集：測試集，7' in w[0] and w[6][-1] == '1 / 1'; assert not any('未核對' in t for s in w for t in s)
    x = z.read('ppt/slides/slide1.xml').decode(); assert f'srgbClr val="{chosen}"' in x and 'name="背景"' in x and 'outerShdw' in x and 'outerShdw' not in z.read('ppt/slides/slide7.xml').decode(); assert 'sz="6000"' in x and 'sz="3600"' in z.read('ppt/slides/slide7.xml').decode(), re.findall(r'sz="\d+"', z.read('ppt/slides/slide7.xml').decode())
    assert len([n for n in z.namelist() if re.match(r'ppt/media/.', n)]) == 2; assert not sent, sent
    ok(f'未核對 reminder, then a PPTX of 7 slides ({len(raw) // 1024} KB): order, changed words, credits, sizes, one copy of each picture')

    cut = io.BytesIO()
    with zipfile.ZipFile(cut, 'w', zipfile.ZIP_DEFLATED) as out:  # as if one slide had been deleted in PowerPoint
        for n in z.namelist(): out.writestr(n, re.sub(rb'<p:sldId id="257"[^>]*/>', b'', z.read(n)) if n == 'ppt/presentation.xml' else z.read(n))
    page.locator('#sl-renumber summary').click(); assert page.locator('#sl-re').is_visible()
    with page.expect_download() as d: page.locator('#sl-re-file').set_input_files({'name': '主日.pptx', 'mimeType': 'application/octet-stream', 'buffer': cut.getvalue()})
    assert d.value.suggested_filename == '主日（已更新頁碼）.pptx'; w = words(zipfile.ZipFile(d.value.path())); assert [t[-1] for t in w] == ['1 / 5', '2 / 6', '2 / 5', '3 / 5', '4 / 5', '5 / 5', '1 / 1'], [t[-1] for t in w]; expect(page.locator('#sl-re-note')).to_contain_text('2 首詩歌，共 6 頁')
    page.locator('#sl-re-file').set_input_files({'name': 'x.pptx', 'mimeType': 'application/octet-stream', 'buffer': b'no'}); expect(page.locator('#sl-re-note')).to_contain_text('未能開啟'); assert not sent, sent
    ok('1 / 7 written again after a slide was deleted in PowerPoint; the file never leaves the device')

    page.reload(); expect(page.locator('.sl-song')).to_have_count(2); one = page.locator('.sl-song').nth(0); one.get_by_text('段落及歌詞', exact=True).click(); assert len(names()) == 4
    page.wait_for_function("document.querySelector('.sl-page')"); assert page.evaluate("getComputedStyle(document.querySelector('.sl-page')).backgroundImage.length") > 5000
    api(admin, 'PATCH', 'lyrics', {'id': la['id'], 'version': la['version'], 'label': '國語', 'body': A.replace('晨早', '清早'), 'sequence': la['sequence'], 'credits': la['credits'], 'note': '', 'checked': True})
    page.reload(); one = page.locator('.sl-song').nth(0); expect(one).to_contain_text('詩歌庫的歌詞已更新'); one.locator('[data-sl="fresh"]').click(); expect(one).to_contain_text('歌詞已核對'); expect(one).to_contain_text('4 頁')
    one.locator('details[data-open^="ly"]').evaluate('e=>e.open=true'); one.locator('[id^="sl-ver-"]').select_option(label='English（未核對）'); expect(one.locator('h3')).to_contain_text('Morning Test'); expect(one).to_contain_text('1 頁')
    ok('draft and photo kept after a reload; corrected 歌詞 announced; another version chosen')

    page.goto(BASE + f'/members/songs/?song={a}'); page.locator('[data-ly-slides]').first.click(); expect(page.locator('#toast')).to_contain_text('共 3 首'); page.goto(BASE + '/members/ppt/'); expect(page.locator('.sl-song')).to_have_count(3); expect(page.locator('.sl-song').nth(2)).to_contain_text('歌詞已核對')
    page.locator('[data-sl="song-up"][data-i="2"]').click(); expect(page.locator('.sl-song').nth(1)).to_contain_text('測試歌晨光'); page.locator('.sl-song').nth(1).get_by_text('背景', exact=True).click(); page.locator('.sl-song').nth(1).locator('[data-bg="dawn"]').click()
    ok('added from the song page; songs moved')
    page.locator('.sl-song').nth(0).get_by_text('段落及歌詞', exact=True).click(); page.locator('#sl-pages .sl-all').evaluate('e=>e.open=true'); page.wait_for_timeout(300)
    for width, height in [(1440, 1000), (390, 844), (320, 740)]:
        page.set_viewport_size({'width': width, 'height': height}); page.wait_for_timeout(200)
        assert not page.evaluate('document.documentElement.scrollWidth > innerWidth + 1'), f'overflow {width}'; small = page.evaluate(SMALL); assert not small, (width, small)
        page.screenshot(path=str(SHOTS / f'slides-{width}.png'), full_page=True)
    ok('320, 390 and 1440: no overflow, every control ≥ 44px')

    page.click('#member-logout'); page.wait_for_url(BASE + '/'); assert page.evaluate("localStorage.getItem('fhcem-slides-v1')") is None
    login(ctx, password); page.goto(BASE + '/members/ppt/'); expect(page.locator('#sl-songs')).to_contain_text('未選詩歌'); assert page.evaluate("indexedDB.databases().then(l=>l.length)") == 0
    ok('登出 clears the draft and photos')
    assert not errors, errors; b.close()
print(f'check-slides: {len(checks)} checks passed; screenshots in {SHOTS}')
