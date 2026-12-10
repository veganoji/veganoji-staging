// Runs the ORIGINAL n8n Code nodes of the five VegFit flows (their definitions as switched on 2026-12-04, kept on
// Alex's Mac in ~/monday-backups/n8n-vegfit-2026-12-04/after-<id>.json, never in this public repo) with small stand-ins
// for n8n's $input / $('Node') / $json, so the port can be compared with them answer for answer.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const N8N_DIR = process.env.VEGFIT_N8N_DIR || path.join(os.homedir(), 'monday-backups', 'n8n-vegfit-2026-12-04');
export const FLOWS = { feed: 'wNPuDmbpc4Ux5whn', list: 'fLuRoNsr6R8HOper', submit: 'sM99kH334UribWtj', broadcast: '6Bk7Qe7hvV4sbTj2', stripe: 'AJydBRWeVELEkLST' };
export const haveN8n = () => fs.existsSync(path.join(N8N_DIR, `after-${FLOWS.feed}.json`));

export function flow(name) {
  return JSON.parse(fs.readFileSync(path.join(N8N_DIR, `after-${FLOWS[name]}.json`), 'utf8'));
}
export function node(name, nodeName) {
  const n = flow(name).nodes.find((x) => x.name === nodeName);
  if (!n) throw new Error(`no node ${nodeName} in ${name}`);
  return n;
}

// A Date whose "now" is fixed (new Date() / Date.now()); everything else is the real Date.
export function fixedDate(iso) {
  const T = Date.parse(iso);
  return class FixedDate extends Date {
    constructor(...a) { if (a.length === 0) super(T); else super(...a); }
    static now() { return T; }
  };
}

// Run one Code node. input: the json of the node's first input item; nodes: { 'Node name': json } for $('Node name').
// → the json of the items it returned
export function runCode(name, nodeName, { input = {}, nodes = {}, now = null } = {}) {
  const code = node(name, nodeName).parameters.jsCode;
  const item = (j) => ({ json: j });
  const $input = { first: () => item(input), all: () => [item(input)], item: item(input) };
  const $ = (n) => { if (!(n in nodes)) throw new Error(`$('${n}') not given`); return { first: () => item(nodes[n]), item: item(nodes[n]), all: () => [item(nodes[n])] }; };
  const D = now ? fixedDate(now) : Date;
  const fn = new Function('$input', '$', '$json', 'Date', code);
  const out = fn($input, $, input, D) || [];
  return out.map((x) => x.json);
}
