// The event announcement (n8n 6Bk7Qe7hvV4sbTj2 "Build", ported line for line). Three modes, as before:
//   preview → the approval mail to Alex, with the one button that sends to every member
//   test    → the member mail to Alex only
//   send    → the member mail to every member who wants mail (BCC), then a note on the event's row
// What is new: every link carries a signature (HMAC of mode + event id with the Worker secret BROADCAST_SECRET), so
// nobody but the holder of a link from Alex's preview mail (or tools/link.mjs) can make the Worker send anything.
export const BASE = 'https://veganoji.jp/images/vegfit/';
export const FROM = 'ベジトレClub <hello@veganoji.jp>';
export const SITE = 'https://veganoji.jp';
export const MODES = ['preview', 'test', 'send'];

const te = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', te.encode(String(secret)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, te.encode(text)));
}
export async function signLink(secret, mode, id) {
  if (String(secret || '').length < 32) throw new Error('BROADCAST_SECRET is not set');
  return (await hmac(secret, `vegfit-broadcast:${mode}:${id}`)).slice(0, 32);
}
export async function verifyLink(secret, mode, id, sig) {
  if (String(secret || '').length < 32 || typeof sig !== 'string' || !/^[0-9a-f]{32}$/.test(sig)) return false;
  const want = await signLink(secret, mode, id);
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}
// The address Alex clicks: same three modes as the n8n webhook (?id=&preview=1 | &test=1 | nothing = send), plus &sig=.
export async function broadcastUrl(env, mode, id) {
  const q = mode === 'preview' ? '&preview=1' : mode === 'test' ? '&test=1' : '';
  return `${SITE}/api/vegfit/broadcast?id=${id}${q}&sig=${await signLink(env.BROADCAST_SECRET, mode, id)}`;
}

