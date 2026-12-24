// Envite a distans: moun nan louvri yon lyen, epi imaj li ale dirèk nan navigatè moun k ap fè live la (WebRTC).
// Sèvè a sèlman pase mesaj koneksyon yo. TURN (coturn) ede lè de rezo yo pa ka pale dirèk.
import crypto from 'node:crypto';
import { secret, setting, now } from './db.js';
import { channel } from './channels.js';
import { route, Err, limit } from './http.js';

const MAX = 6, rooms = new Map(); // chèn → { host, guests: Map }
const room = (id) => { if (!rooms.has(id)) rooms.set(id, { host: null, guests: new Map() }); return rooms.get(id); };
const mac = (s) => crypto.createHmac('sha256', secret('envite')).update(s).digest('base64url').slice(0, 22);
const ver = (id) => setting('envite_' + id) || 0;

export function invite(id, hours = 24) { const e = now() + hours * 3600; return `${id}.${e}.${mac(`${id}.${e}.${ver(id)}`)}`; }
export function check(tok) {
  const [id, e, m] = String(tok).split('.'), good = mac(`${id}.${e}.${ver(id)}`); if (!m || m.length !== good.length || !crypto.timingSafeEqual(Buffer.from(m), Buffer.from(good)) || +e < now()) return null;
  const c = channel(id); return c?.enabled && c.type === 'tv' ? c : null;
}
/** Adrès STUN ak TURN, ak yon modpas ki mache pandan 12 èdtan. */
export function ice(host) {
  const s = process.env.TURN_SECRET; if (!s) return []; const h = host.replace(/:\d+$/, ''), username = `${now() + 43200}:envite`, credential = crypto.createHmac('sha1', s).update(username).digest('base64');
  return [{ urls: `stun:${h}:3478` }, { urls: [`turn:${h}:3478?transport=udp`, `turn:${h}:3478?transport=tcp`], username, credential }];
}
const hostOf = (req) => req.headers['x-forwarded-host'] || req.headers.host;

const TV = (cx) => { const c = channel(cx.p.ch); if (c?.type !== 'tv') throw new Err(404, 'Pa jwenn'); return c; };
route('POST /api/ch/:ch/invite', { can: ['live'], n: 'kreye yon lyen envite' }, (cx) => ({ path: '/envite/' + invite(TV(cx).id) }));
route('DELETE /api/ch/:ch/invite', { can: ['live'], n: 'fèmen lyen envite yo' }, (cx) => { const c = TV(cx); setting('envite_' + c.id, ver(c.id) + 1); for (const g of room(c.id).guests.values()) if (!g.in) g.ws.close(4001, 'Envitasyon sa a fèmen'); });
route('GET /api/pub/envite/:tok', { pub: 1 }, (cx) => { limit('envite:' + cx.ip, 60, 60); const c = check(cx.p.tok); if (!c) throw new Err(404, 'Envitasyon sa a pa bon ankò. Mande yon lòt lyen.'); return { name: c.name, brand: setting('brand') || 'Tanbou', color: setting('accent_tv') || '#cf4c10' }; });

const tell = (ws, m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
const read = (ws, f) => ws.on('message', (d, bin) => { if (bin || d.length > 200000) return ws.close(1009); let m; try { m = JSON.parse(d); } catch { return; } if (m && typeof m === 'object') f(m); });
const alive = (ws) => { let ok = true; ws.on('pong', () => { ok = true; }); const k = setInterval(() => { if (!ok) return ws.terminate(); ok = false; ws.ping(); }, 20000); ws.on('close', () => clearInterval(k)); ws.on('error', () => {}); };

export function hostSocket(ws, c, req) {
  const r = room(c.id); r.host?.close(4002, 'Estidyo a louvri yon lòt kote'); r.host = ws; alive(ws); tell(ws, { t: 'ice', ice: ice(hostOf(req)) });
  for (const g of r.guests.values()) { g.in = false; tell(ws, { t: 'join', id: g.id, name: g.name, key: g.key }); tell(g.ws, { t: 'wait' }); }
  read(ws, (m) => {
    const g = r.guests.get(m.id); if (!g || r.host !== ws) return;
    if (m.t === 'in') { g.in = true; tell(g.ws, { t: 'in' }); } else if (m.t === 'out') g.ws.close(4003, 'Ou soti nan estidyo a'); else if (m.t === 'sig' && g.in) tell(g.ws, { t: 'sig', d: m.d }); else if (m.t === 'air') tell(g.ws, { t: 'air', on: !!m.on });
  });
  ws.on('close', () => { if (r.host !== ws) return; r.host = null; for (const g of r.guests.values()) { g.in = false; tell(g.ws, { t: 'wait' }); } });
}
export function guestSocket(ws, c, req) {
  const r = room(c.id); if (r.guests.size >= MAX) return ws.close(4004, 'Estidyo a plen'); alive(ws); let g = null; const id = crypto.randomBytes(6).toString('hex'), late = setTimeout(() => !g && ws.close(), 15000);
  read(ws, (m) => {
    if (m.t === 'hi' && !g) { if (r.guests.size >= MAX) return ws.close(4004, 'Estidyo a plen'); g = { id, ws, in: false, name: String(m.name || '').trim().slice(0, 40) || 'Envite', key: String(m.key || '').slice(0, 40) }; r.guests.set(id, g); tell(ws, { t: 'ice', ice: ice(hostOf(req)) }); tell(ws, { t: 'wait' }); tell(r.host, { t: 'join', id, name: g.name, key: g.key }); }
    else if (m.t === 'sig' && g?.in) tell(r.host, { t: 'sig', id, d: m.d });
  });
  ws.on('close', () => { clearTimeout(late); if (g) { r.guests.delete(id); tell(r.host, { t: 'left', id }); } });
}
