// 准許名單: who may sign in with Google and what each person may do (src/access.js).
// 管理員 manage everyone. A person with 「可以加入 Google 帳戶」 manages everyone except the 管理員
// accounts and their own, and cannot give or take 「網站管理員」 or that permission itself.
// Every change is one line in cms_log, which the 管理員 see; it has no e-mail addresses.
import { PERMS, TEMPLATES, rowPerms, tidyPerms, oldRole } from './access.js';
import { Invalid } from './cms-core.js';

const stop = (status, error) => { throw Object.assign(new Error(error), { status, body: { error } }); };
export function normalEmail(s) {
  const m = /^([^\s@<>"']{1,64})@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/.exec(typeof s === 'string' ? s.trim().toLowerCase() : '');
  if (!m) return null;
  return ['gmail.com', 'googlemail.com'].includes(m[2]) ? m[1].replace(/\+.*$/, '').replace(/\./g, '') + '@gmail.com' : m[0];
}
const saved = async (db, key, none) => { const r = await db.prepare('SELECT value FROM cms_settings WHERE key = ?').bind(key).first(); return r ? JSON.parse(r.value) : none; };
const keep = (db, key, value) => db.prepare('INSERT INTO cms_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, JSON.stringify(value)).run();
const allTemplates = async db => [...TEMPLATES, ...(await saved(db, 'people_templates', [])).map(t => ({ ...t, own: true }))];

const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
const noPeople = perms => perms.filter(p => p !== 'people');
// 「詩歌＋點名」, 「執事（已調整）」 or 「自訂」. 「可以加人」 is shown separately.
export function permLabel(perms, ids, templates) {
  const chosen = templates.filter(t => ids.includes(t.id)), mine = noPeople(perms);
  if (chosen.length) return chosen.map(t => t.name).join('＋') + (same(tidyPerms(chosen.flatMap(t => t.perms)), mine) ? '' : '（已調整）');
  return templates.find(t => same(t.perms, mine))?.name || (mine.length ? '自訂' : '');
}
const chosenOf = r => r.templates ? JSON.parse(r.templates) : r.perms ? [] : r.role === 'editor' ? ['office'] : ['songs', 'rollcall'];
const own = (ctx, r) => !!r && ctx.session.editor?.id === r.id;
// May this person change that account at all? (The two special permissions are checked in save.)
const mayManage = (ctx, r) => !own(ctx, r) && (ctx.can.admin || !rowPerms(r).includes('admin'));

async function screen(ctx) {
  const db = ctx.env.ATT_DB, templates = await allTemplates(db);
  const { results } = await db.prepare('SELECT * FROM cms_editors ORDER BY id').all();
  const { results: log } = await db.prepare("SELECT id, at, by, action, what, before, after FROM cms_log WHERE kind = 'people' ORDER BY id DESC LIMIT 60").all();
  return {
    editors: results.map(r => { const perms = rowPerms(r), chosen = chosenOf(r).filter(id => templates.some(t => t.id === id)); return { id: r.id, name: r.name, email: r.email, perms, templates: chosen, label: permLabel(perms, chosen, templates), added_by: r.added_by || '網站管理員', last_login: r.last_login, me: own(ctx, r), may: mayManage(ctx, r) }; }),
    perms: PERMS, templates: templates.filter(t => ctx.can.admin || t.id !== 'admin'),
    log: log.map(r => ({ ...r, before: r.before && JSON.parse(r.before), after: r.after && JSON.parse(r.after) })),
  };
}
const LOG = "INSERT INTO cms_log (at, by, kind, action, what, before, after) SELECT ?, ?, 'people', ?, ?, ?, ? WHERE ";
async function save(ctx, b) {
  const db = ctx.env.ATT_DB, at = new Date(ctx.now).toISOString();
  const old = b.id === undefined ? null : await db.prepare('SELECT * FROM cms_editors WHERE id = ?').bind(Number(b.id) || 0).first() || stop(404, 'not_found');
  if (own(ctx, old)) stop(403, 'own_account');
  const was = old ? rowPerms(old) : [], perms = tidyPerms(b.perms), wrong = [], no = (field, message) => wrong.push({ field, message });
  if (!ctx.can.admin && (was.includes('admin') || perms.includes('admin') || was.includes('people') !== perms.includes('people'))) stop(403, 'admin_only');
  const name = typeof b.name === 'string' ? b.name.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 20) : '', email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '', key = normalEmail(b.email);
  if (!name || name === '網站管理員') no('name', '請填稱呼，修改紀錄會用這個名稱。');
  // The name stands for the person in 修改紀錄, so two people cannot share one.
  else if (await db.prepare('SELECT 1 AS y FROM cms_editors WHERE name = ? AND id <> ?').bind(name, old?.id ?? 0).first()) no('name', '名單上已有人用這個稱呼，請加字分辨。');
  if (!old && !key) no('email', '電郵地址不正確。');
  else if (!old) { const there = await db.prepare('SELECT name FROM cms_editors WHERE email_key = ?').bind(key).first(); if (there) no('email', `這個帳戶已在名單上（${there.name}）。請返回名單，按該人的「修改」。`); }
  if (!perms.length) no('perms', '請至少選一項權限。');
  if (wrong.length) throw new Invalid(wrong[0].field, wrong[0].message, wrong);
  const templates = await allTemplates(db), chosen = templates.filter(t => Array.isArray(b.templates) && b.templates.includes(t.id)).map(t => t.id);
  const note = (n, p, ids) => JSON.stringify({ id: old?.id, name: n, perms: p, label: permLabel(p, ids, templates) }), after = note(name, perms, chosen);
  if (!old) {
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO cms_editors (email_key, email, name, role, perms, templates, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(key, email, name, oldRole(perms), JSON.stringify(perms), JSON.stringify(chosen), ctx.who, at),
      db.prepare("INSERT INTO cms_log (at, by, kind, action, what, after) SELECT ?, ?, 'people', 'add', ?, json_set(?, '$.id', id) FROM cms_editors WHERE email_key = ? AND created_at = ? AND added_by = ?").bind(at, ctx.who, name, after, key, at, ctx.who),
    ]);
    return screen(ctx);
  }
  const before = note(old.name, was, chosenOf(old)); if (before === after) return screen(ctx);
  // perms IS the value that was checked above: nobody made this account a 管理員 in between.
  const [r] = await db.batch([
    db.prepare('UPDATE cms_editors SET name = ?, role = ?, perms = ?, templates = ? WHERE id = ? AND perms IS ?').bind(name, oldRole(perms), JSON.stringify(perms), JSON.stringify(chosen), old.id, old.perms),
    db.prepare(LOG + 'EXISTS (SELECT 1 FROM cms_editors WHERE id = ? AND name = ? AND perms = ?)').bind(at, ctx.who, 'edit', name, before, after, old.id, name, JSON.stringify(perms)),
  ]);
  return r.meta.changes ? screen(ctx) : stop(409, 'conflict');
}
// Deleted, not marked: ids are never used again, so a login from before cannot come back.
async function remove(ctx, b) {
  const db = ctx.env.ATT_DB, old = await db.prepare('SELECT * FROM cms_editors WHERE id = ?').bind(Number(b.id) || 0).first();
  if (!old) return screen(ctx); // already removed
  if (own(ctx, old)) stop(403, 'own_account');
  if (!mayManage(ctx, old)) stop(403, 'admin_only');
  const [r] = await db.batch([
    db.prepare('DELETE FROM cms_editors WHERE id = ? AND perms IS ?').bind(old.id, old.perms),
    db.prepare(LOG + 'NOT EXISTS (SELECT 1 FROM cms_editors WHERE id = ?)').bind(new Date(ctx.now).toISOString(), ctx.who, 'remove', old.name, JSON.stringify({ id: old.id, name: old.name, perms: rowPerms(old), label: permLabel(rowPerms(old), chosenOf(old), await allTemplates(db)) }), null, old.id),
  ]);
  return r.meta.changes ? screen(ctx) : stop(409, 'conflict');
}
export async function people(ctx, method, b) {
  if (!ctx.can.people) stop(403, 'forbidden');
  return method === 'POST' ? save(ctx, b) : method === 'DELETE' ? remove(ctx, b) : screen(ctx);
}
// 另存為範本 (管理員). A 範本 only fills in the switches: changing one changes nobody's account. With an id
// it is given another name, which the accounts that use it then show.
export async function templates(ctx, method, b) {
  if (!ctx.can.admin) stop(403, 'admin_only');
  const db = ctx.env.ATT_DB, list = await saved(db, 'people_templates', []);
  if (method === 'DELETE') { await keep(db, 'people_templates', list.filter(t => t.id !== b.id)); return screen(ctx); }
  const name = typeof b.name === 'string' ? b.name.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 12) : '', perms = noPeople(tidyPerms(b.perms));
  if (!name) throw new Invalid('template', '請填範本名稱。');
  if (TEMPLATES.some(t => t.name === name)) throw new Invalid('template', '這是內置範本的名稱，請用另一個名稱。');
  if (b.id !== undefined) {
    if (!list.some(t => t.id === b.id)) stop(404, 'not_found');
    if (list.some(t => t.name === name && t.id !== b.id)) throw new Invalid('template', '已有另一個範本用這個名稱。');
    await keep(db, 'people_templates', list.map(t => t.id === b.id ? { ...t, name } : t)); return screen(ctx);
  }
  if (!perms.length || perms.includes('admin')) throw new Invalid('template', '請先選好要放進範本的權限（不包括「網站管理員」）。');
  const old = list.find(t => t.name === name); if (!old && list.length >= 12) throw new Invalid('template', '最多 12 個自訂範本，請先刪除一個。');
  await keep(db, 'people_templates', old ? list.map(t => t === old ? { ...t, perms } : t) : [...list, { id: 'c' + crypto.randomUUID().slice(0, 8), name, perms }]);
  return screen(ctx);
}
