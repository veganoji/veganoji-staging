// Run: npm test (TZ=UTC, like n8n Cloud and Workers). No network: the boards database, Resend and Stripe are fakes.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { buildFeed, buildList } from '../src/events.js';
import { boardsCall } from '../src/submit.js';
import { signLink, verifyLink, broadcastUrl } from '../src/broadcast.js';
import { stripeSignature, verifyStripe, prepareMember, notifyHtml, welcomeHtml, jstSlashDate, PRODUCT } from '../src/stripe.js';
import { SECRETS, fakeBoards, fakeNet, fakeCtx, eventRows, EVENT_GROUPS, lineItemsOf, sessionOf } from './fakes.mjs';

const realFetch = globalThis.fetch;
function setup(opts = {}, netOpts = {}) {
  const boards = fakeBoards(opts);
  const net = fakeNet(netOpts);
  globalThis.fetch = net.fetcher;
  const env = { ...SECRETS, BOARDS: boards.binding, ...(opts.env || {}) };
  return { boards, net, env };
}
test.afterEach(() => { globalThis.fetch = realFetch; });
const call = (env, path, init = {}, ctx = fakeCtx()) => worker.fetch(new Request('https://veganoji.jp' + path, init), env, ctx);

// ---------- feed ----------
test('feed: upcoming events with someone registered, by date, as the page expects', () => {
  const out = buildFeed(eventRows(), new Date('2026-12-10T05:00:00Z'));
  assert.equal(out.updated, '2026-12-10');
  assert.deepEqual(out.events.map((e) => e.name), ['今日のラン', 'テスト マラソン', 'テスト トレイル']);
  assert.deepEqual(out.events[2], { name: 'テスト トレイル', date: '2027-03-14', month: 3, day: 14, location: '長野県（白馬村）', distance: '32km', type: 'トレラン', link: 'https://example.com/trail', registered: 2, interested: 1 });
  // in UTC like n8n: a day's event leaves the feed at 09:00 JST the next day
  assert.deepEqual(buildFeed(eventRows(), new Date('2026-12-11T00:30:00Z')).events.map((e) => e.name), ['テスト マラソン', 'テスト トレイル']);
});

test('GET /api/vegfit/events: the same headers as the n8n webhook (CORS *, 5 minutes)', async () => {
  const { env, boards } = setup();
  const r = await call(env, '/api/vegfit/events');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(r.headers.get('Cache-Control'), 'public, max-age=300');
  assert.match(r.headers.get('Content-Type'), /^application\/json/);
  assert.deepEqual(await r.json(), buildFeed(eventRows()));
  assert.deepEqual(boards.calls.map((c) => [c.op, c.args.board, c.args.limit]), [['items.list', '18400001083', 500]]);
});

test('feed: the boards database down → 500 (the page falls back to events.json)', async () => {
  const { env } = setup({ fail: { 'items.list': 500 } });
  const r = await call(env, '/api/vegfit/events');
  assert.equal(r.status, 500);
  assert.equal((await r.json()).ok, false);
});

test('no BOARDS_KEY: nothing is read, 500', async () => {
  const { env, boards } = setup({ env: { BOARDS_KEY: '' } });
  assert.equal((await call(env, '/api/vegfit/events')).status, 500);
  assert.equal(boards.calls.length, 0);
});

// ---------- dropdown ----------
test('event-list: every event not in 過去参加イベント, by date, undated last, with its group name', async () => {
  const { env } = setup();
  const r = await call(env, '/api/vegfit/event-list');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), '*');
  assert.deepEqual(await r.json(), { events: [
    { id: '1006', name: '今日のラン', group: '参加決定', date: '2026-12-10' },
    { id: '1002', name: 'テスト マラソン', group: '参加決定', date: '2027-01-10' },
    { id: '1003', name: '気になる大会', group: '興味あり', date: '2027-02-01' },
    { id: '1001', name: 'テスト トレイル', group: '参加決定', date: '2027-03-14' },
    { id: '1004', name: '日付未定の大会', group: 'イベント候補', date: '' },
  ] });
  assert.deepEqual(buildList(eventRows(), EVENT_GROUPS), await (await call(env, '/api/vegfit/event-list')).json());
});

