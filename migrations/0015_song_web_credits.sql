-- 作者及版權 found on the web for a field that is empty or unclear. The page of the song shows them as
-- 「網上資料」 with how sure they are and where they are from; 詩歌簡報 never prints them. 「確認」 moves one
-- to credits, and a field that 同工 fill in themselves takes its place.
-- web: {"music": {"value": "…", "sure": "高", "from": [["name of the source", "https://…"], ["本庫樂譜", ""]]}},
-- with the same keys as credits.
ALTER TABLE songs ADD COLUMN web TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(web));
-- For a 歌詞 with its own set of credits (own_credits = 1).
ALTER TABLE song_lyrics ADD COLUMN web TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(web));
