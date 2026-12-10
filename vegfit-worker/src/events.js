// The public feed (n8n wNPuDmbpc4Ux5whn "Build events") and the form's dropdown (n8n fLuRoNsr6R8HOper "Format"),
// ported line for line so the answers stay the same. Dates are worked out in the runtime's time zone, which is UTC
// both on n8n Cloud and in a Worker ("updated" turns over at 09:00 JST; an event stays listed until 09:00 JST the day
// after it). Tests run with TZ=UTC.
import { cvOf } from './boards.js';

export const PAST_GROUP = 'new_group27578';   // 過去参加イベント

// items: the events board's active rows (items.list). → { updated, events }
export function buildFeed(rows, now = new Date()) {
  const items = (rows || []).map((it) => ({ id: it.id, name: it.name, column_values: cvOf(it) }));
  const today = new Date(now.getTime()); today.setHours(0, 0, 0, 0);
  const col = (it, id) => (it.column_values || []).find((c) => c.id === id) || {};
  const ppl = (c) => { try { return (JSON.parse(c.value || '').personsAndTeams || []).length; } catch (e) { return 0; } };
  const events = [];
  for (const it of items) {
    const dt = ((col(it, 'date_mm0h93x5').text) || '').trim();
    if (!dt) continue;
    const d = new Date(dt + 'T00:00:00');
    if (isNaN(d.getTime()) || d < today) continue;
    const reg = ppl(col(it, 'person'));
    if (reg < 1) continue;
    let link = '';
    try { link = (JSON.parse(col(it, 'link_mm0hbrzc').value || '{}') || {}).url || ''; } catch (e) {}
    events.push({
      name: it.name, date: dt, month: d.getMonth() + 1, day: d.getDate(),
      location: ((col(it, 'text_mm0h8w4a').text) || '').trim(),
      distance: ((col(it, 'text_mm0h6tvv').text) || '').trim(),
      type: ((col(it, 'status_12').text) || '').trim(),
      link, registered: reg, interested: ppl(col(it, 'multiple_person_mm0hx9ff')),
    });
  }
  events.sort((a, b) => (a.date < b.date ? -1 : 1));
  const pad = (n) => (n < 10 ? '0' : '') + n;
  const u = today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate());
  return { updated: u, events };
}

// rows: items.list, groups: board.get's groups. → { events: [{ id, name, group, date }] } (not past, by date, undated last)
export function buildList(rows, groups) {
  const titles = Object.fromEntries((groups || []).map((g) => [g.id, g.title]));
  const items = (rows || []).map((it) => ({ id: it.id, name: it.name, group: { id: it.group_id, title: titles[it.group_id] || '' }, column_values: [{ text: (((it.values || {}).date_mm0h93x5) || {}).t || '' }] }));
  const evs = items.filter((it) => ((it.group || {}).id) !== PAST_GROUP).map((it) => ({
    id: it.id, name: it.name, group: (it.group || {}).title || '', date: (((it.column_values || [])[0] || {}).text) || '',
  }));
  evs.sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')));
  return { events: evs };
}
