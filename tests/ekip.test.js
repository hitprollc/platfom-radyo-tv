// Itilizatè ak wòl: dwa sou chak wout, envitasyon, dat limit, 2 etap obligatwa, istorik. Tout pase sou HTTP tout bon.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ekip-')); Object.assign(process.env, { DATA_DIR: tmp, RUN_DIR: path.join(tmp, 'run'), LOG: 'off' }); fs.mkdirSync(path.join(tmp, 'run'), { recursive: true });
const db = await import('../server/db.js'), ch = await import('../server/channels.js'), http = await import('../server/http.js'), dwa = await import('../server/dwa.js'), de = await import('../server/deetap.js'), { hash } = await import('../server/crypt.js');
for (const m of ['api', 'ekip', 'mak', 'banye', 'klip', 'vwa', 'siyal', 'soutit', 'deyo', 'vodlwen', 'envite', 'public']) await import(`../server/${m}.js`);
await new Promise((ok) => http.server.listen(0, '127.0.0.1', ok)); const B = `http://127.0.0.1:${http.server.address().port}`;
test.after(() => { http.server.close(); http.server.closeAllConnections(); fs.rmSync(tmp, { recursive: true, force: true }); setTimeout(() => process.exit(), 200).unref(); });

const rd = ch.createChannel({ type: 'rd', name: 'Rasin' }), tv = ch.createChannel({ type: 'tv', name: 'Kilti' }), R = rd.id ?? rd, T = tv.id ?? tv, P = await hash('yonlongmodpas');
const mk = () => { let ck = ''; return async (m, u, b) => { const r = await fetch(B + u, { method: m, headers: { 'x-req': '1', 'content-type': 'application/json', cookie: ck }, body: m === 'GET' ? undefined : JSON.stringify(b || {}) }), c = r.headers.get('set-cookie'); if (c) ck = c.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { s: r.status, b: j }; }; };
db.insert('users', { email: 'admin@x.co', name: 'Admin', pass: P, role: 'admin', created: 1 });
const A = mk(); assert.equal((await A('POST', '/api/login', { email: 'admin@x.co', pass: 'yonlongmodpas' })).s, 200);
const who = async (name, access, o = {}) => { const email = name + '@x.co', r = await A('POST', '/api/users', { name, email, access, pass: 'yonlongmodpas', ...o }); assert.equal(r.s, 200, JSON.stringify(r.b)); const f = mk(), l = await f('POST', '/api/login', { email, pass: 'yonlongmodpas' }); assert.equal(l.s, 200, JSON.stringify(l.b)); f.id = r.b.id; return f; };
const asRole = (role, c = R) => ({ admin: false, must2: false, access: new Map([[c, new Set(JSON.parse(db.get('SELECT perms FROM roles WHERE id=?', role).perms))]]) });
const pass = (u, r, c = R) => { try { http.gate(u, r.p.includes(':ch') ? c : undefined, r.opts); return true; } catch { return false; } };

