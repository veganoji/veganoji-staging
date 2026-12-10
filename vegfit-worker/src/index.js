// veganoji-vegfit: the ベジトレClub (VegFit) back end on veganoji.jp itself, replacing the five n8n flows (n8n Cloud
// stops 2026-12-21). Worker routes veganoji.jp/api/vegfit/* and www.veganoji.jp/api/vegfit/* run in front of the
// static site (Worker veganoji-staging); nothing else on the site goes through here.
//   GET  /api/vegfit/events        public feed for /vegfit/ 「次の冒険」 (n8n wNPuDmbpc4Ux5whn)
//   GET  /api/vegfit/event-list    the event form's dropdown (n8n fLuRoNsr6R8HOper)
//   POST /api/vegfit/event-submit  the event form (n8n sM99kH334UribWtj)
//   GET  /api/vegfit/broadcast     announce an event: preview / test / send, signed links only (n8n 6Bk7Qe7hvV4sbTj2)
//   POST /api/vegfit/stripe        Stripe checkout.session.completed, ベジトレClub product only (n8n AJydBRWeVELEkLST)
//   GET  /api/vegfit/health        which pieces are connected (yes/no only)
// The pages use these only when vegfit/backend.js says "own" (until then they call n8n as before).
// Secrets (wrangler secret put, never in this public repo): BOARDS_KEY, RESEND_API_KEY, BROADCAST_SECRET, ALEX_EMAIL,
// LINE_INVITE_URL, STRIPE_WEBHOOK_SECRET, STRIPE_API_KEY. wrangler.jsonc has the deploy and the cut-over.
import { rpc, cvOf, boardsReady, EVENTS_BOARD, MEMBERS_BOARD } from './boards.js';
import { buildFeed, buildList } from './events.js';
import { boardsCall, readFields } from './submit.js';
import { build, page, verifyLink, broadcastUrl, SENT_MARK } from './broadcast.js';
import { verifyStripe, prepareMember, lineItems, welcomeHtml, notifyHtml } from './stripe.js';
import { WELCOME_SUBJECT, WELCOME_SENDER, NOTIFY_SUBJECT, NOTIFY_SENDER } from './templates.js';
import { sendMail, parts } from './resend.js';

export const PREFIX = '/api/vegfit/';
// the pages' own sites (the mirror calls https://veganoji.jp/api/vegfit/ across origins) and the local preview
export const ORIGINS = ['https://veganoji.jp', 'https://www.veganoji.jp', 'https://veganoji-staging.ojidigital.com', 'http://localhost:8799', 'http://127.0.0.1:8799'];
const MAIL_FROM_ADDR = 'info@veganoji.jp';           // the welcome and Alex's note came from Gmail info@veganoji.jp
const N8N_KEY_NAME = 'vegfit-n8n';                   // creator of the member rows the n8n receiver made
const RESEND_WINDOW_MS = 24 * 3600e3;

