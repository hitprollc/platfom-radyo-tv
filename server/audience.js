// Konte moun k ap gade ak koute, chak minit ak chak koneksyon.
import crypto from 'node:crypto';
import { all, run, insert, update, now, get } from './db.js';
import { country, agent } from './geo.js';

const live = new Map(); // sid → sesyon
const banned = new Map(); // ip|kanal → jiskaske

run('UPDATE audience SET ended=started WHERE ended IS NULL');

export function open(ch, { ip, ua = '', ref = '', quality = '', sid = crypto.randomBytes(9).toString('base64url') }) {
  const a = agent(ua), s = { sid, ch: ch.id, ip, ...a, country: country(ip), quality, started: now(), seen: Date.now(), bytes: 0, last: Date.now(), kbps: 0 };
  s.id = insert('audience', { channel_id: ch.id, ip, ua: ua.slice(0, 200), device: a.device, client: a.client, country: s.country, ref: ref.slice(0, 200), quality, started: s.started });
  live.set(sid, s); return s;
}
export const session = (sid) => live.get(sid);
/** Yon jwè HLS mande lis la chak kèk segonn: se konsa nou konnen li la toujou. */
export function touch(s, quality, kbps) {
  const t = Date.now(); count(s, t); s.seen = t; if (quality) s.quality = quality; if (kbps) s.kbps = kbps;
}
function count(s, t) { const b = s.kbps * 125 * Math.min(20, (t - s.last) / 1000); s.bytes += b; s.last = t; const k = pend.get(s.ch) || 0; pend.set(s.ch, k + b); }
const pend = new Map();
export function close(sid) { const s = live.get(sid); if (!s) return; if (s.kbps && !s.hls) count(s, Date.now()); live.delete(sid); try { update('audience', s.id, { ended: now(), bytes: Math.round(s.bytes), quality: s.quality }); } catch { /* chèn nan efase */ } }
export const closeAll = () => { for (const k of [...live.keys()]) close(k); };

export const list = (chId) => [...live.values()].filter((s) => s.ch === chId);
export const countOf = (chId) => { let n = 0; for (const s of live.values()) if (s.ch === chId) n++; return n; };
export const ban = (chId, ip, min = 10) => banned.set(chId + '|' + ip, Date.now() + min * 6e4);
export const isBanned = (chId, ip) => { const k = chId + '|' + ip, v = banned.get(k); if (v && v < Date.now()) { banned.delete(k); return false; } return !!v; };

setInterval(() => { const t = Date.now(); for (const s of live.values()) if (s.hls && t - s.seen > 25000) close(s.sid); else if (!s.hls && s.kbps) count(s, t); }, 5000).unref();

export function sample() {
  const t = Math.floor(now() / 60) * 60;
  for (const c of all('SELECT id FROM channels')) { const b = Math.round(pend.get(c.id) || 0); pend.set(c.id, 0); run('INSERT INTO samples(channel_id,t,n,bytes) VALUES(?,?,?,?) ON CONFLICT DO UPDATE SET n=MAX(n,excluded.n), bytes=bytes+excluded.bytes', c.id, t, countOf(c.id), b); }
}
setInterval(sample, 60000).unref();

const STEP = { 1: 300, 24: 3600, 7: 86400, 30: 86400 };
export function chart(chId, rng) {
  const step = STEP[rng] || 3600, span = rng === '1' ? 3600 : rng === '24' ? 86400 : +rng * 86400, t1 = Math.ceil(now() / step) * step, t0 = t1 - span;
  const m = new Map(all('SELECT t/? k, MAX(n) n FROM samples WHERE channel_id=? AND t>=? GROUP BY k', step, chId, t0).map((r) => [r.k, r.n]));
  const pts = []; for (let t = t0; t < t1; t += step) pts.push({ t, n: m.get(Math.floor(t / step)) || 0 });
  pts.at(-1).n = Math.max(pts.at(-1).n, countOf(chId)); return pts;
}
export const month = (chId) => get('SELECT COALESCE(SUM(bytes),0) b FROM samples WHERE channel_id=? AND t>=?', chId, now() - 30 * 86400).b + (pend.get(chId) || 0);
export const peak = (chId, s = 86400) => Math.max(countOf(chId), get('SELECT COALESCE(MAX(n),0) n FROM samples WHERE channel_id=? AND t>=?', chId, now() - s).n);
