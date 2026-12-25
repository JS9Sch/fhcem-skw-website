-- The ready-made song list of 詩歌庫 (one row), so opening the page does not read every song, file
-- and 歌詞 again: D1 Free allows 5,000,000 rows read a day. The triggers raise `rev` whenever
-- something shown in the list changes, also by an import or a restore; src/songs.js uses `body`
-- only while `made` still matches `rev`, and otherwise makes it again.
CREATE TABLE song_list (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  rev INTEGER NOT NULL DEFAULT 0,
  made TEXT NOT NULL DEFAULT '',          -- '<format>:<rev>' the body was made from
  body TEXT NOT NULL DEFAULT '[]'
);
INSERT INTO song_list (id) VALUES (1);
CREATE TRIGGER song_list_song_added AFTER INSERT ON songs BEGIN UPDATE song_list SET rev = rev + 1; END;
CREATE TRIGGER song_list_song_changed AFTER UPDATE OF title_zh, title_en, tags, state, created_at ON songs BEGIN UPDATE song_list SET rev = rev + 1; END;
CREATE TRIGGER song_list_song_removed AFTER DELETE ON songs BEGIN UPDATE song_list SET rev = rev + 1; END;
CREATE TRIGGER song_list_file_added AFTER INSERT ON song_files BEGIN UPDATE song_list SET rev = rev + 1; END;
CREATE TRIGGER song_list_file_changed AFTER UPDATE OF song_id, kind, song_key, version, state, created_at ON song_files BEGIN UPDATE song_list SET rev = rev + 1; END;
CREATE TRIGGER song_list_file_removed AFTER DELETE ON song_files BEGIN UPDATE song_list SET rev = rev + 1; END;
-- The list only says whether a song has 歌詞, so correcting or checking the words leaves it as it is.
CREATE TRIGGER song_list_lyrics_added AFTER INSERT ON song_lyrics BEGIN UPDATE song_list SET rev = rev + 1; END;
CREATE TRIGGER song_list_lyrics_changed AFTER UPDATE OF song_id, state ON song_lyrics BEGIN UPDATE song_list SET rev = rev + 1; END;
CREATE TRIGGER song_list_lyrics_removed AFTER DELETE ON song_lyrics BEGIN UPDATE song_list SET rev = rev + 1; END;