// ---------- form ----------
test('form, join: a note on that event row; answer {ok, id:null}; no mail', async () => {
  const { env, boards, net } = setup();
  const ctx = fakeCtx();
  const r = await call(env, '/api/vegfit/event-submit', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://veganoji.jp' }, body: new URLSearchParams({ mode: 'join', submitter: ' たろう ', eventId: '1002', intent: '参加', memo: 'よろしく' }) }, ctx);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://veganoji.jp');
  assert.deepEqual(await r.json(), { ok: true, id: null });
  await ctx.done();
  assert.deepEqual(boards.updates.map((u) => [u.item, u.body]), [['1002', '🙋 たろう が【参加します（エントリー予定/済み）】\nひとこと: よろしく']]);
  assert.equal(net.mails.length, 0);
  assert.equal(boardsCall({ mode: 'join', submitter: 'x', eventId: '1', intent: '興味' }).args.body, '👀 x が【興味あり】');
});

test('form, join: a row that is not on the events board (a member row) gets nothing', async () => {
  const { env, boards } = setup();
  const r = await call(env, '/api/vegfit/event-submit', { method: 'POST', body: new URLSearchParams({ mode: 'join', submitter: 'x', eventId: '2001', intent: '参加' }) });
  assert.equal(r.status, 400);
  assert.equal(boards.updates.length, 0);
  assert.ok(!boards.ops().includes('update.post'));
});

test('form, new: a candidate row like n8n, then the preview to Alex with a signed send link', async () => {
  const { env, boards, net } = setup();
  const ctx = fakeCtx();
  const r = await call(env, '/api/vegfit/event-submit', { method: 'POST', body: new URLSearchParams({ mode: 'new', submitter: 'はなこ', eventName: '新しい大会', sport: 'トレラン', date: '2027-05-05', location: '山', distance: '20km', link: 'https://example.com/new', intent: '興味', memo: '' }) }, ctx);
  const body = await r.json();
  assert.equal(r.status, 200);
  assert.equal(body.ok, true);
  const create = boards.calls.find((c) => c.op === 'item.create');
  assert.match(create.args.key, /^vegfit-form-/);
  const { key, ...args } = create.args;
  assert.deepEqual(args, { board: '18400001083', group: 'group_title', name: '新しい大会', values: {
    color_mm0hj36h: { label: 'イベント候補' }, status_12: { label: 'トレラン' }, date_mm0h93x5: { date: '2027-05-05' }, text_mm0h8w4a: '山', text_mm0h6tvv: '20km',
    link_mm0hbrzc: { url: 'https://example.com/new', text: 'https://example.com/new' }, long_text_mm0hd7p4: { text: '提案者: はなこ\n意向: 興味あり' } } });
  assert.equal(body.id, boards.keys.get(key));
  await ctx.done();
  assert.equal(net.mails.length, 1);
  const m = net.mails[0];
  assert.equal(m.to, SECRETS.ALEX_EMAIL);
  assert.equal(m.from, 'ベジトレClub <hello@veganoji.jp>');
  assert.equal(m.subject, '👀 プレビュー：新しい大会 を全員に告知しますか？');
  assert.ok(m.html.includes(await broadcastUrl(env, 'send', body.id)), 'signed send link');
  assert.ok(m.html.includes('はい、2名に送信する'), 'two members want mail and have an address');
  assert.ok(!m.html.includes('n8n'));
});

test('form, join with no event picked: a note row so nothing is lost; JSON bodies work too', async () => {
  const { env, boards } = setup();
  const r = await call(env, '/api/vegfit/event-submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'join', submitter: 'じろう', intent: '参加' }) });
  assert.equal(r.status, 200);
  assert.equal(boards.calls.find((c) => c.op === 'item.create').args.name, '（イベント未選択）じろう');
});

test('form: the write is retried like n8n (3 tries) and a failure answers ok:false', async () => {
  let s = setup({ fail: { 'item.create': { status: 500, times: 2 } } });
  let r = await call(s.env, '/api/vegfit/event-submit', { method: 'POST', body: new URLSearchParams({ mode: 'new', eventName: 'x', link: 'https://e.x' }) });
  assert.equal(r.status, 200);
  assert.equal(s.boards.ops().filter((o) => o === 'item.create').length, 3);
  s = setup({ fail: { 'item.create': 500 } });
  r = await call(s.env, '/api/vegfit/event-submit', { method: 'POST', body: new URLSearchParams({ mode: 'new', eventName: 'x' }) });
  assert.equal(r.status, 500);
  assert.equal((await r.json()).ok, false);
});

test('form: CORS preflight only names our own sites', async () => {
  const { env } = setup();
  const ok = await call(env, '/api/vegfit/event-submit', { method: 'OPTIONS', headers: { Origin: 'https://veganoji-staging.ojidigital.com' } });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://veganoji-staging.ojidigital.com');
  const other = await call(env, '/api/vegfit/event-submit', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
  assert.equal(other.headers.get('Access-Control-Allow-Origin'), null);
});

// ---------- announcement ----------
test('broadcast: no signature, a wrong one, or one for another mode/event → 403, nothing read, nothing sent', async () => {
  const { env, boards, net } = setup();
  const good = await signLink(env.BROADCAST_SECRET, 'test', '1001');
  for (const q of ['?id=1001', '?id=1001&sig=' + '0'.repeat(32), '?id=1001&sig=' + good, '?id=1002&test=1&sig=' + good, '?id=1001&preview=1&sig=' + good]) {
    const r = await call(env, '/api/vegfit/broadcast' + q);
    assert.equal(r.status, 403, q);
  }
  assert.equal(boards.calls.length, 0);
  assert.equal(net.mails.length, 0);
  assert.equal(await verifyLink(env.BROADCAST_SECRET, 'test', '1001', good), true);
  assert.equal(await verifyLink('', 'test', '1001', good), false);
});

test('broadcast, test: the member mail to Alex only, a 🧪 note on the row', async () => {
  const { env, net, boards } = setup();
  const r = await call(env, `/api/vegfit/broadcast?id=1001&test=1&sig=${await signLink(env.BROADCAST_SECRET, 'test', '1001')}`);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /1名に送信しました！[\s\S]*テスト：Alexのみ/);
  assert.equal(net.mails.length, 1);
  assert.deepEqual([net.mails[0].to, net.mails[0].bcc, net.mails[0].subject], ['hello@veganoji.jp', [SECRETS.ALEX_EMAIL], '[テスト] 🏁 【ベジトレClub】新しいイベント：テスト トレイル']);
  assert.match(net.mails[0].html, /2027年3月14日\(日\)/);
  assert.match(net.mails[0].html, /a_run\.png/, 'as in n8n: 「トレラン」 has ラン, not トレイル');
  assert.match(net.mails[0].html, /&lt;b>楽しもう&lt;\/b>/, 'the note is escaped');
  assert.match(boards.updates[0].body, /^🧪 テスト送信（Alexのみ）（\d{4}-\d\d-\d\d）— 1名$/);
});

test('broadcast, send: every member who wants mail in BCC, 📣 note; a second click sends nothing more', async () => {
  const { env, net, boards } = setup();
  const url = `/api/vegfit/broadcast?id=1001&sig=${await signLink(env.BROADCAST_SECRET, 'send', '1001')}`;
  const r = await call(env, url);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /2名に送信しました！/);
  assert.deepEqual(net.mails[0].bcc, ['one@example.com', 'four@example.com']);   // not メール不要, not without a status, not a name-only cell
  assert.equal(net.mails[0].to, 'hello@veganoji.jp');
  assert.match(net.mails[0].key, /^vegfit-broadcast\/1001\/\d{4}-\d\d-\d\d\/0$/);
  assert.match(boards.updates[0].body, /^📣 全員に告知メール送信済み（\d{4}-\d\d-\d\d）— 2名$/);
  const again = await call(env, url);
  assert.match(await again.text(), /もう送信済みです/);
  assert.equal(net.mails.length, 1);
  assert.equal(boards.updates.length, 1);
});

test('broadcast: a row of another board is not an event (404, nothing sent)', async () => {
  const { env, net } = setup();
  const r = await call(env, `/api/vegfit/broadcast?id=2001&sig=${await signLink(env.BROADCAST_SECRET, 'send', '2001')}`);
  assert.equal(r.status, 404);
  assert.equal(net.mails.length, 0);
});

// ---------- Stripe ----------
async function stripeReq(env, event, { secret = env.STRIPE_WEBHOOK_SECRET, t = Math.floor(Date.now() / 1000) } = {}) {
  const raw = JSON.stringify(event);
  const sig = await stripeSignature(secret, t, raw);
  return call(env, '/api/vegfit/stripe', { method: 'POST', headers: { 'Stripe-Signature': `t=${t},v1=${sig}`, 'Content-Type': 'application/json' }, body: raw });
}
const completed = (session) => ({ id: 'evt_1', type: 'checkout.session.completed', data: { object: session } });

test('stripe: a bad, old or missing signature → 400, nothing done', async () => {
  const { env, boards, net } = setup();
  assert.equal((await stripeReq(env, completed(sessionOf('cs_1')), { secret: 'whsec_other' })).status, 400);
  assert.equal((await stripeReq(env, completed(sessionOf('cs_1')), { t: Math.floor(Date.now() / 1000) - 3600 })).status, 400);
  assert.equal((await call(env, '/api/vegfit/stripe', { method: 'POST', body: '{}' })).status, 400);
  assert.equal(boards.calls.length + net.mails.length + net.stripe.length, 0);
  assert.equal(await verifyStripe('x', 't=1,v1=abc', ''), false);
});

test('stripe: not configured → 503', async () => {
  const { env } = setup({ env: { STRIPE_WEBHOOK_SECRET: '' } });
  assert.equal((await call(env, '/api/vegfit/stripe', { method: 'POST', body: '{}' })).status, 503);
});

test('stripe: another brand\'s checkout (the account is shared) and other event types: 200, nothing at all', async () => {
  const { env, boards, net } = setup({}, { lineItems: { cs_hp: lineItemsOf('prod_HANDPAN', 50000, 'ハンドパン') } });
  let r = await stripeReq(env, completed(sessionOf('cs_hp')));
  assert.equal(r.status, 200);
  assert.equal((await r.json()).ignored, 'not ベジトレClub');
  r = await stripeReq(env, { id: 'evt_2', type: 'invoice.paid', data: { object: {} } });
  assert.equal(r.status, 200);
  assert.equal(boards.calls.length, 0);
  assert.equal(net.mails.length, 0);
  assert.equal(net.stripe.length, 1);
  assert.equal(net.stripe[0].auth, 'Bearer ' + SECRETS.STRIPE_API_KEY);
});

test('stripe: ベジトレClub → member row (keyed), welcome from info@, note to Alex; a retried event does nothing twice', async () => {
  const { env, boards, net } = setup({}, { lineItems: { cs_vf: lineItemsOf(PRODUCT, 1000, 'サポーター') } });
  const r = await stripeReq(env, completed(sessionOf('cs_vf')));
  assert.equal(r.status, 200);
  const out = await r.json();
  assert.equal(out.ok, true);
  const create = boards.calls.find((c) => c.op === 'item.create');
  assert.deepEqual(create.args, { board: '18400137274', group: 'new_group32295', name: 'Taro Test', key: 'vegfit-stripe-cs_vf', values: {
    email_mksvrkgt: { email: 'new.member@example.com', text: 'new.member@example.com' }, date4: { date: new Date().toISOString().slice(0, 10) },
    text_mm46ya40: 'サポーター（¥1,000/月）', text_mm4690w8: 'cus_TEST123', color_mm0jq1hf: { label: 'メール希望' } } });
  assert.equal(net.mails.length, 2);
  const [welcome, note] = net.mails;
  assert.deepEqual([welcome.from, welcome.to, welcome.subject, welcome.key], ['ベジトレClub / ビーガン王子事務局 <info@veganoji.jp>', 'new.member@example.com', '🌱 ようこそ、ベジトレClubへ！はじめの3ステップ', 'vegfit-welcome/cs_vf']);
  assert.ok(welcome.html.includes('https://line.me/ti/g2/TEST-INVITE') && !welcome.html.includes('{{'));
  assert.deepEqual([note.from, note.to, note.subject, note.key], ['ベジトレClub Bot <info@veganoji.jp>', SECRETS.ALEX_EMAIL, '🎉 ベジトレClub 新メンバー！', 'vegfit-notify/cs_vf']);
  assert.ok(note.html.includes('サポーター（¥1,000/月）') && note.html.includes('dashboard.stripe.com/customers/cus_TEST123') && note.html.includes(jstSlashDate()));
  // Stripe sends the same event again
  const again = await stripeReq(env, completed(sessionOf('cs_vf')));
  assert.equal(again.status, 200);
  assert.equal((await again.json()).existed, true);
  assert.equal(net.mails.length, 2);
  assert.equal([...boards.rows.values()].filter((x) => x.board_id === '18400137274').length, 6);
});

test('stripe: the free tier gets 無料メンバー; a row the n8n receiver made means n8n sent the mails', async () => {
  const s = setup({}, { lineItems: { cs_free: lineItemsOf(PRODUCT, 0, '無料メンバー'), cs_n8n: lineItemsOf(PRODUCT, 0, null) } });
  assert.equal(prepareMember(sessionOf('cs_free', { customer_details: { email: 'x@example.com', name: '' } }), lineItemsOf(PRODUCT, 0, null)).planLabel, '無料メンバー');
  assert.equal(prepareMember(sessionOf('x'), lineItemsOf(PRODUCT, 3000, null)).planLabel, '¥3,000/月');
  // the n8n receiver made the row a moment earlier (both connected during the cut-over)
  s.boards.keys.set('vegfit-stripe-cs_n8n', '2001');
  s.boards.rows.get('2001').creator_id = 'vegfit-n8n';
  const r = await stripeReq(s.env, completed(sessionOf('cs_n8n')));
  assert.equal(r.status, 200);
  assert.equal((await r.json()).mails, 'sent by n8n');
  assert.equal(s.net.mails.length, 0);
});

test('stripe: a failed welcome → 500 (Stripe retries), and the retry completes without a second welcome', async () => {
  let failNote = true;
  const s = setup({}, { lineItems: { cs_r: lineItemsOf(PRODUCT, 0, '無料メンバー') }, resendFailOn: (b) => b.subject.includes('新メンバー') && failNote });
  const r1 = await stripeReq(s.env, completed(sessionOf('cs_r')));
  assert.equal(r1.status, 500);
  assert.equal(s.net.mails.length, 1);          // the welcome went; the note did not
  failNote = false;
  const r2 = await stripeReq(s.env, completed(sessionOf('cs_r')));
  assert.equal(r2.status, 200);
  assert.deepEqual(s.net.mails.map((m) => m.key), ['vegfit-welcome/cs_r', 'vegfit-notify/cs_r']);
});

test('stripe: the row fails but the mails go (as in n8n), then 500 so Stripe brings the row', async () => {
  const s = setup({ fail: { 'item.create': 500 } }, { lineItems: { cs_x: lineItemsOf(PRODUCT, 0, '無料メンバー') } });
  const r = await stripeReq(s.env, completed(sessionOf('cs_x')));
  assert.equal(r.status, 500);
  assert.equal(s.net.mails.length, 2);
});

test('notify mail: values are escaped; welcome needs the LINE link', () => {
  const h = notifyHtml({ displayName: '<script>x</script>', email: 'a@b.c', planLabel: 'p', stripeCustomerId: 'cus_1' }, new Date('2026-12-10T16:00:00Z'));
  assert.ok(h.includes('&lt;script&gt;x&lt;/script&gt;') && !h.includes('<script>'));
  assert.ok(h.includes('2026/12/11'), 'the date in Tokyo');
  assert.throws(() => welcomeHtml(''));
});

// ---------- the rest ----------
test('health says yes/no only; unknown paths 404; wrong methods 405', async () => {
  const { env } = setup();
  const h = await (await call(env, '/api/vegfit/health')).json();
  assert.deepEqual(h, { ok: true, boards: true, resend: true, broadcast: true, alex: true, line: true, stripe_webhook: true, stripe_api: true });
  assert.equal((await call(env, '/api/vegfit/nope')).status, 404);
  assert.equal((await call(env, '/api/vegfit/events', { method: 'POST' })).status, 405);
  assert.equal((await call(env, '/api/vegfit/stripe')).status, 405);
});
