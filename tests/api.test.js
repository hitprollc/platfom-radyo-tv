// API jesyon /api/v1: chak fonksyon la, kle yo pa ka depase dwa yo, lo, tablo, evènman ak webhook ki eseye ankò. Tout pase sou HTTP tout bon.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import nodeHttp from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'api-')); Object.assign(process.env, { DATA_DIR: tmp, RUN_DIR: path.join(tmp, 'run'), LOG: 'off', ALLOW_PRIVATE_HOOKS: '1' }); fs.mkdirSync(path.join(tmp, 'run'), { recursive: true });
const db = await import('../server/db.js'), ch = await import('../server/channels.js'), http = await import('../server/http.js'), { DICT } = await import('../server/lang.js'), { hash, sha } = await import('../server/crypt.js'), hooks = await import('../server/hooks.js');
for (const m of ['api', 'ekip', 'mak', 'banye', 'klip', 'vwa', 'siyal', 'soutit', 'deyo', 'vodlwen', 'envite', 'public', 'koule', 'v1', 'mesaj', 'app', 'siyen', 'rejis', 'kamera', 'reg', 'chatekip', 'ijans', 'komand']) await import(`../server/${m}.js`);
const { V1, SKIP, text } = await import('../server/v1.js'), koule = await import('../server/koule.js');
await new Promise((ok) => http.server.listen(0, '127.0.0.1', ok)); const B = `http://127.0.0.1:${http.server.address().port}`;
test.after(() => { http.server.close(); http.server.closeAllConnections(); fs.rmSync(tmp, { recursive: true, force: true }); setTimeout(() => process.exit(), 200).unref(); });

const rd = ch.createChannel({ type: 'rd', name: 'Rasin' }), tv = ch.createChannel({ type: 'tv', name: 'Kilti' }), R = rd.id ?? rd, T = tv.id ?? tv, SR = ch.channel(R).slug, ST = ch.channel(T).slug, P = await hash('yonlongmodpas');
const uid = db.insert('users', { email: 'admin@x.co', name: 'Admin', pass: P, role: 'admin', created: 1 });
const call = async (h, m, u, b) => { const r = await fetch(B + u, { method: m, headers: { ...h, ...(b && { 'content-type': 'application/json' }) }, body: b && JSON.stringify(b) }), t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { s: r.status, b: j, h: r.headers }; };
const login = async (email) => { const r = await call({ 'x-req': '1' }, 'POST', '/api/login', { email, pass: 'yonlongmodpas' }); assert.equal(r.s, 200); return { 'x-req': '1', cookie: r.h.get('set-cookie').split(';')[0] }; };
const A = await login('admin@x.co'), key = async (o, who = A) => { const r = await call(who, 'POST', '/api/apikeys', { name: 'k', perms: ['sistem'], ...o }); assert.equal(r.s, 200, JSON.stringify(r.b)); const h = { authorization: 'Bearer ' + r.b.key }, f = (m, u, b) => call(h, m, '/api/v1' + u, b); f.id = db.get('SELECT id FROM apikeys WHERE hash=?', sha(r.b.key)).id; f.key = r.b.key; return f; };

