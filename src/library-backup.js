// 講道及資源 nightly copy: every 講道, 週刊 and 月訊 entry with its earlier wordings, and which Drive
// file belongs to it, to 網站／講道及資源備份 (how: src/nightly-copy.js). The files themselves are
// already on Drive. scripts/library-restore.mjs turns such a folder back into SQL.
import { nightlyCopy } from './nightly-copy.js';

export const FORMAT = 'fhcem-library-1';
// Table → order, rows per piece and columns; parents before children. Left out: upload addresses.
export const TABLES = {
  library_items: ['id', 400, ['id', 'type', 'day', 'label', 'category', 'title', 'speaker', 'passage', 'points', 'youtube', 'link', 'note', 'until', 'state', 'version', 'create_key', 'created_at', 'updated_at', 'updated_by']],
  library_versions: ['item_id, version', 300, ['item_id', 'version', 'data', 'at', 'by']],
  library_files: ['id', 500, ['id', 'item_id', 'slot', 'name', 'mime', 'size', 'sent', 'drive_id', 'source_id', 'state', 'filed', 'created_at', 'created_by', 'changed_at']],
};
const CHANGES = `SELECT json_array(
  (SELECT json_array(COUNT(*), MAX(updated_at), SUM(version), SUM(id * (state = 'active'))) FROM library_items),
  (SELECT COUNT(*) FROM library_versions),
  (SELECT json_array(COUNT(*), COUNT(drive_id), COUNT(item_id), SUM(filed), MAX(created_at), MAX(changed_at)) FROM library_files))`;
export const { step: libraryBackup, status: libraryBackupStatus } = nightlyCopy({ key: 'library_backup', folder: '講道及資源備份', format: FORMAT, tables: TABLES, changes: CHANGES });
