// What a signed-in person may do. This is the only list of permissions: every part of the site
// asks can(session, key). 會友 password: none of them. 同工 password: 點名 and 詩歌庫.
// 管理員 password: everything. Google accounts: cms_editors.perms (准許名單 in 內容管理).
export const PERMS = [
  { key: 'notice', name: '最新消息及通告', group: '內容' },
  { key: 'urgent', name: '緊急橫額', group: '內容', note: '全站每一頁頂部的紅色橫額。' },
  { key: 'event', name: '活動', group: '內容' },
  { key: 'extra', name: '堂外聚會、資源連結、其他消息', group: '內容' },
  { key: 'meeting', name: '聚會時間', group: '內容' },
  { key: 'staff', name: '同工名單', group: '內容' },
  { key: 'weather', name: '颱風及暴雨安排', group: '內容' },
  { key: 'letters', name: '來信', group: '內容', note: '可以看到訪客在「寫信給我們」寫的內容、稱呼和聯絡方法。' },
  { key: 'sermon', name: '講道及錄音', group: '講道及資源' },
  { key: 'weekly', name: '週刊', group: '講道及資源' },
  { key: 'monthly', name: '月訊', group: '講道及資源', note: '包括奉獻明細表。' },
  { key: 'attendance', name: '團契點名', group: '同工工具', note: '可以看到、修改及刪除各團的名單和出席紀錄。' },
  { key: 'songs', name: '詩歌庫及歌詞', group: '同工工具' },
  { key: 'people', name: '可以加入 Google 帳戶', group: '名單', note: '可以管理名單上所有人（網站管理員除外）。只有網站管理員可以給予這個權限。' },
];
const KEYS = PERMS.map(p => p.key), group = g => PERMS.filter(p => p.group === g).map(p => p.key);
export const CONTENT = group('內容'), LIBRARY = group('講道及資源'), TOOLS = group('同工工具');
// One tap sets these; they can be combined (詩歌＋點名) and changed afterwards. 'admin' is everything,
// with what only the 管理員 may do: 網站更新, the Drive connection, the shared passwords.
export const TEMPLATES = [
  { id: 'admin', name: '網站管理員', note: '全部權限及設定', perms: ['admin'] },
  { id: 'office', name: '幹事', note: '全部內容、上載及同工工具', perms: [...CONTENT, ...LIBRARY, ...TOOLS] },
  { id: 'pastor', name: '傳道同工', note: '通告、活動、來信、講道及同工工具', perms: ['notice', 'urgent', 'event', 'letters', 'sermon', ...TOOLS] },
  { id: 'deacon', name: '執事', note: '通告、緊急橫額及活動', perms: ['notice', 'urgent', 'event', 'extra'] },
  { id: 'media', name: '週刊及錄音', note: '上載講道、週刊及月訊', perms: LIBRARY },
  { id: 'songs', name: '詩歌', note: '詩歌庫及歌詞', perms: ['songs'] },
  { id: 'rollcall', name: '點名', note: '團契點名', perms: ['attendance'] },
];

// Known keys only, each once, in the order above. The banner is part of a notice.
export function tidyPerms(list) {
  if (!Array.isArray(list)) return [];
  if (list.includes('admin')) return ['admin'];
  return KEYS.filter(k => list.includes(k) || (k === 'notice' && list.includes('urgent')));
}
// No perms column value = added by the version before permissions: 編輯＋同工 or 只同工. 來信 came
// later and shows what visitors write about themselves, so it is only given by choosing it.
const EDITOR = TEMPLATES[1].perms.filter(k => k !== 'letters');
export const rowPerms = row => row.perms ? tidyPerms(JSON.parse(row.perms)) : row.role === 'editor' ? EDITOR : TOOLS;
export function can(session, key) {
  if (!session) return false;
  if (session.role === 'admin') return true;
  return (session.perms ?? (session.role === 'staff' ? TOOLS : [])).includes(key);
}
// The broad role of a Google account. It is 同工 only with both tools, so a check that still
// looks at the role can never give more than the list does.
export const roleFor = perms => perms.includes('admin') ? 'admin' : TOOLS.every(k => perms.includes(k)) ? 'staff' : 'member';
// What an older version of the site should take this person for (cms_editors.role).
export const oldRole = perms => perms.includes('admin') || EDITOR.every(k => perms.includes(k)) ? 'editor' : 'staff';
