// App admin an: kòd koneksyon, dwa kle a, CORS san bonbon, fichye app la nan 4 lang.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parse } from 'acorn';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'app-t-')); fs.mkdirSync(path.join(tmp, 'run'), { recursive: true });
Object.assign(process.env, { DATA_DIR: tmp, RUN_DIR: path.join(tmp, 'run'), LOG: 'off', BOTS: 'off' });
const db = await import('../server/db.js'), ch = await import('../server/channels.js'), http = await import('../server/http.js'), { hash } = await import('../server/crypt.js');
for (const m of ['api', 'ekip', 'mak', 'banye', 'klip', 'vwa', 'siyal', 'soutit', 'deyo', 'vodlwen', 'envite', 'public', 'koule', 'v1', 'mesaj', 'siyen', 'rejis', 'kamera', 'reg', 'chatekip', 'ijans', 'komand']) await import(`../server/${m}.js`); const app = await import('../server/app.js');
await new Promise((ok) => http.server.listen(0, '127.0.0.1', ok)); const B = `http://127.0.0.1:${http.server.address().port}`;
test.after(() => { http.server.close(); http.server.closeAllConnections(); setTimeout(() => { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(); }, 200).unref(); });

const rd = ch.createChannel({ type: 'rd', name: 'Rasin' }), tv = ch.createChannel({ type: 'tv', name: 'Kilti' }), R = rd.id ?? rd, T = tv.id ?? tv, P = await hash('yonlongmodpas');
db.insert('users', { email: 'a@x.co', name: 'Admin', pass: P, role: 'admin', created: 1 }); const jan = db.insert('users', { email: 'j@x.co', name: 'Jan', pass: P, role: 'user', created: 1 }); db.insert('access', { user_id: jan, channel_id: R, role: 'manager' });
const call = async (h, m, u, b) => { const r = await fetch(B + u, { method: m, headers: { ...h, ...(b && { 'content-type': 'application/json' }) }, body: b && JSON.stringify(b) }), t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { s: r.status, b: j, h: r.headers }; };
const login = async (email) => { const r = await call({ 'x-req': '1' }, 'POST', '/api/login', { email, pass: 'yonlongmodpas' }); assert.equal(r.s, 200); return { 'x-req': '1', cookie: r.h.get('set-cookie').split(';')[0] }; };
const A = await login('a@x.co'), code = async (who, o) => { const r = await call(who, 'POST', '/api/app/kod', { url: 'https://live.egzanp.com', ...o }); assert.equal(r.s, 200, JSON.stringify(r.b)); return r.b; }, pair = (c, device = 'Telefòn Jan') => call({}, 'POST', '/api/pub/app', { code: c, device }), as = (k, m, u, b) => call({ authorization: 'Bearer ' + k }, m, '/api/v1' + u, b);

