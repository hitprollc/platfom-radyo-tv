import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { API_PORT, PORT, ROOT, RUN } from './config.js';
import { get, setting, secret, log } from './db.js';
import { channel, channels } from './channels.js';
import { server, route, can, userOf, ipOf, Err, send } from './http.js';
import { record } from './dwa.js';
import { startInfra } from './infra.js';
import * as tv from './tv.js';
import * as rd from './radio.js';
import * as media from './media.js';
import './banye.js';
import './klip.js';
import './vwa.js';
import { welcome } from './siyal.js';
import * as deyo from './deyo.js';
import * as soutit from './soutit.js';
import * as procs from './proc.js';
import * as aud from './audience.js';
import { studio } from './studio.js';
import { check, guestSocket, hostSocket } from './envite.js';
import './api.js';
import './ekip.js';
import './mak.js';
import './koule.js';
import './v1.js';
import './mesaj.js';
import './app.js';
import './rejis.js';
import './kamera.js';
import './reg.js';
import './ijans.js';
import './chatekip.js';
import './komand.js';
import { resume as cams } from './kamera.js';
import './public.js';

// Yon live ki te koupe paske sèvè a te etenn: nou sove sa ki te deja anrejistre a.
for (const f of fs.readdirSync(RUN)) {
  const p = path.join(RUN, f), r = /^rec-(?:tv-)?(\d+)-/.exec(f), c = r && channel(r[1]);
  if (c && fs.statSync(p).size > 200000) media.addMedia(c, p, { title: 'Live rekipere ' + new Date(fs.statSync(p).mtimeMs).toISOString().slice(0, 16).replace('T', ' '), folder: 'Anrejistreman', src: 'live' });
  else if (/^(up|logo|rec|klip|vwa|apesi|bann|pgm)-/.test(f)) fs.rmSync(p, { force: true });
}
if (!get('SELECT 1 FROM users LIMIT 1') && !setting('setup_code')) setting('setup_code', process.env.SETUP_CODE || crypto.randomBytes(5).toString('hex'));

// Apèl entèn: Nginx, Icecast ak Liquidsoap. Nginx bloke chemen sa a pou deyò.
const tok = secret('internal'), inn = { pub: 1 }, chk = (cx) => { if (cx.p.tok !== tok || cx.req.headers['x-real-ip']) throw new Err(404, 'Pa jwenn'); };
route('POST /internal/:tok/rtmp/on', inn, (cx) => { chk(cx); if (!tv.rtmpOn(cx.body)) throw new Err(403, 'non'); });
route('POST /internal/:tok/rtmp/off', inn, (cx) => { chk(cx); tv.rtmpOff(cx.body); });
route('POST /internal/:tok/ice/:kind', inn, (cx) => { chk(cx); if (rd.iceEvent(cx.p.kind, cx.body)) cx.res.setHeader('icecast-auth-user', '1'); else cx.res.setHeader('icecast-auth-message', 'non'); });
for (const m of ['GET', 'POST']) route(m + ' /internal/:tok/rd/:id/:what', inn, async (cx) => { chk(cx); const [s, b = ''] = await rd.internal(+cx.p.id, cx.p.what, cx.body || {}); send(cx.res, s, b, 'text/plain; charset=utf-8'); return cx.res; });

if (process.env.DEV) route('GET /static/:a', inn, (cx) => stat(cx, cx.p.a));
if (process.env.DEV) route('GET /static/:d/:a', inn, (cx) => stat(cx, cx.p.d + '/' + cx.p.a));
function stat(cx, f) { const p = path.join(ROOT, 'web', f); if (!p.startsWith(ROOT) || !fs.existsSync(p)) throw new Err(404, 'Pa jwenn'); send(cx.res, 200, fs.readFileSync(p), { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }[path.extname(f)]); return cx.res; }

const wss = new WebSocketServer({ noServer: true, maxPayload: 32e6 });
server.on('upgrade', (req, sock, head) => {
  const p = req.url.split('?')[0], no = () => sock.end('HTTP/1.1 403 Forbidden\r\n\r\n'), up = (f) => wss.handleUpgrade(req, sock, head, f); sock.on('error', () => {});
  let o = req.headers.origin; try { o = !o || new URL(o).host === (req.headers['x-forwarded-host'] || req.headers.host); } catch { o = false; } if (!o) return no();
  let m = /^\/api\/pub\/envite\/([\w.-]+)$/.exec(p); if (m) { const c = check(m[1]); return c ? up((ws) => guestSocket(ws, c, req)) : no(); }
  m = /^\/api\/ch\/(\d+)\/(studio|envite)$/.exec(p); const u = m && userOf(req), c = m && channel(m[1]);
  if (!c?.enabled || !can(u, c.id, ['live']) || (m[2] === 'envite' && c.type !== 'tv')) return no();
  up((ws) => { open.add({ ws, ok: () => can(userOf(req), c.id, ['live']) }); if (m[2] === 'studio') record({ user: u, ip: ipOf(req) }, 'antre nan estidyo a', c.id); (m[2] === 'studio' ? studio(ws, c, u) : hostSocket(ws, c, req)); });
});
// Si yon moun pèdi dwa li pandan l an dirèk, estidyo a fèmen pou li.
const open = new Set(), recheck = () => { for (const s of open) if (s.ws.readyState > 1) open.delete(s); else if (!s.ok()) { open.delete(s); s.ws.close(4003, 'Aksè ou fini'); } };
process.on('platfom:dwa', recheck); setInterval(recheck, 15000).unref();

let bye = false;
async function shutdown(code) { if (bye) return; bye = true; log('ENFO', 'sistèm', 'Platfòm nan ap etenn'); aud.sample(); aud.closeAll(); server.close(); await procs.stopAll(); process.exit(code); }
process.on('SIGTERM', () => shutdown(0)); process.on('SIGINT', () => shutdown(0)); process.on('platfom:restart', () => shutdown(75));
process.on('unhandledRejection', (e) => { console.error(e); log('ERÈ', 'sistèm', e?.message || e); });

server.listen(API_PORT, '127.0.0.1', async () => {
  startInfra(); media.resume(); soutit.resume(); deyo.resume(); cams(); await tv.startAll(); rd.startAll(); for (const c of channels('rd')) if (c.cfg.intro_id) welcome(c.id).catch(() => {});
  setInterval(() => tv.tickHard((id) => rd.skip(id).catch(() => {})), 2000);
  log('ENFO', 'sistèm', `Platfòm nan limen sou pò ${PORT}`);
  if (setting('setup_code')) console.log(`\n  ══════════════════════════════════════\n   KÒD ENSTALASYON: ${setting('setup_code')}\n  ══════════════════════════════════════\n`);
});
