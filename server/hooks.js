import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { airLang, tr } from './lang.js';
import { all, update, log, now } from './db.js';

/** Webhook yo pa dwe ka frape rezo entèn sèvè a. */
export function privateIp(ip) {
  if (net.isIPv6(ip)) { const x = ip.toLowerCase(); if (x.startsWith('::ffff:')) return privateIp(x.slice(7)); return x === '::1' || x === '::' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x); }
  const [a, b] = ip.split('.').map(Number); return a === 10 || a === 127 || a === 0 || a >= 224 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b < 128);
}
export async function safeUrl(u) {
  const x = new URL(u); if (!/^https?:$/.test(x.protocol)) throw new Error('Se http oswa https sèlman');
  if (process.env.ALLOW_PRIVATE_HOOKS !== '1') for (const a of await dns.lookup(x.hostname.replace(/^\[|\]$/g, ''), { all: true })) if (privateIp(a.address)) throw new Error('Adrès entèn yo entèdi');
  return x;
}
const SAY = { song: (d) => `Kounye a: ${[d.title, d.artist].filter(Boolean).join(' - ')}`, live: (d) => (d.on ? `Live la kòmanse${d.dj ? ': ' + d.dj : ''}` : 'Live la fini'), source: () => 'Yon sous tonbe. Sekou a pran plas la.', silence: (d) => (d.on ? `Atansyon: pa gen son sou antèn${d.title ? ' (' + d.title + ')' : ''}` : 'Son an tounen'), test: () => 'Tès: koneksyon an mache' };
/** Telegram ak Discord vle yon tèks; tout lòt sit resevwa done yo jan yo ye. */
export function payload(url, event, data, l = 'ht') { const h = new URL(url).hostname, x = `[${data.station || data.channel || 'Platfòm'}] ${tr(l, SAY[event]?.(data)) || event}`; return JSON.stringify(h === 'api.telegram.org' ? { text: x } : /(^|\.)discord(app)?\.com$/.test(h) ? { content: x } : { event, at: now(), ...data }); }
async function send(h, event, data) {
  const body = payload(h.url, event, data, airLang(h.channel_id));
  try {
    await safeUrl(h.url);
    const r = await fetch(h.url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000), body, headers: { 'content-type': 'application/json', ...(h.secret && { 'x-signature': 'sha256=' + crypto.createHmac('sha256', h.secret).update(body).digest('hex') }) } });
    update('webhooks', h.id, { last: `${r.status} ${event}` }); return r.ok;
  } catch (e) { update('webhooks', h.id, { last: 'erè: ' + e.message.slice(0, 80) }); log('AVÈTI', 'webhook', `${h.name}: ${e.message}`, h.channel_id); return false; }
}
export function fire(chId, event, data) { for (const h of all('SELECT * FROM webhooks WHERE channel_id=? AND enabled=1', chId)) if (h.events.split(',').includes(event)) send(h, event, data); }
export const test = (h) => send(h, 'test', { message: 'Tès webhook' });
