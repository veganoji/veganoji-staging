// Stripe checkout receiver (n8n AJydBRWeVELEkLST, ported). The Stripe account is shared by every brand: every
// checkout of every brand arrives here, so the work happens ONLY for the ベジトレClub product.
//   checkout.session.completed → line items (Stripe API) → product prod_UfjfqRFOq4GuIP? → member row on 📌メンバー
//   (group メンバー, keyed by the session id: a retried event is the same row) → welcome mail → note to Alex.
import { MEMBERS_BOARD } from './boards.js';
import { WELCOME_HTML, NOTIFY_HTML } from './templates.js';

export const PRODUCT = 'prod_UfjfqRFOq4GuIP';
export const MEMBER_GROUP = 'new_group32295';        // メンバー
export const TOLERANCE_S = 300;                      // Stripe's own libraries use 5 minutes

const te = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export async function stripeSignature(secret, t, raw) {
  const key = await crypto.subtle.importKey('raw', te.encode(String(secret)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, te.encode(`${t}.${raw}`)));
}
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

// header: Stripe-Signature "t=…,v1=…[,v1=…]". → true only for a signature made with this endpoint's secret, recently.
export async function verifyStripe(raw, header, secret, nowS = Math.floor(Date.now() / 1000)) {
  if (!secret || !header) return false;
  let t = null; const v1 = [];
  for (const part of String(header).split(',')) {
    const i = part.indexOf('='); if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === 't') t = v; else if (k === 'v1') v1.push(v);
  }
  if (!t || !/^\d{1,12}$/.test(t) || !v1.length) return false;
  if (Math.abs(nowS - Number(t)) > TOLERANCE_S) return false;
  const want = await stripeSignature(secret, t, raw);
  return v1.some((s) => same(s, want));
}

// n8n "Prepare member data", line for line. → null when the checkout is not ベジトレClub.
export function prepareMember(session, lineItems, now = new Date()) {
  session = session || {};
  const items = (lineItems && lineItems.data) || [];
  const price = (items[0] && items[0].price) || {};
  const product = price.product;
  // Only act on ベジトレClub product -> covers EVERY price/tier (current & future), any currency
  if (product !== PRODUCT) return null;
  const email = ((session.customer_details && session.customer_details.email) || session.customer_email || '').trim();
  const fullName = ((session.customer_details && session.customer_details.name) || '').trim();
  const displayName = fullName || email || '新メンバー';
  const firstName = (fullName.split(' ')[0] || email.split('@')[0] || '').trim();
  const stripeCustomerId = session.customer || '';
  const today = now.toISOString().slice(0, 10);
  const amt = price.unit_amount;            // original JPY base (currency-proof)
  const jpyStr = (amt != null) ? amt.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '';
  const nick = price.nickname || '';
  const isFree = !amt; const planLabel = isFree ? (nick || '無料メンバー') : (nick ? (nick + '（¥' + jpyStr + '/月）') : ('¥' + jpyStr + '/月'));
  const values = {
    email_mksvrkgt: { email: email, text: email },
    date4: { date: today },
    text_mm46ya40: planLabel,
    text_mm4690w8: stripeCustomerId,
    color_mm0jq1hf: { label: 'メール希望' },
  };
  // Stripe's session id makes a retried event the same row (the same key as the n8n flow used)
  const body = { op: 'item.create', args: { board: MEMBERS_BOARD, group: MEMBER_GROUP, name: displayName, values, ...(session.id ? { key: 'vegfit-stripe-' + session.id } : {}) } };
  return { email, fullName, firstName, displayName, planLabel, stripeCustomerId, body };
}

const escHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// n8n wrote "$now.toFormat('yyyy/MM/dd')" in the instance's zone (Tokyo)
export const jstSlashDate = (now = new Date()) => new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '/');

export function welcomeHtml(lineUrl) {
  if (!/^https:\/\/line\.me\//.test(String(lineUrl || ''))) throw new Error('LINE_INVITE_URL is not set');
  return WELCOME_HTML.replace('{{LINE_INVITE_URL}}', lineUrl);
}
// The values are escaped here (n8n put them in raw); for an ordinary name and address the mail is the same.
export function notifyHtml(m, now = new Date()) {
  const v = { displayName: m.displayName, email: m.email, planLabel: m.planLabel, stripeCustomerId: m.stripeCustomerId, today: jstSlashDate(now) };
  return NOTIFY_HTML.replace(/\{\{(displayName|email|planLabel|stripeCustomerId|today)\}\}/g, (_, k) => (k === 'today' ? v.today : escHtml(v[k])));
}

// GET /v1/checkout/sessions/{id}/line_items (n8n "Get line items", Retry On Fail: 3 tries)
export async function lineItems(env, sessionId, { tries = 3, wait = 1000, fetcher = fetch } = {}) {
  if (!env.STRIPE_API_KEY) throw new Error('STRIPE_API_KEY is not set');
  let last;
  for (let i = 0; i < tries; i++) {
    if (i && wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const r = await fetcher(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}/line_items`, { headers: { Authorization: `Bearer ${env.STRIPE_API_KEY}` } });
      const j = await r.json().catch(() => null);
      if (r.ok && j) return j;
      last = new Error(`stripe line_items: ${r.status} ${(j && j.error && j.error.message) || ''}`.trim());
      if (r.status >= 400 && r.status < 500 && r.status !== 429) break;
    } catch (err) { last = err; }
  }
  throw last;
}
