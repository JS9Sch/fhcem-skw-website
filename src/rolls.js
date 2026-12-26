// 聚會時間 → 團契點名. A 聚會 whose attendance is taken has one row in `groups` (item_id). It is written
// in the same batch as the 聚會, so the two lists cannot drift apart. When a 聚會 is removed or needs no
// roll call any more, its row only goes out of use: the name list and the records stay.
import { DAY_NAMES } from '../site/lib/live.mjs';

const MONTHS = { odd: [1, 3, 5, 7, 9, 11], even: [2, 4, 6, 8, 10, 12] };
// The days of a 聚會 as a rule (parseRule in src/attendance-core.js).
export function ruleOf({ slots, either }) {
  const all = slots.map(s => ({ weekday: DAY_NAMES.indexOf(s.day), ...(s.weeks ? { weeks: s.weeks } : {}), ...(s.months ? { months: MONTHS[s.months] } : {}) }));
  const rules = [...new Map(all.map(r => [JSON.stringify(r), r])).values()], days = [...new Set(rules.map(r => r.weekday))];
  if (!either || days.length < 2) return rules.length === 1 ? rules[0] : rules;
  // Once a week on one of these days: it is dated by the last one, 週六 for 週五或週六 and 主日 for 週六或主日.
  const before = (day, last) => (last - day + 7) % 7, span = last => Math.max(...days.map(d => before(d, last)));
  const last = days.toSorted((a, b) => span(a) - span(b))[0];
  return { ...rules.find(r => r.weekday === last), alt: days.filter(d => d !== last).map(d => -before(d, last)).sort((a, b) => b - a) };
}
// `saved` picks the row of cms_items that this batch has just written, and nothing when the save was refused.
export function rollStatements(db, { type, data, state, today }, saved, args) {
  if (type !== 'meeting') return [];
  if (state !== 'active' || data.roll === 'none') return [db.prepare(`UPDATE groups SET active = 0 WHERE item_id = (SELECT id FROM cms_items WHERE ${saved})`).bind(...args)];
  // A new one records names or only numbers as most of the others do; 同工 change it in 團契點名 → 設定.
  return [db.prepare(`INSERT INTO groups (id, name, kind, rule, sort, record_mode, item_id, since)
    SELECT 'm' || id, ?, ?, ?, (SELECT COALESCE(MAX(sort), 0) + 10 FROM groups),
      COALESCE((SELECT record_mode FROM groups WHERE kind = 'fellowship' AND active = 1 GROUP BY record_mode ORDER BY COUNT(*) DESC, record_mode DESC LIMIT 1), 'names'), id, ?
    FROM cms_items WHERE ${saved}
    ON CONFLICT DO UPDATE SET name = excluded.name, kind = excluded.kind, active = 1, item_id = excluded.item_id,
      since = CASE WHEN active = 1 AND rule = excluded.rule THEN since ELSE excluded.since END, rule = excluded.rule`)
    .bind(data.report || data.name, data.roll, JSON.stringify(ruleOf(data)), today, ...args)];
}
