// Our boards database (Worker oji-boards) through the service binding BOARDS: POST https://boards.internal/rpc with the
// boards key (secret BOARDS_KEY, key name vegfit-site: the events board 18400001083 and the members board 18400137274).
// Body { op, args } → { ok, result } (~/oji-boards/src/rpc.js). The n8n flows called the same ops through the public
// door (boards.ojidigital.com) with the key vegfit-n8n.
export const EVENTS_BOARD = '18400001083';
export const MEMBERS_BOARD = '18400137274';
const ORIGIN = 'https://boards.internal';

export class BoardsError extends Error {
  constructor(op, status, message) { super(`boards ${op}: ${message}`); this.status = status; }
}

export const boardsReady = (env) => !!(env && env.BOARDS && typeof env.BOARDS.fetch === 'function' && String(env.BOARDS_KEY || '').length >= 32);

// tries: like n8n's "Retry On Fail" (3 tries, 1 s apart) on the nodes that had it. A refusal (4xx) is never retried.
export async function rpc(env, op, args, { tries = 1, wait = 1000 } = {}) {
  if (!boardsReady(env)) throw new BoardsError(op, 503, 'not connected (BOARDS binding / BOARDS_KEY)');
  let last;
  for (let i = 0; i < tries; i++) {
    if (i && wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const res = await env.BOARDS.fetch(ORIGIN + '/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Boards-Key': env.BOARDS_KEY }, body: JSON.stringify({ op, args }) });
      const body = await res.json().catch(() => null);
      if (res.ok && body && body.ok === true) return body.result;
      last = new BoardsError(op, res.status, (body && body.error) || String(res.status));
      if (res.status >= 400 && res.status < 500) break;
    } catch (err) {
      last = err instanceof BoardsError ? err : new BoardsError(op, 502, String((err && err.message) || err));
    }
  }
  throw last;
}

// A row of ours as the n8n code nodes saw it after the move (their cvOf): { id, text, value } per cell.
export const cvOf = (it) => Object.entries((it && it.values) || {}).map(([id, c]) => ({ id, text: c && c.t != null ? String(c.t) : '', value: c && c.v != null ? JSON.stringify(c.v) : null }));
