"""講道及資源 end to end against a LOCAL `wrangler dev` with SONGS_FAKE_DRIVE=1. It publishes and
deletes test content, so it refuses anything but localhost. All names and files are made up.

Fresh data first (needs ffmpeg for the test recording):
  npx wrangler d1 migrations apply ATT_DB --local
  python3 scripts/check-library.py --seed > /tmp/library-seed.sql
  npx wrangler d1 execute ATT_DB --local --file /tmp/library-seed.sql
usage: python3 scripts/check-library.py https://localhost:8787 [--shots DIR] [--part editor|several|member]
Reads the member and the local admin password hidden (getpass). The parts need nothing from
each other: run each against a local site with fresh data, side by side if you like. Covers: 會友 see no editing and may
not write; 週刊 upload with the date taken from the file name, replacing, 舊版, deleting, 還原;
月訊; 講道 with a recording in parts over a broken connection, playing and seeking, opening the
recording's address refused, 講義, field errors, search, years; 加入舊週刊; 內容管理 link;
一次過加入多項 (four at once, what is missing, 講道 that is there already, partly refused); 週刊 → 講道 and back;
no overflow and controls of at least 44px at 320, 390 and 1440.
"""
import base64, getpass, subprocess, sys, tempfile, time, uuid
from pathlib import Path

argv = sys.argv[1:]
pdf = lambda t: f'%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]>>endobj\n% {t}\ntrailer<</Root 1 0 R>>\n%%EOF\n'.encode()
if argv == ['--seed']:
    print('CREATE TABLE IF NOT EXISTS fake_drive_files (id TEXT PRIMARY KEY, name TEXT NOT NULL, parent TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);\nCREATE TABLE IF NOT EXISTS fake_drive_chunks (id TEXT NOT NULL, seq INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (id, seq));')
    print("INSERT INTO fake_drive_files VALUES ('fake-old-folder', '示範舊檔案', 'root', 'application/vnd.google-apps.folder', 0, '2026-01-01');")
    for n, (name, mime) in enumerate([('10月5日 主日報告與程序.pdf', 'application/pdf'), ('10月12日 主日報告與程序.pdf', 'application/pdf'), ('10月20日 主日報告與程序.pdf', 'application/pdf'), ('程序表.pdf', 'application/pdf'), ('10月26日 主日報告.docx', 'application/msword')]):
        b = pdf(name); print(f"INSERT INTO fake_drive_files VALUES ('fake-old-file-{n}', '{name}', 'fake-old-folder', '{mime}', {len(b)}, '2026-01-01'); INSERT INTO fake_drive_chunks VALUES ('fake-old-file-{n}', 0, '{base64.b64encode(b).decode()}');")
    rows = [('2026-12-06', '在等候中盼望', '示範講員甲', '以賽亞書 40:27-31', 'M7lc1UVf-VE', ''), ('2026-11-29', '同心建立教會', '示範講員乙', '以弗所書 4:1-16', 'M7lc1UVf-VE', ''), ('2026-11-22', '數算恩典', '示範講員丙', '詩篇 103:1-14', '', '講員要求不設網上重溫'), ('2026-11-15', '好撒馬利亞人', '示範講員甲', '路加福音 10:25-37', 'M7lc1UVf-VE', ''), ('2025-12-21', '平安臨到', '示範講員乙', '路加福音 2:8-20', 'M7lc1UVf-VE', ''), ('2025-12-14', '忠心的管家', '示範講員丙', '馬太福音 25:14-30', '', '')]
    for day, *r in rows:
        print("INSERT INTO library_items (type, category, day, title, speaker, passage, youtube, note, create_key, created_at, updated_at, updated_by) VALUES ('sermon', '崇拜講道', " + ', '.join(f"'{x}'" for x in [day, *r]) + f", '{uuid.uuid4()}', '2026-12-01', '2026-12-01', '示範');")
    raise SystemExit

from playwright.sync_api import sync_playwright, expect
from browser_target import browser_target, browser_context
SHOTS = Path('evidence/library')
if '--shots' in argv:
    i = argv.index('--shots'); SHOTS = Path(argv[i + 1]); del argv[i:i + 2]
PART = None
if '--part' in argv:
    i = argv.index('--part'); PART = argv[i + 1]; del argv[i:i + 2]
