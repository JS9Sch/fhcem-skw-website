"""內容管理 end to end against a LOCAL `wrangler dev` with the D1 migrations (it publishes and
removes test content, so it refuses anything but localhost).

usage: python3 scripts/check-cms.py https://localhost:8787 [--part write|lists|people] [--shots DIR]
Reads the local admin password hidden (getpass). The three parts change different content, so they
may run side by side against one local site. Covers:
 write   home; every missing field listed; picture upload, bar and shrinking; preview; publish with
         看網頁 and 復原; home card and event page; drafts; expired login; two windows on one item;
         修改紀錄 and 還原.
 lists   search, 顯示中/已結束, 「⋯」, 複製, order by arrows and by dragging, removal and 還原,
         緊急通告 (question, banner, 立即收起), the member menu, 使用指南; a new 聚會 on the timetable
         and on 團契點名 at once, and gone from both after removal; 來信 (reply link, 已處理, delete).
 people  准許名單: two templates together, one switch, search, 名單紀錄, 改回, own template, removal.
Every screen: no overflow and controls of at least 44px at 390 and 1440.
"""
import base64, getpass, re, sys, tempfile, time, uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from browser_target import browser_target, browser_context

argv = sys.argv[1:]
SHOTS = PART = None
if '--shots' in argv:
    i = argv.index('--shots'); SHOTS = Path(argv[i + 1]); del argv[i:i + 2]
if '--part' in argv:
    i = argv.index('--part'); PART = argv[i + 1]; del argv[i:i + 2]
BASE, LOCAL = browser_target(argv[0] if argv else 'https://localhost:8787')
if not LOCAL:
    raise SystemExit('Refusing to write test data outside localhost.')
password = getpass.getpass('Local admin password (hidden): ')
EDIT = BASE + '/members/edit/#/'
HK = datetime.now(timezone(timedelta(hours=8)))
day = lambda n: (HK + timedelta(days=n)).strftime('%Y-%m-%d')
TAG = time.strftime('%H%M%S')
errors = []
SMALL = '''[...document.querySelectorAll('#cms-top a,#cms-note :is(a,button),#cms :is(a,button,summary,select,textarea,.ui-switch,.ui-tile,.ui-drop,.pick span),#cms input:not([type=radio],[type=checkbox],[type=file]),dialog :is(a,button)')]
 .filter(e=>e.getClientRects().length&&!e.closest('.cms-banner')).map(e=>[e.textContent.trim().slice(0,12)||e.id,...['width','height'].map(k=>Math.round(e.getBoundingClientRect()[k]))]).filter(([,w,h])=>w<44||h<44)'''


def ok(t): print('ok', t, flush=True)


def layout(page, label):
    wide = page.evaluate('document.documentElement.scrollWidth-innerWidth')
    assert wide <= 1, f'{label}: overflow {wide}px'
    small = page.evaluate(SMALL)
    assert not small, f'{label}: small controls {small}'
    if SHOTS:
        SHOTS.mkdir(parents=True, exist_ok=True); page.wait_for_timeout(250)
        page.screenshot(path=str(SHOTS / (label.replace(' ', '-') + '.png')), full_page=True, animations='disabled')


def said(page, text): expect(page.locator('#cms-note')).to_contain_text(text)
def rows(page): return page.locator('#cms-rows .ui-go b')
def publish(page): page.locator('.cms-actions [type=submit]').click()
def more(page, name, action):  # 「⋯」 of one row
    page.get_by_role('button', name=f'「{name}」的選項').click(); page.locator('.ui-menu').get_by_text(action, exact=True).click()
def answer(page, title, button):
    box = page.locator('.ui-ask'); expect(box.locator('h2')).to_contain_text(title); box.get_by_role('button', name=button, exact=True).click()


