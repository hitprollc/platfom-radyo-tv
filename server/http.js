import http from 'node:http';
import fs from 'node:fs';
import net from 'node:net';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import crypto from 'node:crypto';
import { get, insert, run, now } from './db.js';
import { sha } from './crypt.js';
import { can, person, record } from './dwa.js';
import { DICT, fields, langOf, tr } from './lang.js';

export class Err extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const routes = [];
/**
 * route('GET /api/ch/:ch/live', opsyon, fn). Chak wout dwe di ki moun ki ka antre, sinon sèvè a pa demare:
 * pub: tout moun. me: nenpòt moun ki konekte. admin: administratè. can: youn nan dwa sa yo. see: pou li sèlman (dwa "gade" pase tou).
 * tr: chan ki tradui nan lang moun nan (non yo, oswa yon fonksyon), lè repons lan gen tèks nou menm nou ekri.
 * nokey: yon kle API pa ka fè l. danger: kle a bezwen dwa "aksyon danjere" a.
 * n: sa istorik la ekri lè fonksyon an pa ekri anyen li menm (0: pa ekri).
 */
export function route(def, opts, fn) {
  if (['pub', 'me', 'admin', 'can', 'see'].filter((k) => opts[k]).length !== 1 || (opts.see && !def.startsWith('GET '))) throw new Error('Wout san dwa: ' + def); const [m, p] = def.split(' '); routes.push({ m, p, re: new RegExp('^' + p.replace(/\./g, '\\.').replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), opts, fn }); }
export const list = () => routes;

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

/** Lis la se IP oswa rezo (203.0.113.0/24), youn pa liy. Yon lis vid kite tout IP pase. */
export function ipIn(ip, list) {
  const L = String(list || '').split(/[\s,]+/).filter(Boolean); if (!L.length) return true; const B = new net.BlockList(), f = (x) => (net.isIPv6(x) ? 'ipv6' : 'ipv4');
  for (const x of L) { const [a, n] = x.split('/'); try { if (n === undefined) B.addAddress(a, f(a)); else B.addSubnet(a, +n, f(a)); } catch { /* move liy */ } } return !!net.isIP(ip) && B.check(ip, f(ip));
}
export function userOf(req) {
  const h = req.headers.authorization, pub = person;
  if (h?.startsWith('Bearer ')) {
    const k = get('SELECT * FROM apikeys WHERE hash=?', sha(h.slice(7).trim())), ip = ipOf(req); if (!k || !k.enabled || (k.until && k.until < now()) || !ipIn(ip, k.ips)) return null;
    if (now() - (k.last_used || 0) > 60 || k.last_ip !== ip) run('UPDATE apikeys SET last_used=?, last_ip=? WHERE id=?', now(), ip, k.id); return pub(get('SELECT * FROM users WHERE id=?', k.user_id), k);
  }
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
  if (u.key && o.nokey) throw new Err(403, 'Yon kle API pa ka fè sa. Fè l nan panel la.'); if (u.key && o.danger && !u.key.danger) throw new Err(403, 'Aksyon sa a danjere: kle a bezwen dwa espesyal la');
  if (o.me) return; if (u.must2) throw new Err(403, 'Wòl ou mande koneksyon an 2 etap. Limen l anvan.');
  if (o.admin ? !u.admin : !can(u, ch, o.can || (o.see === true ? true : ['gade', ...o.see]))) throw new Err(403, 'Wòl ou pa pèmèt sa');
}

