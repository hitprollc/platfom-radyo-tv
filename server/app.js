// App admin an: kòd koneksyon (QR) ki bay telefòn nan pwòp kle li, ak vèsyon wèb app la sou /app.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import qr from 'qrcode-generator';
import { DATA, ROOT, VERSION } from './config.js';
import { get, insert, log, now, setting } from './db.js';
import { can, KEYS } from './dwa.js';
import { sha } from './crypt.js';
import { Err, limit, route, send } from './http.js';
import { DICT } from './lang.js';
import { translate } from './tradui.js';

const need = (x, m, s = 400) => { if (!x) throw new Err(s, m); }, WWW = path.join(ROOT, 'app', 'www');
/** Anprent sètifika sèvè a, lè moun nan antre ak yon IP. App la konpare l anvan li voye kle a. */
export const print = () => { try { return new crypto.X509Certificate(fs.readFileSync(path.join(DATA, 'tls', 'cert.pem'))).fingerprint256.replace(/:/g, '').toLowerCase(); } catch { return ''; } };

const HTTPS = +process.env.HTTPS_PORT && +process.env.HTTPS_PORT !== 443 ? ':' + process.env.HTTPS_PORT : '';
const codes = new Map();
/** Kòd la bon 10 minit, yon sèl fwa. Kle a kreye sèlman lè telefòn nan bay kòd la, konsa kle a pa janm parèt sou ekran an. */
route('POST /api/app/kod', { nokey: 1, can: ['api'], n: 'fè yon kòd pou konekte app la' }, (cx) => {
  for (const [k, v] of codes) if (v.t < Date.now()) codes.delete(k); const code = Array.from(crypto.randomBytes(10), (x) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x & 31]).join('');
  const perms = cx.user.admin ? ['sistem'] : KEYS.filter((p) => can(cx.user, null, [p])); codes.set(code, { user: cx.user.id, perms, danger: cx.body.danger ? 1 : 0, t: Date.now() + 600e3 });
  let url = String(cx.body.url || ''); need(/^https?:\/\/[^\s/?#]+$/.test(url) && url.length < 200, 'Adrès la pa bon'); const ip = /^(https?):\/\/(\[[0-9a-f:]+\]|[\d.]+)(:\d+)?$/i.exec(url), f = ip ? print() : ''; if (f && ip[1] === 'http' && !ip[3]) url = `https://${ip[2]}${HTTPS}`; // menm sèvè a, men chifre
  const link = `${url}/app/#k=${code}${f && url.startsWith('https:') ? '&f=' + f : ''}`, q = qr(0, 'M'); q.addData(link); q.make(); return { code, link, print: url.startsWith('https:') ? f : '', qr: 'data:image/svg+xml;base64,' + Buffer.from(q.createSvgTag({ cellSize: 4, margin: 16, scalable: true })).toString('base64') };
});
route('POST /api/pub/app', { pub: 1 }, (cx) => {
  limit('app' + cx.ip, 15, 300); limit('app-tout', 200, 300); const k = String(cx.body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), g = codes.get(k); need(g && g.t > Date.now(), 'Kòd la pa bon oswa li fini. Fè yon lòt nan panel la.'); codes.delete(k);
  const u = get('SELECT * FROM users WHERE id=? AND enabled=1', g.user); need(u, 'Kont sa a pa egziste'); const dev = String(cx.body.device || '').replace(/[^\p{L}\p{N} ._()-]/gu, '').trim().slice(0, 50) || 'Telefòn', key = 'pk_' + crypto.randomBytes(24).toString('base64url');
  insert('apikeys', { name: 'App: ' + dev, hash: sha(key), prefix: key.slice(0, 7), user_id: u.id, perms: JSON.stringify(g.perms), danger: g.danger, rate: 600, created: now() }); log('ENFO', 'itilizatè', `${u.name}: konekte app la sou ${dev}`);
  return { key, name: setting('brand') || 'Tanbou', version: VERSION };
});

// ───────────── Vèsyon wèb la: menm app la, san enstale (iPhone, òdinatè) ─────────────
const TYPE = { html: 'text/html; charset=utf-8', js: 'application/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
export const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src * data: blob:; media-src * blob:; connect-src *; font-src 'self'; manifest-src 'self'; worker-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
/** Yon fichye app la nan yon lang. app/bati.mjs sèvi avè l tou pou prepare vèsyon Android la. */
export function file(rel, l) {
  if (!/^(vendor\/)?[a-z0-9-]+\.[a-z0-9]+$/.test(rel)) return null; const V = { 'vendor/preact.js': 'web/vendor/preact.js', 'vendor/hls.js': 'web/vendor/hls.js', 'voye.js': 'web/voye.js', 'ikon-192.png': 'web/ikon-192.png', 'ikon-512.png': 'web/ikon-512.png' }[rel], f = V ? path.join(ROOT, V) : path.join(WWW, rel); let b; try { b = fs.readFileSync(f); } catch { return null; }
  return l && DICT[l] && rel.endsWith('.js') ? translate(b.toString(), DICT[l], 'app-' + rel) : b;
}
const out = (cx, rel, l) => { const b = file(rel, l); need(b, 'Pa jwenn', 404); cx.res.setHeader('cache-control', 'no-cache'); if (rel.endsWith('.html')) cx.res.setHeader('content-security-policy', CSP); send(cx.res, 200, b, TYPE[rel.split('.').pop()] || 'application/octet-stream'); return cx.res; };
route('GET /app', { pub: 1 }, (cx) => { cx.res.writeHead(302, { location: '/app/' }); cx.res.end(); return cx.res; });
route('GET /app/', { pub: 1 }, (cx) => out(cx, 'index.html'));
route('GET /app/l/:l/:f', { pub: 1 }, (cx) => out(cx, cx.p.f, cx.p.l));
route('GET /app/vendor/:f', { pub: 1 }, (cx) => out(cx, 'vendor/' + cx.p.f));
route('GET /app/:f', { pub: 1 }, (cx) => out(cx, cx.p.f));
