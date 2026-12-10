// Print a signed announcement link for an event row (the only way, besides Alex's preview mail, to get one).
//   node tools/link.mjs <event row id> [preview|test|send]      (default: preview = the approval mail to Alex)
// Reads the secret from ~/.config/oji-keys/vegfit-broadcast-secret (the same value as the Worker secret
// BROADCAST_SECRET). Opening a link does the thing: preview and test mail Alex only; send mails every member.
import fs from 'node:fs';
import os from 'node:os';
import { broadcastUrl, MODES } from '../src/broadcast.js';

const [id, mode = 'preview'] = process.argv.slice(2);
if (!/^\d{1,20}$/.test(String(id || '')) || !MODES.includes(mode)) { console.error('usage: node tools/link.mjs <event row id> [preview|test|send]'); process.exit(2); }
const secret = fs.readFileSync(os.homedir() + '/.config/oji-keys/vegfit-broadcast-secret', 'utf8').trim();
console.log(await broadcastUrl({ BROADCAST_SECRET: secret }, mode, id));
