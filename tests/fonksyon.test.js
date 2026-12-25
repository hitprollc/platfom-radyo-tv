// Nouvo fonksyon app la: règ, kòmand, ijans, chat, kamera telefòn, lyen siyen. Dwa yo sitou.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fonk-')); fs.mkdirSync(path.join(tmp, 'run'), { recursive: true });
Object.assign(process.env, { DATA_DIR: tmp, RUN_DIR: path.join(tmp, 'run'), LOG: 'off', BOTS: 'off' });
const db = await import('../server/db.js'), ch = await import('../server/channels.js'), http = await import('../server/http.js'), { hash } = await import('../server/crypt.js');
for (const m of ['api', 'ekip', 'mak', 'banye', 'klip', 'vwa', 'siyal', 'soutit', 'deyo', 'vodlwen', 'envite', 'public', 'koule', 'v1', 'mesaj', 'app', 'rejis']) await import(`../server/${m}.js`);
const siyen = await import('../server/siyen.js'), kamera = await import('../server/kamera.js'), reg = await import('../server/reg.js'), kom = await import('../server/komand.js'); await import('../server/chatekip.js'); await import('../server/ijans.js');
await new Promise((ok) => http.server.listen(0, '127.0.0.1', ok)); const B = `http://127.0.0.1:${http.server.address().port}`;
test.after(() => { http.server.close(); http.server.closeAllConnections(); setTimeout(() => { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(); }, 200).unref(); });

const mk = (o) => { const c = ch.createChannel(o); return c.id ?? c; }, R = mk({ type: 'rd', name: 'Rasin FM' }), T = mk({ type: 'tv', name: 'Kilti TV' }), P = await hash('yonlongmodpas');
const user = (name, role = 'user') => db.insert('users', { email: `${name}@x.co`, name, pass: P, role, created: 1 }); user('admin', 'admin'); const jan = user('jan'), mari = user('mari'); db.insert('access', { user_id: jan, channel_id: R, role: 'manager' }); db.insert('access', { user_id: mari, channel_id: T, role: 'viewer' });
const login = async (n) => { const r = await fetch(B + '/api/login', { method: 'POST', headers: { 'x-req': '1', 'content-type': 'application/json' }, body: JSON.stringify({ email: `${n}@x.co`, pass: 'yonlongmodpas' }) }); assert.equal(r.status, 200, await r.clone().text()); const h = { 'x-req': '1', cookie: r.headers.get('set-cookie').split(';')[0] }; return async (m, u, b) => { const x = await fetch(B + '/api' + u, { method: m, headers: { ...h, ...(b && { 'content-type': 'application/json' }) }, body: b && JSON.stringify(b) }), t = await x.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { s: x.status, b: j }; }; };
const A = await login('admin'), J = await login('jan'), M = await login('mari'), pub = async (m, u, b) => { const raw = Buffer.isBuffer(b), r = await fetch(B + '/api/pub' + u, { method: m, headers: b && !raw ? { 'content-type': 'application/json' } : {}, body: raw ? b : b && JSON.stringify(b) }); return { s: r.status, b: await r.json().catch(() => null) }; };

test('lyen siyen: li pa ka chanje, epi li fini', () => {
  const t = siyen.put({ m: 'a/b.mp4', t: 'video/mp4' }).split('/').pop(); assert.equal(siyen.open(t).m, 'a/b.mp4'); const [b, s] = t.split('.'), f = Buffer.from(JSON.stringify(['../sekrè', '', 'x', 9e9])).toString('base64url'); assert.equal(siyen.open(`${f}.${s}`), null); assert.equal(siyen.open(b), null); assert.equal(siyen.open(b + '.' + s.slice(1)), null);
  const now = Date.now; Date.now = () => now() + 3 * 3600e3; try { assert.equal(siyen.open(t), null); } finally { Date.now = now; }
});

test('kòmand: chak lang jwenn menm aksyon an, epi li pa janm fè l poukont li', () => {
  const U = { id: 1, admin: true, name: 'A' }, go = (x, here) => kom.parse(U, x, here);
  for (const x of ['relanse Rasin FM', 'relance Rasin FM', 'restart Rasin FM', 'reinicia Rasin FM', 'relanse rasin èfèm']) { const r = go(x, x.includes('èfèm') ? R : 0); assert.deepEqual([r.call.path, r.call.body, r.risk], [`/channels/${R}/power`, { do: 'restart' }, true], x); }
  assert.deepEqual(go('koupe dènye dis minit yo sou Kilti TV').call, { method: 'POST', path: `/channels/${T}/clips/live`, body: { min: 10 } }); assert.equal(go('koupe dènye 200 minit yo', T).call.body.min, 60); assert.equal(go('bann nouvèl: Bon fèt pou tout moun', T).call.body.cfg.ticker, 'Bon fèt pou tout moun'); assert.equal(go('retire logo a', T).call.body.cfg.logo_on, false);
  assert.match(go('konbyen moun k ap koute Rasin FM').say, /Rasin FM: 0/); assert.equal(go('konbyen moun k ap koute Rasin FM').call, undefined); assert.equal(go('bonjou', T), null); assert.ok(go('relanse').ask.length === 2, 'san chèn, li mande kilès');
});
test('kòmand: yon moun jwenn sèlman chèn li gen dwa sou yo', async () => { const r = await J('POST', '/komand', { text: 'relanse Kilti TV' }); assert.equal(r.s, 200); assert.ok(!r.b.call || r.b.call.path === `/channels/${R}/power`); assert.ok(!r.b.say.includes('Kilti')); });

