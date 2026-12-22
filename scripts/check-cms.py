"""內容管理 end to end against a LOCAL `wrangler dev` with migration 0005 (it publishes and
removes test content, so it refuses anything but localhost).

usage: python3 scripts/check-cms.py https://localhost:8787 [--shots DIR]
Reads the local admin password hidden (getpass). Covers: tiles; field error; picture upload and
shrinking; preview; publish; home card and event page; conflict between two windows; history and
restore; order; urgent banner; removal; no overflow and controls of at least 44px at 390 and 1440.
"""
import base64, getpass, sys, tempfile, time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from browser_target import browser_target, browser_context

argv = sys.argv[1:]
SHOTS = Path('evidence/cms')
if '--shots' in argv:
    i = argv.index('--shots'); SHOTS = Path(argv[i + 1]); del argv[i:i + 2]
BASE, LOCAL = browser_target(argv[0] if argv else 'https://localhost:8787')
if not LOCAL:
    raise SystemExit('Refusing to write test data outside localhost.')
password = getpass.getpass('Local admin password (hidden): ')
HK = datetime.now(timezone(timedelta(hours=8)))
day = lambda n: (HK + timedelta(days=n)).strftime('%Y-%m-%d')
TAG = time.strftime('%H%M%S')
errors = []
SMALL = '''[...document.querySelectorAll('#cms a.b,#cms button,#cms input:not([type=radio]):not([type=checkbox]):not([type=file]),#cms select,#cms .pick span,#cms .tick,#cms .cms-list a')]
 .filter(e=>e.getClientRects().length).map(e=>[e.textContent.trim().slice(0,12)||e.id,...['width','height'].map(k=>Math.round(e.getBoundingClientRect()[k]))]).filter(([,w,h])=>w<44||h<44)'''


def ok(t): print('ok', t, flush=True)


def layout(page, label):
    wide = page.evaluate('document.documentElement.scrollWidth-innerWidth')
    assert wide <= 1, f'{label}: overflow {wide}px'
    small = page.evaluate(SMALL)
    assert not small, f'{label}: small controls {small}'


def shot(page, name, full=True):
    SHOTS.mkdir(parents=True, exist_ok=True)
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / (name + '.png')), full_page=full, animations='disabled')


def toast(page, text): expect(page.locator('#cms-toast')).to_contain_text(text)


