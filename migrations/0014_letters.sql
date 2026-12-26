-- 寫信給我們 on 聯絡我們. Read and dealt with in 內容管理 → 來信 (src/letters.js). Personal data: only
-- for people with that permission, not in any backup, and deleted after a year.
CREATE TABLE letters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  name TEXT NOT NULL,
  contact TEXT NOT NULL,                  -- an e-mail address or a phone number, for the answer
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new', 'done')),
  done_at TEXT,
  done_by TEXT,
  send_key TEXT NOT NULL UNIQUE           -- made by the browser: the same letter sent twice is kept once
);
CREATE INDEX letters_by_state ON letters(state);
CREATE INDEX letters_by_time ON letters(at);
