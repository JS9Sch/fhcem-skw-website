-- More answers kept ready-made, so that D1 is not asked to read everything on each visit (Workers
-- Free: 5,000,000 rows a day). As in 0009 and 0010, triggers mark a row out of date when its data
-- changes and the next visit makes it again. Nothing here is original data: deleting these tables
-- loses nothing.

-- 內容管理: what the pages can show, in one row. Every page view needs it, so its cost must not grow
-- with the number of 通告 and 活動. src/cms.js makes it.
CREATE TABLE cms_live (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  rev INTEGER NOT NULL DEFAULT 0,
  made TEXT NOT NULL DEFAULT '',          -- the format and rev the row was made from
  body TEXT NOT NULL DEFAULT '',          -- JSON: settings and items
  banner TEXT NOT NULL DEFAULT '',        -- the same with only the 緊急橫額, for pages without other content
  files TEXT NOT NULL DEFAULT ''          -- ids of the files in 公開 items, which anyone may open
);
INSERT INTO cms_live (id) VALUES (1);
CREATE TRIGGER cms_live_item_added AFTER INSERT ON cms_items BEGIN UPDATE cms_live SET rev = rev + 1; END;
CREATE TRIGGER cms_live_item_changed AFTER UPDATE ON cms_items BEGIN UPDATE cms_live SET rev = rev + 1; END;
CREATE TRIGGER cms_live_item_removed AFTER DELETE ON cms_items BEGIN UPDATE cms_live SET rev = rev + 1; END;
-- The settings a page uses: home_max, home_order and edited_<type> (PAGE_SETTING in src/cms.js).
CREATE TRIGGER cms_live_setting_added AFTER INSERT ON cms_settings WHEN substr(NEW.key, 1, 5) = 'home_' OR substr(NEW.key, 1, 7) = 'edited_' BEGIN UPDATE cms_live SET rev = rev + 1; END;
CREATE TRIGGER cms_live_setting_changed AFTER UPDATE ON cms_settings WHEN substr(NEW.key, 1, 5) = 'home_' OR substr(NEW.key, 1, 7) = 'edited_' BEGIN UPDATE cms_live SET rev = rev + 1; END;
CREATE TRIGGER cms_live_setting_removed AFTER DELETE ON cms_settings WHEN substr(OLD.key, 1, 5) = 'home_' OR substr(OLD.key, 1, 7) = 'edited_' BEGIN UPDATE cms_live SET rev = rev + 1; END;

-- 講道及資源: the items of one kind and year in one row. A change marks every kind of that year,
-- because a 週刊 also shows the 講題 of the day. src/library.js makes them.
CREATE TABLE library_lists (
  year TEXT NOT NULL,
  kind TEXT NOT NULL,                     -- sermon, weekly, monthly or offering (奉獻明細表)
  rev INTEGER NOT NULL DEFAULT 0,
  made TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (year, kind)
);
CREATE TRIGGER library_lists_added AFTER INSERT ON library_items BEGIN UPDATE library_lists SET rev = rev + 1 WHERE year = substr(NEW.day, 1, 4); END;
CREATE TRIGGER library_lists_changed AFTER UPDATE ON library_items BEGIN UPDATE library_lists SET rev = rev + 1 WHERE year IN (substr(OLD.day, 1, 4), substr(NEW.day, 1, 4)); END;
CREATE TRIGGER library_lists_removed AFTER DELETE ON library_items BEGIN UPDATE library_lists SET rev = rev + 1 WHERE year = substr(OLD.day, 1, 4); END;
CREATE TRIGGER library_lists_file_added AFTER INSERT ON library_files WHEN NEW.item_id IS NOT NULL BEGIN
  UPDATE library_lists SET rev = rev + 1 WHERE year = (SELECT substr(day, 1, 4) FROM library_items WHERE id = NEW.item_id);
END;
CREATE TRIGGER library_lists_file_changed AFTER UPDATE OF item_id, slot, name, mime, size, state, created_at ON library_files BEGIN
  UPDATE library_lists SET rev = rev + 1 WHERE year IN (SELECT substr(day, 1, 4) FROM library_items WHERE id IN (OLD.item_id, NEW.item_id));
END;
CREATE TRIGGER library_lists_file_removed AFTER DELETE ON library_files WHEN OLD.item_id IS NOT NULL BEGIN
  UPDATE library_lists SET rev = rev + 1 WHERE year = (SELECT substr(day, 1, 4) FROM library_items WHERE id = OLD.item_id);
END;

-- 講道 search: the searched words of 100 items in one row, a line for each 講道 (id, tab, words).
CREATE TABLE library_search (
  part INTEGER PRIMARY KEY,               -- library_items.id / 100
  stale INTEGER NOT NULL DEFAULT 1 CHECK (stale IN (0, 1)),
  body TEXT NOT NULL DEFAULT ''
);
INSERT INTO library_search (part) SELECT DISTINCT id / 100 FROM library_items WHERE type = 'sermon';
CREATE TRIGGER library_search_added AFTER INSERT ON library_items WHEN NEW.type = 'sermon' BEGIN
  INSERT INTO library_search (part) VALUES (NEW.id / 100) ON CONFLICT (part) DO UPDATE SET stale = 1;
END;
CREATE TRIGGER library_search_changed AFTER UPDATE OF type, day, label, category, title, speaker, passage, points, state ON library_items WHEN NEW.type = 'sermon' OR OLD.type = 'sermon' BEGIN
  INSERT INTO library_search (part) VALUES (NEW.id / 100) ON CONFLICT (part) DO UPDATE SET stale = 1;
END;
CREATE TRIGGER library_search_removed AFTER DELETE ON library_items WHEN OLD.type = 'sermon' BEGIN UPDATE library_search SET stale = 1 WHERE part = OLD.id / 100; END;