test('kòd la mache yon sèl fwa, epi kle a gen dwa moun ki fè l la', async () => {
  const c = await code(A); assert.match(c.code, /^[A-Z2-9]{10}$/); assert.equal(c.link, `https://live.egzanp.com/app/#k=${c.code}`); assert.match(c.qr, /^data:image\/svg\+xml;base64,/); assert.equal(c.print, '');
  const p = await pair(c.code.toLowerCase()); assert.equal(p.s, 200); assert.match(p.b.key, /^pk_/); assert.equal((await pair(c.code)).s, 400); assert.equal((await as(p.b.key, 'GET', '/system')).s, 200);
  const k = (await call(A, 'GET', '/api/apikeys')).b.at(-1); assert.equal(k.name, 'App: Telefòn Jan'); assert.ok(!k.danger); assert.equal((await as(p.b.key, 'DELETE', '/channels/' + T)).s, 403); assert.equal((await as(p.b.key, 'GET', '/')).b.name, p.b.name);
  const d = await pair((await code(A, { danger: true })).code); assert.equal((await as(d.b.key, 'GET', '/')).b.key.danger, true);
});
test('yon moun ki gen yon sèl chèn bay telefòn nan aksè sou chèn sa a sèlman', async () => {
  const J = await login('j@x.co'), r = await call(J, 'POST', '/api/app/kod', { url: 'https://live.egzanp.com' }); if (r.s === 403) return assert.fail('jesyonè a pa ka konekte app la');
  const k = (await pair(r.b.code)).b.key; assert.deepEqual((await as(k, 'GET', '/channels')).b.map((c) => c.id), [R]); assert.equal((await as(k, 'GET', '/users')).s, 403); assert.equal((await as(k, 'POST', `/channels/${T}/power`, { do: 'off' })).s, 403);
  db.run('UPDATE users SET enabled=0 WHERE id=?', jan); assert.equal((await as(k, 'GET', '/channels')).s, 401);
});
test('yon kle pa ka fè yon kòd, ni yon moun ki pa konekte', async () => {
  const k = (await pair((await code(A, { danger: true })).code)).b.key; assert.equal((await as(k, 'POST', '/app/kod', { url: 'https://x.co' })).s, 404); assert.notEqual((await call({ authorization: 'Bearer ' + k }, 'POST', '/api/app/kod', { url: 'https://x.co' })).s, 200);
  assert.equal((await call({ 'x-req': '1' }, 'POST', '/api/app/kod', { url: 'https://x.co' })).s, 401); for (const url of ['javascript:alert(1)', 'https://x.co/a b', 'ftp://x']) assert.equal((await call(A, 'POST', '/api/app/kod', { url })).s, 400, url);
});
test('kòd la mouri apre 10 minit, epi moun pa ka eseye san limit', async () => {
  const c = await code(A), now = Date.now; Date.now = () => now() + 601e3; try { assert.equal((await pair(c.code)).s, 400); } finally { Date.now = now; }
  const S = []; for (let i = 0; i < 16; i++) S.push((await pair('AAAAAAAAAA')).s); assert.ok(S.includes(429));
});
test('IP san domèn: lyen an pase nan HTTPS ak anprent sètifika a', async (t) => {
  fs.mkdirSync(path.join(tmp, 'tls')); try { execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2', '-subj', '/CN=x', '-keyout', path.join(tmp, 'tls/key.pem'), '-out', path.join(tmp, 'tls/cert.pem')], { stdio: 'ignore' }); } catch { return t.skip('openssl pa la'); }
  const f = app.print(); assert.match(f, /^[0-9a-f]{64}$/); const c = await code(A, { url: 'http://203.0.113.7' }); assert.equal(c.link, `https://203.0.113.7/app/#k=${c.code}&f=${f}`); assert.equal(c.print, f);
  assert.equal((await code(A, { url: 'https://live.egzanp.com' })).print, '', 'yon domèn gen yon vrè sètifika'); assert.equal((await code(A, { url: 'http://192.168.1.5:8080' })).print, '', 'devlopman lokal: pa gen HTTPS sou pò sa a');
});
test('CORS: API a louvri pou app la, men sesyon panel la pa janm pase', async () => {
  const O = { origin: 'https://app.invalid' }, r = await call(O, 'GET', '/api/v1'); assert.equal(r.h.get('access-control-allow-origin'), '*'); assert.equal(r.h.get('access-control-allow-credentials'), null); assert.equal((await call(O, 'OPTIONS', '/api/v1/channels')).s, 204);
  for (const u of ['/api/me', '/api/users', '/api/login', '/api/v1x', '/api/pub/look']) assert.equal((await call(O, 'GET', u)).h.get('access-control-allow-origin'), null, u); assert.equal((await call({ ...O, cookie: A.cookie }, 'POST', '/api/v1/backups', {})).s, 403);
});
test('fichye app la: 4 lang, bon JavaScript, epi anyen deyò dosye a', async () => {
  const h = await call({}, 'GET', '/app/'); assert.equal(h.s, 200); assert.match(h.h.get('content-security-policy'), /default-src 'none'/); assert.ok(!/ on\w+=|<script>/.test(h.b));
  for (const l of ['ht', 'fr', 'en', 'es']) for (const f of ['voye.js', ...fs.readdirSync(new URL('../app/www/', import.meta.url)).filter((x) => x.endsWith('.js') && x !== 'boot.js')]) { const r = await call({}, 'GET', `/app/l/${l}/${f}`); assert.equal(r.s, 200); parse(r.b, { ecmaVersion: 'latest', sourceType: 'module' }); if (f === 'ek-sis.js') assert.ok(r.b.includes({ ht: 'Ajoute yon sèvè', fr: 'Ajouter un serveur', en: 'Add a server', es: 'Añadir un servidor' }[l])); }
  for (const f of ['vendor/hls.js', 'vendor/preact.js', 'vendor/jsqr.js', 'app.css', 'geist.woff2', 'boot.js', 'ikon-192.png', 'app.webmanifest']) assert.equal((await call({}, 'GET', '/app/' + f)).s, 200, f); for (const f of ['..%2fserver%2fapp.js', 'l/fr/..%2f..%2fserver%2fdb.js', 'db.js']) assert.equal((await call({}, 'GET', '/app/' + f)).s, 404, f);
});
test('pakè Android la: chak fichye yon modil rele la tou bon', () => {
  const out = path.join(tmp, 'pake'); execFileSync(process.execPath, [new URL('../app/bati.mjs', import.meta.url).pathname, out]); const all = fs.readdirSync(out, { recursive: true }).map(String); let n = 0;
  for (const f of all.filter((x) => x.endsWith('.js') && !x.startsWith('vendor'))) for (const m of fs.readFileSync(path.join(out, f), 'utf8').matchAll(/(?:from |import |new URL\()'(\.[^']+)'/g)) { n++; assert.ok(fs.existsSync(path.join(out, path.dirname(f), m[1])), `${f} rele ${m[1]}, men li pa nan pakè a`); }
  assert.ok(n > 100, String(n));
});
test('tèks ki sou evènman yo: app la konnen tout kalite evènman sèvè a', () => {
  const s = fs.readFileSync(new URL('../app/android/src/app/platfom/admin/Avi.java', import.meta.url), 'utf8'), w = fs.readFileSync(new URL('../app/www/ek-sis.js', import.meta.url), 'utf8'), plan = /T: \{([\s\S]*?)\} \}\);/.exec(w)[1];
  for (const m of s.matchAll(/case "(\w+)":/g)) assert.match(w, new RegExp(`case '${m[1]}'`)); for (const m of s.matchAll(/(?:k = (?:on \? )?|t\(p, (?:ok \? )?|: )"(\w+)"/g)) if (!['alet', 'enfo', 'sevè'].includes(m[1]) || /t\(p/.test(m[0])) assert.match(plan, new RegExp(`\\b${m[1]}:`), m[1]);
});
test('widget la: chak tèks li mande nan app la', () => {
  const s = fs.readFileSync(new URL('../app/android/src/app/platfom/admin/Widget.java', import.meta.url), 'utf8'), w = /words = [\s\S]*?T: \{([^}]*)\}/.exec(fs.readFileSync(new URL('../app/www/ek-sis.js', import.meta.url), 'utf8'))[1];
  const K = [...s.matchAll(/t\(p, "([^"]+)"\)/g)].map((m) => m[1]); assert.ok(K.length > 5); for (const k of K) assert.ok(w.includes(k + ':'), k);
});