// ev: the event row as n8n's "Shape" made it ({ id, name, column_values }); members: [{ name, column_values }].
// → { resendBody, markBody, count, confirmHtml, mode, recips }
export function build({ ev, members, mode, sendUrl, alex, today = new Date().toISOString().slice(0, 10) }) {
  const IC = (n) => BASE + 'icons/' + n + '.png';
  ev = ev || { column_values: [] };
  const cv = {}; (ev.column_values || []).forEach((c) => { cv[c.id] = c.text; });
  const name = ev.name || 'イベント';
  const date = cv['date_mm0h93x5'] || '', loc = cv['text_mm0h8w4a'] || '', dist = cv['text_mm0h6tvv'] || '';
  const link = cv['link_mm0hbrzc'] || '', sport = cv['status_12'] || '', memo = cv['long_text_mm0hd7p4'] || '', reg = cv['person'] || '';
  const W = ['日', '月', '火', '水', '木', '金', '土']; let dstr = date;
  if (date) { const p = String(date).split('-').map(Number); const dt = new Date(Date.UTC(p[0], p[1] - 1, p[2])); dstr = p[0] + '年' + p[1] + '月' + p[2] + '日(' + W[dt.getUTCDay()] + ')'; }
  const sp = String(sport); let sIcon = 'ic_event';
  if (sp.includes('スパルタン')) sIcon = 'a_spartan'; else if (sp.includes('トレイル')) sIcon = 'a_trail';
  else if (sp.includes('トライ')) sIcon = 'a_tri'; else if (sp.includes('練習')) sIcon = 'a_practice';
  else if (sp.includes('パーティ') || sp.includes('交流')) sIcon = 'a_party';
  else if (sp.includes('ラン') || sp.includes('マラソン')) sIcon = 'a_run';
  const emails = (members || []).map((m) => { const c = {}; (m.column_values || []).forEach((x) => { c[x.id] = x.text; }); return c; })
    .filter((c) => c['color_mm0jq1hf'] && c['color_mm0jq1hf'] !== 'メール不要' && c['email_mksvrkgt'] && String(c['email_mksvrkgt']).includes('@'))
    .map((c) => c['email_mksvrkgt']);
  const N = emails.length;
  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const FORM = 'https://veganoji.jp/vegfit/event-form/';
  const irow = (ic, v) => (v ? '<tr><td width="36" valign="middle" style="padding:6px 0;"><img src="' + IC(ic) + '" width="26" height="26" alt="" style="display:block;"></td><td valign="middle" style="padding:6px 0;font-size:15px;color:#3C2E22;font-weight:600;">' + esc(v) + '</td></tr>' : '');
  const btn = (href, bg, fg, txt, ic) => '<a href="' + href + '" style="display:inline-block;background:' + bg + ';color:' + fg + ';text-decoration:none;font-weight:800;font-size:15px;padding:12px 18px;border-radius:13px;border:2.5px solid #1F1812;box-shadow:0 3px 0 #1F1812;margin:0 8px 12px 0;">' + (ic ? '<img src="' + IC(ic) + '" width="18" height="18" style="vertical-align:-3px;margin-right:6px;">' : '') + txt + '</a>';
  const memoBox = memo ? '<tr><td style="padding:10px 26px 2px;"><table role="presentation" width="100%" style="background:#F2FAEC;border:2px solid #4FA63E;border-radius:12px;"><tr><td style="padding:13px 16px;font-size:14.5px;color:#2b3a22;line-height:1.8;white-space:pre-wrap;">' + esc(memo) + '</td></tr></table></td></tr>' : '';
  const header =
    '<tr><td align="center" style="background:#FFF9EE;padding:22px 24px 10px;"><img src="' + BASE + 'logo.png" width="172" alt="ベジトレClub" style="display:block;max-width:72%;height:auto;"></td></tr>'
    + '<tr><td align="center" style="background:linear-gradient(135deg,#4FA63E,#2F7A28);padding:15px 24px 17px;"><div style="font-size:12px;color:#DCF0D2;letter-spacing:.12em;font-weight:700;">NEW EVENT ・ 新しいイベント</div><div style="font-size:23px;font-weight:900;color:#FFF9EE;margin-top:5px;line-height:1.3;">' + esc(name) + '</div></td></tr>';
  const bodyRows =
    '<tr><td style="padding:16px 26px 2px;"><table role="presentation" width="100%">' + irow('ic_event', dstr) + irow('ev_pin', loc) + irow('ev_dist', dist) + irow(sIcon, sport) + irow('ev_people', reg ? reg + ' が参加登録済み！' : '') + '</table></td></tr>'
    + memoBox
    + '<tr><td style="padding:14px 26px 4px;font-size:15px;color:#3C2E22;line-height:1.75;">一緒に出よう！🌱 エントリーする人も、応援したい人も大歓迎。まずは下のボタンから「参加表明」で教えてね！</td></tr>'
    + '<tr><td style="padding:12px 26px 18px;">' + (link ? btn(link, '#4FA63E', '#fff', '大会公式サイト', sIcon) : '') + btn(FORM, '#FFF9EE', '#2F7A28', '参加表明する', 'join') + '</td></tr>'
    + '<tr><td align="center" style="background:#EAF7E3;padding:13px;"><img src="' + BASE + 'logo-icon.png" width="20" height="20" style="vertical-align:-4px;margin-right:6px;"><span style="font-size:11px;color:#9b8a72;">ベジトレClub ・ 一緒に、楽しく、続けよう</span></td></tr>';
  const card = '<table role="presentation" width="580" cellpadding="0" cellspacing="0" style="width:580px;max-width:580px;background:#FFF9EE;border:2.5px solid #1F1812;border-radius:18px;overflow:hidden;">' + header + bodyRows + '</table>';
  const shell = (inner) => '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EAF7E3;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,sans-serif;"><tr><td align="center">' + inner + '</td></tr></table>';
  let resendBody, markBody = null, confirmHtml, count, recips = [];
  if (mode === 'preview') {
    const BC = sendUrl;                                   // n8n: the unsigned webhook address; here the signed one
    const MI = 'https://hq.ojidigital.com/boards/#i/' + ev.id;
    const approve = '<table role="presentation" width="580" cellpadding="0" cellspacing="0" style="width:580px;max-width:580px;margin:0 auto 16px;"><tr><td style="background:#FFF7E6;border:2.5px solid #E0A93B;border-radius:14px;padding:16px 18px;">'
      + '<div style="font-size:16px;font-weight:900;color:#8a5a00;">👀 送信前プレビュー</div>'
      + '<div style="font-size:14px;color:#6b4e12;margin-top:4px;line-height:1.7;">このイベントを <b>メンバー ' + N + '名</b> に告知します。内容を確認して👇</div>'
      + '<div style="margin-top:12px;">' + btn(BC, '#4FA63E', '#fff', 'はい、' + N + '名に送信する', 'join') + btn(MI, '#fff', '#8a5a00', 'ボードで見る') + '</div>'
      + '<div style="font-size:11.5px;color:#a07a3a;margin-top:6px;">※ ボタンを押すと即メンバー全員に届きます。</div></td></tr></table>';
    resendBody = { from: FROM, to: alex, subject: '👀 プレビュー：' + name + ' を全員に告知しますか？', html: shell(approve + card) };
    count = N; recips = [alex];
    confirmHtml = '<body style="font-family:sans-serif;padding:40px;text-align:center">プレビューをAlexに送信しました ✅</body>';
  } else {
    recips = mode === 'test' ? [alex] : emails; count = recips.length;
    resendBody = { from: FROM, to: 'hello@veganoji.jp', bcc: recips, subject: (mode === 'test' ? '[テスト] ' : '') + '🏁 【ベジトレClub】新しいイベント：' + name, html: shell(card) };
    markBody = { op: 'update.post', args: { item: String(ev.id || ''), body: (mode === 'test' ? '🧪 テスト送信（Alexのみ）' : '📣 全員に告知メール送信済み') + '（' + today + '）— ' + count + '名' } };
    confirmHtml = page(count + '名に送信しました！', '「' + esc(name) + '」の告知を送りました🌱' + (mode === 'test' ? '<br><b>（テスト：Alexのみ）</b>' : ''));
  }
  return { resendBody, markBody, count, confirmHtml, mode, recips };
}

// The n8n confirmation page (green card with the logo); also used for the refusals.
export function page(title, text) {
  return '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><body style="font-family:-apple-system,sans-serif;background:#EAF7E3;margin:0;padding:44px 16px;text-align:center;"><div style="max-width:460px;margin:0 auto;background:#FFF9EE;border:2.5px solid #1F1812;border-radius:18px;padding:30px 24px;"><img src="' + BASE + 'logo.png" width="150" style="max-width:60%"><div style="font-size:21px;font-weight:900;color:#2F7A28;margin-top:10px;">' + title + '</div><div style="font-size:14px;color:#3C2E22;margin-top:10px;line-height:1.7;">' + text + '</div></div></body>';
}

// "📣 全員に告知メール送信済み（2026-07-27）— 10名": the note a real send leaves on the event's row
export const SENT_MARK = '📣 全員に告知メール送信済み';
