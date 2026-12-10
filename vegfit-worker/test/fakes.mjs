// Small fakes for the tests: the boards database behind the BOARDS binding, Resend and Stripe behind fetch.
// Every name and address here is made up.
export const KEY = 'k'.repeat(40);
export const SECRETS = {
  BOARDS_KEY: KEY, RESEND_API_KEY: 're_test', BROADCAST_SECRET: 'b'.repeat(48), ALEX_EMAIL: 'owner@example.com',
  LINE_INVITE_URL: 'https://line.me/ti/g2/TEST-INVITE', STRIPE_WEBHOOK_SECRET: 'whsec_test_secret', STRIPE_API_KEY: 'rk_test_x',
};

const cell = (t, v) => (v === undefined ? { t } : { t, v });
const people = (names) => cell(names.join(', '), { personsAndTeams: names.map((n, i) => ({ id: 100 + i, kind: 'person' })) });
const link = (u) => cell(u, { url: u, text: u });

export const EVENT_GROUPS = [
  { id: 'new_group', title: '参加決定', color: '#00c875' },
  { id: 'group_mm0hng6n', title: '興味あり', color: '#fdab3d' },
  { id: 'group_title', title: 'イベント候補', color: '#579bfc' },
  { id: 'new_group27578', title: '過去参加イベント', color: '#c4c4c4' },
];
export function eventRows() {
  return [
    { id: '1001', board_id: '18400001083', group_id: 'new_group', name: 'テスト トレイル', state: 'active', creator_id: '1',
      values: { date_mm0h93x5: cell('2027-03-14', { date: '2027-03-14' }), person: people(['A', 'B']), multiple_person_mm0hx9ff: people(['C']),
        text_mm0h8w4a: cell(' 長野県（白馬村） '), text_mm0h6tvv: cell('32km'), status_12: cell('トレラン', { index: 1 }), link_mm0hbrzc: link('https://example.com/trail'),
        long_text_mm0hd7p4: cell('初心者向けの 15km もあり\n<b>楽しもう</b>'), color_mm0hj36h: cell('参加決定', { index: 0 }) } },
    { id: '1002', board_id: '18400001083', group_id: 'new_group', name: 'テスト マラソン', state: 'active', creator_id: '1',
      values: { date_mm0h93x5: cell('2027-01-10', { date: '2027-01-10' }), person: people(['A']), status_12: cell('ランニング', { index: 2 }) } },
    // nobody registered: not on the public feed
    { id: '1003', board_id: '18400001083', group_id: 'group_mm0hng6n', name: '気になる大会', state: 'active', creator_id: '1',
      values: { date_mm0h93x5: cell('2027-02-01', { date: '2027-02-01' }), multiple_person_mm0hx9ff: people(['C']) } },
    // no date yet
    { id: '1004', board_id: '18400001083', group_id: 'group_title', name: '日付未定の大会', state: 'active', creator_id: '1', values: { link_mm0hbrzc: link('https://TBD') } },
    // past
    { id: '1005', board_id: '18400001083', group_id: 'new_group27578', name: '去年のレース', state: 'active', creator_id: '1',
      values: { date_mm0h93x5: cell('2026-06-07', { date: '2026-06-07' }), person: people(['A', 'B', 'C']) } },
    // today (2026-12-10 in the tests): still listed
    { id: '1006', board_id: '18400001083', group_id: 'new_group', name: '今日のラン', state: 'active', creator_id: '1',
      values: { date_mm0h93x5: cell('2026-12-10', { date: '2026-12-10' }), person: people(['B']), status_12: cell('スパルタン', { index: 3 }) } },
  ];
}
export function memberRows() {
  return [
    { id: '2001', board_id: '18400137274', group_id: 'new_group32295', name: '会員 一', state: 'active', creator_id: '1', values: { email_mksvrkgt: cell('one@example.com', { email: 'one@example.com', text: 'one@example.com' }), color_mm0jq1hf: cell('メール希望', { index: 1 }) } },
    { id: '2002', board_id: '18400137274', group_id: 'new_group32295', name: '会員 二', state: 'active', creator_id: '1', values: { email_mksvrkgt: cell('two@example.com', { email: 'two@example.com', text: 'two@example.com' }), color_mm0jq1hf: cell('メール不要', { index: 2 }) } },
    { id: '2003', board_id: '18400137274', group_id: 'new_group32295', name: '会員 三', state: 'active', creator_id: '1', values: { email_mksvrkgt: cell('three@example.com', { email: 'three@example.com', text: 'three@example.com' }) } },
    { id: '2004', board_id: '18400137274', group_id: 'topics', name: '会員 四', state: 'active', creator_id: '1', values: { email_mksvrkgt: cell('four@example.com', { email: 'four@example.com', text: 'four@example.com' }), color_mm0jq1hf: cell('メール希望', { index: 1 }) } },
    { id: '2005', board_id: '18400137274', group_id: 'new_group32295', name: '会員 五', state: 'active', creator_id: '1', values: { email_mksvrkgt: cell('名前だけ', { email: 'five@example.com', text: '名前だけ' }), color_mm0jq1hf: cell('メール希望', { index: 1 }) } },
  ];
}

