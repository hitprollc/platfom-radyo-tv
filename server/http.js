import http from 'node:http';
import fs from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import crypto from 'node:crypto';
import { get, run, now } from './db.js';
import { sha } from './crypt.js';
import { can, person, record } from './dwa.js';
import { DICT, fields, langOf, tr } from './lang.js';

export class Err extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const routes = [];
/**
 * route('GET /api/ch/:ch/live', opsyon, fn). Chak wout dwe di ki moun ki ka antre, sinon sèvè a pa demare:
 * pub: tout moun. me: nenpòt moun ki konekte. admin: administratè. can: youn nan dwa sa yo. see: pou li sèlman (dwa "gade" pase tou).
 * tr: chan ki tradui nan lang moun nan (non yo, oswa yon fonksyon), lè repons lan gen tèks nou menm nou ekri.
 * n: sa istorik la ekri lè fonksyon an pa ekri anyen li menm (0: pa ekri).
 */
export function route(def, opts, fn) {
  if (['pub', 'me', 'admin', 'can', 'see'].filter((k) => opts[k]).length !== 1 || (opts.see && !def.startsWith('GET '))) throw new Error('Wout san dwa: ' + def); const [m, p] = def.split(' '); routes.push({ m, p, re: new RegExp('^' + p.replace(/\./g, '\\.').replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), opts, fn }); }
export const list = () => routes.map((r) => ({ m: r.m, p: r.p, opts: r.opts }));

const buckets = new Map();
export function limit(key, max, sec) { const t = Date.now(), b = buckets.get(key); if (!b || b.t < t) { buckets.set(key, { n: 1, t: t + sec * 1000 }); return; } if (++b.n > max) throw new Err(429, 'Twòp esè. Tann yon ti moman.'); }
setInterval(() => { const t = Date.now(); for (const [k, b] of buckets) if (b.t < t) buckets.delete(k); }, 60000).unref();

export async function readBody(req, max = 1e6) {
  let n = 0; const L = []; for await (const d of req) { n += d.length; if (n > max) throw new Err(413, 'Mesaj la twò gwo'); L.push(d); }
  const s = Buffer.concat(L).toString(); if (!s) return {};
  if ((req.headers['content-type'] || '').includes('urlencoded')) return Object.fromEntries(new URLSearchParams(s));
  try { const j = JSON.parse(s); return j && typeof j === 'object' ? j : {}; } catch { throw new Err(400, 'Done yo pa bon'); }
}
/** Ekri kò demann lan nan yon fichye, ak yon limit gwosè. */
export async function readRaw(req, file, max) { let n = 0; const lim = new Transform({ transform(d, _, cb) { n += d.length; cb(n > max ? new Err(413, 'Fichye a twò gwo') : null, d); } }); try { await pipeline(req, lim, fs.createWriteStream(file)); } catch (e) { fs.rmSync(file, { force: true }); throw e; } if (!n) { fs.rmSync(file, { force: true }); throw new Err(400, 'Fichye a vid'); } return n; }
export const cookie = (req, n) => (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(n + '='))?.slice(n.length + 1);

export function userOf(req) {
  const h = req.headers.authorization, pub = person;
  if (h?.startsWith('Bearer ')) { const k = get('SELECT * FROM apikeys WHERE hash=?', sha(h.slice(7))); if (!k) return null; if (now() - (k.last_used || 0) > 60) run('UPDATE apikeys SET last_used=? WHERE id=?', now(), k.id); return pub(get('SELECT * FROM users WHERE id=?', k.user_id), true); }
  const c = cookie(req, 'sid'); if (!c) return null; const s = get('SELECT * FROM sessions WHERE hash=? AND expires>?', sha(c), now()); return s ? pub(get('SELECT * FROM users WHERE id=?', s.user_id)) : null;
}
export function login(req, res, u) {
  const t = crypto.randomBytes(32).toString('base64url'), days = 30; run('DELETE FROM sessions WHERE expires<?', now());
  run('INSERT INTO sessions(hash,user_id,expires,ip,ua) VALUES(?,?,?,?,?)', sha(t), u.id, now() + days * 86400, ipOf(req), (req.headers['user-agent'] || '').slice(0, 200)); run('UPDATE users SET last_login=? WHERE id=?', now(), u.id);
  res.setHeader('set-cookie', `sid=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${days * 86400}${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`);
}
export const ipOf = (req) => req.headers['x-real-ip'] || req.socket.remoteAddress.replace('::ffff:', '');
export { can };
export function gate(u, ch, o) {
  if (o.me) return; if (u.must2) throw new Err(403, 'Wòl ou mande koneksyon an 2 etap. Limen l anvan.');
  if (o.admin ? !u.admin : !can(u, ch, o.can || (o.see === true ? true : ['gade', ...o.see]))) throw new Err(403, 'Wòl ou pa pèmèt sa');
}

export function send(res, status, body, type) {
  if (res.headersSent) return; const s = Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body ?? { ok: true });
  res.writeHead(status, { 'content-type': type || (typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8'), 'content-length': Buffer.byteLength(s), 'cache-control': res.getHeader('cache-control') || 'no-store' }); res.end(s);
}
export function accel(res, rel, type, name) { res.writeHead(200, { 'x-accel-redirect': '/_media/' + rel.split('/').map(encodeURIComponent).join('/'), 'content-type': type, 'cache-control': 'private, max-age=600', ...(name && { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` }) }); res.end(); }

export const server = http.createServer({ requestTimeout: 0, headersTimeout: 30000 }, async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
  try {
    const url = new URL(req.url, 'http://x'); let m; const r = routes.find((x) => (x.m === req.method || (x.m === 'GET' && req.method === 'HEAD')) && (m = x.re.exec(url.pathname)));
    if (!r) throw new Err(404, 'Pa jwenn');
    const cx = { req, res, url, q: url.searchParams, p: { ...m.groups }, ip: ipOf(req) };
    for (const k in cx.p) cx.p[k] = decodeURIComponent(cx.p[k]);
    if (!r.opts.pub) {
      cx.user = userOf(req); if (!cx.user) throw new Err(401, 'Konekte anvan');
      // Yon lòt sit pa ka voye antèt sa a: li pwoteje kont CSRF.
      if (req.method !== 'GET' && req.method !== 'HEAD' && !req.headers['x-req'] && !req.headers.authorization) throw new Err(403, 'Demann lan refize');
      gate(cx.user, cx.p.ch, r.opts);
    }
    if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) && !r.opts.raw) cx.body = await readBody(req);
    const out = await r.fn(cx); if (cx.user && req.method !== 'GET' && req.method !== 'HEAD' && !cx.noted && r.opts.n !== 0) record(cx, (r.opts.n || req.method + ' ' + url.pathname) + (cx.what ? ' ' + cx.what : ''), cx.p.ch, cx.d);
    if (!res.headersSent && !res.writableEnded && out !== res) { const l = langOf(req), t = r.opts.tr || ['err']; send(res, 200, DICT[l] ? (Array.isArray(t) ? fields(l, out, t) : t(out, (s) => tr(l, s))) : out); }
  } catch (e) { if (!e.status) console.error(e); if (!res.headersSent) { req.resume(); send(res, e.status || 500, { error: tr(langOf(req), e.status ? e.message : 'Gen yon erè sou sèvè a. Gade jounal la.') }); } else res.destroy(); }
});
