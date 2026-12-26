"""Pictures for 內容管理 › 使用指南 (public/assets/guide/*.webp), taken from a LOCAL site with made-up
content. Run it again when a screen in the guide changes. The steps are in GUIDE, src/edit-app.txt;
<topic>-<step>.webp belongs to that step, so a topic with a new number of steps needs a change here too.

Fresh data first (it publishes, removes and restores test content, and needs SONGS_FAKE_DRIVE=1):
  npx wrangler d1 migrations apply ATT_DB --local
usage: python3 scripts/make-guide.py https://localhost:8787 [topic …]
Reads the local admin password hidden (getpass). Needs Pillow; set GUIDE_CHROME to a full Chrome.
"""
import getpass, io, os, sys, time, uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from browser_target import browser_context, browser_target

BASE, LOCAL = browser_target(sys.argv[1] if len(sys.argv) > 1 else 'https://localhost:8787')
if not LOCAL: sys.exit('Local sites only: this publishes test content.')
ONLY, OUT, EDIT = sys.argv[2:], Path(__file__).resolve().parents[1] / 'public/assets/guide', BASE + '/members/edit/'
WIDE, HIGH, SCREEN = 390, 280, 844
CHROME = os.environ.get('GUIDE_CHROME')  # path of a full Chrome: only that one writes 年／月／日 in the date fields
password = getpass.getpass('Local admin password (hidden): ')
start, made = time.time(), []
day = lambda n: (datetime.now(timezone(timedelta(hours=8))) + timedelta(days=n)).strftime('%Y-%m-%d')
RING = '''(e, pad) => {
  document.getElementById('guide-ring')?.remove(); const r = e.getBoundingClientRect(), d = document.createElement('div'); d.id = 'guide-ring';
  const left = Math.max(3, r.left - pad), right = Math.min(innerWidth - 3, r.right + pad);
  d.style.cssText = `position:fixed;left:${left}px;top:${r.top - pad}px;width:${right - left}px;height:${r.height + 2 * pad}px;box-sizing:border-box;border:4px solid #AE1820;border-radius:10px;box-shadow:0 0 0 3px #fff,inset 0 0 0 2px #fff;z-index:9999;pointer-events:none`;
  (e.closest('dialog') || document.body).append(d); return (r.top + r.bottom) / 2;
}'''


def snap(page, name, target, pad=7, up=0):
    """A strip of the phone screen with a ring round the target; `up` moves the strip higher."""
    target = target.first; expect(target).to_be_visible(); target.evaluate("e => { document.activeElement?.blur(); if (!e.closest('dialog')) e.scrollIntoView({block: 'center'}); }"); page.wait_for_timeout(350)
    middle = target.evaluate(RING, pad); y = max(0, min(SCREEN - HIGH, middle - HIGH / 2 - up))
    shot = page.screenshot(clip={'x': 0, 'y': y, 'width': WIDE, 'height': HIGH}, animations='disabled')
    Image.open(io.BytesIO(shot)).convert('RGB').save(OUT / f'{name}.webp', quality=74, method=6); made.append(name)
    page.evaluate("document.getElementById('guide-ring')?.remove()")


def home(page):
    page.goto(EDIT); expect(page.locator('.cms-work').first).to_be_visible()
    page.evaluate("document.querySelectorAll('.ui-msg').forEach(m => m.textContent.includes('內容備份') && m.remove())")  # a new local site has no backup yet


def more(page, kind, name, part='live'):
    page.goto(EDIT + '#/' + kind); page.locator(f'[data-phase={part}]').click(); page.get_by_role('button', name=f'「{name}」的選項').click()


def publish(g):
    home(g); snap(g, 'publish-1', g.locator('.cms-work a[href="#/notice/new"]'))
    g.goto(EDIT + '#/notice/new'); g.fill('#f-title', '（示範）秋季旅行報名'); g.fill('#f-body', '（示範內容）請在主日崇拜後到接待處報名。'); snap(g, 'publish-2', g.locator('[data-f=title]'), up=-60)
    part = g.locator('.cms-sec', has_text='誰可以看及顯示日期'); part.locator('summary').click(); snap(g, 'publish-3', part.locator('summary'), up=-80)
    snap(g, 'publish-4', g.locator('.cms-actions'), pad=-3)