BASE, LOCAL = browser_target(argv[0] if argv else 'https://localhost:8787')
if not LOCAL:
    raise SystemExit('Refusing to write test data outside localhost.')
member_pw, admin_pw = getpass.getpass('Member password (hidden): '), getpass.getpass('Local admin password (hidden): ')
SHOTS.mkdir(parents=True, exist_ok=True)
errors, PAGE, start = [], BASE + '/members/resources/', time.time()
SMALL = '''[...document.querySelectorAll('#lib-root .att-btn,#lib-root .att-tabs a,#lib-root summary,#lib-root select,#lib-root .lib-on,#lib-root input:not([type=file]):not([type=checkbox]),#lib-root textarea')]
 .filter(e=>e.getClientRects().length).map(e=>[(e.textContent.trim()||e.id).slice(0,14),...['width','height'].map(k=>Math.round(e.getBoundingClientRect()[k]))]).filter(([,w,h])=>w<44||h<44)'''

READY = '''()=>new Promise((ok,no)=>{const a=document.querySelector('#lib-root audio');if(a.readyState)return ok();a.onloadedmetadata=()=>ok();setTimeout(()=>no(new Error('no sound')),9000)})'''


def ok(t): print(f'ok {t} ({time.time() - start:.0f}s)', flush=True)


def layout(page, name):
    assert not page.evaluate('document.documentElement.scrollWidth>innerWidth+1'), name + ' overflows'
    small = page.evaluate(SMALL); assert not small, (name, small)
    page.screenshot(path=str(SHOTS / f'{name}.png'), full_page=True, animations='disabled', style='#toast{display:none}')


def accept(d): d.accept()  # only the browser's own 「離開網頁」


def answer(page, title, button):
    box = page.locator('.ui-ask'); expect(box.locator('h2')).to_contain_text(title); box.get_by_role('button', name=button, exact=True).click()


def session(b, pw, w, h):
    c = browser_context(b, BASE, viewport={'width': w, 'height': h}, locale='zh-HK')
    assert c.request.post(BASE + '/api/login', headers={'Origin': BASE}, data={'password': pw}, max_redirects=0).status == 200
    g = c.new_page(); g.set_default_timeout(12000); g.on('pageerror', lambda e: errors.append(str(e))); g.on('dialog', accept)
    return c, g


def api(c, method, path, body=None):
    r = c.request.fetch(BASE + '/api/library/' + path, method=method, headers={'Origin': BASE, 'Content-Type': 'application/octet-stream' if isinstance(body, bytes) else 'application/json'}, data=body, max_redirects=0)
    assert r.ok, (method, path, r.status, r.text()[:200]); return r.json()


def put(c, slot, name, data):
    r = api(c, 'POST', 'upload', {'slot': slot, 'name': name, 'size': len(data), 'modified': 1})
    while not r.get('done'): r = api(c, 'PUT', f"upload?id={r['id']}&at={r['sent']}", data[r['sent']:r['sent'] + r['part']])
    return r['id']


def sound(path, seconds, rate):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', f'sine=frequency=330:duration={seconds}', '-b:a', rate, str(path)], check=True)


