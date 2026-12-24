-- 准許名單 (2026-12): what each Google account may do. perms is a JSON list of the keys in
-- src/access.js ("admin" = everything); empty = added before permissions, so role still decides.
-- templates = the 範本 chosen, only to show a name. role stays for an older version of the site.
ALTER TABLE cms_editors ADD COLUMN perms TEXT CHECK (json_valid(perms));
ALTER TABLE cms_editors ADD COLUMN templates TEXT CHECK (json_valid(templates));
ALTER TABLE cms_editors ADD COLUMN added_by TEXT;
-- Changes to that list, and each new order of items as one line (cms_versions holds the content).
CREATE TABLE cms_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  by TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('people', 'order')),
  action TEXT NOT NULL CHECK (action IN ('add', 'edit', 'remove', 'order')),
  what TEXT NOT NULL,             -- people: 稱呼; order: the item type, or 'home'
  before TEXT CHECK (json_valid(before)),
  after TEXT CHECK (json_valid(after))
);
CREATE INDEX cms_log_kind ON cms_log(kind, id);