test('règ: sèlman sa ki bon antre, epi yon règ pa ka fè plis pase moun ki fè l la', async () => {
  const add = (who, c, b) => who('POST', `/ch/${c}/rules`, { name: 'Tès', trig: { t: 'crash' }, acts: [{ a: 'tell', text: '{chèn} tonbe' }], ...b }), id = (await add(A, R)).b.id; assert.ok(id);
  for (const b of [{ trig: { t: 'anyen' } }, { acts: [] }, { acts: [{ a: 'rm' }] }, { acts: [{ a: 'constructor' }] }, { acts: [{ a: 'clip' }] }, { trig: { t: 'time', at: 5000 } }, { acts: [{ a: 'play', id: 999 }] }, { name: ' ' }]) assert.equal((await add(A, R, b)).s, 400, JSON.stringify(b));
  assert.equal((await add(J, T)).s, 403); assert.notEqual((await add(M, T)).s, 200, 'moun ki ka gade sèlman'); assert.equal((await J('GET', '/rules')).b.every((r) => r.ch === R), true);
  const r = await reg.fireRule(db.get('SELECT * FROM rules WHERE id=?', id)); assert.equal(r.ok, true, r.err); assert.equal((await A('GET', '/team/chat')).b.items.at(-1).text, 'Rasin FM tonbe');
  // Jan fè yon règ, apre sa li pèdi aksè li: règ la pa mache ankò.
  const own = (await add(J, R, { acts: [{ a: 'off' }] })).b.id; assert.ok(own); db.run('DELETE FROM access WHERE user_id=? AND channel_id=?', jan, R); const x = await reg.fireRule(db.get('SELECT * FROM rules WHERE id=?', own)); assert.equal(x.ok, false); db.insert('access', { user_id: jan, channel_id: R, role: 'manager' });
  const seen = (await A('GET', '/rules')).b.find((z) => z.id === id); assert.equal(seen.runs, 1); assert.equal((await A('DELETE', `/ch/${R}/rules/${id}`)).s, 200);
});

test('ijans: sèlman sou chèn moun nan gen dwa fè live', async () => {
  for (const c of [R, T]) db.run('UPDATE channels SET enabled=0 WHERE id=?', c); assert.equal((await J('POST', '/ijans', { text: 'Siklòn', chs: [R, T] })).s, 400); assert.notEqual((await M('POST', '/ijans', { text: 'Siklòn', chs: [T] })).s, 200); assert.equal((await A('POST', '/ijans', { text: ' ', chs: [T] })).s, 400);
  const r = await A('POST', '/ijans', { text: 'Siklòn ap apwoche', chs: [R, T], min: 15 }); assert.equal(r.s, 200, JSON.stringify(r.b)); assert.equal((await J('POST', '/ijans', { text: 'Lòt', chs: [R] })).s, 403, 'li pa ka retire l sou yon chèn ki pa pou li'); assert.equal((await J('DELETE', '/ijans')).s, 403); assert.equal((await A('GET', '/ijans')).b.on.text, 'Siklòn ap apwoche');
  assert.equal((await A('DELETE', '/ijans')).s, 200); assert.equal((await A('GET', '/ijans')).b.on ?? null, null); for (const c of [R, T]) db.run('UPDATE channels SET enabled=1 WHERE id=?', c);
});

test('chat ekip la: yon moun efase pwòp mesaj li sèlman', async () => {
  const m = (await J('POST', '/team/chat', { text: '  Bonjou <b>ekip</b> ' })).b; assert.equal(m.text, 'Bonjou <b>ekip</b>'); assert.equal(m.me, true); assert.equal((await M('GET', '/team/chat')).b.items.at(-1).me, false); assert.equal((await M('DELETE', '/team/chat/' + m.id)).s, 403); assert.equal((await J('DELETE', '/team/chat/' + m.id)).s, 200); assert.equal((await J('POST', '/team/chat', { text: ' ' })).s, 400); assert.equal((await pub('GET', '/../team/chat')).s, 401);
});

test('kamera telefòn: kòd la, moso yo, ak sa ki manke', async () => {
  assert.notEqual((await J('POST', `/ch/${T}/kamera`, {})).s, 200); const k = (await A('POST', `/ch/${T}/kamera`, { url: 'https://live.egzanp.com' })).b, tok = k.link.split('/').pop(); assert.match(k.link, /^https:\/\/live\.egzanp\.com\/kamera\//); assert.equal((await pub('GET', '/kamera/' + tok)).b.name, 'Kilti TV'); assert.equal((await pub('GET', '/kamera/' + tok.replace(/^\d+/, R))).s, 404, 'kòd la mache pou yon sèl chèn');
  const s = (await pub('POST', '/kamera/' + tok, { name: 'Foul la' })).b; assert.equal(s.slot, 'kam1'); assert.equal((await pub('POST', `/voye/${s.id}?k=move`, {})).s, 404); assert.equal((await pub('PUT', `/voye/${s.id}/0/1?k=${s.k}`, Buffer.from('moso 1'))).s, 200); const r = (await pub('POST', `/voye/${s.id}?k=${s.k}`, { segs: { 0: 3 }, bat: 500 })).b; assert.deepEqual(r.missing, [[0, 0], [0, 2]]); assert.equal((await pub('PUT', `/voye/${s.id}/0/${encodeURIComponent('../../x')}?k=${s.k}`, Buffer.from('x'))).s, 400);
  // Fèmen kòd yo: lyen an mouri, epi telefòn envite yo soti.
  assert.equal((await A('DELETE', `/ch/${T}/kamera`)).s, 200); assert.equal((await pub('GET', '/kamera/' + tok)).s, 404); assert.equal(kamera.cams(T).length, 0); assert.equal((await pub('POST', `/voye/${s.id}?k=${s.k}`, {})).b.out, true);
});
