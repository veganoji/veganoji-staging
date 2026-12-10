// Read-only comparison of the Worker with the live n8n flows. Writes nothing, sends nothing, prints no personal data.
//   npm run parity                    the Worker's code on today's board data (through the boards door) vs the live
//                                     n8n feed and dropdown; plus the original n8n code vs the port on the live rows,
//                                     replayed on several days, and the announcement mails for every event row
//   npm run parity -- --deployed      also the deployed https://veganoji.jp/api/vegfit/{events,event-list} vs n8n
//   npm run parity -- --stripe 40     also the last 40 checkouts of the shared Stripe account (GET only): the
//                                     n8n product filter and member row vs the port
// Needs this Mac's ~/.config/oji-keys (boards door token + key of the n8n flows, the Stripe key for --stripe) and
// ~/monday-backups/n8n-vegfit-2026-12-04 (the n8n code).
import fs from 'node:fs';
import os from 'node:os';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { buildFeed, buildList } from '../src/events.js';
import { build } from '../src/broadcast.js';
import { prepareMember } from '../src/stripe.js';
import { cvOf } from '../src/boards.js';
import { runCode, haveN8n } from '../test/n8n.mjs';

const KEYS = os.homedir() + '/.config/oji-keys/';
const N8N = 'https://ojidigital.app.n8n.cloud/webhook/';
const args = process.argv.slice(2);
const results = [];
const check = (name, fn) => { try { fn(); results.push([name, 'same']); } catch (e) { results.push([name, 'DIFFERENT: ' + String(e.message).split('\n')[0]]); } };
if (!haveN8n()) { console.log('no n8n definitions on this Mac'); process.exit(2); }

// the boards door as the n8n flows reach it (read-only ops only from here)
const tok = JSON.parse(fs.readFileSync(KEYS + 'boards-door-token-n8n.json', 'utf8'));
const key = fs.readFileSync(KEYS + 'oji-boards-key-vegfit-n8n', 'utf8').trim();
const READ = new Set(['ping', 'items.list', 'board.get', 'item.get', 'updates.list']);
const BOARDS = {
  async fetch(url, init) {
    const body = JSON.parse(init.body);
    if (!READ.has(body.op)) throw new Error('parity is read-only: refused ' + body.op);
    return fetch('https://boards.ojidigital.com/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Access-Client-Id': tok.client_id, 'CF-Access-Client-Secret': tok.client_secret, 'X-Boards-Key': key }, body: init.body });
  },
};
const door = async (op, a) => { const r = await BOARDS.fetch('', { body: JSON.stringify({ op, args: a }) }); const j = await r.json(); if (!j.ok) throw new Error(op + ': ' + j.error); return j.result; };
const env = { BOARDS, BOARDS_KEY: key };
const get = async (url, init) => { const r = await fetch(url, init); return { status: r.status, cors: r.headers.get('access-control-allow-origin'), cache: r.headers.get('cache-control'), body: await r.json() }; };
const mine = async (path) => { const r = await worker.fetch(new Request('https://veganoji.jp/api/vegfit/' + path, { headers: { Origin: 'https://veganoji.jp' } }), env, { waitUntil() {} }); return { status: r.status, cors: r.headers.get('access-control-allow-origin'), cache: r.headers.get('cache-control'), body: await r.json() }; };

// 1. live answers: n8n webhook vs this Worker's code on the same board data, a moment apart
const [n8nFeed, ownFeed, n8nList, ownList] = await Promise.all([get(N8N + 'vegfit-events'), mine('events'), get(N8N + 'vegfit-event-list', { headers: { Origin: 'https://veganoji.jp' } }), mine('event-list')]);
check(`feed now (n8n ${n8nFeed.body.events.length} events, updated ${n8nFeed.body.updated})`, () => { assert.deepEqual(ownFeed.body, n8nFeed.body); assert.deepEqual([ownFeed.status, ownFeed.cors, ownFeed.cache], [n8nFeed.status, n8nFeed.cors, n8nFeed.cache]); });
check(`dropdown now (n8n ${n8nList.body.events.length} events)`, () => { assert.deepEqual(ownList.body, n8nList.body); assert.equal(ownList.status, n8nList.status); });

// 2. replay: the original n8n code vs the port on today's rows, on days when the feed is not empty
const rows = (await door('items.list', { board: '18400001083', limit: 500 })).items;
const groups = (await door('board.get', { board: '18400001083' })).groups;
for (const day of ['2026-02-15', '2026-05-01', '2026-06-01', '2026-07-20', '2026-09-01', new Date().toISOString().slice(0, 10)]) {
  const now = day + 'T03:00:00Z';
  const [n8n] = runCode('feed', 'Build events', { input: { ok: true, result: { items: rows } }, now });
  check(`feed replayed on ${day} (${n8n.events.length} events)`, () => assert.deepEqual(buildFeed(rows, new Date(now)), n8n));
}
const [n8nFormat] = runCode('list', 'Format', { input: { ok: true, result: { groups } }, nodes: { 'Get events': { ok: true, result: { items: rows } } } });
check(`dropdown replayed (${n8nFormat.events.length} events)`, () => assert.deepEqual(buildList(rows, groups), n8nFormat));

