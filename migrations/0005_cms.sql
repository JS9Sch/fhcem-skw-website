-- 內容管理 (CMS, 2026-12). Items hold JSON checked by src/cms-core.js; every save adds a row to
-- cms_versions, which is never deleted. The rows at the end are the first copy of the content
-- that was in site/data; from now on D1 is the record and site/data only the fallback.
CREATE TABLE cms_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('notice', 'event', 'spare', 'outside', 'resource', 'meeting', 'staff', 'weather')),
  data TEXT NOT NULL CHECK (json_valid(data)),
  pos INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'removed')),
  version INTEGER NOT NULL DEFAULT 1,
  create_key TEXT UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL
);
CREATE INDEX cms_items_live ON cms_items(state, type);
CREATE TABLE cms_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL REFERENCES cms_items(id),
  version INTEGER NOT NULL,
  type TEXT NOT NULL,
  data TEXT NOT NULL,
  state TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('create', 'edit', 'remove', 'restore', 'order')),
  at TEXT NOT NULL,
  by TEXT NOT NULL,
  UNIQUE (item_id, version)
);
CREATE TABLE cms_files (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  w INTEGER,
  h INTEGER,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  unused_since TEXT,
  backed_up INTEGER NOT NULL DEFAULT 0
);
-- Who may sign in with Google: 'editor' = 編輯＋同工, 'staff' = 只同工.
CREATE TABLE cms_editors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email_key TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('editor', 'staff')),
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'removed')),
  google_sub TEXT,
  created_at TEXT NOT NULL,
  last_login TEXT
);
CREATE TABLE cms_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL CHECK (json_valid(value)));
INSERT INTO cms_items (type, data, pos, created_at, updated_at, updated_by) VALUES
  ('meeting', '{"name":"主日崇拜","category":"崇拜","slots":[{"day":"星期日","time":"10:30"}],"note":"","main":true}', 10, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"週六晚崇拜","category":"崇拜","slots":[{"day":"星期六","time":"19:30"}],"note":"","main":true}', 20, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"幼兒崇拜","category":"崇拜","slots":[{"day":"星期日","time":"10:30"}],"note":"","main":false}', 30, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"詩班練詩","category":"崇拜","slots":[{"day":"星期日","time":"12:30"}],"note":"","main":false}', 40, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"青成主日學","category":"學習","slots":[{"day":"星期日","time":"09:15"}],"note":"","main":false}', 50, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"青成聖經班","category":"學習","slots":[],"note":"週間","main":false}', 60, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"兒童主日學","category":"學習","slots":[{"day":"星期日","time":"10:30"}],"note":"","main":false}', 70, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"祈禱會","category":"禱告","slots":[{"day":"星期三","time":"19:30"}],"note":"","main":false}', 80, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"約書亞團","category":"團契","slots":[{"day":"星期六","time":"11:30"}],"note":"","main":false}', 90, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"樹 O 組","category":"團契","slots":[{"day":"星期日","time":"10:30"}],"note":"初中小組","main":false}', 100, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"大衛團","category":"團契","slots":[{"day":"星期日","time":"14:30"}],"note":"","main":false}', 110, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"保羅團","category":"團契","slots":[{"day":"星期六","time":"15:30"}],"note":"","main":false}', 120, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"以斯帖團","category":"團契","slots":[{"day":"星期五","time":"20:00"},{"day":"星期六","time":"17:00"}],"note":"週五晚上八點／週六下午五時正","main":false}', 130, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"約瑟團","category":"團契","slots":[{"day":"星期五","time":"20:00"}],"note":"每月第一、三週","main":false}', 140, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"示羅團","category":"團契","slots":[{"day":"星期五","time":"20:15"}],"note":"每月第二週","main":false}', 150, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"伯特利小組","category":"團契","slots":[{"day":"星期二","time":"19:00"}],"note":"","main":false}', 160, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"亞書利團","category":"團契","slots":[{"day":"星期六","time":"17:30"}],"note":"每月第三週；另逢雙月第一週","main":false}', 170, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"迦南團","category":"團契","slots":[{"day":"星期六","time":"15:00"}],"note":"每月第二週","main":false}', 180, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"家長加油站","category":"團契","slots":[{"day":"星期日","time":"13:30"}],"note":"每月第四週","main":false}', 190, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('meeting', '{"name":"鄰舍加油站","category":"團契","slots":[{"day":"星期二","time":"11:00"}],"note":"","main":false}', 200, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('staff', '{"role":"堂主任","name":"張英志先生"}', 10, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('staff', '{"role":"傳道人","name":"江小雲姑娘"}', 20, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('staff', '{"role":"傳道人","name":"王義傑先生"}', 30, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('staff', '{"role":"傳道人","name":"何文浩先生"}', 40, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('staff', '{"role":"義務傳道","name":"陳家樂姑娘"}', 50, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('staff', '{"role":"幹事","name":"蕭鈞耀弟兄"}', 60, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員'),
  ('weather', '{"sunday":"如上午八時已懸掛八號或以上熱帶氣旋警告／黑色暴雨警告信號，或預料將於崇拜期間懸掛，當日實體崇拜將會取消。教會將統一發放預先錄製的崇拜影片，讓三堂會眾於原定主日崇拜時段在家中一同敬拜主。","cancel":"如聚會開始前兩小時已懸掛八號或以上熱帶氣旋警告／黑色暴雨警告信號，或預料將於聚會期間懸掛，所有聚會將取消。惟如紅色或黑色暴雨警告信號於聚會期間發出，會眾應留在聚會場地暫避，聚會可繼續舉行。","lowered":"如八號或以上熱帶氣旋警告信號或黑色暴雨警告信號於聚會開始前兩小時除下，該聚會將如常舉行。"}', 10, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '網站管理員');
INSERT INTO cms_versions (item_id, version, type, data, state, action, at, by) SELECT id, version, type, data, state, 'create', updated_at, updated_by FROM cms_items;
