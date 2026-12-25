// 詩歌庫 nightly copy: songs, which Drive file is which score, and all 歌詞 with their earlier
// wordings, to 網站／詩歌庫備份 (how: src/nightly-copy.js). The PDFs are already on Drive.
// scripts/songs-restore.mjs turns such a folder back into SQL.
import { nightlyCopy } from './nightly-copy.js';

export const SONGS_CRON = '* 20 * * *'; // also in wrangler.jsonc: 04:00–04:59 Hong Kong, after 內容備份
export const FORMAT = 'fhcem-songs-4';
// Table → order, rows per piece and columns, copied exactly as stored.
// song_lyrics.search is left out: the restore works it out from the text.
export const TABLES = {
  songs: ['id', 350, ['id', 'title_zh', 'title_en', 'copyright', 'copyright_guess', 'note', 'folder_id', 'state', 'created_at', 'updated_at', 'updated_role', 'tags', 'credits', 'web']],
  song_files: ['id', 600, ['id', 'song_id', 'kind', 'song_key', 'version', 'drive_id', 'size', 'photos', 'state', 'created_at', 'created_role', 'changed_at', 'changed_role']],
  song_originals: ['id', 1000, ['id', 'file_id', 'drive_id', 'seq', 'created_at']],
  song_lyrics: ['id', 120, ['id', 'song_id', 'label', 'body', 'sequence', 'credits', 'note', 'checked', 'version', 'state', 'created_at', 'updated_at', 'updated_role', 'own_credits', 'web']],
  song_lyric_versions: ['lyric_id, version', 160, ['lyric_id', 'version', 'data', 'action', 'at', 'role']],
};
const CHANGES = `SELECT json_array(
  (SELECT json_array(COUNT(*), MAX(updated_at), SUM(id * (state = 'active')), SUM(length(title_zh) + length(title_en) + length(copyright) + length(note) + length(tags) + length(credits) + length(web) + copyright_guess)) FROM songs),
  (SELECT json_array(COUNT(*), MAX(created_at), MAX(changed_at), SUM(id * (state = 'current')), SUM(length(song_key) + length(version))) FROM song_files),
  (SELECT COUNT(*) FROM song_originals),
  (SELECT json_array(COUNT(*), MAX(updated_at), SUM(version), SUM(checked), SUM(own_credits), SUM(length(label) + length(body) + length(sequence) + length(credits) + length(web) + length(note))) FROM song_lyrics),
  (SELECT json_array(COUNT(*), MAX(at)) FROM song_lyric_versions))`;
export const { step: songsBackup, status: backupStatus } = nightlyCopy({ key: 'songs_backup', folder: '詩歌庫備份', format: FORMAT, tables: TABLES, changes: CHANGES });
