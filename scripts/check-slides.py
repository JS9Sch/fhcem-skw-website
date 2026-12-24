"""詩歌簡報 end to end against a LOCAL `wrangler dev` with a fresh local D1 and SONGS_FAKE_DRIVE=1.
It makes invented songs (測試歌…), so it refuses anything but localhost.

usage: python3 scripts/check-slides.py https://localhost:8787 [--shots DIR]
Reads the member password and the local admin password hidden (getpass); neither is printed.
Covers: a 會友 finds a song by title or words and adds it (also from the song page); sung order,
move / repeat / delete / add a section, changing words here only, in every repeat or in one section,
an ending after one 副歌; versions; backgrounds and an own photo (chosen or dropped) that never leaves
the device; the 未核對 reminder; sizes from PowerPoint's own list; font, size, alignment and the place of
the text boxes for one song or the whole deck, moved with nothing but a mouse or a finger (a swipe still
scrolls); the small preview on a phone; the PPTX; the draft after a reload; corrected 歌詞 announced;
登出 clears the draft; 320/390/1440: no overflow, targets ≥ 44px, and the words stay readable on every
built-in background: contrast ≥ 4.5 on the drawn ones, clear without a shadow on every photo as it is
first shown.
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
SMALL = '''[...document.querySelectorAll('#sl-root :is(button,summary,input:not([hidden],.sr-only),select,a,.sl-drop,.sl-switch)')].filter(e=>e.getClientRects().length&&!e.classList.contains('ui-search-clear')&&!e.classList.contains('link-button')&&!e.classList.contains('sl-frame'))
 .map(e=>{const r=e.getBoundingClientRect();return [e.textContent.trim().slice(0,12)||e.id,Math.round(r.width),Math.round(r.height)]}).filter(([,w,h])=>w<44||h<44)'''
CONTRAST = '''()=>{const lum=(r,g,b)=>{const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(r)+.7152*f(g)+.0722*f(b)},C=slidesCore,out={};
 for(const b of C.BACKGROUNDS){const c=document.createElement('canvas');c.width=960;c.height=540;const g=c.getContext('2d');b.draw(g,960,540);const m=document.createElement('canvas');m.width=C.COLS;m.height=C.ROWS;const s=m.getContext('2d');s.drawImage(c,0,0,C.COLS,C.ROWS);
  const plan=C.coloursFor(s.getImageData(0,0,C.COLS,C.ROWS),[]),of=h=>lum(...[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)));let worst=99;
  for(const [z,ink] of [[C.BOX,of(plan.ink)],[C.FOOT,of(plan.foot)],[C.COUNT,of(plan.foot)]]){const d=g.getImageData(z.x,z.y,z.w,z.h).data;for(let i=0;i<d.length;i+=4*37){const l=lum(d[i],d[i+1],d[i+2]);worst=Math.min(worst,(Math.max(l,ink)+.05)/(Math.min(l,ink)+.05))}}out[b.id]=Math.round(worst*10)/10;if(plan.shadow||plan.footShadow||plan.inks.length<4)out[b.id]=0}return out}'''
PHOTOS = '''async()=>{const C=slidesCore,bad=[],pages=C.deckOf([{title:'歌',label:'國語',credits:{words:'甲',music:'乙',hymnal:'測試集',copyright:'測試機構'},blocks:[{name:'',text:Array(3).fill('字'.repeat(10)).join('\\n')}]}]);
 for(let n=0;n<C.PHOTOS.length;n+=4)await Promise.all(C.PHOTOS.slice(n,n+4).map(async p=>{const i=new Image();i.src=`/assets/slides/${p.id}.jpg`;await i.decode();const c=document.createElement('canvas');c.width=C.COLS;c.height=C.ROWS;const g=c.getContext('2d');g.imageSmoothingQuality='high';C.cover(g,C.COLS,C.ROWS,i);g.fillStyle=`rgba(0,0,0,${C.SHADES[p.shade][1]})`;g.fillRect(0,0,C.COLS,C.ROWS);
  const plan=C.coloursFor(g.getImageData(0,0,C.COLS,C.ROWS),pages);if(!plan.clear||plan.shadow||plan.inks.length<4)bad.push([p.id,plan.clear,plan.shadow,plan.inks.length])}));return [C.PHOTOS.length,bad]}'''
HOLD = '''[...document.querySelectorAll('.sl-frame')].map(e=>getComputedStyle(e,'::before')).filter(c=>parseFloat(c.width)<44||parseFloat(c.height)<44).length'''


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

    def until(js):  # Playwright's own wait_for_function needs eval, which the site's script policy refuses
        for _ in range(160):
            if page.evaluate(js): return
            page.wait_for_timeout(50)
        raise AssertionError('never true: ' + js)
    page.goto(BASE + '/members/ppt/'); expect(page.locator('#sl-songs')).to_contain_text('未選詩歌'); expect(page.locator('#sl-save')).to_be_disabled(); expect(page.locator('.dev-note')).to_have_count(0)
    page.fill('#sl-search', '同心歡喜'); expect(page.locator('#sl-found li')).to_have_count(1); expect(page.locator('#sl-found')).to_contain_text('歌詞相符'); page.click(f'[data-sl-add="{a}"]')
    page.fill('#sl-search', '測試歌'); expect(page.locator('#sl-found li')).to_have_count(3); expect(page.locator('#sl-found')).to_contain_text('未有歌詞'); page.click(f'[data-sl-add="{c}"]')
    expect(page.locator('.sl-song')).to_have_count(2); expect(page.locator('.sl-song').nth(0)).to_contain_text('4 頁'); expect(page.locator('#sl-view')).to_contain_text('第 5／5 頁')
    ok('會友: search by words and title, add songs, songs without 歌詞 cannot be added')

    def tab(card, part):  # opens a part of a song's card
        t = card.locator(f'[data-tab="{part}"]'); t.click(); expect(t).to_have_attribute('aria-expanded', 'true'); expect(card.locator('.sl-tab')).to_be_visible()
    one = page.locator('.sl-song').nth(0); expect(one.locator('.sl-tab')).to_be_hidden(); tab(one, 'ly'); names = lambda: one.locator('.sl-flow button').all_inner_texts(); part = lambda k: one.locator(f'.sl-flow [data-k="{k}"]'); box = one.locator('textarea'); act = lambda what: one.locator(f'.sl-part [data-sl="{what}"]')
    assert names() == ['主歌 1', '副歌 1', '副歌 1'], names(); expect(part(0)).to_have_attribute('aria-pressed', 'true'); expect(page.locator('#sl-view')).to_contain_text('第 1／5 頁'); expect(one.locator('.sl-part')).to_contain_text('第 1 段，共 3 段・2 頁'); expect(act('up')).to_be_disabled()
    act('copy').click(); act('down').click(); assert names() == ['主歌 1', '副歌 1', '主歌 1', '副歌 1'], names(); expect(part(2)).to_have_attribute('aria-pressed', 'true')
    assert page.evaluate('document.activeElement.dataset.sl') == 'down', 'focus follows the moved section'
    one.locator('[data-sl-more]').select_option(label='附加段 Extra'); assert names()[-1] == '附加段'; expect(box).to_have_value('這段平日不唱'); act('drop').click(); assert len(names()) == 4
    part(1).click(); expect(part(1)).to_be_focused(); expect(page.locator('.sl-nav')).to_contain_text('第 3／7 頁'); expect(one.locator('.sl-same')).to_contain_text('其餘 1 段相同的「副歌 1」會一併修改'); expect(act('reset')).to_be_hidden(); was = box.input_value(); box.fill(was.replace('新的盼望', '改過的盼望'))
    expect(page.locator('#sl-view .sl-words')).to_contain_text('改過的盼望'); expect(part(3)).to_have_class('changed'); expect(part(3)).to_have_attribute('aria-label', '第 4 段：副歌 Chorus 1（已改）'); act('reset').click(); expect(box).to_have_value(was); expect(box).to_be_focused(); expect(one.locator('.changed')).to_have_count(0); box.fill(was.replace('新的盼望', '改過的盼望'))
    part(3).click(); expect(box).to_have_value(was.replace('新的盼望', '改過的盼望')); assert '新的盼望' in api(admin, 'GET', f'song?id={a}', None)['lyrics'][0]['body'], 'the 詩歌庫 is not changed'
    ok('sections: sung order, repeat, move, delete, add; words changed here only, in every repeat, and back')

    # the last 副歌 has other words, and an ending after it that the 詩歌庫 does not have
    one.locator('.sl-switch').click(); expect(one.locator('[data-sl-only]')).to_be_checked(); expect(one.locator('.sl-same')).to_contain_text('其餘 1 段相同的「副歌 1」不會改變'); box.fill(box.input_value().replace('滿天', '滿天 哈利路亞')); expect(page.locator('#sl-view .sl-words')).to_contain_text('哈利路亞')
    part(1).click(); assert '改過的盼望' in box.input_value() and '哈利路亞' not in box.input_value(), 'the other 副歌 is as it was'; expect(one.locator('.sl-same')).to_have_count(0); box.fill(box.input_value().replace('改過的', '改過了的')); part(3).click(); assert '改過的盼望' in box.input_value() and '哈利路亞' in box.input_value(), 'and changes alone'; expect(one.locator('.sl-same')).to_contain_text('這一段已另外修改')
    act('tag').click(); assert names() == ['主歌 1', '副歌 1', '主歌 1', '副歌 1', '尾句'], names(); expect(box).to_have_value('直到日落星光滿天 哈利路亞'); expect(part(4)).to_be_focused(); expect(page.locator('.sl-nav')).to_contain_text('第 7／8 頁'); assert page.locator('#sl-view .sl-words').inner_text() == '直到日落星光滿天 哈利路亞'; box.fill('哈利路亞\n阿們')
    one.locator('[data-sl-more]').select_option('new'); expect(box).to_be_focused(); expect(one.locator('.sl-part')).to_contain_text('0 頁'); expect(one.locator('[data-sl-own]')).to_contain_text('7 頁'); act('drop').click(); page.click('.sl-nav [data-sl-key="next"]'); page.click('.sl-nav [data-sl-key="back"]'); page.click('.sl-nav [data-sl-key="back"]'); expect(page.locator('.sl-nav')).to_contain_text('第 6／8 頁'); expect(part(3)).to_have_attribute('aria-pressed', 'true')  # the section on view is the one on the card
    box.fill(box.input_value() + '\n\n多一頁'); box.press('Control+End'); box.press('a'); expect(page.locator('.sl-nav')).to_contain_text('第 7／9 頁'); expect(page.locator('#sl-view .sl-words')).to_have_text('多一頁a'); box.press('Control+Home'); box.press('b'); expect(page.locator('.sl-nav')).to_contain_text('第 6／9 頁'); box.fill('一起唱 一起唱\n每天都有改過的盼望\n一起唱 一起唱\n直到日落星光滿天 哈利路亞')  # the page that is typed in is shown
    expect(page.locator('#sl-sum')).to_have_text('2 首・8 頁'); assert not sent, sent
    ok('one section alone: other words for the last 副歌, an ending after it, an empty section to type in')

    tab(one, 'bg'); until("[...document.querySelectorAll('[data-bg] span')].every(s=>s.style.backgroundImage)")
    kinds = one.locator('[data-kind]'); assert kinds.all_inner_texts() == ['天空', '山水', '田野及森林', '十字架及敬拜', '圖案及素色'], kinds.all_inner_texts(); expect(kinds.nth(0)).to_have_attribute('aria-pressed', 'true'); expect(one.locator('.sl-bg[data-bg]').first).to_have_attribute('aria-pressed', 'true')  # a new deck begins with the first photo
    kinds.nth(3).click(); expect(kinds.nth(3)).to_be_focused(); one.locator('[data-bg="cross-clouds"]').click(); expect(one.locator('[data-shade="0"]')).to_have_attribute('aria-pressed', 'true'); until("/^linear-gradient.*cross-clouds\\.jpg/.test(getComputedStyle(document.querySelector('#sl-view .sl-page')).backgroundImage)")  # as dark as this photo needs
    one.locator('[data-kind="圖案及素色"]').click(); one.locator('[data-bg="paper"]').click(); expect(one.locator('[data-shade]')).to_have_count(0); expect(one.locator('[data-bg="paper"]')).to_have_attribute('aria-pressed', 'true')
    photo = page.evaluate("()=>{const c=document.createElement('canvas');c.width=1200;c.height=1200;const g=c.getContext('2d');g.fillStyle='#d8c060';g.fillRect(0,0,1200,1200);g.fillStyle='#3a7';g.fillRect(0,700,1200,500);return c.toDataURL('image/png').split(',')[1]}")
    import base64
    with page.expect_file_chooser() as fc: one.locator('.sl-drop').click()
    fc.value.set_files({'name': 'photo.png', 'mimeType': 'image/png', 'buffer': base64.b64decode(photo)}); expect(one.locator('[data-bg^="photo:"]')).to_have_count(1)
    drop = lambda where: page.evaluate("([where,data])=>{const d=new DataTransfer();d.items.add(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'b.png',{type:'image/png'}));return ['dragover','drop'].map(t=>!document.querySelector(where).dispatchEvent(new DragEvent(t,{dataTransfer:d,bubbles:true,cancelable:true})))}", [where, photo])
    assert drop('.sl-head') == [True, True], 'a file dropped beside the place for it does not replace the page'; assert one.locator('[data-bg^="photo:"]').count() == 1; assert drop('.sl-drop svg') == [True, True]; expect(one.locator('[data-bg^="photo:"]')).to_have_count(2); expect(one.locator('.sl-drop.over')).to_have_count(0); expect(one.locator('[data-bg^="photo:"]').nth(1)).to_have_attribute('aria-pressed', 'true'); expect(one.locator('[data-kind="自選相片"]')).to_have_attribute('aria-pressed', 'true')
    one.locator('[data-shade="2"]').click(); expect(one.locator('[data-shade="2"]')).to_have_attribute('aria-pressed', 'true'); assert not sent, sent
    page.wait_for_selector('[data-sl-inks="0"] [data-ink]'); inks = one.locator('[data-ink]'); assert 4 <= inks.count() <= 6 and inks.nth(0).get_attribute('aria-pressed') == 'true', inks.count()
    one.locator('[data-shade="3"]').click(); expect(one.locator('[data-shade="3"]')).to_have_attribute('aria-pressed', 'true'); expect(one.locator('[data-ink="1A1918"]')).to_have_attribute('aria-pressed', 'true')  # words on the light part of a photo that is not darkened: dark
    one.locator('input[type=color]').evaluate("e=>{e.value='#e0c870';e.dispatchEvent(new Event('change',{bubbles:true}))}"); expect(one.locator('[data-sl-inks] .ly-note')).to_contain_text('不夠分明'); expect(one.locator('label.sl-ink')).to_have_class(re.compile(r'\bon\b'))
    one.locator('[data-shade="2"]').click(); expect(one.locator('[data-sl-inks] .ly-note')).to_be_hidden(); until("getComputedStyle(document.querySelector('#sl-view .sl-words')).color==='rgb(224, 200, 112)'")
    shade = lambda: page.evaluate("getComputedStyle(document.querySelector('#sl-view .sl-words')).textShadow"); assert shade() == 'none', shade(); one.locator('[data-shadow="on"]').click(); expect(one.locator('[data-shadow="on"]')).to_have_attribute('aria-pressed', 'true'); until("getComputedStyle(document.querySelector('#sl-view .sl-words')).textShadow!=='none'")
    pick = one.locator('[data-ink]').nth(1); chosen = pick.get_attribute('data-ink'); pick.click(); expect(pick).to_have_attribute('aria-pressed', 'true'); expect(pick).to_be_focused(); assert not sent, sent
    back = page.evaluate("getComputedStyle(document.querySelector('#sl-view .sl-page')).backgroundImage"); assert back.startswith('linear-gradient(rgba(0, 0, 0, 0.65), rgba(0, 0, 0, 0.65)), url('), back[:90]
    con = page.evaluate(CONTRAST); print('  contrast', con); assert min(con.values()) >= 4.5, con; count, bad = page.evaluate(PHOTOS); assert count > 20 and not bad, bad
    ok(f'backgrounds: {count} photos and {len(con)} drawn ones by kind, and an own photo; nothing uploaded; words readable on all of them; colours suggested, own colour with a warning')

    draft = lambda k: page.evaluate("k=>{const d=JSON.parse(localStorage.getItem('fhcem-slides-v1'));return [d[k]??null,...d.items.map(x=>x[k]??null)]}", k); two = page.locator('.sl-song').nth(1)  # what the deck has, then each song
    tab(one, 'st'); expect(one.locator('.sl-tab')).not_to_contain_text('背景類別'); assert one.locator('[data-sl-size] option').all_inner_texts() == '跟全份簡報（60） 36 40 44 48 54 60 66 72'.split(); expect(page.locator('#sl-own')).to_be_hidden()
    one.locator('[data-sl-size]').select_option('48'); one.locator('[data-align="center"]').click(); expect(one.locator('[data-sl-own]')).to_have_text('國語・7 頁・另設48 pt、置中'); expect(page.locator('#sl-own')).to_contain_text('第 1 首另有自己的設定'); until("(w=>getComputedStyle(w).textAlign==='center'&&Math.abs(parseFloat(getComputedStyle(w).fontSize)-48/960*w.parentElement.clientWidth)<.2)(document.querySelector('#sl-view .sl-words'))")
    tab(two, 'st'); expect(two.locator('[data-sl-fit]')).to_contain_text('實際用 36 pt'); assert draft('size') == [60, 48, None] and draft('align') == ['left', 'center', None], (draft('size'), draft('align'))
    page.click('#sl-own button'); expect(page.locator('#sl-own')).to_be_hidden(); assert draft('size') == [60, None, None] and draft('align') == ['left', None, None]; expect(one.locator('[data-sl-size]')).to_have_value(''); two.locator('[data-align="center"]').click(); expect(page.locator('#sl-own')).to_contain_text('第 2 首')
    one.locator('[data-sl-step="1"]').click(); one.locator('[data-sl-step="1"]').click(); assert draft('size') == [60, 72, None]; one.locator('[data-sl-step="1"]').click(); assert draft('size')[1] == 72, 'no larger than the list'; one.locator('[data-sl-step="-1"]').click(); one.locator('[data-sl-size]').select_option(''); assert draft('size') == [60, None, None]
    step = page.locator('.sl-side [data-sl-step="-1"]'); step.nth(1).click(); expect(page.locator('#sl-small')).to_have_value('16'); page.locator('.sl-side [data-sl-step="1"]').nth(1).click(); expect(page.locator('#sl-small')).to_have_value('18')
    face = lambda what: page.evaluate("q=>getComputedStyle(document.querySelector('#sl-view '+q)).fontFamily.split(',').slice(0,2).join()", what); deck_font = lambda f: page.locator(f'[data-sl-set="font"][data-v="{f}"]'); jheng, kai, ming = '"Microsoft JhengHei", 微軟正黑體', 'DFKai-SB, 標楷體', 'PMingLiU, 新細明體'
    assert face('.sl-words') == jheng; deck_font('kai').click(); expect(deck_font('kai')).to_have_attribute('aria-pressed', 'true'); until("getComputedStyle(document.querySelector('#sl-view .sl-words')).fontFamily.startsWith('DFKai')"); assert face('.sl-foot') == face('.sl-count') == kai, 'credits follow the words'; assert 'DFKai' in one.locator('.sl-fonts span').first.evaluate('e=>getComputedStyle(e).fontFamily'), '跟全份簡報 shows the font of the deck'
    page.select_option('#sl-foot', 'hei'); until("getComputedStyle(document.querySelector('#sl-view .sl-foot')).fontFamily.includes('JhengHei')"); assert face('.sl-words') == kai and face('.sl-count') == jheng; two.locator('[data-font="ming"]').click(); until("getComputedStyle(document.querySelector('#sl-view .sl-words')).fontFamily.startsWith('PMingLiU')"); assert face('.sl-foot') == jheng
    expect(two.locator('[data-sl-own]')).to_contain_text('另設新細明體、置中'); assert draft('font') == ['kai', None, 'ming'] and draft('footFont') == ['hei', None, None], draft('font'); page.click('#sl-own button'); assert draft('font') == ['kai', None, None]; two.locator('[data-font="ming"]').click(); two.locator('[data-align="center"]').click(); expect(two.locator('[data-font="ming"]')).to_have_attribute('aria-pressed', 'true')
    ok('font, size and alignment: for the whole deck, or for one song, and back; another font for the credits')

    def drag(box, dx, dy, shown=None):  # with the mouse alone; dx and dy in points on the slide
        stage = page.locator('.sl-stage'); stage.scroll_into_view_if_needed(); r, k = page.locator(f'[data-sl-box="{box}"]').bounding_box(), stage.bounding_box()['width'] / 960; x, y = r['x'] + r['width'] / 2, r['y'] + r['height'] / 2
        page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x + dx * k, y + dy * k, steps=5); assert not shown or page.locator('.sl-stage.' + shown).count(), shown; page.mouse.up(); until("!document.querySelector('.held')"); return draft('moved')
    near = lambda got, want: all(abs(a - b) <= 2 for a, b in zip(got, want, strict=True)); one.locator('[data-align=""]').click(); expect(page.locator('.sl-nav p')).to_contain_text('第 1／8 頁'); buttons = page.locator('#sl-view button:not([data-sl-box])'); expect(buttons).to_have_text(['← 上一頁', '下一頁 →'])  # nothing to press before dragging
    deck, first, other = drag('words', 30, 45); assert deck is None and other is None and near(first['words'], [30, 45]), first; expect(one.locator('[data-sl-own]')).to_have_text('國語・7 頁・另設位置'); expect(buttons).to_have_text(['← 上一頁', '下一頁 →', '還原位置', '全部套用'])
    up = drag('foot', 0, -900)[1]; assert near(up['words'], [30, 45]) and up['foot'][0] == 0 and -420 < up['foot'][1] < -380, up; expect(page.locator('#sl-view .ly-note')).to_contain_text('重疊')  # it stops at the top of the slide, over the words
    down = drag('foot', 0, 900)[1]; assert near(down['foot'], [0, 8]), down; expect(page.locator('#sl-view .ly-note')).to_have_count(0)
    to_middle = page.evaluate("(([s,w])=>(s.left+s.width/2-w.left-w.width/2)*960/s.width)(['.sl-stage','[data-sl-box=words]'].map(q=>document.querySelector(q).getBoundingClientRect()))"); middle = drag('words', to_middle + 4, 0, 'mid-x')[1]['words']; assert near(middle, [30 + to_middle, 45]), (middle, to_middle)  # settles exactly in the middle
    left = lambda: round(page.locator('[data-sl-box="words"]').bounding_box()['x']); at = left(); one.locator('[data-align="center"]').click(); until("getComputedStyle(document.querySelector('#sl-view .sl-words')).textAlign==='center'"); assert abs(left() - at) <= 1 and near(draft('moved')[1]['words'], [0, 45]), 'another alignment leaves the words where they are'
    one.locator('[data-align=""]').click(); until("getComputedStyle(document.querySelector('#sl-view .sl-words')).textAlign==='left'"); assert draft('moved')[1]['words'] == [0, 45]; middle = drag('words', to_middle + 30, 0, 'mid-x')[1]['words']  # now in their usual place for this alignment, and back to the middle
    page.click('[data-sl-key="all"]'); expect(buttons).to_have_text(['← 上一頁', '下一頁 →', '還原位置']); deck, first, other = draft('moved'); assert deck['words'] == middle and first is None and other is None
    at = left(); page.click('[data-sl-set="align"][data-v="center"]'); until("getComputedStyle(document.querySelector('#sl-view .sl-words')).textAlign==='center'"); deck = draft('moved')[0]; assert abs(left() - at) <= 1 and deck['words'] == [0, 45], ('the same for the whole deck', deck); page.click('[data-sl-set="align"][data-v="left"]')
    page.click('[data-sl-key="home"]'); expect(buttons).to_have_text(['← 上一頁', '下一頁 →', '還原位置', '全部套用']); assert draft('moved') == [deck, {}, None], draft('moved')  # song 1 is where it usually is, song 2 follows the deck

    phone = browser_context(b, BASE, viewport={'width': 390, 'height': 700}, locale='zh-HK', has_touch=True, is_mobile=True); login(phone, password); q = phone.new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errors.append(str(e))); q.goto(BASE + '/members/ppt/')
    q.evaluate("d=>localStorage.setItem('fhcem-slides-v1',d)", page.evaluate("localStorage.getItem('fhcem-slides-v1')")); q.reload(); q.locator('.sl-stage').wait_for(); touch = phone.new_cdp_session(q); assert '先按住文字' in q.locator('#sl-view .att-help').inner_text() and '先按住文字' not in page.locator('#sl-view .att-help').inner_text()
    still = "()=>new Promise(ok=>{let y;const f=()=>{if(y===scrollY)ok(y);else{y=scrollY;setTimeout(f,250)}};f()})"
    def finger(dx, dy, hold):  # on the words, in px; returns where they are now and how far the page scrolled
        q.evaluate("document.querySelector('.sl-stage').scrollIntoView({block:'center'})"); top = q.evaluate(still); r = q.locator('[data-sl-box="words"]').bounding_box(); x, y = r['x'] + r['width'] / 2, r['y'] + r['height'] / 2; send = lambda kind, *at: touch.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': a, 'y': c} for a, c in at]})
        send('touchStart', (x, y)); q.wait_for_timeout(hold)
        for i in range(1, 9): send('touchMove', (x + dx * i / 8, y + dy * i / 8)); q.wait_for_timeout(16)
        send('touchEnd'); return q.evaluate("JSON.parse(localStorage.getItem('fhcem-slides-v1')).items[0].moved.words??null"), q.evaluate(still) - top
    spot, scrolled = finger(0, -120, 0); assert spot is None and scrolled > 60, ('a swipe scrolls and moves nothing', spot, scrolled)
    spot, scrolled = finger(10, 50, 350); k = 960 / q.locator('.sl-stage').bounding_box()['width']; assert spot and near(spot, [10 * k, 50 * k]) and scrolled == 0, ('after holding, the words follow the finger and the page stays', spot, scrolled)
    ok('text boxes: dragged with nothing but the mouse, or a finger after holding; a swipe scrolls; they stop at the edge, settle in the middle, for one song or for all')

    # on a phone the preview is below the songs: a small one stays on the screen while a song is changed
    bar, song = q.locator('#sl-bar'), q.locator('.sl-song').nth(1); song.locator('[data-tab="bg"]').tap(); expect(bar).to_contain_text('第 8／8 頁'); song.locator('[data-kind="圖案及素色"]').tap(); song.locator('[data-bg="black"]').tap(); song.locator('[data-ink]').nth(1).tap(); assert q.evaluate("(r=>r.top>0&&Math.round(r.bottom)<=innerHeight)(document.querySelector('#sl-bar').getBoundingClientRect())"), 'still on the screen'
    ink = song.locator('[data-ink]').nth(1).get_attribute('data-ink'); expect(bar.locator('.sl-words')).to_have_css('color', f"rgb({', '.join(str(int(ink[i:i + 2], 16)) for i in (0, 2, 4))})"); bar.locator('[data-sl-key="back"]').tap(); expect(bar).to_contain_text('第 7／8 頁'); assert bar.locator('.sl-words').inner_text() == '哈利路亞\n阿們'
    bar.locator('[data-sl-key="show"]').tap(); q.evaluate(still); assert abs(q.locator('#sl-view-title').bounding_box()['y']) < 90 and q.evaluate("document.activeElement.id") == 'sl-view-title'; expect(page.locator('#sl-bar')).to_be_hidden(); phone.close()
    ok('phone: a small preview at the bottom follows every change and leads to the large one')

    page.set_viewport_size({'width': 1440, 'height': 1000}); expect(page.locator('#sl-view .sl-count')).to_have_text('1'); page.click('[data-sl-set="number"][data-v="song"]'); expect(page.locator('#sl-view .sl-count')).to_have_text('1 / 7')
    for box, usual, all_ in (('#sl-size', '60', '36 40 44 48 54 60 66 72'), ('#sl-small', '18', '14 16 18 20')):
        expect(page.locator(box)).to_have_value(usual); assert page.locator(box + ' option').all_inner_texts() == all_.split(), box
    page.select_option('#sl-size', '66'); page.select_option('#sl-small', '16'); until("(w=>w('.sl-words',66)&&w('.sl-foot',16)&&w('.sl-count',16))((c,pt)=>{const e=document.querySelector('#sl-view '+c);return Math.abs(parseFloat(getComputedStyle(e).fontSize)-pt/960*e.parentElement.clientWidth)<.2})"); page.fill('#sl-name', '主日:詩歌/測試'); page.click('#sl-save'); expect(page.locator('#sl-check')).to_contain_text('《測試歌晨光》'); expect(page.locator('#sl-check')).to_contain_text('以下 2 首'); page.screenshot(path=str(SHOTS / 'reminder-1440.png'))
    for w, h in ((1440, 1000), (390, 844)):
        page.set_viewport_size({'width': w, 'height': h}); r = page.evaluate("()=>{const d=document.querySelector('#sl-check'),r=d.getBoundingClientRect(),l=d.querySelector('li').getBoundingClientRect();return [r.left-(document.documentElement.clientWidth-r.right),r.top-(innerHeight-r.bottom),l.left-r.left]}")
        assert abs(r[0]) <= 2 and abs(r[1]) <= 2 and r[2] >= 40, ('reminder centred, bullets inside', w, r); page.screenshot(path=str(SHOTS / f'reminder-{w}.png'))
    page.set_viewport_size({'width': 1440, 'height': 1000}); assert page.locator('#sl-songs button:disabled').first.evaluate('e=>getComputedStyle(e).cursor') == 'not-allowed'
    page.click('#sl-check [data-back]'); expect(page.locator('#sl-check')).to_be_hidden(); expect(page.locator('.sl-thumbs button')).to_have_count(8)
    page.click('#sl-save'); name, z, raw = pptx(page); expect(page.locator('#sl-save')).to_have_text('已下載'); w = words(z); (SHOTS / 'deck.pptx').write_bytes(raw); expect(page.locator('#sl-save')).to_have_text('下載 PPTX'); expect(page.locator('#sl-save')).to_be_enabled()
    assert name == '主日 詩歌 測試.pptx', name; assert len(w) == 8 and w[0][:2] == ['晨早的光照遍山崗', '我們同心歡喜歌唱'] and w[0][-1] == '1 / 7', w[0]  # 頁碼 set to 每首歌 above
    assert '每天都有改過了的盼望' in w[2] and '直到日落星光滿天' in w[2] and '每天都有改過的盼望' in w[5] and '直到日落星光滿天 哈利路亞' in w[5] and w[6][:2] == ['哈利路亞', '阿們'], (w[2], w[5], w[6]); assert '《測試歌晨光》［國語］' in w[0] and '詩集：測試集，7' in w[0] and w[7][-1] == '1 / 1'; assert not any('未核對' in t for s in w for t in s)
    x, last = (z.read(f'ppt/slides/slide{n}.xml').decode() for n in (1, 8)); assert f'srgbClr val="{chosen}"' in x and 'name="背景"' in x and 'outerShdw' in x and 'outerShdw' not in last; assert 'sz="6600"' in x and 'sz="1600"' in x and 'sz="3600"' in last, re.findall(r'sz="\d+"', last)
    faces = lambda xml, name: set(re.findall(r'<a:(?:latin|ea|cs) typeface="([^"]+)"', xml.split(f'name="{name}"')[1].split('</p:sp>')[0])); assert [faces(s, n) for s in (x, last) for n in ('歌詞', '詩歌資料', '頁數')] == [{'標楷體'}, {'微軟正黑體'}, {'微軟正黑體'}, {'新細明體'}, {'微軟正黑體'}, {'微軟正黑體'}]
    assert x.count('<p:ph type="title"/>') == 1 and x.count('txBox="1"') == 2, 'the words are the title of the slide; credits and 1 / 6 are text boxes'
    assert 'name="底色"' in x and '<a:alphaModFix amt="35000"/>' in x and 'alphaModFix' not in last, 'a darkened photo stays adjustable in PowerPoint'
    off = lambda n, name: [int(v) / 12700 for v in re.search(r'<a:off x="(\d+)" y="(\d+)"', z.read(f'ppt/slides/slide{n}.xml').decode().split(f'name="{name}"')[1]).groups()]
    assert near(off(1, '歌詞'), [43, 26]) and near(off(1, '詩歌資料'), [43, 411]) and near(off(8, '歌詞'), [43, 71]) and near(off(8, '詩歌資料'), [43, 419]), [off(n, name) for n in (1, 8) for name in ('歌詞', '詩歌資料')]; centred = lambda xml: bool(re.search(r'<a:pPr[^>]*algn="ctr"', xml)); assert centred(last) and not centred(x), 'song 2 alone is centred, and moved with the deck'
    assert len([n for n in z.namelist() if re.match(r'ppt/media/.', n)]) == 2; assert not sent, sent
    ok(f'未核對 reminder, then a PPTX of 8 slides ({len(raw) // 1024} KB): order, changed words, credits, fonts, sizes, one copy of each picture, each song in its own place')

    cut = io.BytesIO()
    with zipfile.ZipFile(cut, 'w', zipfile.ZIP_DEFLATED) as out:  # as if one slide had been deleted in PowerPoint
        for n in z.namelist(): out.writestr(n, re.sub(rb'<p:sldId id="257"[^>]*/>', b'', z.read(n)) if n == 'ppt/presentation.xml' else z.read(n))
    page.locator('#sl-renumber summary').click(); expect(page.locator('#sl-renumber .sl-drop')).to_be_visible()
    with page.expect_download() as d: page.locator('#sl-re-file').set_input_files({'name': '主日.pptx', 'mimeType': 'application/octet-stream', 'buffer': cut.getvalue()})
    assert d.value.suggested_filename == '主日（已更新頁碼）.pptx'; w = words(zipfile.ZipFile(d.value.path())); assert [t[-1] for t in w] == ['1 / 6', '2 / 7', '2 / 6', '3 / 6', '4 / 6', '5 / 6', '6 / 6', '1 / 1'], [t[-1] for t in w]; expect(page.locator('#sl-re-note')).to_contain_text('2 首詩歌，共 7 頁')
    page.locator('#sl-re-file').set_input_files({'name': 'x.pptx', 'mimeType': 'application/octet-stream', 'buffer': b'no'}); expect(page.locator('#sl-re-note')).to_contain_text('未能開啟'); assert not sent, sent
    ok('1 / 7 written again after a slide was deleted in PowerPoint; the file never leaves the device')

    page.reload(); expect(page.locator('.sl-song')).to_have_count(2); one = page.locator('.sl-song').nth(0); tab(one, 'ly'); assert len(names()) == 5; part(1).click(); box = one.locator('textarea'); expect(box).to_have_value(re.compile('改過了的盼望')); expect(page.locator('#sl-foot')).to_have_value('hei'); expect(page.locator('[data-sl-set="font"][data-v="kai"]')).to_have_attribute('aria-pressed', 'true'); expect(page.locator('#sl-size')).to_have_value('66'); expect(page.locator('#sl-small')).to_have_value('16')
    page.evaluate("()=>{const k='fhcem-slides-v1',d=JSON.parse(localStorage.getItem(k));d.size=58;delete d.small;localStorage.setItem(k,JSON.stringify(d))}"); page.reload(); expect(page.locator('#sl-size')).to_have_value('54'); expect(page.locator('#sl-small')).to_have_value('18')  # a draft from before the lists
    until("document.querySelector('.sl-page')"); assert page.evaluate("getComputedStyle(document.querySelector('.sl-page')).backgroundImage.length") > 5000
    api(admin, 'PATCH', 'lyrics', {'id': la['id'], 'version': la['version'], 'label': '國語', 'body': A.replace('晨早', '清早'), 'sequence': la['sequence'], 'credits': la['credits'], 'note': '', 'checked': True})
    page.reload(); one = page.locator('.sl-song').nth(0); expect(one).to_contain_text('詩歌庫的歌詞已更新'); one.locator('[data-sl="fresh"]').click(); expect(one).to_contain_text('歌詞已核對'); expect(one).to_contain_text('4 頁')
    tab(one, 'ly'); one.locator('[id^="sl-ver-"]').select_option(label='English（未核對）'); expect(one.locator('h3')).to_contain_text('Morning Test'); expect(one).to_contain_text('1 頁')
    ok('draft and photo kept after a reload; corrected 歌詞 announced; another version chosen')

    page.goto(BASE + f'/members/songs/?song={a}'); page.locator('[data-ly-slides]').first.click(); expect(page.locator('#toast')).to_contain_text('共 3 首'); page.goto(BASE + '/members/ppt/'); expect(page.locator('.sl-song')).to_have_count(3); expect(page.locator('.sl-song').nth(2)).to_contain_text('歌詞已核對')
    page.locator('[data-sl="song-up"][data-i="2"]').click(); expect(page.locator('.sl-song').nth(1)).to_contain_text('測試歌晨光'); one = page.locator('.sl-song').nth(1); tab(one, 'bg'); one.locator('[data-kind="圖案及素色"]').click(); one.locator('[data-bg="dawn"]').click(); expect(one.locator('[data-bg="dawn"]')).to_have_attribute('aria-pressed', 'true'); one.locator('[data-sl="bg-all"]').click(); until("(d=>d.items.every(x=>x.bg==='dawn'))(JSON.parse(localStorage.getItem('fhcem-slides-v1')))")
    ok('added from the song page; songs moved; one background for all')
    tab(page.locator('.sl-song').nth(0), 'ly'); tab(page.locator('.sl-song').nth(2), 'st'); page.locator('#sl-pages .sl-all').evaluate('e=>e.open=true'); page.wait_for_timeout(300)
    for width, height in [(1440, 1000), (390, 844), (320, 740)]:
        page.set_viewport_size({'width': width, 'height': height}); page.wait_for_timeout(200)
        assert not page.evaluate('document.documentElement.scrollWidth > innerWidth + 1'), f'overflow {width}'; small = page.evaluate(SMALL); assert not small, (width, small); assert not page.evaluate(HOLD), 'text to drag'
        page.screenshot(path=str(SHOTS / f'slides-{width}.png'), full_page=True)
    ok('320, 390 and 1440: no overflow, every control ≥ 44px')

    page.set_viewport_size({'width': 1440, 'height': 1000}); page.click('#member-logout'); page.wait_for_url(BASE + '/'); assert page.evaluate("localStorage.getItem('fhcem-slides-v1')") is None
    login(ctx, password); page.goto(BASE + '/members/ppt/'); expect(page.locator('#sl-songs')).to_contain_text('未選詩歌'); assert page.evaluate("indexedDB.databases().then(l=>l.length)") == 0
    ok('登出 clears the draft and photos')
    assert not errors, errors; b.close()
print(f'check-slides: {len(checks)} checks passed; screenshots in {SHOTS}')
