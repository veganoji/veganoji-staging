// The event form (vegfit/event-form/): n8n sM99kH334UribWtj "Build boards call", ported line for line.
//   join + an event picked → a note (update) on that event's row
//   new (or join with nothing picked) → a row in イベント候補 (Status イベント候補), then a preview mail to Alex
import { EVENTS_BOARD } from './boards.js';

export const FIELD_MAX = 2000;           // one field; the form's own inputs are far shorter

// b: the posted fields (strings). → the boards call { op, args }
export function boardsCall(b) {
  b = b || {};
  const pick = (k) => (typeof b[k] === 'string' ? b[k].trim().slice(0, FIELD_MAX) : '');
  const mode = pick('mode') || 'new';
  const submitter = pick('submitter') || '不明';
  const intent = pick('intent');
  const intentText = intent === '参加' ? '参加します（エントリー予定/済み）' : (intent === '興味' ? '興味あり' : (intent || '-'));
  const memo = pick('memo');

  // ---- JOIN existing event -> post an update (comment) on that row ----
  if (mode === 'join') {
    const eventId = pick('eventId');
    if (eventId) {
      const emoji = intent === '参加' ? '🙋' : '👀';
      const txt = emoji + ' ' + submitter + ' が【' + intentText + '】' + (memo ? '\nひとこと: ' + memo : '');
      return { op: 'update.post', args: { item: String(eventId), body: txt } };
    }
    // no event picked -> fall through to create a note item so nothing is lost
  }

  // ---- NEW event proposal -> create a candidate item ----
  const eventName = pick('eventName') || (mode === 'join' ? ('（イベント未選択）' + submitter) : '（無題のイベント）');
  const date = pick('date'), location = pick('location'), distance = pick('distance'), link = pick('link'), sport = pick('sport');
  const cv = {};
  cv.color_mm0hj36h = { label: 'イベント候補' };
  if (sport) cv.status_12 = { label: sport };
  if (date) cv.date_mm0h93x5 = { date: date };
  if (location) cv.text_mm0h8w4a = location;
  if (distance) cv.text_mm0h6tvv = distance;
  if (link) cv.link_mm0hbrzc = { url: link, text: link };
  const lines = ['提案者: ' + submitter, '意向: ' + intentText];
  if (memo) lines.push('メモ: ' + memo);
  cv.long_text_mm0hd7p4 = { text: lines.join('\n') };
  return { op: 'item.create', args: { board: EVENTS_BOARD, group: 'group_title', name: eventName, values: cv } };
}

// The request body as n8n's webhook gave it to the flow: form fields (what the page sends), JSON or multipart.
export async function readFields(request, maxBytes = 64 * 1024) {
  const type = (request.headers.get('Content-Type') || '').toLowerCase();
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > maxBytes) return null;
  if (type.startsWith('multipart/form-data')) {
    const fd = await request.formData().catch(() => null);
    if (!fd) return null;
    const out = {};
    for (const [k, v] of fd.entries()) if (typeof v === 'string') out[k] = v;
    return out;
  }
  const text = await request.text().catch(() => null);
  if (text == null || text.length > maxBytes) return null;
  if (type.startsWith('application/json')) {
    try { const j = JSON.parse(text); return j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch (e) { return null; }
  }
  return Object.fromEntries(new URLSearchParams(text));
}