export function send(res, status, body, type) {
  if (res.headersSent) return; const s = Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body ?? { ok: true });
  res.writeHead(status, { 'content-type': type || (typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8'), 'content-length': Buffer.byteLength(s), 'cache-control': res.getHeader('cache-control') || 'no-store' }); res.end(s);
}
export function accel(res, rel, type, name) { res.writeHead(200, { 'x-accel-redirect': '/_media/' + rel.split('/').map(encodeURIComponent).join('/'), 'content-type': type, 'cache-control': 'private, max-age=600', ...(name && { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` }) }); res.end(); }

/** Jwenn wout la. /api/v1 gen pwòp adrès pa l, ki pa chanje (gade v1.js). */
export const ext = { v1: null };
export function find(method, p) {
  const M = method === 'HEAD' ? 'GET' : method; if (ext.v1 && /^\/api\/v1(\/|$)/.test(p)) return ext.v1(M, p);
  for (const r of routes) if (r.m === M) { const m = r.re.exec(p); if (m) { const a = { ...m.groups }; for (const k in a) a[k] = decodeURIComponent(a[k]); return { r, p: a }; } }
  return null;
}
/** Fè travay la: dwa, fonksyon an, istorik la, epi lang repons lan. */
export async function perform(r, cx) {
  if (!r.opts.pub) gate(cx.user, cx.p.ch, r.opts); const M = cx.req.method, l = langOf(cx.req), t = r.opts.tr || ['err'], out = await r.fn(cx);
  if (cx.user && M !== 'GET' && M !== 'HEAD' && !cx.noted && r.opts.n !== 0) record(cx, (r.opts.n || M + ' ' + cx.url.pathname) + (cx.what ? ' ' + cx.what : ''), cx.p.ch, cx.d);
  return out === cx.res || !DICT[l] ? out : Array.isArray(t) ? fields(l, out, t) : t(out, (s) => tr(l, s));
}
const WHAT = { 400: 'bad_request', 401: 'unauthorized', 403: 'forbidden', 404: 'not_found', 405: 'method_not_allowed', 409: 'conflict', 413: 'too_large', 429: 'rate_limited' };
/** Yon erè: mesaj la pou moun, kòd la pou pwogram. */
export const fail = (e, req) => ({ error: tr(langOf(req), e.status ? e.message : 'Gen yon erè sou sèvè a. Gade jounal la.'), code: WHAT[e.status] || 'server_error' });
/** Limit demann yon kle, pa minit. */
function quota(res, k) {
  const t = Date.now(), b = buckets.get('kle' + k.id), left = k.rate - (b && b.t >= t ? b.n : 0); res.setHeader('x-ratelimit-limit', k.rate); res.setHeader('x-ratelimit-remaining', Math.max(0, left - 1));
  if (left <= 0) res.setHeader('retry-after', Math.ceil((b.t - t) / 1000)); limit('kle' + k.id, k.rate, 60);
}
function note(req, res, u, path) { const t = Date.now(); res.once('close', () => { try { insert('apilog', { t: now(), key_id: u.key.id, key_name: u.key.name, user_id: u.id, ip: ipOf(req), method: req.method, path: path.slice(0, 200), status: res.statusCode, ms: Date.now() - t }); } catch { /* kont lan fèk efase */ } }); }

export const server = http.createServer({ requestTimeout: 0, headersTimeout: 30000 }, async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
  // App admin an ka sou yon lòt adrès. Bonbon yo pa janm ale ak demann sa yo: se kle a sèlman ki louvri pòt la.
  if (req.headers.origin && /^\/api\/(v1(\/|$|\?)|pub\/(app$|voye\/|f\/))/.test(req.url)) {
    res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-expose-headers', 'x-ratelimit-limit, x-ratelimit-remaining, retry-after');
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE', 'access-control-allow-headers': 'authorization, content-type, x-lang, last-event-id', 'access-control-max-age': '86400' }); return res.end(); }
  }
  try {
    const url = new URL(req.url, 'http://x'), hit = find(req.method, url.pathname), cx = { req, res, url, q: url.searchParams, p: hit?.p, ip: ipOf(req) };
    if (hit ? !hit.r.opts.pub : /^\/api\/v1(\/|$)/.test(url.pathname)) {
      cx.user = userOf(req); if (!cx.user) { if (req.headers.authorization) { limit('kle-move' + cx.ip, 30, 60); throw new Err(401, 'Kle API a pa bon, li fini, oswa IP sa a pa gen dwa sèvi avè l'); } throw new Err(401, 'Konekte anvan'); }
      if (cx.user.key) { note(req, res, cx.user, url.pathname); quota(res, cx.user.key); }
      // Yon lòt sit pa ka voye antèt sa a: li pwoteje kont CSRF.
      if (req.method !== 'GET' && req.method !== 'HEAD' && !req.headers['x-req'] && !req.headers.authorization) throw new Err(403, 'Demann lan refize');
    }
    if (!hit) throw new Err(404, 'Pa jwenn'); const { r } = hit; if (!r.opts.pub) gate(cx.user, cx.p.ch, r.opts);
    if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) && !r.opts.raw) cx.body = await readBody(req);
    const out = await perform(r, cx);
    if (!res.headersSent && !res.writableEnded && out !== res) { if (hit.text && cx.q.get('fmt') === 'txt') send(res, 200, hit.text(out, cx.q)); else send(res, 200, out); }
  } catch (e) { if (!e.status) console.error(e); if (!res.headersSent) { req.resume(); send(res, e.status || 500, fail(e, req)); } else res.destroy(); }
});