def editor(b, tmp):
    f = {n: tmp / n for n in ['12月20日 主日報告與程序.pdf', '更新版 12月20日.pdf', '月訊(26年11月份).pdf', '奉獻明細表-SEP2026.pdf', '講義.pdf', '假錄音.mp3', '示範錄音.mp3']}
    for n in f: f[n].write_bytes(pdf(n))
    sound(f['示範錄音.mp3'], 600, '128k')
    c, a = session(b, admin_pw, 1440, 1000)
    # 週刊
    a.goto(PAGE + '?tab=weekly&new=1'); a.locator('#lib-pdf').set_input_files(f['12月20日 主日報告與程序.pdf'])
    expect(a.locator('[data-slot=pdf] li')).to_contain_text('12月20日'); year = a.evaluate('new Date().getFullYear()')
    assert a.locator('#lib-day').input_value() == f'{year}-12-20'
    a.locator('#lib-day').fill('2026-12-20'); layout(a, 'weekly-form-1440')
    a.get_by_role('button', name='發佈').click(); expect(a.locator('.lib-newest')).to_contain_text('2026 年 12 月 20 日'); a.wait_for_timeout(1200); expect(a.locator('#toast')).to_contain_text('已發佈 2026 年 12 月 20 日（日）週刊'); ok('週刊: upload, date from the file name, the message stays')
    a.goto(PAGE + '?tab=weekly&new=1'); a.locator('#lib-pdf').set_input_files(f['更新版 12月20日.pdf']); expect(a.locator('[data-slot=pdf] li')).to_be_visible(); a.locator('#lib-day').fill('2026-12-20')
    a.get_by_role('button', name='發佈').click(); answer(a, '已有週刊', '用新檔案更換'); expect(a.locator('.lib-newest')).to_be_visible(); a.locator('.lib-newest').get_by_role('link', name='修改').click()
    expect(a.locator('[data-slot=pdf] li').first).to_contain_text('更新版'); a.locator('.lib-olds summary').click(); expect(a.locator('.lib-olds')).to_contain_text('主日報告與程序'); layout(a, 'weekly-edit-1440'); ok('週刊: replaced, 舊檔 kept')
    # 加入舊週刊
    a.goto(PAGE + '?tab=weekly&import=1'); a.locator('#lib-iy').select_option('2025'); a.locator('#lib-pick').click(); expect(a.locator('.lib-batch li')).to_have_count(5)
    for note in ['不是主日', '檔名沒有日期', '不是 PDF']: expect(a.locator('.lib-batch')).to_contain_text(note)
    a.locator('.lib-batch li', has_text='10月20日').locator('input[type=date]').fill('2025-10-19'); a.locator('.lib-batch li', has_text='程序表').locator('input[type=checkbox]').uncheck()
    layout(a, 'import-1440'); expect(a.locator('#lib-add')).to_have_text('加入 3 份'); a.locator('#lib-add').click(); expect(a.locator('#lib-pick-note')).to_contain_text('已加入 3 份'); layout(a, 'import-done-1440')
    line = a.locator('.lib-batch li', has_text='程序表'); line.locator('input[type=date]').fill('2025-10-05'); line.locator('input[type=checkbox]').check(); expect(a.locator('#lib-add')).to_have_text('加入 1 份'); a.locator('#lib-add').click()
    expect(line).to_contain_text('這一期已在網站'); expect(line.locator('input[type=checkbox]')).to_be_enabled(); line.locator('input[type=date]').fill('2025-11-02'); line.locator('input[type=checkbox]').check(); a.locator('#lib-add').click(); expect(line).to_contain_text('已加入')
    a.goto(PAGE + '?tab=weekly&year=2025'); expect(a.locator('.lib-issue')).to_have_count(4); ok('加入舊週刊: 3 of 5 with dates checked, then one after its date was corrected')
    # 刪除 and 還原
    a.locator('.lib-issue').first.get_by_role('link', name='修改').click(); a.locator('#lib-delete').click(); answer(a, '刪除', '刪除'); expect(a.locator('.lib-issue')).to_have_count(3)
    a.goto(PAGE + '?tab=weekly&deleted=1'); layout(a, 'deleted-1440'); a.get_by_role('button', name='還原').click(); expect(a.locator('.lib-issue')).to_have_count(4); ok('週刊: deleted and restored')
    a.goto(PAGE + '?tab=monthly&new=1'); a.locator('#lib-pdf').set_input_files(f['月訊(26年11月份).pdf']); expect(a.locator('[data-slot=pdf] li')).to_be_visible(); assert a.locator('#lib-day').input_value() + a.locator('#lib-day-m').input_value() == '202611'
    a.get_by_role('button', name='發佈').click(); expect(a.locator('.lib-newest')).to_contain_text('2026 年 11 月'); ok('月訊: upload')
    a.goto(PAGE + '?tab=offering&new=1'); a.locator('#lib-pdf').set_input_files(f['奉獻明細表-SEP2026.pdf']); expect(a.locator('[data-slot=pdf] li')).to_be_visible(); assert a.locator('#lib-day').input_value() + a.locator('#lib-day-m').input_value() == '202609' and a.locator('#lib-label').count() == 0
    a.get_by_role('button', name='發佈').click(); expect(a.locator('.lib-newest')).to_contain_text('2026 年 9 月'); expect(a.locator('.att-tabs [aria-current]')).to_have_text('奉獻明細表'); a.locator('.lib-newest').get_by_role('link', name='修改').click(); expect(a.get_by_role('heading', name='修改奉獻明細表')).to_be_visible()
    a.goto(PAGE + '?tab=monthly'); expect(a.locator('#lib-root')).not_to_contain_text('9 月'); ok('奉獻明細表: upload, in its own tab only')
    # 講道, with the connection lost twice
    a.goto(PAGE + '?new=1'); a.locator('#lib-day').fill('2026-12-20'); a.get_by_role('button', name='發佈').click(); expect(a.locator('#lib-title-e')).to_have_text('請填寫講題。')
    a.locator('#lib-audio').set_input_files(f['假錄音.mp3']); expect(a.locator('#lib-audio-e')).to_contain_text('只接受 MP3')
    lost = []
    def drop(route):
        if route.request.method == 'PUT' and 'at=4194304' in route.request.url and len(lost) < 2: lost.append(1); return route.abort()
        route.fallback()
    a.route('**/api/library/upload**', drop); a.locator('#lib-audio').set_input_files(f['示範錄音.mp3']); expect(a.locator('.lib-progress:visible')).to_contain_text('正在重試')
    a.locator('#lib-title').fill('道成肉身的盼望'); expect(a.locator('#lib-title-e')).to_be_empty(); a.locator('#lib-speaker').fill('示範講員甲'); a.locator('#lib-passage').fill('約翰福音 1:1-14'); a.locator('#lib-points').fill('一、道與神同在\n二、道成了肉身\n三、我們見過祂的榮光'); layout(a, 'sermon-form-uploading-1440')
    expect(a.locator('[data-slot=audio] li').first).to_contain_text('示範錄音.mp3', timeout=30000); assert len(lost) == 2; ok('錄音: 9.2 MB in parts, connection lost twice and continued')
    a.locator('#lib-handout').set_input_files(f['講義.pdf']); expect(a.locator('[data-slot=handout] li')).to_contain_text('講義.pdf'); a.get_by_role('button', name='發佈').click()
    first = a.locator('.lib-sermon').first; expect(first).to_contain_text('道成肉身的盼望'); first.locator('summary').click(); first.get_by_role('link', name='修改').click()
    a.locator('#lib-note').fill('測試備註'); a.get_by_role('button', name='儲存').click(); first = a.locator('.lib-sermon').first; first.locator('summary').click(); expect(first).to_contain_text('測試備註'); expect(first.locator('audio')).to_be_visible(); layout(a, 'sermons-editor-1440')
    first.get_by_role('link', name='修改').click(); a.locator('#lib-note').fill('未儲存')
    a.get_by_role('link', name='取消').click(); answer(a, '有未儲存的內容', '留在這裏'); expect(a.locator('#lib-note')).to_have_value('未儲存')
    a.get_by_role('link', name='取消').click(); answer(a, '有未儲存的內容', '離開'); expect(a.locator('.lib-sermon').first).to_be_visible(); ok('leaving with unsaved words asks first')
    a.goto(BASE + '/members/edit/'); expect(a.locator('.cms-work a[href="/members/resources/"]')).to_be_visible(); a.locator('[data-lib]').click(); expect(a.locator('.ui-menu li')).to_have_text(['一次過加入多項', '新增講道', '上載週刊', '上載月訊', '上載奉獻明細表']); a.locator('.ui-menu').get_by_text('上載奉獻明細表').click(); expect(a.get_by_role('heading', name='上載奉獻明細表')).to_be_visible(); ok('講道 published and changed; 內容管理 leads here'); c.close()
    # the same work on a phone
    c, m = session(b, admin_pw, 390, 844)
    for q, n in [('?new=1', 'sermon-form'), ('?tab=monthly&new=1', 'monthly-form'), ('', 'sermons-editor'), ('?tab=weekly', 'weekly-editor'), ('?tab=weekly&import=1', 'import')]: m.goto(PAGE + q); expect(m.locator('#lib-root .panel').first).to_be_visible(); layout(m, n + '-390')
    m.goto(PAGE); expect(m.locator('.lib-sermon').first).to_be_visible(); expect(m.locator('.top')).to_be_hidden(); m.get_by_role('button', name='功能').click(); expect(m.locator('.ui-menu [aria-current]')).to_have_text('講道及資源')
    m.locator('.ui-menu').get_by_role('link', name='詩歌庫').click(); expect(m.locator('main h1')).to_have_text('詩歌庫'); expect(m.locator('.ui-menu')).to_have_count(0); c.close(); ok('editing screens and the menu on a phone')