def files(g):
    g.goto(EDIT + '#/notice/new'); box = g.locator('[data-f=images]'); snap(g, 'files-1', box.locator('.ui-drop'))
    g.evaluate("document.querySelector('[data-f=images] .ups').innerHTML = `<li class=\"sending\">${ui.bar('示範海報.jpg', .6)}</li>`"); snap(g, 'files-2', box.locator('.sending'))
    g.goto(EDIT + '#/'); g.goto(EDIT + '#/notice/new')
    for n, name, colour in [(1, '示範海報.jpg', '#1D4A37'), (2, '示範相片.jpg', '#8A5A12')]:
        data = g.evaluate("""async ([name, colour]) => { const c = document.createElement('canvas'); c.width = 900; c.height = 640; const x = c.getContext('2d'); x.fillStyle = colour; x.fillRect(0, 0, 900, 640); x.fillStyle = '#fff'; x.font = '700 150px sans-serif'; x.textAlign = 'center'; x.fillText('示範', 450, 370); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .9)); return [...new Uint8Array(await b.arrayBuffer())]; }""", [name, colour])
        g.set_input_files('[data-f=images] input[type=file]', {'name': name, 'mimeType': 'image/jpeg', 'buffer': bytes(data)}); expect(g.locator('[data-f=images] [data-drop]')).to_have_count(n)
    snap(g, 'files-3', g.locator('[data-first]').locator('xpath=ancestor::li'), pad=5)


def urgent(g):
    home(g); snap(g, 'urgent-1', g.locator('a[href="#/notice/urgent"]'))
    g.goto(EDIT + '#/notice/urgent'); g.fill('#f-title', '（示範）今晚聚會取消'); snap(g, 'urgent-2', g.locator('[data-f=title]'), up=-60); snap(g, 'urgent-3', g.locator('.cms-quick'), up=30)
    g.locator('.cms-actions [type=submit]').click(); snap(g, 'urgent-4', g.locator('.ui-ask .primary'), up=30); g.locator('.ui-ask .primary').click(); expect(g.locator('#cms-note .ui-msg')).to_contain_text('緊急通告已發出')
    home(g); snap(g, 'urgent-5', g.get_by_role('button', name='立即收起'), pad=2); g.get_by_role('button', name='立即收起').click(); expect(g.locator('#cms-note .ui-msg')).to_contain_text('緊急橫額已收起')


def restore(g):
    g.goto(EDIT + '#/notice'); g.locator('.ui-go', has_text='（示範）義工招募').click(); g.fill('#f-title', '（示範）義工招募及分享'); g.locator('.cms-actions [type=submit]').click()
    done = g.locator('#cms-note .ui-msg'); expect(done).to_contain_text('已發佈'); snap(g, 'restore-1', done.get_by_role('button', name='復原'), pad=2)
    more(g, 'notice', '（示範）義工招募及分享'); snap(g, 'restore-2', g.locator('.ui-menu').get_by_role('link', name='修改紀錄')); g.locator('.ui-menu').get_by_role('link', name='修改紀錄').click()
    snap(g, 'restore-3', g.get_by_role('button', name='還原到這個版本'))
    more(g, 'notice', '（示範）舊通告'); g.locator('.ui-menu').get_by_role('button', name='移除').click(); g.locator('.ui-ask .primary').click(); expect(done).to_contain_text('已移除')
    g.locator('.gone summary').click(); snap(g, 'restore-4', g.locator('.gone'))


def order(g):
    home(g); snap(g, 'order-1', g.locator('.cms-work a[href="#/home"]')); g.goto(EDIT + '#/home'); snap(g, 'order-2', g.locator('.cms-sort li').nth(1), pad=5, up=-10)
    g.locator('.cms-sort li').nth(1).get_by_role('button', name='移上').click(); snap(g, 'order-3', g.locator('[data-save]'))


def copy(g):
    more(g, 'event', '（示範）秋季旅行', 'past'); snap(g, 'copy-1', g.locator('.ui-menu').get_by_role('link', name='複製為新活動')); g.locator('.ui-menu').get_by_role('link', name='複製為新活動').click()
    snap(g, 'copy-2', g.locator('[data-f=start_date]'), up=40)


def meeting(g):
    home(g); snap(g, 'meeting-1', g.locator('.cms-work a[href="#/meeting/new"]')); g.goto(EDIT + '#/meeting/new'); g.fill('#f-name', '（示範）讀經組'); g.locator('[data-slot-add]').click()
    g.locator('[data-slot="0"][data-k=day]').select_option('星期四'); g.locator('[data-slot="0"][data-k=time]').fill('20:00'); g.locator('[data-freq="0"]').select_option('all')
    for week in (1, 3): g.locator('.slot .weeks label').nth(week).click()
    snap(g, 'meeting-2', g.locator('.slot'), pad=9); part = g.locator('.cms-sec', has_text='團契點名'); part.locator('summary').click(); snap(g, 'meeting-3', part.locator('[data-f=roll]'), up=-20); snap(g, 'meeting-4', g.locator('.cms-actions [type=submit]'))


def letters(g):
    home(g); snap(g, 'letters-1', g.locator('.cms-work li', has_text='來信'), pad=2); g.goto(EDIT + '#/letters'); mine = g.locator('.cms-mail>li', has_text='（示範）')
    snap(g, 'letters-2', mine.get_by_role('link', name='用電郵回覆'), up=20); snap(g, 'letters-3', mine.get_by_role('button', name='標示已處理'), up=20)


