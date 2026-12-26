-- 聚會時間 and 團契點名 used to be two separate lists. Now each 聚會 says how its attendance is taken
-- (roll), and its row in groups follows it (src/rolls.js): a new 聚會 appears in 團契點名 by itself.
ALTER TABLE groups ADD COLUMN item_id INTEGER;  -- the 聚會 in cms_items this row follows
ALTER TABLE groups ADD COLUMN since TEXT;       -- the day its present rule began; earlier days are not 未點名. NULL = always
CREATE UNIQUE INDEX groups_by_item ON groups(item_id);

-- The 16 rows that exist, by name: the 月訊 calls three of them something else.
WITH pair(id, name) AS (VALUES ('sat-worship', '週六晚崇拜'), ('sun-worship', '主日崇拜'), ('kids-worship', '幼兒崇拜'), ('ss-children', '兒童主日學'), ('ss-youth-adult', '青成主日學'),
  ('prayer', '祈禱會'), ('joshua', '約書亞團'), ('shu-o', '樹 O 組'), ('david', '大衛團'), ('paul', '保羅團'), ('esther', '以斯帖團'), ('joseph', '約瑟團'), ('shiloh', '示羅團'),
  ('bethel', '伯特利小組'), ('ashuli', '亞書利團'), ('canaan', '迦南團'))
UPDATE groups SET item_id = (SELECT MIN(i.id) FROM cms_items i JOIN pair p ON p.name = json_extract(i.data, '$.name') WHERE p.id = groups.id AND i.type = 'meeting' AND i.state = 'active');
UPDATE cms_items SET data = json_set(data, '$.either', json('false'),
    '$.roll', COALESCE((SELECT kind FROM groups WHERE item_id = cms_items.id), 'none'),
    '$.report', COALESCE((SELECT NULLIF(name, json_extract(cms_items.data, '$.name')) FROM groups WHERE item_id = cms_items.id), ''))
  WHERE type = 'meeting';

-- "每月第二週" was only a remark. It becomes part of the time, and the page writes the words from it.
WITH said(note, weeks) AS (VALUES ('每月第二週', '[2]'), ('每月第四週', '[4]'), ('每月第一、三週', '[1,3]'))
UPDATE cms_items SET data = json_set(data, '$.slots[0].weeks', json((SELECT weeks FROM said WHERE note = json_extract(data, '$.note'))), '$.note', '')
  WHERE type = 'meeting' AND json_array_length(data, '$.slots') = 1 AND json_extract(data, '$.note') IN (SELECT note FROM said);
UPDATE cms_items SET data = json_set(data, '$.slots[0].weeks', json('[3]'), '$.slots[1]', json_set(json_extract(data, '$.slots[0]'), '$.weeks', json('[1]'), '$.months', 'even'), '$.note', '')
  WHERE type = 'meeting' AND json_array_length(data, '$.slots') = 1 AND json_extract(data, '$.note') = '每月第三週；另逢雙月第一週';
UPDATE cms_items SET data = json_set(data, '$.either', json('true'), '$.note', '')
  WHERE type = 'meeting' AND json_array_length(data, '$.slots') = 2 AND json_extract(data, '$.note') = '週五晚上八點／週六下午五時正';
-- The same in the newest entry of 修改紀錄, so that 還原 does not lose it.
UPDATE cms_versions SET data = (SELECT data FROM cms_items WHERE id = item_id)
  WHERE type = 'meeting' AND version = (SELECT version FROM cms_items WHERE id = item_id);
