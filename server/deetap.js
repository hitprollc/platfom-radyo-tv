// Koneksyon an 2 etap: kòd 6 chif ki chanje chak 30 segonn (TOTP, RFC 6238), ak kòd sekou.
import crypto from 'node:crypto';
import qr from 'qrcode-generator';
import { get, run, update, setting, log } from './db.js';
import { route, Err, limit } from './http.js';
import { sha, verify } from './crypt.js';

const B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const b32 = (b) => { let s = '', v = 0, n = 0; for (const x of b) { v = (v << 8) | x; n += 8; while (n >= 5) { s += B[(v >>> (n - 5)) & 31]; n -= 5; } v &= (1 << n) - 1; } return n ? s + B[(v << (5 - n)) & 31] : s; };
const un32 = (s) => { const o = []; let v = 0, n = 0; for (const c of s) { v = (v << 5) | B.indexOf(c); n += 5; if (n >= 8) { o.push((v >>> (n - 8)) & 255); n -= 8; } v &= (1 << n) - 1; } return Buffer.from(o); };
export function code(secret, step) { const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(step)); const h = crypto.createHmac('sha1', un32(secret)).update(m).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); }
/** Bay nimewo etap la si kòd la bon. Yon kòd ki deja sèvi pa pase ankò. */
export function match(secret, c, last = 0, t = Date.now()) { const s = Math.floor(t / 30000); for (const k of [s, s - 1, s + 1]) if (k > last && crypto.timingSafeEqual(Buffer.from(code(secret, k)), Buffer.from(c.padEnd(6).slice(0, 6)))) return k; return 0; }
export function pass2(u, input) {
  limit('de' + u.id, 8, 600); const c = String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^\d{6}$/.test(c)) { const k = match(u.totp, c, u.totp_last); if (k) { update('users', u.id, { totp_last: k }); return true; } return false; }
  const L = JSON.parse(u.totp_codes), h = sha(c); if (!L.includes(h)) return false; update('users', u.id, { totp_codes: JSON.stringify(L.filter((x) => x !== h)) }); log('AVÈTI', 'itilizatè', `${u.name} sèvi ak yon kòd sekou`); return true;
}
export const off = (id) => update('users', id, { totp: '', totp_last: 0, totp_codes: '[]' });

const wait = new Map(), me = (cx) => get('SELECT * FROM users WHERE id=?', cx.user.id);
const own = async (cx, u) => { limit('pw' + u.id, 10, 600); if (!(await verify(String(cx.body.pass || ''), u.pass))) throw new Err(400, 'Modpas la pa bon'); };
route('GET /api/me/2etap', { nokey: 1, me: 1 }, (cx) => { const u = me(cx); return { on: !!u.totp, need: cx.user.need2, left: JSON.parse(u.totp_codes).length }; });
route('POST /api/me/2etap', { nokey: 1, me: 1, n: 0 }, async (cx) => {
  const u = me(cx); await own(cx, u); if (u.totp) throw new Err(409, 'Li deja limen'); const s = b32(crypto.randomBytes(20)), n = setting('brand') || 'Tanbou'; wait.set(u.id, { s, t: Date.now() });
  const q = qr(0, 'M'); q.addData(`otpauth://totp/${encodeURIComponent(n)}:${encodeURIComponent(u.email)}?secret=${s}&issuer=${encodeURIComponent(n)}`); q.make(); return { secret: s, qr: 'data:image/svg+xml;base64,' + Buffer.from(q.createSvgTag({ cellSize: 4, margin: 16, scalable: true })).toString('base64') };
});
route('POST /api/me/2etap/konfime', { nokey: 1, me: 1, n: 'limen koneksyon an 2 etap' }, (cx) => {
  const u = me(cx), w = wait.get(u.id); limit('de' + u.id, 8, 600); if (!w || Date.now() - w.t > 900e3) throw new Err(409, 'Tan an pase. Rekòmanse.'); const k = match(w.s, String(cx.body.code || '').replace(/\D/g, '')); if (!k) throw new Err(400, 'Kòd la pa bon. Verifye lè telefòn ou.');
  const C = Array.from({ length: 8 }, () => b32(crypto.randomBytes(7)).slice(0, 10)); update('users', u.id, { totp: w.s, totp_last: k, totp_codes: JSON.stringify(C.map(sha)) }); wait.delete(u.id); log('ENFO', 'itilizatè', `${u.name} limen koneksyon an 2 etap`); return { codes: C.map((c) => c.slice(0, 5) + '-' + c.slice(5)) };
});
route('POST /api/me/2etap/etenn', { nokey: 1, me: 1, n: 'etenn koneksyon an 2 etap' }, async (cx) => { const u = me(cx); await own(cx, u); if (cx.user.need2) throw new Err(403, 'Wòl ou mande koneksyon an 2 etap. Ou pa ka etenn li.'); off(u.id); log('AVÈTI', 'itilizatè', `${u.name} etenn koneksyon an 2 etap`); });

// Si yon administratè pèdi telefòn li ak kòd sekou li yo: docker compose exec app node server/deetap.js imèl@egzanp.com
if (process.argv[1]?.endsWith('deetap.js')) { const r = run(`UPDATE users SET totp='', totp_last=0, totp_codes='[]' WHERE email=?`, String(process.argv[2] || '').toLowerCase()); console.log(r.changes ? 'Koneksyon an 2 etap etenn pou kont sa a.' : 'Nou pa jwenn imèl sa a.'); process.exit(r.changes ? 0 : 1); }