test('chak fonksyon sistèm nan nan API a, ak tradiksyon li', () => {
  const have = new Set(http.list().map((r) => r.m + ' ' + r.p)), used = new Set(V1.map((e) => e.to)); for (const e of V1) assert.ok(have.has(e.to), 'pa gen wout: ' + e.to);
  assert.deepEqual([...have].filter((k) => k.includes(' /api/') && !used.has(k) && !SKIP.some((x) => x.test(k))), [], 'Mete wout sa yo nan CAT (server/v1.js)');
  assert.equal(new Set(V1.map((e) => e.m + e.p)).size, V1.length); for (const e of V1) for (const x of [e.g, e.x]) for (const l of ['fr', 'en', 'es']) assert.ok(Object.hasOwn(DICT[l], 'server/' + x) || Object.hasOwn(DICT[l], x), `${l}: ${x}`);
});
test('kle: adrès kout, erè ak kòd, metòd ki pa bon', async () => {
  const k = await key(); assert.equal((await k('GET', '')).b.key.name, 'k'); assert.equal((await k('GET', '/channels')).b.length, 2); assert.equal((await k('GET', '/channels/' + SR)).b.id, R); assert.equal((await k('GET', '/channels/' + T)).b.slug, ST);
  assert.equal((await k('GET', '/channels/pagen')).s, 404); assert.deepEqual([(await k('GET', '/nope')).b.code, (await k('PUT', '/channels')).b.code], ['not_found', 'method_not_allowed']); assert.equal((await call({}, 'GET', '/api/v1')).s, 401); assert.equal((await call({ authorization: 'Bearer pk_fo' }, 'GET', '/api/v1')).b.code, 'unauthorized');
  assert.equal((await call({ cookie: A.cookie }, 'POST', '/api/v1/backups')).s, 403, 'yon lòt sit pa ka sèvi ak sesyon an');
});
test('yon kle pa janm depase dwa li, ni chèn li', async () => {
  const k = await key({ perms: ['playlist'], chs: [R] }); assert.deepEqual((await k('GET', '/channels')).b.map((c) => c.id), [R]); assert.equal((await k('GET', '/channels/' + ST)).s, 403);
  const p = await k('POST', `/channels/${SR}/playlists`, { name: 'API', type: 'std' }); assert.equal(p.s, 200, JSON.stringify(p.b)); assert.equal((await k('POST', `/channels/${ST}/playlists`, { name: 'x', type: 'std' })).s, 403);
  for (const [m, u] of [['POST', `/channels/${SR}/power`], ['GET', '/users'], ['GET', '/backups'], ['PATCH', '/settings'], ['GET', '/audit']]) assert.equal((await k(m, u, m === 'GET' ? undefined : {})).s, 403, m + u);
  assert.equal((await call(A, 'GET', '/api/istwa')).b.rows[0].via, 'API: k');
});
test('yon moun pa ka bay yon kle plis pase sa li genyen, epi yon kle pa ka fè lòt kle', async () => {
  await call(A, 'POST', '/api/users', { name: 'jan', email: 'jan@x.co', access: [{ ch: R, role: 'manager' }], pass: 'yonlongmodpas' }); const J = await login('jan@x.co'), bad = (o) => call(J, 'POST', '/api/apikeys', { name: 'z', ...o });
  assert.equal((await bad({ perms: ['sistem'] })).s, 403); assert.equal((await bad({ perms: ['live'], chs: [T] })).s, 400); assert.equal((await bad({ perms: [] })).s, 400); assert.equal((await bad({ perms: ['nenpòt'] })).s, 403);
  const k = await key({ perms: ['live', 'api'] }, J); assert.equal((await k('GET', '/channels')).b.length, 1); assert.equal((await call({ authorization: 'Bearer ' + k.key }, 'POST', '/api/apikeys', { name: 'y', perms: ['live'] })).s, 403);
  assert.equal((await call(J, 'GET', '/api/apikeys')).b.length, 1); assert.ok((await call(A, 'GET', '/api/apikeys')).b.length > 1); const other = await key(); assert.equal((await call(J, 'DELETE', '/api/apikeys/' + other.id)).s, 404);
  assert.equal((await call(A, 'PATCH', '/api/apikeys/' + k.id, { danger: true })).s, 403); assert.equal((await call(A, 'PATCH', '/api/apikeys/' + k.id, { enabled: false })).s, 200); assert.equal((await k('GET', '/channels')).s, 401);
});
test('aksyon danjere, dat, IP ak limit', async () => {
  const k = await key(); assert.equal((await k('DELETE', '/channels/' + ST, { confirm: 'Kilti' })).s, 403); assert.ok(ch.channel(T));
  const d = await key({ danger: true }), x = ch.createChannel({ type: 'tv', name: 'Jete' }); assert.equal((await d('DELETE', '/channels/' + (x.id ?? x), { confirm: 'Jete' })).s, 200);
  const old = await key({ until: '2020-01-01' }); assert.equal((await old('GET', '')).s, 401); const ip = await key({ ips: '203.0.113.0/24' }); assert.equal((await ip('GET', '')).s, 401); const ok = await key({ ips: '127.0.0.0/8, ::1' }); assert.equal((await ok('GET', '')).s, 200);
  for (const o of [{ ips: 'abc' }, { ips: '10.0.0.0/40' }, { until: 'demen' }, { rate: 0 }, { perms: ['sistem'], chs: [R] }]) assert.equal((await call(A, 'POST', '/api/apikeys', { name: 'k', perms: ['sistem'], ...o })).s, 400, JSON.stringify(o));
  const l = await key({ rate: 3 }); let r; for (let i = 0; i < 3; i++) r = await l('GET', ''); assert.equal(r.h.get('x-ratelimit-remaining'), '0'); r = await l('GET', ''); assert.deepEqual([r.s, r.b.code], [429, 'rate_limited']); assert.ok(+r.h.get('retry-after') > 0);
});
test('kòmand pa lo: chak aksyon gen pwòp dwa li', async () => {
  const k = await key({ perms: ['playlist', 'gade'], chs: [R] }), ops = [{ method: 'POST', path: `/channels/${SR}/playlists`, body: { name: 'Lo', type: 'std' } }, { method: 'GET', path: '/users' }, { path: '/nope' }, { method: 'POST', path: '/batch', body: {} }, { method: 'PUT', path: `/channels/${SR}/upload` }, { path: `/channels/${SR}/playlists` }];
  let r = await k('POST', '/batch', { ops }); assert.equal(r.s, 200, JSON.stringify(r.b)); assert.deepEqual(r.b.results.map((x) => x.status), [200, 403, 404, 400, 400, 200]); assert.ok(r.b.results[5].data.some((p) => p.name === 'Lo')); assert.deepEqual([r.b.ok, r.b.done, r.b.failed], [false, 2, 4]);
  r = await k('POST', '/batch', { ops, stop_on_error: true }); assert.deepEqual([r.b.results.length, r.b.skipped], [2, 4]); assert.equal((await k('POST', '/batch', { ops: Array(101).fill({ path: '/' }) })).s, 400);
  const n = await key(); assert.equal((await n('POST', '/batch', { ops: [{ method: 'DELETE', path: '/channels/' + ST, body: { confirm: 'Kilti' } }] })).b.results[0].status, 403);
});
test('tablo pou tèminal la, OpenAPI, ak zouti a', async () => {
  const q = (s) => new URLSearchParams(s); assert.equal(text([{ a: 1, b: 'x' }, { a: 22, b: true }], q('')), 'A   B\n1   x\n22  +\n'); assert.equal(text({ a: 1, L: [{ z: 5 }] }, q('pick=L')), 'Z\n5\n'); assert.equal(text([], q('')), '-\n'); assert.equal(text({ a: '\u001b[31m' }, q('')), 'a   [31m\n');
  const k = await key(), o = (await k('GET', '/openapi.json')).b; assert.equal(Object.values(o.paths).reduce((a, p) => a + Object.keys(p).length, 0), V1.length);
  const f = path.join(tmp, 'platfom'); fs.writeFileSync(f, await (await fetch(B + '/zouti/platfom')).text()); const env = { ...process.env, PLATFOM_CONF: path.join(tmp, 'c.conf') }, sh = (...a) => new Promise((ok) => execFile('sh', [f, ...a], { env }, (e, so, se) => ok({ c: e?.code || 0, so, se })));
  assert.equal((await sh('chèn')).c, 1); assert.match((await sh('konfig', B, k.key)).so, /OK/); assert.equal(fs.statSync(env.PLATFOM_CONF).mode & 0o777, 0o600); assert.match((await sh('chèn')).so, new RegExp(SR)); const no = await sh('chèn', 'relanse', 'pagen'); assert.equal(no.c, 1); assert.match(no.se, /404/);
  assert.match((await sh('api', 'POST', `/channels/${SR}/playlists`, JSON.stringify({ name: "Sa'k pase \"wi\"", type: 'std' }))).so, /id|ok/); assert.ok((await k('GET', `/channels/${SR}/playlists`)).b.some((p) => p.name === 'Sa\'k pase "wi"'));
});
test('evènman: an dirèk, repran kote l te ye, epi selon dwa yo', async () => {
  const k = await key({ perms: ['gade'], chs: [R] }); hooks.fire(R, 'live', { on: true, dj: 'Tidjo' }); const from = db.get('SELECT MAX(id) n FROM evt').n - 1;
  const c = new AbortController(), r = await fetch(`${B}/api/v1/events?after=${from}`, { headers: { authorization: 'Bearer ' + k.key }, signal: c.signal }); let s = ''; const rd2 = (async () => { try { for await (const x of r.body) s += Buffer.from(x); } catch { /* fèmen */ } })();
  hooks.fire(T, 'live', { on: true, dj: 'Lòt' }); hooks.fire(null, 'backup', { on: false }); koule.disk(95); koule.disk(96); hooks.fire(R, 'song', { title: 'Nouvo' }); await new Promise((ok) => setTimeout(ok, 150)); c.abort(); await rd2;
  assert.match(s, /event: live\ndata: .*Tidjo/); assert.match(s, /Nouvo/); assert.doesNotMatch(s, /Lòt|backup|disk/); const a = await key(), H = (await a('GET', '/events/history?types=disk,backup')).b; assert.deepEqual(H.map((e) => e.type), ['backup', 'disk']); assert.equal((await k('GET', '/events/history?types=disk')).b.length, 0);
});
test('webhook: li eseye ankò lè sit la tonbe, epi li sispann', async () => {
  let n = 0, code = 500; const ids = new Set(), S = nodeHttp.createServer((q, r) => { n++; ids.add(q.headers['x-event-id']); r.statusCode = code; r.end(); }); await new Promise((ok) => S.listen(0, '127.0.0.1', ok)); const wait = async (f) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((ok) => setTimeout(ok, 20)); assert.ok(f()); }, Q = () => db.all('SELECT * FROM hookq');
  db.insert('webhooks', { channel_id: R, name: 'w', url: `http://127.0.0.1:${S.address().port}/`, events: 'live', secret: 's', enabled: 1 });
  hooks.fire(R, 'live', { on: true }); await wait(() => Q().length === 1); await hooks.retry(); assert.equal(n, 1, 'twò bonè'); await hooks.retry(db.now() + 20); assert.equal(n, 2); code = 200; await hooks.retry(db.now() + 90000); assert.equal(Q().length, 0); assert.equal(n, 3); assert.equal(ids.size, 1);
  code = 500; hooks.fire(R, 'live', { on: false }); await wait(() => Q().length === 1); for (let i = 0; i < 9; i++) await hooks.retry(db.now() + 90000); assert.equal(Q().length, 0); assert.equal(n, 3 + 6); code = 400; hooks.fire(R, 'live', { on: true }); await wait(() => n === 10); assert.equal(Q().length, 0); S.close();
});
test('jounal: chak demann yon kle', async () => { const k = await key({ name: 'jounal' }); await k('GET', '/channels'); await k('GET', '/nope'); await new Promise((ok) => setTimeout(ok, 50)); const L = (await call(A, 'GET', '/api/kle-jounal')).b.filter((r) => r.key_name === 'jounal'); assert.deepEqual(L.map((r) => r.status), [404, 200]); assert.ok(!JSON.stringify(L).includes(k.key)); assert.equal((await k('GET', '/../kle-jounal')).s, 403); });
test('limit espas la pa janm depase plas ki lib sou disk la, epi gid 3 etap la swiv sa ki fèt', async () => {
  const c = ch.createChannel({ type: 'tv', name: 'Gid' }), G = c.id ?? c, live = async () => (await call(A, 'GET', `/api/ch/${G}/live`)).b, s = fs.statfsSync(tmp);
  db.run('UPDATE channels SET cfg=json_set(cfg,?,?) WHERE id=?', '$.diskgb', 100000, G); let L = await live();
  assert.ok(L.diskmax > 0 && L.diskmax <= s.bavail * s.bsize, 'limit la ' + L.diskmax); assert.deepEqual(L.start, { media: 0, work: 0, live: false });
  db.run('UPDATE channels SET cfg=json_set(cfg,?,?) WHERE id=?', '$.diskgb', 1, G); assert.equal((await live()).diskmax, 1e9);
  db.insert('history', { channel_id: G, title: 'An dirèk', src: 'live', started: 1 }); assert.equal((await live()).start.live, true);
});