const BASE = { 'X-Content-Type-Options': 'nosniff' };
const json = (obj, status = 200, headers = {}) => new Response(JSON.stringify(obj), { status, headers: { ...BASE, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
const html = (body, status = 200) => new Response(body, { status, headers: { ...BASE, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' } });
const log = (o) => console.log(JSON.stringify({ vegfit: 1, ...o }));
const errText = (e) => String((e && e.message) || e).slice(0, 200);
const corsFor = (request) => { const o = request.headers.get('Origin'); return o && ORIGINS.includes(o) ? { 'Access-Control-Allow-Origin': o, Vary: 'Origin' } : { Vary: 'Origin' }; };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const route = url.pathname.startsWith(PREFIX) ? url.pathname.slice(PREFIX.length).replace(/\/$/, '') : null;
    const m = request.method;
    try {
      if (route === 'events' && (m === 'GET' || m === 'HEAD')) return await events(env);
      if (route === 'event-list' && (m === 'GET' || m === 'HEAD')) return await eventList(env);
      if (route === 'event-submit') {
        if (m === 'OPTIONS') return new Response(null, { status: 204, headers: { ...corsFor(request), 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } });
        if (m === 'POST') return await submit(request, env, ctx);
      }
      if (route === 'broadcast' && (m === 'GET' || m === 'HEAD')) return await broadcast(url, env);
      if (route === 'stripe' && m === 'POST') return await stripe(request, env);
      if (route === 'health' && m === 'GET') return await health(env);
      if (['events', 'event-list', 'event-submit', 'broadcast', 'stripe', 'health'].includes(route)) return json({ ok: false, error: 'method not allowed' }, 405);
      return json({ ok: false, error: 'not found' }, 404);
    } catch (err) {
      log({ route, error: errText(err) });
      if (route === 'broadcast') return html(page('うまくいきませんでした', 'しばらくしてから、もう一度お試しください。'), 500);
      return json({ ok: false, error: 'server error' }, 500, route === 'event-submit' ? corsFor(request) : {});
    }
  },
};

// ---------- feed and dropdown: public JSON (the same headers as n8n) ----------
async function events(env) {
  const r = await rpc(env, 'items.list', { board: EVENTS_BOARD, limit: 500 });
  return json(buildFeed(r.items), 200, { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' });
}
async function eventList(env) {
  const [rows, board] = await Promise.all([
    rpc(env, 'items.list', { board: EVENTS_BOARD, limit: 500 }, { tries: 3 }),
    rpc(env, 'board.get', { board: EVENTS_BOARD }),
  ]);
  return json(buildList(rows.items, board.groups), 200, { 'Access-Control-Allow-Origin': '*' });
}

// ---------- the event form ----------
async function submit(request, env, ctx) {
  const cors = corsFor(request);
  const fields = await readFields(request);
  if (!fields) return json({ ok: false, error: 'bad request' }, 400, cors);
  const call = boardsCall(fields);
  if (call.op === 'update.post') {
    // only a row of the events board takes a note from this public form (the key also covers the members board)
    const got = await rpc(env, 'item.get', { id: call.args.item }).catch((e) => { if (e.status >= 400 && e.status < 500) return null; throw e; });
    const it = got && got.item;
    if (!it || String(it.board_id) !== EVENTS_BOARD || it.state !== 'active') return json({ ok: false, error: 'unknown event' }, 400, cors);
    call.args.item = String(it.id);
  } else {
    call.args.key = 'vegfit-form-' + crypto.randomUUID();   // a retried write is the same row
  }
  const res = await rpc(env, call.op, call.args, { tries: 3 });
  const id = call.op === 'item.create' ? (res.id || null) : null;
  log({ route: 'event-submit', op: call.op, id: id || call.args.item });
  // a proposed event: the approval preview to Alex (n8n called its broadcast webhook with &preview=1)
  if (id) ctx.waitUntil(runBroadcast(env, String(id), 'preview').then((r) => log({ route: 'event-submit', preview: r.status })).catch((e) => log({ route: 'event-submit', preview: 'failed', error: errText(e) })));
  return json({ ok: true, id }, 200, cors);
}

// ---------- the announcement ----------
async function broadcast(url, env) {
  const q = url.searchParams;
  const id = String(q.get('id') || '').replace(/\D/g, '');
  const mode = q.get('preview') === '1' ? 'preview' : (q.get('test') === '1' ? 'test' : 'send');
  if (!id) return html(page('イベントが指定されていません', 'リンクをもう一度確認してください。'), 400);
  if (!(await verifyLink(env.BROADCAST_SECRET, mode, id, q.get('sig')))) return html(page('このリンクは使えません', 'リンクが正しくありません。プレビューメールのボタンから開いてください。'), 403);
  const r = await runBroadcast(env, id, mode);
  return html(r.html, r.status);
}

export async function runBroadcast(env, id, mode) {
  if (!env.ALEX_EMAIL) throw new Error('ALEX_EMAIL is not set');
  const got = await rpc(env, 'item.get', { id }).catch((e) => { if (e.status === 404 || e.status === 403) return null; throw e; });
  const item = got && got.item;
  if (!item || String(item.board_id) !== EVENTS_BOARD) return { status: 404, html: page('イベントが見つかりません', 'ボードで行を確認してください。') };
  const today = new Date().toISOString().slice(0, 10);
  if (mode === 'send') {
    // one announcement per event and day: a second click, or the browser reopening this page, sends nothing more
    const ups = await rpc(env, 'updates.list', { item: item.id, limit: 30 });
    const sent = (ups.updates || []).find((u) => String(u.body || '').startsWith(SENT_MARK) && Date.now() - Date.parse(u.created_at) < RESEND_WINDOW_MS);
    if (sent) return { status: 200, html: page('もう送信済みです', '「' + String(item.name).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '」の告知は ' + String(sent.created_at).slice(0, 10) + ' に送信済みです。もう一度は送りません。') };
  }
  const mem = await rpc(env, 'items.list', { board: MEMBERS_BOARD, limit: 500 });
  const ev = { id: item.id, name: item.name, column_values: cvOf(item) };
  const members = (mem.items || []).map((x) => ({ name: x.name, column_values: cvOf(x) }));
  const sendUrl = mode === 'preview' ? await broadcastUrl(env, 'send', item.id) : null;
  const b = build({ ev, members, mode, sendUrl, alex: env.ALEX_EMAIL, today });
  if (mode === 'send') {
    const chunks = parts(b.recips);
    for (let i = 0; i < chunks.length; i++) {
      let r;
      try { r = await sendMail(env, { ...b.resendBody, bcc: chunks[i] }, { key: `vegfit-broadcast/${item.id}/${today}/${i}` }); }
      catch (e) {
        if (e.status === 409) return { status: 409, html: page('送信中です', 'この告知は、いま送信中です。少し待ってからボードを確認してください。') };
        throw e;
      }
      if (r.duplicate) return { status: 200, html: page('もう送信済みです', 'この告知は今日すでに送信済みです。もう一度は送りません。') };
    }
  } else {
    await sendMail(env, b.resendBody);
  }
  if (b.markBody) {
    try { await rpc(env, b.markBody.op, b.markBody.args); }
    catch (e) { log({ route: 'broadcast', id: item.id, mark: 'failed', error: errText(e) }); }   // the mail went out: say so
  }
  log({ route: 'broadcast', id: item.id, mode, count: b.count });
  return { status: 200, html: b.confirmHtml };
}

// ---------- Stripe ----------
async function stripe(request, env) {
  const raw = await request.text();
  if (!env.STRIPE_WEBHOOK_SECRET) return json({ ok: false, error: 'not configured' }, 503);
  if (!(await verifyStripe(raw, request.headers.get('Stripe-Signature'), env.STRIPE_WEBHOOK_SECRET))) return json({ ok: false, error: 'bad signature' }, 400);
  let event;
  try { event = JSON.parse(raw); } catch (e) { return json({ ok: false, error: 'bad json' }, 400); }
  if (!event || event.type !== 'checkout.session.completed') return json({ ok: true, ignored: 'event type' });
  const session = (event.data && event.data.object) || {};
  if (!session.id) return json({ ok: true, ignored: 'no session' });
  const li = await lineItems(env, session.id);                         // fails → 500 → Stripe tries again later
  const m = prepareMember(session, li);
  if (!m) return json({ ok: true, ignored: 'not ベジトレClub' });        // another brand's checkout: nothing at all
  if (!env.ALEX_EMAIL || !env.LINE_INVITE_URL) return json({ ok: false, error: 'not configured' }, 503);

  // the member row (n8n: Retry On Fail, and the mails went out even when the row failed)
  let row = null, rowError = null;
  try { row = await rpc(env, 'item.create', m.body.args, { tries: 3 }); } catch (e) { rowError = errText(e); }
  if (row && row.existed) {
    // the n8n receiver made this row (both were connected for a moment at the cut-over): it sent the mails as well
    const got = await rpc(env, 'item.get', { id: row.id }).catch(() => null);
    if (got && got.item && got.item.creator_id === N8N_KEY_NAME) { log({ route: 'stripe', session: session.id, member: row.id, mails: 'n8n' }); return json({ ok: true, member: row.id, existed: true, mails: 'sent by n8n' }); }
  }
  // the welcome, then the note to Alex (n8n's order: no note when the welcome failed). The keys make a retried event
  // within 24 h send nothing twice.
  const sent = {};
  try {
    if (m.email) sent.welcome = (await sendMail(env, { from: `${WELCOME_SENDER} <${MAIL_FROM_ADDR}>`, to: m.email, subject: WELCOME_SUBJECT, html: welcomeHtml(env.LINE_INVITE_URL) }, { key: `vegfit-welcome/${session.id}` })).id || true;
    sent.notify = (await sendMail(env, { from: `${NOTIFY_SENDER} <${MAIL_FROM_ADDR}>`, to: env.ALEX_EMAIL, subject: NOTIFY_SUBJECT, html: notifyHtml(m) }, { key: `vegfit-notify/${session.id}` })).id || true;
  } catch (e) {
    log({ route: 'stripe', session: session.id, member: row && row.id, mail: 'failed', error: errText(e) });
    return json({ ok: false, member: row ? row.id : null, error: 'mail failed' }, 500);
  }
  log({ route: 'stripe', session: session.id, member: row && row.id, existed: !!(row && row.existed), rowError, welcome: !!sent.welcome });
  // the row failed: 500, so Stripe sends the event again and the row is made then (the mails are not sent twice)
  if (rowError) return json({ ok: false, member: null, error: 'row failed', mails: true }, 500);
  return json({ ok: true, member: row.id, existed: !!row.existed, welcome: !!sent.welcome, notify: !!sent.notify });
}

// ---------- health: yes/no only ----------
async function health(env) {
  let boards = false;
  if (boardsReady(env)) boards = await rpc(env, 'ping', {}).then(() => true, () => false);
  return json({
    ok: true, boards,
    resend: !!env.RESEND_API_KEY, broadcast: String(env.BROADCAST_SECRET || '').length >= 32, alex: !!env.ALEX_EMAIL,
    line: /^https:\/\/line\.me\//.test(String(env.LINE_INVITE_URL || '')),
    stripe_webhook: !!env.STRIPE_WEBHOOK_SECRET, stripe_api: !!env.STRIPE_API_KEY,
  });
}
