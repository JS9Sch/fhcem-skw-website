import { page, pagehead, sec, edit } from '../lib/layout.mjs';
import { mark, activityCards, noEvents } from '../lib/live.mjs';
import { meetings } from '../lib/blocks.mjs';

export function activitiesPage() {
  const body = pagehead({ title: '教會活動', lead: '每星期的崇拜、學習、禱告和團契生活。' }) +
    sec({ id: 'news', label: '活動消息', body: mark('events', noEvents) + mark('past') + edit('event', '活動') }) +
    mark('outside') +
    sec({ id: 'life', label: '教會生活', body: mark('acts', activityCards(meetings)) }) +
    mark('resources');
  return page({ path: '/activities/', title: '教會活動', description: '信望愛福音會筲箕灣堂的活動消息、崇拜、主日學、祈禱會和團契。', body });
}