def library(g):
    home(g); plus = g.locator('[data-lib]'); snap(g, 'library-1', plus); plus.click(); snap(g, 'library-2', g.locator('.ui-menu').get_by_role('link', name='一次過加入多項'))
    g.locator('.ui-menu').get_by_role('link', name='一次過加入多項').click(); g.set_input_files('#lib-weekly-pdf', {'name': '示範 12月20日 週刊.pdf', 'mimeType': 'application/pdf', 'buffer': b'%PDF-1.4\n%' + b'x' * 400_000}); expect(g.locator('[data-slot=pdf] li')).to_be_visible()
    snap(g, 'library-3', g.locator('[data-f=weekly-day]'), up=60); g.fill('#lib-sermon-title', '（示範）新年的盼望'); snap(g, 'library-4', g.locator('[data-f=sermon-title]'), up=60); snap(g, 'library-5', g.locator('.lib-bar [type=submit]'), up=40)


def people(g):
    home(g); snap(g, 'people-1', g.locator('a[href="#/people/new"]')); g.goto(EDIT + '#/people/new'); g.fill('#f-name', '示範同工'); g.fill('#f-email', 'example@gmail.com'); snap(g, 'people-2', g.locator('.cms-person>.fields'), pad=9)
    for name in ('詩歌', '點名'): g.locator('.ui-tile', has=g.locator('b', has_text=name)).click()
    snap(g, 'people-3', g.locator('.ui-tile', has=g.locator('b', has_text='詩歌')), pad=12, up=20); snap(g, 'people-4', g.locator('.cms-actions [type=submit]'))


with sync_playwright() as p:
    OUT.mkdir(parents=True, exist_ok=True); full = {'executable_path': CHROME, 'args': ['--headless=new'], 'ignore_default_args': ['--headless', '--headless=old']} if CHROME else {}
    b = p.chromium.launch(env={**os.environ, 'LANGUAGE': 'zh_TW', 'LANG': 'zh_TW.UTF-8'}, **full)
    window = lambda **more: browser_context(b, BASE, viewport={'width': WIDE, 'height': SCREEN}, device_scale_factor=2, locale='zh-HK', timezone_id='Asia/Hong_Kong', has_touch=True, is_mobile=True, **more)
    c = window()
    assert c.request.post(BASE + '/api/login', headers={'Origin': BASE}, data={'password': password}, max_redirects=0).ok, 'login'
    have = {i['name'] for i in c.request.get(BASE + '/api/cms').json()['items']}
    for kind, title, more_data in [('notice', '（示範）義工招募', {'home': True, 'home_to': day(20)}), ('notice', '（示範）舊通告', {}), ('event', '（示範）秋季旅行', {'start_date': day(-60), 'start_time': '09:00', 'place': '示範地點'}), ('event', '（示範）聖誕聯歡會', {'start_date': day(9), 'start_time': '14:30', 'place': '示範地點', 'home': True, 'home_to': day(9)}), ('event', '（示範）新春聚餐', {'start_date': day(40), 'start_time': '18:30', 'place': '示範地點', 'home': True, 'home_to': day(40)})]:
        if title in have: continue
        r = c.request.post(BASE + '/api/cms/items', headers={'Origin': BASE}, data={'type': kind, 'key': str(uuid.uuid4()), 'data': {'title': title, 'body': '（示範內容）', 'visibility': 'public', **more_data}}); assert r.ok, r.text()[:200]
    if not any('（示範）' in x['body'] for x in c.request.get(BASE + '/api/cms/letters?state=new').json()['letters']):  # what a visitor would send
        r = c.request.post(BASE + '/api/letters', headers={'Origin': BASE}, data={'name': '示範訪客', 'contact': 'visitor@example.com', 'subject': '查詢主日崇拜', 'body': '（示範）你好，我想在這個星期日來參加崇拜。請問需要先報名嗎？', 'key': str(uuid.uuid4())}); assert r.ok, r.text()[:200]
    errors, state = [], c.storage_state()  # each topic gets its own window, without the drafts of the one before
    for topic in (publish, files, urgent, order, copy, meeting, letters, library, people, restore):
        if ONLY and topic.__name__ not in ONLY: continue
        w = window(storage_state=state); g = w.new_page(); g.set_default_timeout(8000); g.on('pageerror', lambda e: errors.append(str(e))); g.on('dialog', lambda d: d.accept()); topic(g); w.unroute_all(behavior='ignoreErrors'); w.close(); print('ok', topic.__name__, f'({time.time() - start:.0f}s)', flush=True)
    b.close()
assert not errors, errors
print(len(made), 'pictures,', round(sum((OUT / f'{n}.webp').stat().st_size for n in made) / 1024), 'KB')
