"""Read-only check of 講道及資源 as a 會友, for a local or the live site. Passwords, cookies,
names, titles and Google addresses never enter the output.

usage: python3 scripts/check-resources.py https://localhost:8787
Reads the member password hidden (getpass). Covers: nothing without login or after 登出; 講道,
週刊 and 月訊 show what the API lists; the newest PDF and the start of the newest recording can
be read; no editing for 會友; 相片集 and the church's own folders; reading again after a
failure; no overflow at 320, 390 and 1440. Publishing and uploading: scripts/check-library.py.
"""
import getpass, sys, traceback
from playwright.sync_api import sync_playwright, expect
from browser_target import browser_target, browser_context

BASE, LOCAL = browser_target(sys.argv[1] if len(sys.argv) > 1 else 'https://localhost:8787')
password, step, errors, done = getpass.getpass('Member password (hidden): '), 'start', [], {}
PAGE, PRIVATE = BASE + '/members/resources/', ['/api/member-resources', '/api/library/list?type=sermon', '/api/library/list?type=weekly', '/api/library/list?type=monthly', '/api/library/list?type=offering']
try:
    with sync_playwright() as p:
        b = p.chromium.launch(); c = browser_context(b, BASE, locale='zh-HK'); get = lambda path, **o: c.request.get(BASE + path, max_redirects=0, **o)
        step = 'without login'; assert [get(u).status for u in PRIVATE] == [401] * 5
        step = 'login'; assert c.request.post(BASE + '/api/login', headers={'Origin': BASE}, data={'password': password}, max_redirects=0).status == 200; password = None
        step = 'lists'; replies = [get(u) for u in PRIVATE]; assert all(r.status == 200 and r.headers['cache-control'] == 'no-store' for r in replies)
        folders, lists = replies[0].json(), {t: r.json() for t, r in zip(['sermon', 'weekly', 'monthly', 'offering'], replies[1:])}
        assert not any(d['can']['edit'] or 'backup' in d or any('old' in i or 'updated_by' in i for i in d['items']) for d in lists.values()), 'editor data sent to 會友'
        assert get('/api/library/list?type=sermon&deleted=1').status == 403
        files = [f for d in lists.values() for i in d['items'] for f in i['files']]
        for slot, kind in [('pdf', 'application/pdf'), ('audio', 'audio/')]:
            step = 'newest ' + slot; f = next((f for f in files if f['slot'] == slot), None); done[slot] = bool(f)
            if f: r = get(f['url'], headers={'Range': 'bytes=0-15'} if slot == 'audio' else {}); assert r.status == (206 if slot == 'audio' else 200) and r.headers['content-type'].startswith(kind) and 'no-store' in r.headers['cache-control'] and len(r.body()) == (16 if slot == 'audio' else f['size'])
        g = c.new_page(); g.set_default_timeout(20000); g.on('pageerror', lambda e: errors.append(type(e).__name__))
        for width, height in [(390, 844), (320, 700), (1440, 1000)]:
            g.set_viewport_size({'width': width, 'height': height})
            for tab, d in lists.items():
                step = f'{tab} at {width}'; g.goto(PAGE + ('' if tab == 'sermon' else '?tab=' + tab)); expect(g.locator('#lib-h')).to_be_visible()
                expect(g.locator('.lib-sermon' if tab == 'sermon' else '.lib-issue, .lib-newest')).to_have_count(len(d['items'])); assert g.locator('.lib-tools').count() == 0
                if tab in ('weekly', 'monthly'): expect(g.locator('#lib-old a')).to_have_attribute('href', folders[tab]['url'])
                assert not g.evaluate('document.documentElement.scrollWidth>innerWidth+1'), 'overflow'
            step = f'photos at {width}'; g.goto(PAGE + '?tab=photos'); expect(g.locator('.resource-entry a')).to_have_attribute('href', folders['photos']['url']); assert g.locator('.resource-entry a').get_attribute('rel') == 'noopener noreferrer'
        step = 'reading again after a failure'; fail = lambda route: route.fulfill(status=503, content_type='application/json', body='{"error":"unavailable"}')
        g.route('**/api/library/list*', fail); g.goto(PAGE); expect(g.locator('#lib-retry')).to_be_visible(); g.unroute('**/api/library/list*', fail); g.locator('#lib-retry').click(); expect(g.locator('#lib-h')).to_be_visible()
        step = 'page errors'; assert not errors, errors
        step = 'after 登出'; cookie = '; '.join(f"{k['name']}={k['value']}" for k in c.cookies()); assert c.request.post(BASE + '/api/logout', headers={'Origin': BASE}, max_redirects=0).status == 200
        assert [get(u).status for u in PRIVATE] == [401] * 5 and [get(u, headers={'Cookie': cookie}).status for u in PRIVATE] == [401] * 5; b.close()
    print('passed:', {t: len(d['items']) for t, d in lists.items()}, 'read:', done)
except Exception as e:
    print(f'Failed at: {step} ({type(e).__name__}, line {traceback.extract_tb(e.__traceback__)[0].lineno}; details withheld)'); raise SystemExit(1)
