-- 歌詞 (2026-12-23), kept as text so the later 詩歌簡報 can turn it into slides.
-- body: 「[主歌 Verse 1]」 starts a section, an empty line starts the next slide. A heading ending
-- in （推斷） was worked out by us, not printed on the score.
CREATE TABLE song_lyrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  song_id INTEGER NOT NULL REFERENCES songs(id),
  label TEXT NOT NULL,                     -- 中文, 國語, 粵語, English, 另一中文版本…
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 8000),
  sequence TEXT NOT NULL DEFAULT '[]',     -- 唱的次序, a JSON array of section names
  credits TEXT NOT NULL DEFAULT '{}',      -- words, music, arranger, translator, hymnal, hymnal_no, year, copyright
  note TEXT NOT NULL DEFAULT '',           -- what still has to be checked
  checked INTEGER NOT NULL DEFAULT 0 CHECK (checked IN (0, 1)), -- 0 = 未核對
  search TEXT NOT NULL,                    -- body without headings, spaces and punctuation
  version INTEGER NOT NULL DEFAULT 1,
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'deleted')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_role TEXT NOT NULL
);
CREATE UNIQUE INDEX song_lyrics_label ON song_lyrics(song_id, label) WHERE state = 'active';
-- Every saved wording, so an edit can be looked up and put back.
CREATE TABLE song_lyric_versions (
  lyric_id INTEGER NOT NULL REFERENCES song_lyrics(id),
  version INTEGER NOT NULL,
  data TEXT NOT NULL,                      -- JSON: label, body, sequence, credits, note, checked
  action TEXT NOT NULL,                    -- create, edit, delete
  at TEXT NOT NULL,
  role TEXT NOT NULL,
  PRIMARY KEY (lyric_id, version)
);
