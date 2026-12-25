-- 作者及版權 are kept once, with the song. A 歌詞 has its own set only when it differs (own_credits = 1),
-- for example an English version with another publisher; it then replaces the whole set of the song.
-- credits: words, music, arranger, translator, hymnal, hymnal_no, year, copyright.
-- songs.copyright_guess now says that credits.copyright is 「估計」. songs.copyright and songs.note are no
-- longer read or written, and the credits of a 歌詞 that shares them stay as they were until its next save,
-- so that the version of the site before this one still works.
ALTER TABLE songs ADD COLUMN credits TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(credits));
ALTER TABLE song_lyrics ADD COLUMN own_credits INTEGER NOT NULL DEFAULT 0 CHECK (own_credits IN (0, 1));

-- scripts/songs-restore.mjs uses everything below for a backup from before this change.
-- [move]
-- One hymnal was written in two ways, which would look like a difference.
UPDATE song_lyrics SET credits = replace(credits, '同赴主宴 圣餐与崇拜', '同赴主宴 聖餐與崇拜') WHERE instr(credits, '圣餐与崇拜') > 0;
-- The 歌詞 of one song that do not all say the same keep their own; but of a pair 中文 + English, the
-- Chinese set becomes that of the song.
UPDATE song_lyrics SET own_credits = 1 WHERE state = 'deleted' OR song_id IN (
  SELECT song_id FROM song_lyrics WHERE state = 'active' GROUP BY song_id HAVING COUNT(DISTINCT credits) > 1);
UPDATE song_lyrics SET own_credits = 0 WHERE state = 'active' AND label = '中文' AND song_id IN (
  SELECT song_id FROM song_lyrics WHERE state = 'active' GROUP BY song_id HAVING COUNT(*) = 2 AND SUM(label = 'English') = 1);
UPDATE songs SET credits = COALESCE((SELECT l.credits FROM song_lyrics l WHERE l.song_id = songs.id AND l.state = 'active' AND l.own_credits = 0 ORDER BY l.id LIMIT 1), '{}');
-- 版權機構 of the song: used where no 歌詞 names the copyright; otherwise the fuller text of the 歌詞 stands.
UPDATE songs SET credits = json_set(credits, '$.copyright', copyright) WHERE copyright <> '' AND NOT EXISTS (
  SELECT 1 FROM song_lyrics l WHERE l.song_id = songs.id AND l.state = 'active' AND json_extract(l.credits, '$.copyright') <> '');
UPDATE songs SET copyright_guess = 0 WHERE copyright_guess = 1 AND (copyright = '' OR json_extract(credits, '$.copyright') IS NOT copyright);
