// 寫信給我們 (聯絡我們) → 來信 (內容管理). Anyone may send a letter, so the way in is narrow: a small
// limit for one address and for one day, and nothing about other letters in the answer.
import { FILE_ID } from './cms-core.js';

const KEEP_DAYS = 365, PER_DAY = 100, PAGE = 30, MAX_BYTES = 16 * 1024;
const FIELDS = { name: ['稱呼', 40, '請填寫稱呼。'], contact: ['電郵或電話', 120, '請填寫電郵或電話，方便回覆。'], subject: ['主題', 80], body: ['內容', 2000, '請填寫內容。'] };
const reply = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
const daysAgo = (now, n) => new Date(now - n * 86400e3).toISOString();

export const isEmail = s => /^[^\s@<>"',;:()]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(s);
const isPhone = s => /^\+?[\d\s()-]+$/.test(s) && /^\d{8,15}$/.test(s.replace(/\D/g, ''));
export function cleanLetter(b) {
  const d = {}, all = [];
  for (const [key, [label, max, missing]] of Object.entries(FIELDS)) {
    const text = (typeof b[key] === 'string' ? b[key] : '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ');
    d[key] = key === 'body' ? text.replace(/\n{3,}/g, '\n\n').trim() : text.replace(/\s+/g, ' ').trim();
    if (!d[key] && missing) all.push({ field: key, message: missing });
    else if (d[key].length > max) all.push({ field: key, message: `「${label}」最多 ${max} 個字。` });
    else if (key === 'contact' && !isEmail(d[key]) && !isPhone(d[key])) all.push({ field: key, message: '請核對電郵地址或電話號碼。' });
  }
  return { d, all };
}
async function readSmall(request) {
  const reader = request.body?.getReader(); if (!reader) return null;
  const chunks = []; let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > MAX_BYTES) { await reader.cancel(); return null; } chunks.push(value); }
  const bytes = new Uint8Array(size); let at = 0; for (const c of chunks) { bytes.set(c, at); at += c.byteLength; }
  try { const b = JSON.parse(new TextDecoder().decode(bytes)); return b && typeof b === 'object' && !Array.isArray(b) ? b : null; } catch { return null; }
}
// POST /api/letters
export async function sendLetter(request, env, now = Date.now()) {
  if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405, { Allow: 'POST' });
  if (request.headers.get('Origin') !== new URL(request.url).origin) return reply({ error: 'origin_not_allowed' }, 403);
  if (!(request.headers.get('Content-Type') || '').startsWith('application/json')) return reply({ error: 'content_type' }, 415);
  if (!env.ATT_DB || !env.LETTER_LIMITER) return reply({ error: 'unavailable' }, 503);
  if (!(await env.LETTER_LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') || 'local' })).success) return reply({ error: 'rate_limited' }, 429, { 'Retry-After': '60' });
  // 「website」 is a box that people do not see: only a program fills it in.
  const b = await readSmall(request); if (!b || b.website || !FILE_ID.test(b.key || '')) return reply({ error: 'invalid_request' }, 400);
  const { d, all } = cleanLetter(b); if (all.length) return reply({ error: 'invalid', all }, 400);
  try {
    const db = env.ATT_DB, r = await db.prepare(`INSERT INTO letters (at, name, contact, subject, body, send_key) SELECT ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM letters WHERE at > ?) < ${PER_DAY} ON CONFLICT (send_key) DO NOTHING`).bind(new Date(now).toISOString(), d.name, d.contact, d.subject, d.body, b.key, daysAgo(now, 1)).run();
    if (!r.meta.changes && !await db.prepare('SELECT 1 AS y FROM letters WHERE send_key = ?').bind(b.key).first()) return reply({ error: 'unavailable' }, 503);
    return reply({ sent: true }, 201);
  } catch (e) { console.error('letters: not kept', e?.message); return reply({ error: 'unavailable' }, 503); }
}

// ---- 來信: called by cmsApi in src/cms.js, after its check of the login and the permission ----
export const newLetters = async db => (await db.prepare("SELECT COUNT(*) AS n FROM letters WHERE state = 'new'").first()).n;
const out = ({ send_key, ...l }) => ({ ...l, email: isEmail(l.contact) });
export async function letters(ctx, method, b, q) {
  const db = ctx.env.ATT_DB, id = Number(b.id) || 0;
  if (method === 'PUT') {
    const done = b.state === 'done';
    await db.prepare('UPDATE letters SET state = ?, done_at = ?, done_by = ? WHERE id = ?').bind(done ? 'done' : 'new', done ? new Date(ctx.now).toISOString() : null, done ? ctx.who : null, id).run();
  }
  if (method === 'DELETE') await db.prepare('DELETE FROM letters WHERE id = ?').bind(id).run();
  if (method !== 'GET') return { new: await newLetters(db) };
  const state = q.get('state') === 'done' ? 'done' : 'new';
  const { results } = await db.prepare(`SELECT * FROM letters WHERE state = ? AND id < ? ORDER BY id DESC LIMIT ${PAGE + 1}`).bind(state, Number(q.get('before')) || Number.MAX_SAFE_INTEGER).all();
  return { letters: results.slice(0, PAGE).map(out), more: results.length > PAGE, new: await newLetters(db) };
}
export const forgetLetters = (db, now) => db.prepare('DELETE FROM letters WHERE at < ?').bind(daysAgo(now, KEEP_DAYS)).run();
