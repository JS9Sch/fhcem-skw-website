-- 講道及資源 (2026-12): 講道, 週刊 and 月訊. The files are in the church Google Drive (網站／講道錄音,
-- 講道講義, 週刊, 月訊); these tables say what each one is. Code: src/library.js.
CREATE TABLE library_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('sermon', 'weekly', 'monthly')),
  day TEXT NOT NULL,                      -- YYYY-MM-DD; 月訊 uses the first day of its month
  label TEXT NOT NULL DEFAULT '',         -- 週刊／月訊: only when one day has more than one
  category TEXT NOT NULL DEFAULT '',      -- the rest: 講道 only
  title TEXT NOT NULL DEFAULT '',
  speaker TEXT NOT NULL DEFAULT '',
  passage TEXT NOT NULL DEFAULT '',
  points TEXT NOT NULL DEFAULT '',
  youtube TEXT NOT NULL DEFAULT '',       -- video id
  link TEXT NOT NULL DEFAULT '',          -- a recording kept elsewhere (old Google Drive links)
  note TEXT NOT NULL DEFAULT '',          -- why there is no recording, and similar
  until TEXT NOT NULL DEFAULT '',         -- last day 會友 may play the recording; '' = no end
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'deleted')),
  version INTEGER NOT NULL DEFAULT 1,
  create_key TEXT UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL
);
CREATE INDEX library_items_list ON library_items(type, state, day);
CREATE UNIQUE INDEX library_items_issue ON library_items(type, day, label) WHERE type <> 'sermon' AND state = 'active';
-- Every saved wording, never deleted.
CREATE TABLE library_versions (
  item_id INTEGER NOT NULL REFERENCES library_items(id),
  version INTEGER NOT NULL,
  data TEXT NOT NULL,
  at TEXT NOT NULL,
  by TEXT NOT NULL,
  PRIMARY KEY (item_id, version)
);
CREATE TABLE library_files (
  id TEXT PRIMARY KEY,                    -- random; the address of the file on the website
  item_id INTEGER REFERENCES library_items(id), -- NULL until the form is saved
  slot TEXT NOT NULL CHECK (slot IN ('pdf', 'audio', 'handout')),
  name TEXT NOT NULL,                     -- the name it was uploaded with
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0,        -- bytes Google has; = size when complete
  drive_id TEXT UNIQUE,
  source_id TEXT,                         -- the original an old issue was copied from
  resume_key TEXT,                        -- the same file chosen again continues its upload
  session TEXT,                           -- Google upload address, sealed; cleared when complete
  state TEXT NOT NULL DEFAULT 'current' CHECK (state IN ('current', 'old')),
  filed INTEGER NOT NULL DEFAULT 0,       -- 1 = name and folder on Drive are up to date
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  changed_at TEXT
);
CREATE INDEX library_files_item ON library_files(item_id, state);
CREATE INDEX library_files_filed ON library_files(filed);
