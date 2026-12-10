// Resend (https://api.resend.com/emails) with the Worker secret RESEND_API_KEY: the same account and sending domain
// (veganoji.jp) as the n8n credential "Resend (Bearer)". key = Resend's Idempotency-Key: the same key within 24 h
// sends nothing more and answers like the first time.
export class MailError extends Error {
  constructor(status, message) { super(`resend: ${status} ${message}`.trim()); this.status = status; }
}
export async function sendMail(env, body, { key = null, fetcher = fetch } = {}) {
  if (!env.RESEND_API_KEY) throw new MailError(503, 'RESEND_API_KEY is not set');
  const headers = { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' };
  if (key) headers['Idempotency-Key'] = String(key).slice(0, 256);
  const r = await fetcher('https://api.resend.com/emails', { method: 'POST', headers, body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  // the key was used already within 24 h with a slightly different mail (a retry after midnight, a changed member
  // list): that mail went out, nothing more is sent
  if (r.status === 409 && key && j && j.name === 'invalid_idempotent_request') return { id: null, duplicate: true };
  if (!r.ok) throw new MailError(r.status, (j && (j.name || j.message)) || '');
  return j || {};
}
// Resend takes at most 50 addresses in to + cc + bcc: a longer member list goes out in parts (one To + 49 BCC each).
export const BCC_PART = 49;
export const parts = (list, n = BCC_PART) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out.length ? out : [[]]; };