def write(m, d, new, phone, desk):
    # A 3000x2000 test poster drawn in the browser.
    jpg = base64.b64decode(m.evaluate('''()=>{const c=document.createElement('canvas');c.width=3000;c.height=2000;const g=c.getContext('2d');g.fillStyle='#1D4A37';g.fillRect(0,0,3000,2000);g.fillStyle='#fff';g.font='260px sans-serif';g.fillText('TEST POSTER',500,1050);return c.toDataURL('image/jpeg').split(',')[1]}'''))
    poster = Path(tempfile.mkdtemp()) / '海報.jpg'; poster.write_bytes(jpg)
    m.goto(EDIT); expect(m.locator('.cms-work').first.locator('li')).to_have_count(10); expect(m.locator('.top')).to_be_hidden(); layout(m, 'home 390')
    d.goto(EDIT); expect(d.locator('h1')).to_have_text('內容管理'); expect(d.locator('.side-nav a')).to_have_count(9); layout(d, 'home 1440'); ok('home on phone and computer')

    m.goto(EDIT + 'event/new'); publish(m); wrong = m.locator('.cms-wrong'); expect(wrong).to_contain_text('請改好 2 項'); expect(m.locator('#f-title-e')).to_contain_text('必須填寫')
    wrong.locator('.ui-act').nth(1).click(); expect(m.locator('#f-start_date')).to_be_focused()
    title = '測試活動' + TAG; m.fill('#f-title', title); expect(m.locator('#f-title-e')).to_have_text(''); expect(wrong.locator('li')).to_have_count(1); m.fill('#f-start_date', day(5)); expect(wrong).to_be_empty(); ok('every missing field is listed and cleared')
    m.fill('#f-start_time', '14:30'); m.fill('#f-end_time', '16:30'); m.fill('#f-place', '正堂'); m.fill('#f-body', '第一段簡介。\n\n第二段簡介，見 https://example.org/ 。')
    for part in m.locator('.cms-sec summary').all(): part.click()
    m.fill('#f-youtube', 'https://youtu.be/abcdefghijk'); m.locator('[data-f=home] .ui-switch').click(); expect(m.locator('#f-home')).to_be_checked()
    m.locator('[data-up=images]').set_input_files(str(poster)); expect(m.locator('.ups img')).to_have_count(1); expect(m.locator('.ui-up')).to_have_count(0); layout(m, 'event form 390')
    m.locator('[data-preview]').click(); expect(m.frame_locator('.cms-preview iframe').locator('.post h3', has_text=title)).to_be_visible(); layout(m, 'preview 390'); m.keyboard.press('Escape'); expect(m.locator('.cms-preview')).to_be_hidden(); ok('preview on phone')
    publish(m); said(m, f'已發佈「{title}」'); expect(rows(m).filter(has_text=title)).to_be_visible(); layout(m, 'published 390'); link = m.locator('#cms-note a', has_text='看網頁').get_attribute('href')
    pub = new(phone); pub.goto(BASE + '/'); card = pub.locator('.news', has_text=title); expect(card).to_be_visible()
    size = pub.evaluate("async()=>{const i=document.querySelector('.news img');await i.decode();return [i.naturalWidth,i.naturalHeight]}"); assert size == [1600, 1067], size
    layout(pub, 'site home 390'); pub.goto(BASE + link); post = pub.locator('.post', has_text=title); expect(post).to_be_in_viewport(); expect(post.locator('iframe')).to_have_attribute('src', 'https://www.youtube-nocookie.com/embed/abcdefghijk'); layout(pub, 'activities 390')
    expect(pub.locator('.edit-link').first).to_be_visible(); ok('home card, 看網頁, picture reduced to 1600px, edit link')

    # What is typed is kept: when the login has expired, on 內容管理's home, and until it is deleted.
    m.goto(EDIT + 'notice/new'); m.fill('#f-title', '草稿' + TAG); jar = phone.cookies(); phone.clear_cookies()
    publish(m); expect(wrong).to_contain_text('登入已過期'); expect(m.locator('#f-title')).to_have_value('草稿' + TAG); phone.add_cookies(jar)
    m.goto(EDIT); m.reload(wait_until='domcontentloaded'); expect(m.locator('.ui-msg.warn')).to_contain_text('草稿' + TAG); layout(m, 'draft on home 390'); m.locator('.ui-msg.warn').get_by_text('繼續填寫').click(); expect(m.locator('#f-title')).to_have_value('草稿' + TAG); expect(m.locator('.cms-status')).to_contain_text('已載入草稿')
    m.locator('.cms-back').click(); m.locator('[data-drop-draft]').click(); answer(m, '刪除這份草稿', '取消'); m.locator('[data-drop-draft]').click(); answer(m, '刪除這份草稿', '刪除草稿'); expect(m.locator('.ui-msg.warn')).to_have_count(0); ok('expired login and draft')

    # Two windows on the same item: the later save is refused.
    m.goto(EDIT + 'event'); rows(m).filter(has_text=title).click(); expect(m.locator('#f-title')).to_have_value(title); url = m.url
    d.goto(url); expect(d.locator('#f-title')).to_have_value(title); expect(d.frame_locator('.cms-preview iframe').locator('.post h3', has_text=title)).to_be_visible(); d.locator('.pv-bar .pick label').nth(1).click(); layout(d, 'event form 1440')
    d.fill('#f-place', '副堂'); publish(d); said(d, '已發佈'); m.fill('#f-place', '203 室'); publish(m); expect(wrong).to_contain_text('另一人剛剛儲存'); expect(m.locator('#f-place')).to_have_value('203 室')
    m.locator('[data-reload]').click(); answer(m, '載入最新版本', '載入'); expect(m.locator('#f-place')).to_have_value('副堂'); ok('conflict is refused and explained')

    item = url.split('/')[-1]; d.goto(EDIT + 'history/' + item); lines = d.locator('.cms-hist > li'); expect(lines).to_have_count(2)
    expect(d.locator('.diff li')).to_have_count(1); expect(d.locator('.diff')).to_contain_text('地點'); expect(d.locator('.diff del')).to_have_text('正'); expect(d.locator('.diff ins')).to_have_text('副'); layout(d, 'history 1440')
    m.goto(EDIT + 'history/' + item); expect(m.locator('.diff li')).to_have_count(1); layout(m, 'history 390')
    d.locator('[data-back]').click(); answer(d, '還原', '還原'); said(d, '已還原'); expect(lines).to_have_count(3); place = lambda t: (pub.goto(BASE + '/activities/'), expect(pub.locator('.post', has_text=title).locator('.post-meta')).to_contain_text(t)); place('正堂')
    d.locator('#cms-note [data-undo]').click(); said(d, '已復原'); expect(lines).to_have_count(4); place('副堂'); ok('還原 an old version, and 復原 takes that back')
    d.goto(url); d.locator('[data-remove]').click(); answer(d, '移除', '移除'); said(d, '已移除'); pub.goto(BASE + '/'); expect(pub.locator('.news', has_text=title)).to_have_count(0); ok('removed content is gone')