// 3. the announcement mail for every event row, every mode, with today's members (kept in memory only)
const mem = (await door('items.list', { board: '18400137274', limit: 500 })).items;
let mails = 0;
check(`announcement mails (${rows.length} events × 3 modes, ${mem.length} member rows)`, () => {
  for (const row of rows) {
    const shaped = runCode('broadcast', 'Shape', { input: { ok: true, result: { items: mem } }, nodes: { 'Get event': { ok: true, result: { item: row } } } })[0];
    const ev = { id: row.id, name: row.name, column_values: cvOf(row) };
    const members = mem.map((m) => ({ name: m.name, column_values: cvOf(m) }));
    for (const mode of ['preview', 'test', 'send']) {
      const [n8n] = runCode('broadcast', 'Build', { input: shaped, nodes: { Prep: { meta: { id: row.id, mode } } }, now: '2026-12-10T03:00:00Z' });
      const m = build({ ev, members, mode, sendUrl: N8N + 'vegfit-event-broadcast?id=' + row.id, alex: n8n.resendBody.to === 'hello@veganoji.jp' ? (n8n.resendBody.bcc || [])[0] : n8n.resendBody.to, today: '2026-12-10' });
      if (mode === 'send') m.resendBody.bcc = m.recips;
      assert.deepEqual({ resendBody: m.resendBody, markBody: m.markBody, count: m.count, confirmHtml: m.confirmHtml, mode: m.mode }, n8n, `${row.id} ${mode}`);
      mails++;
    }
  }
});

// 4. the deployed Worker
if (args.includes('--deployed')) {
  const [dFeed, nFeed, dList, nList] = await Promise.all([get('https://veganoji.jp/api/vegfit/events'), get(N8N + 'vegfit-events'), get('https://veganoji.jp/api/vegfit/event-list', { headers: { Origin: 'https://veganoji.jp' } }), get(N8N + 'vegfit-event-list', { headers: { Origin: 'https://veganoji.jp' } })]);
  check('deployed feed https://veganoji.jp/api/vegfit/events', () => { assert.deepEqual(dFeed.body, nFeed.body); assert.deepEqual([dFeed.status, dFeed.cors, dFeed.cache], [nFeed.status, nFeed.cors, nFeed.cache]); });
  check('deployed dropdown https://veganoji.jp/api/vegfit/event-list', () => { assert.deepEqual(dList.body, nList.body); assert.equal(dList.status, nList.status); });
}

// 5. Stripe (GET only): which checkouts n8n would act on, and the row it would write
const si = args.indexOf('--stripe');
if (si >= 0) {
  const n = Math.min(100, Number(args[si + 1]) || 40);
  const sk = fs.readFileSync(KEYS + 'stripe', 'utf8').trim();
  const sget = async (p) => { const r = await fetch('https://api.stripe.com/v1/' + p, { headers: { Authorization: 'Bearer ' + sk } }); if (!r.ok) throw new Error('stripe ' + r.status); return r.json(); };
  const sessions = (await sget(`checkout/sessions?limit=${n}&status=complete`)).data;
  let vegfit = 0, other = 0;
  check(`Stripe: ${sessions.length} completed checkouts`, () => {});
  const diffs = [];
  for (const s of sessions) {
    const li = await sget(`checkout/sessions/${s.id}/line_items`);
    const n8n = runCode('stripe', 'Prepare member data', { input: li, nodes: { 'Stripe Trigger': { data: { object: s } } }, now: '2026-12-10T03:00:00Z' });
    const m = prepareMember(s, li, new Date('2026-12-10T03:00:00Z'));
    try { assert.deepEqual(m, n8n.length ? n8n[0] : null); } catch (e) { diffs.push(s.id); }
    if (m) vegfit++; else other++;
  }
  check(`Stripe: filter + member row on each (${vegfit} ベジトレClub, ${other} other brands)`, () => assert.deepEqual(diffs, []));
}

for (const [name, r] of results) console.log((r === 'same' ? '✔ ' : '✖ ') + name + (r === 'same' ? '' : ' — ' + r));
console.log(results.every(([, r]) => r === 'same') ? `\nall ${results.length} the same` : '\nDIFFERENCES FOUND');
process.exit(results.every(([, r]) => r === 'same') ? 0 : 1);