with sync_playwright() as p:
    browser = p.chromium.launch()
    phone = browser_context(browser, BASE, viewport={'width': 390, 'height': 844}, locale='zh-HK')
    r = phone.request.post(BASE + '/api/login', headers={'Origin': BASE}, data={'password': password}, max_redirects=0)
    assert r.status == 200 and r.json()['role'] == 'admin', r.status
    desk = browser_context(browser, BASE, viewport={'width': 1440, 'height': 900}, locale='zh-HK', storage_state=phone.storage_state())

    def new(ctx):
        page = ctx.new_page(); page.set_default_timeout(10000)
        page.on('pageerror', lambda e: errors.append(str(e))); page.on('dialog', lambda d: d.accept())
        return page
    m, d = new(phone), new(desk)

    # A 3000x2000 test poster drawn in the browser.
    jpg = base64.b64decode(m.evaluate('''()=>{const c=document.createElement('canvas');c.width=3000;c.height=2000;const g=c.getContext('2d');g.fillStyle='#1D4A37';g.fillRect(0,0,3000,2000);g.fillStyle='#fff';g.font='260px sans-serif';g.fillText('TEST POSTER',500,1050);return c.toDataURL('image/jpeg').split(',')[1]}'''))
    poster = Path(tempfile.mkdtemp()) / '海報.jpg'; poster.write_bytes(jpg)

    m.goto(BASE + '/members/edit/'); expect(m.locator('.cms-tiles').first.locator('li')).to_have_count(8)
    layout(m, 'tiles 390'); shot(m, 'tiles-390')
    d.goto(BASE + '/members/edit/'); expect(d.locator('h1')).to_have_text('內容管理'); layout(d, 'tiles 1440'); shot(d, 'tiles-1440')
    ok('tiles on phone and computer')

    m.goto(BASE + '/members/edit/#/event/new'); m.locator('button[type=submit]').click()
    expect(m.locator('#f-title-e')).to_contain_text('必須填寫'); ok('missing title is explained')
    title = '測試活動' + TAG
    m.fill('#f-title', title); expect(m.locator('#f-title-e')).to_have_text(''); m.fill('#f-start_date', day(5)); m.fill('#f-start_time', '14:30'); m.fill('#f-end_time', '16:30')
    m.fill('#f-place', '正堂'); m.fill('#f-body', '第一段簡介。\n\n第二段簡介，見 https://example.org/ 。'); m.fill('#f-youtube', 'https://youtu.be/abcdefghijk'); m.check('#f-home')
    m.locator('[data-up=images]').set_input_files(str(poster)); expect(m.locator('.ups li')).to_have_count(1)
    layout(m, 'event form 390'); shot(m, 'event-form-390')
    m.locator('[data-preview]').click(); frame = m.frame_locator('.cms-preview iframe')
    expect(frame.locator('.post h3', has_text=title)).to_be_visible(); shot(m, 'preview-390', False); m.locator('[data-close]').click(); ok('preview on phone')
    m.locator('button[type=submit]').click(); toast(m, '已發佈'); expect(m.locator('.cms-list b', has_text=title)).to_be_visible(); layout(m, 'list 390'); shot(m, 'list-390')
    pub = new(phone); pub.goto(BASE + '/'); card = pub.locator('.news', has_text=title); expect(card).to_be_visible()
    size = pub.evaluate("async()=>{const i=document.querySelector('.news img');await i.decode();return [i.naturalWidth,i.naturalHeight]}"); assert size == [1600, 1067], size
    layout(pub, 'home 390'); shot(pub, 'home-390', False)
    card.click(); expect(pub.locator('.post', has_text=title).locator('iframe')).to_have_attribute('src', 'https://www.youtube-nocookie.com/embed/abcdefghijk'); layout(pub, 'activities 390'); shot(pub, 'activities-390')
    expect(pub.locator('.edit-link').first).to_be_visible(); ok('home card, event page, picture reduced to 1600px, edit link')

    # An expired login keeps the text, and the draft survives a reload.
    m.goto(BASE + '/members/edit/#/notice/new'); m.fill('#f-title', '草稿' + TAG); jar = phone.cookies(); phone.clear_cookies()
    m.locator('button[type=submit]').click(); expect(m.locator('.cms-status')).to_contain_text('登入已過期'); expect(m.locator('#f-title')).to_have_value('草稿' + TAG)
    phone.add_cookies(jar); m.reload(wait_until='domcontentloaded'); m.locator('[data-draft]').click(); expect(m.locator('#f-title')).to_have_value('草稿' + TAG); layout(m, 'draft 390')
    m.goto(BASE + '/members/edit/#/notice'); m.goto(BASE + '/members/edit/#/notice/new'); m.locator('[data-nodraft]').click(); expect(m.locator('.draft-note')).to_have_count(0); ok('expired login and draft')

    # Two windows on the same item: the later save is refused.
    m.goto(BASE + '/members/edit/#/event')
    m.locator('.cms-list a', has_text=title).click(); expect(m.locator('#f-title')).to_have_value(title); url = m.url
    d.goto(url); d.reload(wait_until='domcontentloaded'); expect(d.locator('#f-title')).to_have_value(title); expect(d.frame_locator('.cms-preview iframe').locator('.post h3', has_text=title)).to_be_visible()
    d.locator('input[name=pv][value=desk]').check(force=True); layout(d, 'form 1440'); shot(d, 'event-form-1440', False)
    d.fill('#f-place', '副堂'); d.locator('button[type=submit]').click(); toast(d, '已發佈')
    m.fill('#f-place', '203 室'); m.locator('button[type=submit]').click(); expect(m.locator('.cms-status')).to_contain_text('另一人剛剛儲存'); expect(m.locator('#f-place')).to_have_value('203 室')
    m.locator('[data-reload]').click(); expect(m.locator('#f-place')).to_have_value('副堂'); ok('conflict is refused and explained')

    item = url.split('/')[-1]; d.goto(BASE + '/members/edit/#/history/' + item); expect(d.locator('.cms-hist > li')).to_have_count(2)
    expect(d.locator('.diff li')).to_have_count(1); expect(d.locator('.diff')).to_contain_text('地點'); expect(d.locator('.diff del')).to_have_text('正'); expect(d.locator('.diff ins')).to_have_text('副'); layout(d, 'history 1440'); shot(d, 'history-1440')
    m.goto(BASE + '/members/edit/#/history/' + item); expect(m.locator('.diff li')).to_have_count(1); layout(m, 'history 390'); shot(m, 'history-390'); m.goto(url)
    d.locator('[data-back]').click(); toast(d, '已還原'); expect(d.locator('.cms-hist > li')).to_have_count(3)
    pub.goto(BASE + '/activities/'); expect(pub.locator('.post-meta', has_text='正堂')).to_have_count(1); ok('restore an old version')

    d.goto(BASE + '/members/edit/#/staff'); names = d.locator('.cms-list b'); before = names.all_text_contents(); layout(d, 'staff 1440'); shot(d, 'staff-1440')
    d.locator('[data-move="0"][data-by="1"]').click(); toast(d, '次序已更新'); expect(names.first).to_have_text(before[1])
    d.locator('[data-move="0"][data-by="1"]').click(); expect(names.first).to_have_text(before[0]); ok('order up and down')

    m.goto(BASE + '/members/edit/#/notice/urgent'); m.fill('#f-title', '測試緊急通告' + TAG); expect(m.locator('#f-urgent')).to_be_checked(); assert m.input_value('#f-urgent_until').endswith('T23:59')
    m.locator('[data-preview]').click(); m.locator('.pv-home input').check(); expect(m.frame_locator('.cms-preview iframe').locator('.urgent')).to_contain_text(TAG); shot(m, 'urgent-preview-390', False); m.locator('[data-close]').click()
    m.fill('#f-urgent_until', day(1) + 'T12:00'); m.locator('button[type=submit]').click(); toast(m, '已發佈')
    pub.goto(BASE + '/about/'); expect(pub.locator('.urgent')).to_contain_text('測試緊急通告' + TAG); layout(pub, 'banner 390'); shot(pub, 'urgent-390', False); ok('urgent banner on every page')
    for path in ('/', '/activities/', '/notices/'):
        w = new(desk); w.goto(BASE + path); layout(w, path); w.evaluate('document.querySelectorAll(".reveal,.week").forEach(e=>e.classList.add("in"))'); shot(w, 'public' + path.replace('/', '-').rstrip('-') + '-1440', path != '/'); w.close()

    m.goto(BASE + '/members/edit/#/meeting'); m.locator('.cms-list a', has_text='以斯帖團').click(); expect(m.locator('.slot')).to_have_count(2); layout(m, 'meeting 390'); shot(m, 'meeting-390')
    m.goto(BASE + '/members/edit/#/editors'); expect(m.locator('#f-email')).to_be_visible(); layout(m, 'editors 390'); shot(m, 'editors-390')
    m.goto(BASE + '/members/edit/#/home'); layout(m, 'home order 390')
    d.goto(BASE + '/members/'); expect(d.locator('.side-nav a', has_text='內容管理')).to_be_visible(); shot(d, 'members-1440', False);
    # The menu must open these pages, not only change the address.
    d.locator('.side-nav a', has_text='內容管理').click(); expect(d.locator('.cms')).to_be_visible(); d.go_back(); expect(d.locator('.side-nav a', has_text='會友消息')).to_be_visible()
    for path, name in (('/members/news/', '會友消息'), ('/members/edit/', '內容管理'), ('/members/updates/', '網站更新')):  # the same menu on every member page
        d.goto(BASE + path); expect(d.locator('.side-nav a')).to_have_count(9); expect(d.locator('.side-nav a.active')).to_contain_text(name); expect(d.locator('#member-logout')).to_be_visible()
    d.locator('.side-nav a', has_text='會友消息').click(); expect(d.locator('h1')).to_have_text('會友消息'); expect(d.locator('.side-nav a.active')).to_have_text('會友消息'); d.goto(BASE + '/members/')
    ok('timetable form, allow-list, member menu')

    for kind, text in (('notice', '測試緊急通告' + TAG), ('event', title)):
        m.goto(BASE + '/members/edit/#/' + kind); m.locator('.cms-list a', has_text=text).click(); m.locator('[data-remove]').click(); toast(m, '已移除')
    pub.goto(BASE + '/'); expect(pub.locator('.news', has_text=title)).to_have_count(0); expect(pub.locator('.urgent', has_text=TAG)).to_have_count(0); ok('removed content is gone')
    assert not errors, errors
    for ctx in (phone, desk): ctx.unroute_all(behavior='ignoreErrors')
    browser.close()
print('PASS')
