// Pèsonalizasyon: sa sèvè a aksepte, ki moun ki ka chanje l, ansyen vèsyon, imaj, ikòn, ak koulè ki toujou lizib.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DASH, ORIG, SECT, THEMES, arrange, contrast, embCss, panelCss, place, siteCss } from '../web/look.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mak-')); Object.assign(process.env, { DATA_DIR: tmp, RUN_DIR: path.join(tmp, 'run'), LOG: 'off' }); fs.mkdirSync(path.join(tmp, 'run'), { recursive: true });
const db = await import('../server/db.js'), ch = await import('../server/channels.js'), http = await import('../server/http.js'), mak = await import('../server/mak.js'), { hash } = await import('../server/crypt.js');
for (const m of ['api', 'ekip', 'public']) await import(`../server/${m}.js`);
await new Promise((ok) => http.server.listen(0, '127.0.0.1', ok)); const B = `http://127.0.0.1:${http.server.address().port}`;
test.after(() => { http.server.close(); http.server.closeAllConnections(); fs.rmSync(tmp, { recursive: true, force: true }); setTimeout(() => process.exit(), 200).unref(); });
const T = ch.createChannel({ type: 'tv', name: 'Kilti' }), R = ch.createChannel({ type: 'rd', name: 'Rasin' }), tv = T.id ?? T, rd = R.id ?? R;
const mk = () => { let ck = ''; return async (m, u, b) => { const raw = Buffer.isBuffer(b), r = await fetch(B + u, { method: m, redirect: 'manual', headers: { 'x-req': '1', 'content-type': raw ? 'application/octet-stream' : 'application/json', cookie: ck }, body: m === 'GET' ? undefined : raw ? b : JSON.stringify(b || {}) }), c = r.headers.get('set-cookie'); if (c) ck = c.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { s: r.status, b: j, h: r.headers }; }; };
db.insert('users', { email: 'admin@x.co', name: 'Admin', pass: await hash('yonlongmodpas'), role: 'admin', created: 1 });
const A = mk(), J = mk(); await A('POST', '/api/login', { email: 'admin@x.co', pass: 'yonlongmodpas' });
await A('POST', '/api/users', { name: 'Grafis', email: 'g@x.co', pass: 'yonlongmodpas', access: [{ ch: tv, role: 'viewer' }] }); await J('POST', '/api/login', { email: 'g@x.co', pass: 'yonlongmodpas' });
const png = (w, h) => { const f = path.join(tmp, 'x.png'); spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=red:s=${w}x${h}`, '-frames:v', '1', f]); return fs.readFileSync(f); };

test('san pèsonalizasyon, aparans orijinal la pa chanje', () => { for (const ty of ['tv', 'rd']) { for (const l of [undefined, {}, { [ty]: {} }]) { assert.equal(panelCss(l, ty, false), `--ac:${ORIG[ty].ac};`); assert.equal(siteCss(l, {}, ty), `--ac:${ORIG[ty].ac};`); } } });
test('tout tèm yo lizib, klè kou fonse', () => {
  const v = (s, k) => new RegExp(`--${k}:(#[0-9a-f]{6})`).exec(s)?.[1];
  for (const t of THEMES) for (const ty of ['tv', 'rd']) for (const dk of [false, true]) { const s = panelCss({ [ty]: t }, ty, dk), w = `${t.id} ${ty} ${dk}`; for (const [a, b, m] of [['ink', 's1', 7], ['mu', 's2', 4.5], ['on', 'ac', 3.5], ['ton', 'top', 3.5], ['si', 'side', 4.5], ['lk', 's1', 4.5], ['er', 's1', 4.5]]) assert.ok(contrast(v(s, a), v(s, b)) >= m, `${w} ${a}/${b}`); if (dk) assert.ok(contrast(v(s, 'ac'), v(s, 's1')) >= 2.2, w + ' bouton'); }
});
test('sèlman administratè a chanje platfòm nan, epi yon moun ki gade sèlman pa chanje sit la', async () => {
  assert.equal((await J('PUT', '/api/mak', { look: {} })).s, 403); assert.equal((await J('GET', '/api/mak')).s, 403); assert.equal((await J('PUT', `/api/ch/${tv}/mak`, { look: {} })).s, 403); assert.equal((await J('GET', `/api/ch/${tv}/mak`)).s, 200); assert.equal((await J('GET', `/api/ch/${rd}/mak`)).s, 403); assert.equal((await J('PUT', `/api/ch/${tv}/mak/imaj`, png(9, 9))).s, 403); assert.equal((await mk()('PUT', '/api/me/ui', { ui: {} })).s, 401);
});
test('sèvè a kite sèlman sa li konnen, epi li refize sa ki pa bon', async () => {
  const p = (look) => A('PUT', '/api/mak', { look }); const r = await p({ tv: { ac: '#AABBCC', top: '', eval: 'x' }, piki: 1, ui: { tv: { o: ['live', 'live', 'pa/bon'] } } }); assert.deepEqual(r.b.look, { tv: { ac: '#aabbcc' }, ui: { tv: { o: ['live'] } } });
  for (const bad of [{ tv: { ac: 'red;background:url(x)' } }, { tv: { font: 'constructor' } }, { logo: '../../etc/passwd' }, { logo: 'logo-0123456789abcdef.png' }, { login: { pos: 'toString' } }]) assert.equal((await p(bad)).s, 400, JSON.stringify(bad));
  const c = (social) => A('PUT', `/api/ch/${tv}/mak`, { look: { social } }); assert.equal((await c({ facebook: 'facebook.com/a' })).b.look.social.facebook, 'https://facebook.com/a'); for (const x of ['javascript:alert(1)', 'data:text/html,x', 'x']) assert.equal((await c({ sit: x })).s, 400, x);
});
test('pibliye, ansyen vèsyon, ak orijinal la', async () => {
  await A('PUT', '/api/mak', { look: { tv: { ac: '#111111' } }, name: 'Limyè' }); await A('PUT', '/api/mak', { look: { tv: { ac: '#222222' } } }); let g = (await A('GET', '/api/mak')).b; assert.equal(g.name, 'Limyè'); const n = g.versions.length; assert.ok(n >= 2);
  const V = db.setting('mak_v'); V[0].t = 5; db.setting('mak_v', V); await A('PUT', '/api/mak', { look: {} }); g = (await A('GET', '/api/mak')).b; assert.deepEqual(g.look, {}); assert.equal((await mk()('GET', '/api/me')).b.brand.tv, ORIG.tv.ac);
  assert.equal((await A('POST', '/api/mak/tounen', { t: 5 })).b.look.tv.ac, '#111111'); assert.equal((await A('POST', '/api/mak/tounen', { t: 7 })).s, 404); for (let i = 0; i < 14; i++) await A('PUT', '/api/mak', { look: { tv: { ac: '#0000' + String(i).padStart(2, '0') } } }); assert.equal((await A('GET', '/api/mak')).b.versions.length, 10);
});
test('imaj yo, ikòn yo ak kopi sekou a', async () => {
  assert.equal((await A('PUT', '/api/mak/imaj/logo', Buffer.from('pa yon imaj'))).s, 400); assert.equal((await A('PUT', '/api/mak/imaj/lòt', png(9, 9))).s, 400);
  const icon = (await A('PUT', '/api/mak/imaj/icon', png(700, 600))).b.file, logo = (await A('PUT', '/api/mak/imaj/logo', png(1800, 300))).b.file; await A('PUT', '/api/mak', { look: { icon, logo } }); for (let i = 0; i < 60 && !mak.icon('d'); i++) await new Promise((r) => setTimeout(r, 100));
  const m = (await A('GET', '/aplikasyon/tv.json')).b; assert.deepEqual(m.icons.map((i) => i.purpose), ['any', 'any', 'maskable']); const h = (await A('GET', '/tv')).b; assert.match(h, /href="\/mak\/ikonc-/); assert.doesNotMatch(h, /%[A-Z]+%/); assert.equal((await A('GET', '/mak/..%2f..%2fx')).s, 404); assert.ok(mak.files().includes('mak/' + logo));
  await A('PUT', '/api/mak', { look: {} }); assert.match((await A('GET', '/tv')).b, /href="\/static\//);
});
test('chak moun gen pwòp meni li', async () => { assert.equal((await J('PUT', '/api/me/ui', { ui: { tv: { h: ['chat'] }, dtv: { a: ['kat', 'pa_la'] }, xx: 1 } })).s, 200); assert.deepEqual((await J('GET', '/api/me')).b.user.ui, { tv: { h: ['chat'] }, dtv: { a: ['kat'] } }); assert.equal((await A('GET', '/api/me')).b.user.ui, null); await J('PUT', '/api/me/ui', { ui: null }); assert.equal((await J('GET', '/api/me')).b.user.ui, null); });
test('yon nouvo blòk oswa paj pa janm pèdi', () => {
  const p = place(DASH.tv, { a: ['lyen'], h: ['kat'] }); assert.deepEqual(p, { a: ['lyen', 'bag', 'graf'], b: ['anten'], c: ['ore', 'rezo', 'sevis'], h: ['kat'] }); assert.deepEqual(place(SECT.rd, null).c, ['chen', 'pawol']);
  const N = [['A', 0, [['a1', ''], ['a2', '']]], ['B', 0, [['b1', '']]], ['C', 0, [['c1', '']]]]; assert.deepEqual(arrange(N, { o: ['b1', 'a2', 'a1'], h: ['a1'] }).map((g) => [g[0], g[2].map((i) => i[0])]), [['B', ['b1']], ['A', ['a2']], ['C', ['c1']]]); assert.deepEqual(arrange(N, { h: ['b1', 'c1'] }, ['c1']).map((g) => g[0]), ['A', 'C']);
});
test('apèsi a sèlman ka louvri nan yon ankadreman, epi sou menm sit la', async () => { assert.match((await A('GET', '/panel')).h.get('content-security-policy'), /frame-ancestors 'none'/); assert.match((await A('GET', '/panel?apesi')).h.get('content-security-policy'), /frame-ancestors 'self'/); });
test('efase yon chèn efase aparans li, epi player a swiv koulè li', async () => { await A('PUT', `/api/ch/${rd}/mak`, { look: { own: true, ac: '#0b7a86', pl: { hide: ['vote', 'lòt'] } } }); const c = (await mk()('GET', '/api/pub/ch/rasin')).b; assert.deepEqual(c.look.pl.hide, ['vote']); assert.match(embCss(c.brand.look, c.look, 'rd'), /--ac:#0b7a86/); assert.equal((await A('DELETE', `/api/ch/${rd}`, { confirm: 'Rasin' })).s, 200); assert.equal(db.get('SELECT 1 x FROM settings WHERE k=?', `mak_${rd}`), undefined); });
