// 團契點名 nightly copy: groups, name lists (short names only), meetings and marks, to
// 網站／點名備份 (how: src/nightly-copy.js). scripts/attendance-restore.mjs turns such a folder
// back into SQL. Never copied: the roll-call links (LEFT_OUT) and the passwords in settings.
import { nightlyCopy } from './nightly-copy.js';

export const ATTENDANCE_CRON = '* 21 * * *'; // also in wrangler.jsonc: 05:00–05:59 Hong Kong, after 詩歌庫
export const FORMAT = 'fhcem-attendance-1';
export const LEFT_OUT = { groups: ['link_hash', 'link_secret', 'link_version'] };
// Table → order, rows per piece and columns, copied exactly as stored; parents before children.
export const TABLES = {
  groups: ['id', 200, ['id', 'name', 'kind', 'rule', 'sort', 'record_mode', 'active', 'item_id', 'since']],
  members: ['id', 800, ['id', 'group_id', 'display_name', 'status', 'created_at', 'updated_at', 'updated_role']],
  meetings: ['id', 500, ['id', 'group_id', 'scheduled_date', 'actual_date', 'kind', 'state', 'new_friends', 'other_guests', 'headcount', 'member_count', 'ref', 'updated_at', 'updated_role']],
  attendance: ['meeting_id, member_id', 1200, ['meeting_id', 'member_id', 'status', 'updated_at', 'updated_role']],
};
// groups has no updated_at, so its few rows are compared whole. Clearing a mark also touches its meeting.
const CHANGES = `SELECT json_array(
  (SELECT json_group_array(json_array(${TABLES.groups[2].join(', ')})) FROM (SELECT * FROM groups ORDER BY id)),
  (SELECT json_array(COUNT(*), MAX(updated_at), SUM(id * (status = 'active')), SUM(length(display_name))) FROM members),
  (SELECT json_array(COUNT(*), MAX(updated_at), SUM(id * (state = 'held')), SUM(new_friends), SUM(other_guests), SUM(headcount), SUM(member_count)) FROM meetings),
  (SELECT json_array(COUNT(*), MAX(updated_at), SUM((meeting_id * 1000 + member_id) * (status = 'present')), SUM((meeting_id * 1000 + member_id) * (status = 'leave'))) FROM attendance))`;
export const { step: attendanceBackup, status: attendanceBackupStatus } = nightlyCopy({ key: 'attendance_backup', folder: '點名備份', format: FORMAT, tables: TABLES, changes: CHANGES });
