import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { airLang, tr } from './lang.js';
import { all, get, insert, update, log, now, run } from './db.js';
import { emit } from './evenman.js';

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
const SAY = { song: (d) => `Kounye a: ${[d.title, d.artist].filter(Boolean).join(' - ')}`, live: (d) => (d.on ? `Live la kòmanse${d.dj ? ': ' + d.dj : ''}` : 'Live la fini'), source: () => 'Yon sous tonbe. Sekou a pran plas la.', silence: (d) => (d.on ? `Atansyon: pa gen son sou antèn${d.title ? ' (' + d.title + ')' : ''}` : 'Son an tounen'),
  channel: (d) => (d.on ? 'Chèn nan mache' : d.why === 'off' ? 'Chèn nan kanpe' : 'Chèn nan tonbe. Sèvè a ap relanse l.'), request: (d) => `Demann chante: ${d.title}${d.who ? ' (' + d.who + ')' : ''}`, voice: (d) => `Nouvo mesaj vwa: ${d.who}`, test: () => 'Tès: koneksyon an mache' };
/** Telegram ak Discord vle yon tèks; tout lòt sit resevwa done yo jan yo ye. */
export function payload(url, event, data, l = 'ht') { const h = new URL(url).hostname, x = `[${data.station || data.channel || 'Platfòm'}] ${tr(l, SAY[event]?.(data)) || event}`; return JSON.stringify(h === 'api.telegram.org' ? { text: x } : /(^|\.)discord(app)?\.com$/.test(h) ? { content: x } : { event, at: now(), ...data }); }
/** Si sit la pa reponn, nou eseye ankò apre 15 s, 1 min, 5 min, 30 min ak 2 è. Yon tit chante vin twò vye: yon sèl lòt esè. */
const WAIT = [15, 60, 300, 1800, 7200];
async function post(h, event, body, uid) {
  try {
    await safeUrl(h.url);
    const r = await fetch(h.url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000), body, headers: { 'content-type': 'application/json', 'x-event-id': uid, ...(h.secret && { 'x-signature': 'sha256=' + crypto.createHmac('sha256', h.secret).update(body).digest('hex') }) } });
    update('webhooks', h.id, { last: `${r.status} ${event}` }); return r.ok ? 'ok' : r.status >= 500 || r.status === 429 || r.status === 408 ? 'ankò' : 'non';
  } catch (e) { update('webhooks', h.id, { last: 'erè: ' + e.message.slice(0, 80) }); return 'ankò'; }
}
async function send(h, event, data) {
  const body = payload(h.url, event, data, airLang(h.channel_id)), uid = crypto.randomUUID(), r = await post(h, event, body, uid); if (r === 'ok') return true;
  if (event !== 'test') { if (r === 'ankò') insert('hookq', { hook_id: h.id, uid, event, body, next: now() + WAIT[0] }); log('AVÈTI', 'webhook', `${h.name}: sit la pa pran evènman an (${get('SELECT last FROM webhooks WHERE id=?', h.id)?.last})`, h.channel_id); } return false;
}
let busy = false;
export async function retry(t = now()) {
  if (busy) return; busy = true;
  try { for (const q of all('SELECT q.*, w.url, w.secret, w.name, w.channel_id, w.enabled FROM hookq q JOIN webhooks w ON w.id=q.hook_id WHERE q.next<=? ORDER BY q.next LIMIT 20', t)) {
    const r = q.enabled ? await post({ ...q, id: q.hook_id }, q.event, q.body, q.uid) : 'non', last = q.event === 'song' ? 1 : WAIT.length;
    if (r === 'ankò' && q.tries < last) run('UPDATE hookq SET tries=tries+1, next=? WHERE id=?', now() + WAIT[q.tries], q.id); else { run('DELETE FROM hookq WHERE id=?', q.id); if (r !== 'ok' && q.enabled) log('ERÈ', 'webhook', `${q.name}: nou sispann eseye apre ${q.tries + 1} fwa`, q.channel_id); }
  } } finally { busy = false; }
}
setInterval(() => retry().catch(() => {}), 5000).unref();
/** Yon evènman sou yon chèn, oswa sou tout sistèm nan (chId null): disk, kopi, sèvis. */
export function fire(chId, event, data) { emit(chId, event, data); if (chId) for (const h of all('SELECT * FROM webhooks WHERE channel_id=? AND enabled=1', chId)) if (h.events.split(',').includes(event)) send(h, event, data); }
export const test = (h) => send(h, 'test', { message: 'Tès webhook' });