def several(b, tmp):
    f = {n: tmp / n for n in ['12月27日 主日報告與程序.pdf', '月訊(26年12月份).pdf', '奉獻明細表.pdf', '程序.docx', '示範錄音.mp3']}
    for n in f: f[n].write_bytes(pdf(n))
    sound(f['示範錄音.mp3'], 20, '64k'); c, a = session(b, admin_pw, 1440, 1000); at, tag = (lambda k: a.locator('#lib-' + k)), lambda t: a.locator(f'[data-part={t}] .ui-tag')
    bar = a.locator('.lib-bar'); go = bar.locator('[type=submit]')
    a.goto(PAGE + '?tab=weekly'); a.get_by_role('link', name='一次過加入多項').click(); expect(a.locator('.lib-part h3')).to_have_text(['週刊', '講道', '月訊', '奉獻明細表'])
    go.click(); expect(bar).to_contain_text('未有可發佈的項目'); at('weekly-pdf').set_input_files(f['12月27日 主日報告與程序.pdf']); expect(tag('weekly')).to_have_text('會發佈'); assert at('weekly-day').input_value()[5:] == '12-27'
    # the 講道 is on the day of the 週刊, or the Sunday before it; one that is there already is named
    at('weekly-day').fill('2026-12-13'); expect(at('sermon-day')).to_have_value('2026-12-13'); a.locator('[data-when=before]').click(); expect(at('sermon-day')).to_have_value('2026-12-06'); expect(at('found')).to_contain_text('已有講道「在等候中盼望」')
    at('weekly-day').fill('2026-12-27'); expect(at('sermon-day')).to_have_value('2026-12-20'); a.locator('[data-when=same]').click(); expect(at('sermon-day')).to_have_value('2026-12-27'); expect(at('found')).to_be_empty()
    at('sermon-speaker').fill('示範講員甲'); go.click(); expect(at('sermon-title-e')).to_have_text('請填寫講題。'); at('sermon-title').fill('新年的盼望'); at('sermon-title').press('Enter')
    at('monthly-pdf').set_input_files(f['月訊(26年12月份).pdf']); at('offering-pdf').set_input_files(f['奉獻明細表.pdf']); expect(go).to_have_text('發佈 4 項'); expect(tag('offering')).to_have_text('未選月份'); expect(bar).to_contain_text('奉獻明細表（未選月份）'); layout(a, 'several-1440'); assert at('monthly-day').input_value() + at('monthly-day-m').input_value() == '202612'
    go.click(); expect(at('offering-day-e')).to_have_text('請選擇月份。'); at('offering-day-m').select_option('10'); go.click(); expect(a.get_by_role('heading', name='已發佈 4 項')).to_be_visible(); expect(a.locator('.lib-issue')).to_have_count(4); layout(a, 'several-done-1440'); ok('four items with one press; the empty month and 講題 are asked for')
    a.get_by_role('link', name='查看講道').click(); expect(a.locator('.lib-sermon[open]')).to_contain_text('新年的盼望'); c.close()
    # the same week again on a phone: 週刊 is there already, 講道 is completed with its recording
    c, a = session(b, admin_pw, 390, 844); bar = a.locator('.lib-bar'); go = bar.locator('[type=submit]')
    a.goto(PAGE + '?tab=weekly&new=all'); at('weekly-pdf').set_input_files(f['12月27日 主日報告與程序.pdf']); expect(tag('weekly')).to_have_text('會發佈'); at('weekly-day').fill('2026-12-27'); at('sermon-title').fill('重複的'); a.get_by_role('button', name='補充這一篇').click(); answer(a, '改為補充這一篇', '繼續')
    expect(at('sermon-speaker')).to_have_value('示範講員甲'); expect(tag('sermon')).to_have_text('未填寫'); layout(a, 'several-complete-390'); a.locator('.lib-more summary').click(); expect(at('sermon-category')).to_have_value('崇拜講道'); at('sermon-points').fill('一、盼望'); at('sermon-youtube').fill('https://youtu.be/x')
    at('monthly-pdf').set_input_files(f['程序.docx']); expect(at('monthly-pdf-e')).to_contain_text('Word 檔請先另存為 PDF'); go.click(); answer(a, '月訊有檔案未能上載', '取消'); expect(at('monthly-pdf-e')).to_contain_text('Word 檔'); go.click(); answer(a, '月訊有檔案未能上載', '先發佈其他內容')
    late = a.evaluate("new Date(Date.now()+8*36e5).toISOString().slice(0,10)") < '2026-12-27'  # before that Sunday a recording is unlikely
    if late: answer(a, '12 月 27 日還未到', '日期正確')
    answer(a, '已有週刊', '不更換'); expect(bar).to_contain_text('週刊、講道未能發佈'); expect(at('weekly-form-e')).to_contain_text('沒有更換'); expect(at('sermon-youtube-e')).to_contain_text('YouTube'); layout(a, 'several-refused-390')
    at('sermon-youtube').fill(''); at('sermon-audio').set_input_files(f['示範錄音.mp3']); expect(a.locator('[data-slot=audio] li').first).to_contain_text('示範錄音.mp3'); go.click(); answer(a, '月訊有檔案未能上載', '先發佈其他內容')
    if late: answer(a, '12 月 27 日還未到', '日期正確')
    answer(a, '已有週刊', '用新檔案更換'); expect(a.get_by_role('heading', name='已發佈 2 項')).to_be_visible(); layout(a, 'several-done-390'); assert len(api(c, 'GET', 'list?type=sermon&q=2026-12-27')['items']) == 1, 'completed, not added twice'; ok('an issue that is there already, a Word file and a wrong link: the rest is published, nothing twice')
    a.goto(PAGE + '?new=all'); at('sermon-title').fill('未儲存'); a.get_by_role('link', name='取消').click(); answer(a, '有未儲存的內容', '離開'); expect(a.locator('.lib-sermon').first).to_be_visible(); c.close()
    c, a = session(b, admin_pw, 320, 700)
    for q, n in [('?tab=weekly&new=all', 'several-320'), ('?tab=weekly', 'weekly-editor-320')]: a.goto(PAGE + q); expect(a.locator('#lib-root .panel').first).to_be_visible(); layout(a, n)
    a.goto(PAGE + '?tab=weekly&new=all'); assert a.locator('.lib-when button').first.bounding_box()['height'] < 75, 'a date breaks into four lines at 320 pixels'  # two lines; three with a wide fallback font
    c.close(); ok('leaving asks first; 320 wide')


