// The two pages and the switch (vegfit/backend.js): with "n8n" they call exactly the n8n webhooks they always did;
// with "own" this Worker's routes (same origin on veganoji.jp, absolute from the mirror and the local preview).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const site = new URL('../../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, site), 'utf8');
const N8N = 'https://ojidigital.app.n8n.cloud/webhook/';

// the page's lines from "var OWN" to the last URL, run with a window and a location
function urls(file, names, backend, hostname) {
  const html = read(file);
  const start = html.indexOf('var OWN = window.VEGFIT_BACKEND');
  const lastName = names[names.length - 1];
  const end = html.indexOf(';', html.indexOf(`var ${lastName} = `)) + 1;
  assert.ok(start > 0 && end > start, file);
  const ctx = { window: { VEGFIT_BACKEND: backend }, location: { hostname } };
  vm.runInNewContext(html.slice(start, end), ctx);
  return Object.fromEntries(names.map((n) => [n, ctx[n]]));
}

test('backend.js holds the switch, "n8n" or "own", and both pages load it before their script', () => {
  const js = read('vegfit/backend.js');
  const ctx = { window: {} };
  vm.runInNewContext(js, ctx);
  assert.ok(['n8n', 'own'].includes(ctx.window.VEGFIT_BACKEND));
  for (const f of ['vegfit/index.html', 'vegfit/event-form/index.html']) {
    const html = read(f);
    assert.ok(html.indexOf('<script src="/vegfit/backend.js"></script>') > 0 && html.indexOf('<script src="/vegfit/backend.js"></script>') < html.indexOf('var OWN = window.VEGFIT_BACKEND'), f);
  }
});

test('"n8n" (and a missing switch): the n8n webhooks, as before', () => {
  for (const b of ['n8n', undefined]) {
    assert.deepEqual(urls('vegfit/index.html', ['LIVE'], b, 'veganoji.jp'), { LIVE: N8N + 'vegfit-events' });
    assert.deepEqual(urls('vegfit/event-form/index.html', ['LIST', 'SUBMIT'], b, 'veganoji.jp'), { LIST: N8N + 'vegfit-event-list', SUBMIT: N8N + 'vegfit-event-submit' });
  }
});

test('"own": /api/vegfit/ on veganoji.jp and www, the absolute address elsewhere', () => {
  assert.deepEqual(urls('vegfit/index.html', ['LIVE'], 'own', 'veganoji.jp'), { LIVE: '/api/vegfit/events' });
  assert.deepEqual(urls('vegfit/index.html', ['LIVE'], 'own', 'www.veganoji.jp'), { LIVE: '/api/vegfit/events' });
  assert.deepEqual(urls('vegfit/event-form/index.html', ['LIST', 'SUBMIT'], 'own', 'veganoji-staging.ojidigital.com'), { LIST: 'https://veganoji.jp/api/vegfit/event-list', SUBMIT: 'https://veganoji.jp/api/vegfit/event-submit' });
  assert.deepEqual(urls('vegfit/event-form/index.html', ['LIST', 'SUBMIT'], 'own', 'localhost'), { LIST: 'https://veganoji.jp/api/vegfit/event-list', SUBMIT: 'https://veganoji.jp/api/vegfit/event-submit' });
});