def lists(m, d, new, phone, desk):
    # Content of its own: three notices, one of them over.
    names = [f'{n}{TAG}' for n in ('測試甲', '測試乙', '測試丙')]
    m.goto(EDIT + 'notice')
    made = m.evaluate('''async list=>{const out=[];for(const [title,ends] of list){const r=await fetch('/api/cms/items',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'notice',key:crypto.randomUUID(),data:{title,body:'內文 '+title,visibility:'public',ends,images:[],files:[]}})});out.push([r.status,(await r.json()).item?.id])}return out}''', [[names[0], ''], [names[1], day(20)], [names[2], day(-2)]])
    assert [s for s, _ in made] == [201, 201, 201] or [s for s, _ in made] == [200, 200, 200], made
    m.reload(); expect(rows(m).filter(has_text=TAG)).to_have_count(2); expect(rows(m).first).to_have_text(names[1]); m.locator('[data-phase=past]').click(); expect(rows(m).filter(has_text=TAG)).to_have_text([names[2]])
    if m.locator('#cms-find').count():
        m.fill('#cms-find', '內文 ' + TAG[-6:]); expect(rows(m)).to_have_count(3); m.fill('#cms-find', '沒有這個字'); expect(m.locator('#cms-rows')).to_contain_text('找不到'); m.locator('.ui-find button').click()
    m.locator('[data-phase=live]').click(); layout(m, 'list 390'); ok('search and 顯示中/已結束')

    m.get_by_role('button', name=f'「{names[0]}」的選項').click(); layout(m, 'menu 390'); m.locator('.ui-menu').get_by_text('關閉').click(); expect(m.locator('.ui-menu')).to_have_count(0)
    more(m, names[1], '複製為新通告'); expect(m.locator('#f-title')).to_have_value(names[1]); expect(m.locator('#f-ends')).to_have_value(''); expect(m.locator('.ui-msg')).to_contain_text('已複製'); m.locator('.cms-back').click(); expect(m.locator('.ui-msg.warn')).to_have_count(0)
    more(m, names[0], '移除'); answer(m, '移除', '取消'); more(m, names[0], '移除'); answer(m, '移除', '移除'); said(m, '已移除'); expect(rows(m).filter(has_text=names[0])).to_have_count(0); m.locator('#cms-note [data-undo]').click(); said(m, '重新在網站顯示'); expect(rows(m).filter(has_text=names[0])).to_have_count(1)
    more(m, names[0], '移除'); answer(m, '移除', '移除'); said(m, '已移除'); m.locator('.gone summary').click(); more(m, names[0], '還原'); answer(m, '還原', '還原'); said(m, '已還原'); ok('⋯, copy, remove, undo and 還原')

    # Order: arrows and the handle; nothing is saved before 儲存次序.
    d.goto(EDIT + 'staff'); expect(rows(d).first).to_be_visible(); before = rows(d).all_text_contents(); layout(d, 'staff 1440'); d.get_by_role('link', name='改次序').click(); line = d.locator('.cms-sort li'); expect(d.locator('[data-save]')).to_be_disabled(); layout(d, 'order 1440')
    line.first.locator('[data-by="1"]').click(); expect(line.first.locator('b')).to_have_text(before[1]); a, b = line.nth(0).locator('.cms-grip').bounding_box(), line.nth(3).bounding_box()
    d.mouse.move(a['x'] + 20, a['y'] + 20); d.mouse.down(); d.mouse.move(a['x'] + 20, b['y'] + 25, steps=12); d.mouse.up(); want = [before[0], before[2], before[3], before[1], *before[4:]]; expect(line.locator('b')).to_have_text(want)
    d.evaluate("location.hash='#/staff'"); answer(d, '未儲存的修改', '留在這一頁'); expect(line.locator('b')).to_have_text(want); d.locator('[data-save]').click(); said(d, '已更新'); expect(rows(d)).to_have_text(want)
    d.locator('#cms-note [data-undo]').click(); said(d, '復原'); expect(rows(d)).to_have_text(before); d.goto(EDIT + 'history'); expect(d.locator('.cms-hist > li', has_text='改次序').first).to_contain_text('同工名單'); ok('order by arrows and by dragging, saved once')
    m.goto(EDIT + 'staff/order'); layout(m, 'order 390'); m.goto(EDIT + 'home'); layout(m, 'home order 390')

    text = '測試緊急通告' + TAG; m.goto(EDIT); m.get_by_role('link', name='發出緊急通告').click(); m.fill('#f-title', text); expect(m.locator('.cms-banner .urgent')).to_contain_text(text); assert m.input_value('#f-urgent_until').endswith('T23:59'); m.locator('.cms-quick button').nth(1).click(); assert m.input_value('#f-urgent_until') == day(1) + 'T12:00'; layout(m, 'urgent 390')
    pub = new(phone); publish(m); answer(m, '在全站顯示紅色橫額', '返回修改'); pub.goto(BASE + '/'); expect(pub.locator('.urgent', has_text=text)).to_have_count(0); publish(m); layout(m, 'urgent question 390'); answer(m, '在全站顯示紅色橫額', '發出緊急通告'); said(m, '緊急通告已發出')
    pub.goto(BASE + '/about/'); expect(pub.locator('.urgent', has_text=text)).to_be_visible(); layout(pub, 'banner 390'); ok('緊急通告 asks first, then shows on every page')
    m.goto(EDIT); card = m.locator('.ui-msg.bad', has_text=text); layout(m, 'home with banner 390'); card.get_by_text('立即收起').click(); said(m, '緊急橫額已收起'); pub.goto(BASE + '/'); expect(pub.locator('.urgent', has_text=text)).to_have_count(0); ok('立即收起')
    if SHOTS:
        for path in ('/', '/activities/', '/notices/'):
            w = new(desk); w.goto(BASE + path); w.evaluate('document.querySelectorAll(".reveal,.week").forEach(e=>e.classList.add("in"))'); layout(w, 'site ' + (path.strip('/') or 'home') + ' 1440'); w.close()

    m.goto(EDIT + 'meeting'); rows(m).filter(has_text='以斯帖團').click(); expect(m.locator('.slot')).to_have_count(2); layout(m, 'meeting 390'); m.goto(EDIT + 'guide'); expect(m.locator('h1')).to_have_text('使用指南'); layout(m, 'guide 390')
    d.goto(BASE + '/members/'); expect(d.locator('.side-nav a', has_text='內容管理')).to_be_visible()
    # The menu must open these pages, not only change the address.
    d.locator('.side-nav a', has_text='內容管理').click(); expect(d.locator('.cms')).to_be_visible(); d.go_back(); expect(d.locator('.side-nav a', has_text='會友消息')).to_be_visible()
    for path, name in (('/members/news/', '會友消息'), ('/members/edit/', '內容管理'), ('/members/updates/', '網站更新')):  # the same menu on every member page
        d.goto(BASE + path); expect(d.locator('.side-nav a')).to_have_count(9); expect(d.locator('.side-nav a.active')).to_contain_text(name); expect(d.locator('#member-logout')).to_be_visible()
    d.locator('.side-nav a', has_text='會友消息').click(); expect(d.locator('h1')).to_have_text('會友消息'); expect(d.locator('.side-nav a.active')).to_have_text('會友消息'); ok('timetable form, guide, member menu')

    # A new 聚會 is on the timetable and on 團契點名 as soon as it is published, and leaves both when it is removed.
    group = '測試團契' + TAG; on_roll = lambda: [g['name'] for g in m.request.get(BASE + '/api/attendance/me').json()['groups']]
    m.goto(EDIT + 'meeting/new'); m.fill('#f-name', group); m.locator('[data-slot-add]').click(); m.locator('[data-slot="0"][data-k=day]').select_option('星期四'); m.locator('[data-slot="0"][data-k=time]').fill('20:00')
    m.locator('[data-freq="0"]').select_option('all'); publish(m); expect(m.locator('.cms-wrong')).to_contain_text('請改好 1 項'); m.locator('.slot .weeks label').nth(1).click(); m.locator('.slot .weeks label').nth(3).click(); layout(m, 'new meeting 390'); publish(m); said(m, '「團契點名」也已更新')
    assert group in on_roll(), on_roll(); d.goto(BASE + '/meetings/'); expect(d.locator('#week-grid li', has_text=group)).to_contain_text('每月第二、四週'); d.goto(BASE + '/members/attendance/'); d.locator('#att-group').select_option(label=group); expect(d.locator('#att-roll-title')).to_have_text(group)
    more(m, group, '移除'); expect(m.locator('.ui-ask')).to_contain_text('團契點名'); answer(m, '移除', '移除'); said(m, '已移除'); assert group not in on_roll(), on_roll(); d.goto(BASE + '/meetings/'); expect(d.locator('#week-grid li', has_text=group)).to_have_count(0); ok('a 聚會 is linked with 團契點名')

    who = '訪客' + TAG; r = m.request.post(BASE + '/api/letters', headers={'Origin': BASE}, data={'name': who, 'contact': 'visitor@example.org', 'subject': '查詢', 'body': '請問主日崇拜幾點開始？', 'key': str(uuid.uuid4())}); assert r.status == 201, r.text()
    m.goto(EDIT); m.reload(); expect(m.locator('.cms-work').first).to_contain_text('封未處理'); m.locator('.cms-work a[href="#/letters"]').click(); letter = m.locator('.cms-mail > li', has_text=who); expect(letter.get_by_role('link', name='用電郵回覆')).to_have_attribute('href', re.compile(r'^mailto:visitor@example\.org\?subject=')); layout(m, 'letters 390')
    letter.get_by_role('button', name='標示已處理').click(); expect(letter).to_have_count(0); m.locator('[data-mail=done]').click(); expect(letter).to_contain_text('標示為已處理'); letter.locator('[data-bin]').click(); answer(m, '刪除', '刪除'); expect(letter).to_have_count(0); ok('來信')
    m.evaluate('''async tag=>{const s=await (await fetch('/api/cms')).json();for(const i of s.items)if(i.state==='active'&&i.name.includes(tag))await fetch('/api/cms/items',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:i.id,version:i.version})})}''', TAG)


