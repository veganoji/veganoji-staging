// The port against the ORIGINAL n8n code (test/n8n.mjs runs it). Runs only on a Mac that has the n8n definitions
// (~/monday-backups/n8n-vegfit-2026-12-04); skipped elsewhere. Same input → the same answer, row write and mail.
import test from 'node:test';
import assert from 'node:assert/strict';
import { haveN8n, runCode, node } from './n8n.mjs';
import { buildFeed, buildList } from '../src/events.js';
import { boardsCall } from '../src/submit.js';
import { build } from '../src/broadcast.js';
import { prepareMember, welcomeHtml, notifyHtml, PRODUCT } from '../src/stripe.js';
import { WELCOME_SUBJECT, WELCOME_SENDER, NOTIFY_SUBJECT, NOTIFY_SENDER } from '../src/templates.js';
import { cvOf } from '../src/boards.js';
import { eventRows, memberRows, EVENT_GROUPS, lineItemsOf, sessionOf } from './fakes.mjs';

const skip = haveN8n() ? false : 'no ~/monday-backups/n8n-vegfit-2026-12-04 on this machine';
const N8N_BC = 'https://ojidigital.app.n8n.cloud/webhook/vegfit-event-broadcast?id=';
// the address written in the n8n code (the Worker reads it from the secret ALEX_EMAIL)
const ALEX_N8N = skip ? '' : (/to:'([^']+@[^']+)'/.exec(node('broadcast', 'Build').parameters.jsCode) || [])[1];

test('feed: same answer as n8n "Build events", on several days', { skip }, () => {
  for (const now of ['2026-03-01T03:00:00Z', '2026-12-10T05:00:00Z', '2026-12-10T23:59:00Z', '2027-01-10T00:00:00Z', '2027-06-01T12:00:00Z']) {
    const [n8n] = runCode('feed', 'Build events', { input: { ok: true, result: { items: eventRows(), more: false } }, now });
    assert.deepEqual(buildFeed(eventRows(), new Date(now)), n8n, now);
  }
});

test('dropdown: same answer as n8n "Format"', { skip }, () => {
  const [n8n] = runCode('list', 'Format', { input: { ok: true, result: { groups: EVENT_GROUPS } }, nodes: { 'Get events': { ok: true, result: { items: eventRows() } } } });
  assert.deepEqual(buildList(eventRows(), EVENT_GROUPS), n8n);
});

test('form: the same boards call as n8n "Build boards call", for every kind of answer', { skip }, () => {
  const cases = [
    { mode: 'join', submitter: ' たろう ', eventId: '1002', intent: '参加', memo: 'よろしく' },
    { mode: 'join', submitter: '', eventId: '1002', intent: '興味' },
    { mode: 'join', submitter: 'x', intent: '参加' },
    { mode: 'new', submitter: 'はなこ', eventName: '新しい大会', sport: 'トレラン', date: '2027-05-05', location: '山', distance: '20km', link: 'https://example.com/new', intent: '興味', memo: 'メモ\n二行' },
    { mode: 'new', eventName: '', link: '' },
    { submitter: 'mode なし', intent: 'その他' },
    {},
  ];
  for (const b of cases) {
    const [n8n] = runCode('submit', 'Build boards call', { input: { body: b } });
    assert.deepEqual(boardsCall(b), n8n.body, JSON.stringify(b));
  }
});

test('announcement: the same mail as n8n "Build" in all three modes (only the send link differs, now signed)', { skip }, () => {
  const today = '2026-12-10';
  for (const row of eventRows()) {
    const ev = { id: row.id, name: row.name, column_values: cvOf(row) };
    const members = memberRows().map((m) => ({ name: m.name, column_values: cvOf(m) }));
    const shaped = runCode('broadcast', 'Shape', { input: { ok: true, result: { items: memberRows() } }, nodes: { 'Get event': { ok: true, result: { item: row } } } })[0];
    assert.deepEqual(shaped.data, { ev: [ev], mem: [{ items_page: { items: members } }] });
    for (const mode of ['preview', 'test', 'send']) {
      const [n8n] = runCode('broadcast', 'Build', { input: shaped, nodes: { Prep: { meta: { id: row.id, mode } } }, now: today + 'T03:00:00Z' });
      const mine = build({ ev, members, mode, sendUrl: N8N_BC + row.id, alex: ALEX_N8N, today });
      assert.deepEqual({ resendBody: mine.resendBody, markBody: mine.markBody, count: mine.count, confirmHtml: mine.confirmHtml, mode: mine.mode }, n8n, `${row.name} ${mode}`);
    }
  }
});

test('Stripe: the same filter and member row as n8n "Prepare member data"', { skip }, () => {
  const cases = [
    [sessionOf('cs_a'), lineItemsOf(PRODUCT, 1000, 'サポーター')],
    [sessionOf('cs_b', { customer_details: { email: ' only@example.com ', name: '' } }), lineItemsOf(PRODUCT, 0, '無料メンバー')],
    [sessionOf('cs_c', { customer_details: null, customer_email: 'x@example.com' }), lineItemsOf(PRODUCT, 0, null)],
    [sessionOf('cs_d'), lineItemsOf(PRODUCT, 10000, null)],
    [sessionOf('cs_e'), lineItemsOf('prod_OTHER', 1000, 'x')],
    [sessionOf('cs_f'), { data: [] }],
  ];
  const now = '2026-12-10T16:30:00Z';
  for (const [session, li] of cases) {
    const n8n = runCode('stripe', 'Prepare member data', { input: li, nodes: { 'Stripe Trigger': { data: { object: session } } }, now });
    const mine = prepareMember(session, li, new Date(now));
    assert.deepEqual(mine, n8n.length ? n8n[0] : null, session.id);
  }
});

test('Stripe: the welcome and the note are the n8n mails byte for byte', { skip }, () => {
  const w = node('stripe', 'Send welcome email').parameters, n = node('stripe', 'Notify Alex').parameters;
  const line = (/https:\/\/line\.me\/ti\/g2\/[\w-]+/.exec(w.message) || [])[0];
  assert.equal(welcomeHtml(line), w.message);
  assert.deepEqual([WELCOME_SUBJECT, WELCOME_SENDER], [w.subject, w.options.senderName]);
  assert.deepEqual([NOTIFY_SUBJECT, NOTIFY_SENDER], [n.subject, n.options.senderName]);
  const m = { displayName: 'Taro Test', email: 'new.member@example.com', planLabel: 'サポーター（¥1,000/月）', stripeCustomerId: 'cus_TEST123' };
  const want = n.message.slice(1)
    .replaceAll("{{ $('Prepare member data').item.json.displayName }}", m.displayName)
    .replaceAll("{{ $('Prepare member data').item.json.email }}", m.email)
    .replaceAll("{{ $('Prepare member data').item.json.planLabel }}", m.planLabel)
    .replaceAll("{{ $('Prepare member data').item.json.stripeCustomerId }}", m.stripeCustomerId)
    .replaceAll("{{ $now.toFormat('yyyy/MM/dd') }}", '2026/12/11');
  assert.equal(notifyHtml(m, new Date('2026-12-10T16:30:00Z')), want);
});