// The boards database behind env.BOARDS: answers like ~/oji-boards/src/rpc.js, and records every call.
export function fakeBoards({ events = eventRows(), members = memberRows(), updates = [], fail = {} } = {}) {
  const rows = new Map([...events, ...members].map((r) => [String(r.id), r]));
  const keys = new Map();
  const calls = [];
  let next = 9000;
  const ok = (result) => new Response(JSON.stringify({ ok: true, result }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const no = (status, error) => new Response(JSON.stringify({ ok: false, error }), { status, headers: { 'Content-Type': 'application/json' } });
  const binding = {
    async fetch(url, init) {
      const u = new URL(url);
      const body = JSON.parse(init.body);
      calls.push({ url: u.href, key: init.headers['X-Boards-Key'], ...body });
      if (u.href !== 'https://boards.internal/rpc') return no(404, 'not found');
      if (init.headers['X-Boards-Key'] !== KEY) return no(401, 'unauthorized');
      if (fail[body.op]) { const f = fail[body.op]; if (typeof f === 'number') return no(f, 'failed'); if (f.times-- > 0) return no(f.status, 'failed'); }
      const a = body.args || {};
      switch (body.op) {
        case 'ping': return ok({ caller: 'vegfit-site' });
        case 'items.list': return ok({ items: [...rows.values()].filter((r) => r.board_id === String(a.board) && r.state === 'active'), more: false });
        case 'board.get': return ok({ board: { id: a.board }, columns: [], groups: a.board === '18400001083' ? EVENT_GROUPS : [] });
        case 'item.get': { const r = rows.get(String(a.id)); return r ? ok({ item: r }) : no(404, 'row not found'); }
        case 'item.create': {
          if (a.key && keys.has(a.key)) return ok({ id: keys.get(a.key), existed: true, effects: [] });
          const id = String(next++);
          rows.set(id, { id, board_id: String(a.board), group_id: a.group, name: a.name, state: 'active', creator_id: 'vegfit-site', values: a.values });
          if (a.key) keys.set(a.key, id);
          return ok({ id, existed: false, effects: [] });
        }
        case 'update.post': { const r = rows.get(String(a.item)); if (!r) return no(404, 'row not found'); const up = { id: String(next++), item: String(a.item), body: a.body, created_at: new Date().toISOString() }; updates.push(up); return ok({ id: up.id, body: a.body }); }
        case 'updates.list': return ok({ updates: updates.filter((x) => x.item === String(a.item)).slice().reverse() });
        default: return no(400, 'unknown op');
      }
    },
  };
  return { binding, calls, rows, keys, updates, ops: () => calls.map((c) => c.op) };
}

// fetch for Resend and Stripe. mails: what Resend was asked to send (with the Idempotency-Key).
export function fakeNet({ lineItems = {}, resendStatus = 200, resendFailOn = null } = {}) {
  const mails = [], stripe = [], seen = new Map();
  const fetcher = async (url, init = {}) => {
    const u = String(url);
    if (u === 'https://api.resend.com/emails') {
      const body = JSON.parse(init.body), key = init.headers['Idempotency-Key'] || null;
      if (resendFailOn && resendFailOn(body)) return new Response(JSON.stringify({ name: 'application_error', message: 'down' }), { status: 500 });
      if (resendStatus !== 200) return new Response(JSON.stringify({ name: 'error', message: 'x' }), { status: resendStatus });
      if (key && seen.has(key)) return new Response(JSON.stringify({ id: seen.get(key) }), { status: 200 });
      const id = 'mail_' + (mails.length + 1);
      if (key) seen.set(key, id);
      mails.push({ ...body, key, auth: init.headers.Authorization });
      return new Response(JSON.stringify({ id }), { status: 200 });
    }
    const m = /^https:\/\/api\.stripe\.com\/v1\/checkout\/sessions\/([^/]+)\/line_items$/.exec(u);
    if (m) {
      stripe.push({ session: decodeURIComponent(m[1]), auth: init.headers.Authorization });
      const li = lineItems[decodeURIComponent(m[1])];
      return li ? new Response(JSON.stringify(li), { status: 200 }) : new Response(JSON.stringify({ error: { message: 'No such checkout.session' } }), { status: 404 });
    }
    throw new Error('unexpected fetch ' + u);
  };
  return { fetcher, mails, stripe };
}

export const lineItemsOf = (product, unit_amount, nickname) => ({ object: 'list', data: [{ id: 'li_1', object: 'item', price: { id: 'price_1', product, unit_amount, nickname, currency: 'jpy' } }] });
export const sessionOf = (id, over = {}) => ({ id, object: 'checkout.session', customer: 'cus_TEST123', customer_details: { email: 'new.member@example.com', name: 'Taro Test' }, ...over });

// A context whose waitUntil work can be awaited by the test
export function fakeCtx() { const jobs = []; return { waitUntil: (p) => jobs.push(p), done: () => Promise.all(jobs) }; }