def people(m, d, new, phone, desk):
    name, mail = '測試' + TAG, f'test{TAG}@example.org'; tick = lambda pg, t: pg.locator('.ui-tile', has_text=t).first.click(); switch = lambda pg, t: pg.locator('.ui-switch', has_text=t).first
    m.goto(EDIT + 'people'); m.get_by_role('link', name='加入 Google 帳戶').click(); m.locator('.cms-actions [type=submit]').click(); expect(m.locator('.cms-wrong')).to_contain_text('請改好 3 項'); expect(m.locator('.ui-tile')).to_have_count(7); layout(m, 'person errors 390')
    tick(m, '詩歌庫及歌詞'); tick(m, '團契點名'); expect(m.locator('.cms-status')).to_have_text('已選 2 項權限'); expect(m.locator('[data-g=同工工具] summary small')).to_have_text('2／2'); expect(m.locator('[data-p]:checked')).to_have_count(2)
    tick(m, '通告、緊急橫額及活動'); expect(m.locator('.cms-status')).to_have_text('已選 6 項權限'); tick(m, '通告、緊急橫額及活動'); expect(m.locator('.cms-status')).to_have_text('已選 2 項權限'); ok('templates together')
    m.fill('#f-name', name); m.fill('#f-email', mail); layout(m, 'person 390'); m.locator('.cms-actions [type=submit]').click(); said(m, f'已加入「{name}」'); row = m.locator('.ui-rows li', has_text=mail); expect(row).to_contain_text('詩歌＋點名'); layout(m, 'people 390')
    row.locator('.ui-side').click(); m.locator('.ui-menu').get_by_text('修改稱呼或權限').click(); m.locator('[data-g=講道及資源] summary').click(); switch(m, '週刊').click(); m.locator('.cms-actions [type=submit]').click(); said(m, '已儲存'); expect(row).to_contain_text('週刊'); expect(m.locator('.cms-hist li').first).to_contain_text('加上：週刊'); ok('one more switch, 名單紀錄')
    m.locator('.cms-hist li').first.get_by_text('改回之前的權限').click(); expect(m.locator('.cms-status')).to_have_text('已選 2 項權限'); m.locator('.cms-back').click(); answer(m, '未儲存的修改', '離開'); expect(row).to_be_visible(); m.locator('.cms-hist li').first.get_by_text('改回之前的權限').click(); m.locator('.cms-actions [type=submit]').click(); said(m, '已儲存'); expect(m.locator('.cms-hist li').first).to_contain_text('取消：週刊'); ok('改回')

    d.goto(EDIT + 'people'); d.locator('.ui-rows a', has_text=mail).click(); expect(d.locator('#f-name')).to_have_value(name); layout(d, 'person 1440'); d.locator('.cms-tpl summary').click(); d.fill('#f-template', '範本' + TAG[-4:]); d.locator('[data-save-t]').click(); expect(d.locator('#cms-toast')).to_contain_text('已儲存範本')
    # the new template is shown and chosen at once, so the list names it after saving
    expect(d.locator('.ui-tile', has_text='範本' + TAG[-4:]).locator('input')).to_be_checked(); expect(d.locator('[data-t]:checked')).to_have_count(1); d.locator('.cms-actions [type=submit]').click(); said(d, '已儲存'); expect(d.locator('.ui-rows li', has_text=mail)).to_contain_text('範本' + TAG[-4:])
    d.goto(EDIT + 'people/new'); own = d.locator('.ui-tile', has_text='範本' + TAG[-4:]); expect(own).to_be_visible(); own.click(); expect(d.locator('.cms-status')).to_have_text('已選 2 項權限'); switch(d, '緊急橫額').click(); expect(d.locator('[data-p=notice]')).to_be_checked(); tick(d, '全部權限及設定'); expect(d.locator('[data-p]:checked')).to_have_count(14); expect(d.locator('[data-t]:checked')).to_have_count(1); d.evaluate("location.hash='#/people'"); answer(d, '未儲存的修改', '離開')
    mine = d.locator('#cms-own li', has_text='範本' + TAG[-4:]); mine.locator('.ui-side').click(); d.locator('.ui-menu').get_by_text('改名').click(); d.fill('#f-rename', '幹事'); d.locator('.cms-rename .primary').click(); expect(d.locator('#f-rename-e')).to_contain_text('內置範本'); d.fill('#f-rename', '新名' + TAG[-4:]); layout(d, 'rename template 1440'); d.locator('.cms-rename .primary').click(); expect(d.locator('#cms-toast')).to_contain_text('範本已改名'); expect(d.locator('.ui-rows li', has_text=mail)).to_contain_text('新名' + TAG[-4:])
    d.locator('#cms-own li', has_text='新名' + TAG[-4:]).locator('.ui-side').click(); d.locator('.ui-menu').get_by_text('刪除範本').click(); answer(d, '刪除範本', '刪除範本'); expect(d.locator('#cms-toast')).to_contain_text('範本已刪除'); ok('own template')
    d.locator('.ui-rows li', has_text=mail).locator('.ui-side').click(); layout(d, 'people menu 1440'); d.locator('.ui-menu').get_by_text('移除帳戶').click(); answer(d, '移除', '移除帳戶'); said(d, '已移除'); expect(d.locator('.ui-rows li', has_text=mail)).to_have_count(0); layout(d, 'people 1440'); ok('removal')


with sync_playwright() as p:
    browser = p.chromium.launch()
    phone = browser_context(browser, BASE, viewport={'width': 390, 'height': 844}, locale='zh-HK')
    r = phone.request.post(BASE + '/api/login', headers={'Origin': BASE}, data={'password': password}, max_redirects=0)
    assert r.status == 200 and r.json()['role'] == 'admin', r.status
    desk = browser_context(browser, BASE, viewport={'width': 1440, 'height': 900}, locale='zh-HK', storage_state=phone.storage_state())

    def new(ctx):
        page = ctx.new_page(); page.set_default_timeout(6000)
        page.on('pageerror', lambda e: errors.append(str(e))); page.on('dialog', lambda x: x.accept())  # only the browser's own 「離開網頁」
        return page
    for part in (write, lists, people):
        if PART in (None, part.__name__): part(new(phone), new(desk), new, phone, desk)
    assert not errors, errors
    for ctx in (phone, desk): ctx.unroute_all(behavior='ignoreErrors')
    browser.close()
print('PASS')
