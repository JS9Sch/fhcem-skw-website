-- Fewer rows read, for when many more people use 肢體專區 (D1 Free: 5,000,000 a day).

-- 團契點名: the last meetings of a group, one month of all groups (by either date), how many were
-- present, and one person's records.
CREATE INDEX meetings_by_group ON meetings(group_id, actual_date);
CREATE INDEX meetings_by_schedule ON meetings(scheduled_date);
CREATE INDEX attendance_by_status ON attendance(meeting_id, status);
CREATE INDEX attendance_by_member ON attendance(member_id);
CREATE INDEX drive_folders_by_id ON drive_folders(drive_id);

-- 講道及資源: the years in the 年份 menu and how many each has, kept ready-made like song_list
-- (0009): `body` is used only while `made` = `rev`; otherwise src/library.js makes it again.
CREATE TABLE library_years (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  rev INTEGER NOT NULL DEFAULT 0,
  made INTEGER NOT NULL DEFAULT -1,
  body TEXT NOT NULL DEFAULT '[]'
);
INSERT INTO library_years (id) VALUES (1);
CREATE TRIGGER library_years_added AFTER INSERT ON library_items BEGIN UPDATE library_years SET rev = rev + 1; END;
CREATE TRIGGER library_years_changed AFTER UPDATE OF type, day, label, state ON library_items
  WHEN NEW.type IS NOT OLD.type OR NEW.label IS NOT OLD.label OR NEW.state IS NOT OLD.state OR substr(NEW.day, 1, 4) IS NOT substr(OLD.day, 1, 4)
  BEGIN UPDATE library_years SET rev = rev + 1; END;
CREATE TRIGGER library_years_removed AFTER DELETE ON library_items BEGIN UPDATE library_years SET rev = rev + 1; END;

-- 詩歌庫: what a search looks at in each song of song_list.body, in the same order.
ALTER TABLE song_list ADD COLUMN find TEXT NOT NULL DEFAULT '[]';

-- 歌詞 search: the searched words of 100 songs in one row, a line for each 歌詞 (song id, tab, words).
-- src/songs.js makes a row again when it is stale.
CREATE TABLE lyric_search (
  part INTEGER PRIMARY KEY,               -- song_id / 100
  stale INTEGER NOT NULL DEFAULT 1 CHECK (stale IN (0, 1)),
  body TEXT NOT NULL DEFAULT ''
);
INSERT INTO lyric_search (part) SELECT DISTINCT song_id / 100 FROM song_lyrics;
CREATE TRIGGER lyric_search_added AFTER INSERT ON song_lyrics BEGIN
  INSERT INTO lyric_search (part) VALUES (NEW.song_id / 100) ON CONFLICT (part) DO UPDATE SET stale = 1;
END;
CREATE TRIGGER lyric_search_changed AFTER UPDATE OF song_id, search, state ON song_lyrics
  WHEN NEW.song_id IS NOT OLD.song_id OR NEW.search IS NOT OLD.search OR NEW.state IS NOT OLD.state BEGIN
  UPDATE lyric_search SET stale = 1 WHERE part = OLD.song_id / 100;
  INSERT INTO lyric_search (part) VALUES (NEW.song_id / 100) ON CONFLICT (part) DO UPDATE SET stale = 1;
END;
CREATE TRIGGER lyric_search_removed AFTER DELETE ON song_lyrics BEGIN UPDATE lyric_search SET stale = 1 WHERE part = OLD.song_id / 100; END;