test('chak wout pwoteje: san koneksyon, sou yon lòt chèn, oswa san bon dwa a, li fèmen', () => {
  const L = http.list().filter((r) => !r.opts.pub); assert.ok(L.length > 100);
  for (const r of L) {
    const d = r.m + ' ' + r.p, jes = asRole('manager'), gad = asRole('viewer');
    if (r.opts.can) for (const k of r.opts.can) assert.ok(dwa.KEYS.includes(k), d); if (Array.isArray(r.opts.see)) for (const k of r.opts.see) assert.ok(dwa.KEYS.includes(k), d);
    if (r.p.includes(':ch')) assert.equal(pass(jes, r, T), false, 'lòt chèn: ' + d);
    if (r.opts.admin) assert.equal(pass(jes, r), false, 'jesyonè pa administratè: ' + d); else assert.equal(pass(jes, r), true, 'jesyonè: ' + d);
    if (r.m !== 'GET' && !r.opts.me) assert.equal(pass(gad, r), false, 'li sèlman: ' + d); if (r.m === 'GET' && !r.opts.admin && r.p !== '/api/apikeys') assert.equal(pass(gad, r), true, 'li sèlman gade: ' + d);
    if (!r.opts.me) assert.equal(pass({ ...jes, must2: true }, r), false, 'san 2 etap: ' + d);
  }
});
test('yon wout san dwa pa ka egziste', () => { assert.throws(() => http.route('GET /api/x', {}, () => {})); assert.throws(() => http.route('POST /api/x', { see: true }, () => {})); });
test('kontab la wè rapò yo sèlman', async () => {
  const k = await who('kontab', [{ ch: R, role: 'kontab' }]), C = `/api/ch/${R}`; for (const u of ['/report', '/report.csv', '/audience', '/live', '']) assert.equal((await k('GET', C + u)).s, 200, u);
  for (const u of ['/media', '/chat', '/restreams', '/logs', '/djs', '/webhooks']) assert.equal((await k('GET', C + u)).s, 403, u); assert.equal((await k('GET', '/api/users')).s, 403); assert.equal((await k('GET', '/api/istwa')).s, 403); assert.equal((await k('GET', '/api/roles')).s, 403);
  const c = (await k('GET', C)).b; for (const x of ['keymain', 'keyback', 'keystudio', 'priv_pass']) assert.equal(c.cfg[x], undefined, x); assert.deepEqual(c.ok, []);
});
test('yon moun gen yon wòl diferan sou chak chèn', async () => {
  const m = await who('mari', [{ ch: R, role: 'manager' }, { ch: T, role: 'dj' }]); assert.equal((await m('PATCH', `/api/ch/${R}`, { descr: 'x' })).s, 200); assert.equal((await m('PATCH', `/api/ch/${T}`, { descr: 'x' })).s, 403);
  assert.equal((await m('POST', `/api/ch/${T}/chat`, { text: 'bonjou' })).s, 200); const L = (await m('GET', '/api/channels')).b; assert.ok(L.find((c) => c.id === R).can.includes('reglaj')); assert.ok(!L.find((c) => c.id === T).can.includes('reglaj'));
});
test('reglaj yo separe dwa pa dwa', async () => {
  const j = await who('jounalis', [{ ch: T, role: 'jounalis' }]), U = `/api/ch/${T}`; assert.equal((await j('PATCH', U, { cfg: { ticker: 'Nouvèl' } })).s, 200); assert.equal((await j('PATCH', U, { cfg: { fps: 60 } })).s, 403); assert.equal((await j('PATCH', U, { name: 'Lòt' })).s, 403); assert.equal((await j('PATCH', U, { cfg: { ticker: 'b', geo: 'deny' } })).s, 403);
  assert.equal((await j('GET', U)).b.cfg.ticker, 'Nouvèl', 'yon demann ki refize pa chanje anyen'); assert.equal((await j('GET', U)).b.cfg.keymain, undefined);
});
test('responsab piblisite pa ka manyen lòt playlist', async () => {
  const p = await who('pib', [{ ch: R, role: 'piblisite' }]), U = `/api/ch/${R}/playlists`, v = { name: 'Mizik', type: 'std' }, a = (await A('POST', U, v)).b.id; assert.equal((await p('POST', U, { ...v, name: 'x' })).s, 403);
  const r = await p('POST', U, { ...v, name: 'Pib', ad: true }); assert.equal(r.s, 200); assert.equal((await p('PATCH', `${U}/${r.b.id}`, { ad: false })).s, 403); assert.equal((await p('PATCH', `${U}/${a}`, { ad: true })).s, 403); assert.equal((await p('DELETE', `${U}/${a}`)).s, 403); assert.equal((await p('PUT', `${U}/${a}/items`, { ids: [] })).s, 403); assert.equal((await p('PUT', `${U}/${r.b.id}/items`, { ids: [] })).s, 200);
  const m = db.insert('media', { channel_id: R, title: 'S', file: 'x', status: 'ok', created: 1 }), M = `/api/ch/${R}/media/${m}`; assert.equal((await p('PATCH', M, { playlists: [a] })).s, 403); assert.equal((await p('PATCH', M, { playlists: [r.b.id] })).s, 200); assert.equal((await p('PUT', `/api/ch/${R}/upload?name=a.mp3&playlist=${a}`)).s, 403);
});
test('moderatè bloke; animatè bloke nan chat la sèlman', async () => { const d = await who('dj', [{ ch: R, role: 'dj' }]), U = `/api/ch/${R}/blocks`; assert.equal((await d('POST', U, { kind: 'chat', value: '1.2.3.4' })).s, 200); assert.equal((await d('POST', U, { kind: 'ip', value: '1.2.3.4' })).s, 403); const b = (await A('POST', U, { kind: 'ip', value: '5.6.7.8' })).b.id; assert.equal((await d('DELETE', `${U}/${b}`)).s, 403); assert.equal((await d('PATCH', `${U}/${b}`, { kind: 'chat' })).s, 403); });
test('wòl ou kreye: li pran efè touswit, epi li pa ka efase pandan l ap sèvi', async () => {
  const r = await A('POST', '/api/roles', { name: 'Tès', perms: ['rapo', 'envante'] }); assert.equal(r.s, 200); const u = await who('tes', [{ ch: R, role: r.b.id }]), U = `/api/ch/${R}/media`; assert.equal((await u('GET', U)).s, 403);
  assert.equal((await A('PATCH', '/api/roles/' + r.b.id, { perms: ['medya'] })).s, 200); assert.equal((await u('GET', U)).s, 200); assert.equal((await A('DELETE', '/api/roles/' + r.b.id)).s, 409); assert.equal((await A('DELETE', '/api/roles/manager')).s, 400); assert.equal((await A('POST', '/api/roles', { name: 'Vid', perms: ['envante'] })).s, 400);
  await A('PATCH', '/api/roles/viewer', { perms: ['reglaj'] }); assert.ok(!db.get(`SELECT perms FROM roles WHERE id='viewer'`).perms.includes('reglaj')); assert.equal((await A('POST', '/api/users', { name: 'z', email: 'z@x.co', access: [{ ch: R, role: 'admin' }] })).s, 400);
});
test('envitasyon: yon sèl fwa, 7 jou, epi modpas la se pa moun nan', async () => {
  const r = await A('POST', '/api/users', { name: 'Envite', email: 'env@x.co', access: [{ ch: R, role: 'dj' }] }), t = r.b.link.path.split('/').pop(), n = mk(); assert.equal((await n('POST', '/api/login', { email: 'env@x.co', pass: '' })).s, 401);
  assert.ok(!JSON.stringify(db.all('SELECT * FROM users')).includes(t), 'lyen an pa ekri nan baz la'); assert.equal((await n('POST', '/api/invite/check', { token: '' })).s, 404); const c = (await n('POST', '/api/invite/check', { token: t })).b; assert.equal(c.email, 'env@x.co'); assert.deepEqual(c.roles, ['Animatè, Rasin']);
  assert.equal((await n('POST', '/api/invite/accept', { token: t, pass: 'kout' })).s, 400); assert.equal((await n('POST', '/api/invite/accept', { token: t, pass: 'yonlòtmodpas' })).s, 200); assert.equal((await n('GET', '/api/channels')).b.length, 1); assert.equal((await n('POST', '/api/invite/accept', { token: t, pass: 'ankòyonfwa1' })).s, 404);
  const l = (await A('POST', `/api/users/${r.b.id}/invite`)).b.path.split('/').pop(); db.run('UPDATE users SET invite_exp=1 WHERE id=?', r.b.id); assert.equal((await n('POST', '/api/invite/check', { token: l })).s, 404);
});
test('aksè ki fini ak moun ki dekonekte', async () => {
  const u = await who('tan', [{ ch: R, role: 'dj' }]); const today = ch.local().date; await A('PATCH', '/api/users/' + u.id, { until: today }); assert.equal((await u('GET', '/api/channels')).s, 200, 'dènye jou a konte'); await A('PATCH', '/api/users/' + u.id, { until: '2020-01-01' }); assert.equal((await u('GET', '/api/channels')).s, 401); assert.equal((await u('POST', '/api/login', { email: 'tan@x.co', pass: 'yonlongmodpas' })).s, 403);
  await A('PATCH', '/api/users/' + u.id, { until: '' }); await u('POST', '/api/login', { email: 'tan@x.co', pass: 'yonlongmodpas' }); assert.equal((await u('GET', '/api/channels')).s, 200); assert.equal((await A('POST', `/api/users/${u.id}/out`)).s, 200); assert.equal((await u('GET', '/api/channels')).s, 401);
});
test('fòk toujou rete yon administratè', async () => { const id = db.get(`SELECT id FROM users WHERE email='admin@x.co'`).id; for (const b of [{ admin: false, access: [{ ch: R, role: 'dj' }] }, { enabled: false }, { until: '2030-01-01' }]) assert.equal((await A('PATCH', '/api/users/' + id, b)).s, 409); const r = await A('POST', '/api/users', { name: 'P', email: 'p@x.co', admin: true }); assert.equal((await A('DELETE', '/api/users/' + id)).s, 409, 'yon envite poko konte'); await A('DELETE', '/api/users/' + r.b.id); });
test('2 etap obligatwa pou yon wòl', async () => {
  const u = await who('tek', [{ ch: R, role: 'teknisyen' }]); await A('PATCH', '/api/roles/teknisyen', { two: true }); assert.equal((await u('GET', '/api/me')).b.user.must2, true); assert.equal((await u('GET', '/api/channels')).s, 403); assert.equal((await u('POST', `/api/ch/${R}/power`, { do: 'off' })).s, 403);
  const q = (await u('POST', '/api/me/2etap', { pass: 'yonlongmodpas' })).b; assert.equal((await u('POST', '/api/me/2etap/konfime', { code: de.code(q.secret, Math.floor(Date.now() / 30000)) })).s, 200); assert.equal((await u('GET', '/api/channels')).s, 200); assert.equal((await u('POST', '/api/me/2etap/etenn', { pass: 'yonlongmodpas' })).s, 403);
});
test('istorik: moun nan, anvan, apre, san sekrè', async () => {
  await A('PATCH', `/api/ch/${R}`, { cfg: { priv_on: true, priv_pass: 'sekretnet' } }); await A('PATCH', `/api/ch/${R}`, { cfg: { maxview: 77 } }); const L = (await A('GET', `/api/istwa?ch=${R}`)).b.rows; assert.ok(L[0].detail.some(([k, , b]) => k === 'maxview' && b === 77)); assert.equal(L[0].who, 'Admin'); assert.ok(L[1].detail.some((d) => d[0] === 'priv_pass' && d.length === 1));
  const all = JSON.stringify(db.all('SELECT * FROM istwa')); assert.ok(!all.includes('sekretnet')); assert.ok(!all.includes('yonlongmodpas')); assert.ok(!/(POST|PATCH|PUT|DELETE) \/api/.test(all), 'chak aksyon gen yon fraz'); const j = db.get(`SELECT id FROM users WHERE email='jounalis@x.co'`).id, M = (await A('GET', '/api/istwa?user=' + j)).b.rows; assert.ok(M.length && M.every((r) => r.user_id === j)); assert.equal((await A('GET', '/api/istwa.csv')).s, 200); assert.ok((await A('GET', '/api/istwa?q=50%25')).b.rows.length === 0);
});
test('chak wout ki chanje yon bagay gen yon fraz pou istorik la', () => { const S = ['server/api.js', 'server/ekip.js', 'server/mak.js'].map((f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n'); for (const r of http.list()) if (r.m !== 'GET' && !r.opts.pub && r.opts.n === undefined && !/:ch\/(playlists|schedule|djs|outputs|restreams|episodes|blocks|webhooks)(\/:id)?$/.test(r.p)) { const i = S.indexOf(`'${r.m} ${r.p}'`); assert.ok(i >= 0 && S.slice(i, S.indexOf('\nroute(', i) + 1 || undefined).includes('audit(cx'), r.m + ' ' + r.p); } });