def member(b, tmp):
    c, _ = session(b, admin_pw, 1440, 1000); sound(tmp / 'a.mp3', 600, '64k'); key = lambda: str(uuid.uuid4())
    audio, handout = put(c, 'audio', '示範錄音.mp3', (tmp / 'a.mp3').read_bytes()), put(c, 'handout', '講義.pdf', pdf('handout'))
    api(c, 'POST', 'item', {'type': 'sermon', 'key': key(), 'day': '2026-12-20', 'title': '道成肉身的盼望', 'speaker': '示範講員甲', 'passage': '約翰福音 1:1-14', 'points': '一、道與神同在\n二、道成了肉身\n三、我們見過祂的榮光', 'category': '崇拜講道', 'files': [audio, handout]})
    for t, days in [('weekly', ['2026-12-20', '2026-12-13', '2026-12-06', '2026-11-29']), ('monthly', ['2026-12', '2026-11', '2026-10']), ('offering', ['2026-10', '2026-09', '2026-08'])]:
        for d in days: api(c, 'POST', 'item', {'type': t, 'key': key(), 'day': d, 'files': [put(c, 'pdf', f'{t} {d}.pdf', pdf(t + d))]})
    c.close(); ok('test data')
    for w, h in [(390, 844), (320, 700), (1440, 1000)]:
        c, m = session(b, member_pw, w, h); m.goto(PAGE); expect(m.locator('.lib-sermon')).to_have_count(5); assert m.locator('.lib-tools').count() == 0
        layout(m, f'sermons-list-{w}'); m.locator('.lib-sermon summary').first.click(); expect(m.locator('.lib-body audio')).to_be_visible(); expect(m.locator('.lib-body').first).to_contain_text('道成了肉身'); m.evaluate(READY)
        layout(m, f'sermons-{w}')
        if w == 390:
            play = m.evaluate('''async()=>{const a=document.querySelector('#lib-root audio');a.muted=true;const d=a.duration;await a.play();a.currentTime=480;await new Promise((ok,no)=>{a.onseeked=ok;setTimeout(()=>no(new Error('seek')),9000)});await new Promise(r=>setTimeout(r,700));a.pause();return [d,a.currentTime,a.src]}''')
            assert abs(play[0] - 600) < 2 and play[1] > 480, play[:2]; ok(f'錄音 plays and seeks to 8:00 of {play[0] / 60:.0f}:00')
            r = c.request.get(play[2], headers={'Range': 'bytes=0-1'}); assert r.status == 206 and len(r.body()) == 2
            # browser_context() re-sends each request without the Sec-Fetch headers a browser adds, so this step needs a plain window.
            n = b.new_context(ignore_https_errors=True, service_workers='block'); n.add_cookies(c.cookies()); t = n.new_page()
            assert t.goto(play[2]).status == 403; expect(t.locator('body')).to_contain_text('只可在網站的「講道及資源」收聽'); n.close()
            for path, body in [('item', {}), ('upload', {}), ('import', {})]: assert c.request.post(BASE + '/api/library/' + path, headers={'Origin': BASE}, data=body).status == 403
            ok('會友: the address of a recording alone is refused, no writing')
            m.locator('.lib-sermon summary').nth(1).click(); expect(m.locator('.lib-body iframe')).to_have_attribute('src', 'https://www.youtube-nocookie.com/embed/M7lc1UVf-VE'); assert m.locator('#lib-root audio').count() == 0, 'opening another one stops the first'
            m.locator('#lib-year').select_option('2025'); expect(m.locator('.lib-sermon')).to_have_count(2); m.locator('#lib-q').fill('路加'); m.keyboard.press('Enter'); expect(m.locator('#lib-h')).to_contain_text('2 篇'); expect(m.locator('.lib-sermon')).to_have_count(2); layout(m, 'search-390'); ok('YouTube, years and search')
        for tab in ['weekly', 'monthly', 'offering', 'photos']:
            m.goto(PAGE + '?tab=' + tab); expect(m.locator('#lib-root .panel').first).to_be_visible()
            if tab in ('weekly', 'monthly'): expect(m.locator('#lib-old .panel')).to_be_visible()
            if tab in ('monthly', 'offering'): expect(m.locator('.lib-issue, .lib-newest')).to_have_count(3)
            layout(m, f'{tab}-{w}')
        m.goto(PAGE + '?tab=weekly'); expect(m.locator('.lib-newest').get_by_role('link', name='的講道：道成肉身的盼望')).to_be_visible(); expect(m.locator('[data-sermon]')).to_have_count(3)  # none on 12 月 13 日
        m.locator('.lib-issue', has_text='11 月 29 日').get_by_role('link', name='的講道').click(); expect(m.locator('.lib-sermon[open]')).to_contain_text('同心建立教會'); expect(m.locator('.lib-body iframe')).to_be_in_viewport()
        m.go_back(); expect(m.locator('.lib-issue', has_text='11 月 29 日')).to_be_in_viewport()
        if w == 390:
            ok('週刊 leads to the 講道 of that day; 「上一頁」 returns to the row'); m.goto(PAGE + '?tab=weekly'); href = m.locator('.lib-newest').get_by_role('link', name='開啟').get_attribute('href'); r = c.request.get(BASE + href); assert r.ok and r.headers['content-type'] == 'application/pdf' and r.body() == pdf('weekly2026-12-20')
            assert 'attachment' in c.request.get(BASE + href + '?download').headers['content-disposition']
            look = lambda: [c.request.get(u) for u in (BASE + href, play[2])]
            assert [(r.status, r.headers['cache-control']) for r in look()] == [(200, 'private, no-store')] * 2
            c.request.post(BASE + '/api/logout', headers={'Origin': BASE}); assert [r.status for r in look()] == [401, 401]; ok('週刊 opens and downloads; nothing after 登出')
        c.close()


with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    b = p.chromium.launch()
    for name, part in [('editor', editor), ('several', several), ('member', member)]:
        if PART in (None, name): part(b, Path(tmp))
    b.close()
assert not errors, errors
print(f'all passed in {time.time() - start:.0f}s')
