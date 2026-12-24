// Tès fonksyon 0.5.0 yo: vòt, vwa ant chante, retou dèyè, tit sou videyo radyo a.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'platfom-')); process.env.DATA_DIR = tmp;
const db = await import('../server/db.js'), ch = await import('../server/channels.js'), pick = await import('../server/picker.js'), retou = await import('../server/retou.js'), rv = await import('../server/radvid.js');
test.after(() => { fs.rmSync(tmp, { recursive: true, force: true }); setTimeout(() => process.exit(), 50).unref(); });
const made = ch.createChannel({ type: 'rd', name: 'Rasin FM' }), id = made.id ?? made;
const song = (title, pl) => { const m = db.insert('media', { channel_id: id, title, artist: title, file: 'x', duration: 200, status: 'ok', created: 1 }); if (pl) db.insert('playlist_items', { playlist_id: pl, media_id: m, pos: m }); return m; };

test('vwa ant chante: li tonbe egzakteman kote moun nan chwazi a', () => {
  const [a, b, c, v, w, z] = ['a', 'b', 'c', 'v', 'w', 'z'].map((t) => song(t)); for (const [i, m] of [a, b, c].entries()) db.insert('queue', { channel_id: id, media_id: m, src: 'playlist', pos: i + 1 });
  const ids = () => pick.listQueue(id).map((q) => q.id ?? q.media_id), q = () => pick.listQueue(id);
  assert.ok(pick.addAfter(id, v, q()[1].qid)); assert.deepEqual(ids(), [a, b, v, c]); assert.ok(pick.addAfter(id, w, 0)); assert.deepEqual(ids(), [w, a, b, v, c]); assert.ok(pick.addAfter(id, z, q().at(-1).qid)); assert.deepEqual(ids(), [w, a, b, v, c, z]);
  assert.equal(pick.addAfter(id, z, 99999), false); db.run('DELETE FROM queue');
});
test('vòt: AutoDJ a jwe sa yo renmen pi souvan, sa yo pa renmen mwens', () => {
  const pl = db.insert('playlists', { channel_id: id, name: 'P', ordering: 'shuffle' }), S = [...'123456'].map((t) => song('t' + t, pl));
  for (let i = 0; i < 4; i++) { db.insert('votes', { media_id: S[0], who: 'k' + i, v: 1, t: 1 }); db.insert('votes', { media_id: S[1], who: 'k' + i, v: -1, t: 1 }); }
  const n = {}, C = ch.saveCfg(id, { nosong: 0, noartist: 0 }); for (let i = 0; i < 1400; i++) { const m = pick.pickFrom(db.get('SELECT * FROM playlists WHERE id=?', pl), C.cfg, [], 1.8e9 + i * 200).id; n[m] = (n[m] || 0) + 1; }
  const mid = (n[S[2]] + n[S[3]] + n[S[4]] + n[S[5]]) / 4; assert.ok(n[S[0]] > mid * 1.5, JSON.stringify(n)); assert.ok((n[S[1]] || 0) < mid * .7, JSON.stringify(n));
});
test('retou dèyè: li moso yo, kenbe fennèt la, efase rès la', () => {
  const src = path.join(tmp, 'src'); fs.mkdirSync(src); const seg = (n) => `s-${n}.ts`, lis = (a, b) => { let s = '#EXTM3U\n'; for (let i = a; i < b; i++) { fs.writeFileSync(path.join(src, seg(i)), 'x'); s += `#EXT-X-PROGRAM-DATE-TIME:${new Date(1.8e12 + i * 4000).toISOString()}\n#EXTINF:4.000,\n${seg(i)}\n`; } fs.writeFileSync(path.join(src, 'index.m3u8'), s); };
  assert.equal(retou.playlist(9), null); lis(0, 6); retou.sweep(9, src, 1); retou.sweep(9, src, 1); assert.equal(retou.span(9), 24); for (let i = 6; i < 1000; i += 6) { lis(i, i + 6); retou.sweep(9, src, 1); }
  assert.ok(Math.abs(retou.span(9) - 3600) <= 8, String(retou.span(9))); const p = retou.playlist(9); assert.match(p, /MEDIA-SEQUENCE:\d{2,}/); assert.equal(p.match(/#EXTINF/g).length, retou.span(9) / 4); assert.equal(retou.last(9, 20).length, 5); retou.drop(9); assert.equal(retou.span(9), 0);
});
test('tit long sou videyo radyo a rete sou de liy', () => { assert.equal(rv.wrap('Konpa Maten', 24), 'Konpa Maten'); const L = rv.wrap('Yon tit chante ki long anpil anpil pou l ta ka antre sou yon sèl liy', 24).split('\n'); assert.equal(L.length, 2); assert.ok(L.every((x) => x.length <= 26)); assert.ok(L[1].endsWith('…')); });
const sy = await import('../server/siyal.js'), rad = await import('../server/radio.js'), hk = await import('../server/hooks.js'), pub = await import('../server/channels.js');
test('wou lè a: swiv etap yo, rekòmanse chak è, sote etap vid', () => {
  const c = ch.createChannel({ type: 'rd', name: 'Wou' }).id, mk = (n, k, ad) => { const p = db.insert('playlists', { channel_id: c, name: n, ordering: 'seq', ad: ad ? 1 : 0 }); for (let i = 0; i < k; i++) db.insert('playlist_items', { playlist_id: p, media_id: db.insert('media', { channel_id: c, title: n + i, file: 'x', duration: 200, status: 'ok', created: 1 }), pos: i }); return p; };
  const a = mk('chante', 9), j = mk('jingle', 2, 1), v = mk('vid', 0), t0 = Date.UTC(2026, 11, 7, 17) / 1000, C = pub.channel(c);
  db.insert('clocks', { channel_id: c, name: 'K', steps: JSON.stringify([{ pl: a, n: 2 }, { pl: v, n: 3 }, { pl: j, n: 1 }]) }); const go = (t) => pick.decide(C, t, [], { since: () => 0 }), s = (r) => r.media.title;
  const L = Array.from({ length: 5 }, (_, i) => go(t0 + i * 200)); assert.deepEqual(L.map(s), ['chante0', 'chante1', 'jingle0', 'chante2', 'chante3']); assert.equal(L[2].src, 'jingle');
  assert.equal(s(go(t0 + 1000)), 'jingle1'); assert.equal(s(go(t0 + 1200)), 'chante4'); assert.equal(s(go(t0 + 3600)), 'chante5'); assert.equal(s(go(t0 + 3800)), 'chante6'); assert.equal(s(go(t0 + 4000)), 'jingle0');
  const k2 = db.insert('clocks', { channel_id: c, name: 'Midi', hours: '12', steps: '[]' }); assert.equal(pick.clockAt(c, t0).id, k2); assert.notEqual(pick.clockAt(c, t0 + 3600).id, k2);
});
test('playlist ki swiv yon dosye', () => {
  const p = db.insert('playlists', { channel_id: id, name: 'D', folder: 'Rasin' }), m = song('r1'); const n = () => db.all('SELECT media_id FROM playlist_items WHERE playlist_id=?', p).length;
  sy.follow(); assert.equal(n(), 0); db.update('media', m, { folder: 'Rasin' }); sy.follow(); assert.equal(n(), 1); db.update('media', m, { folder: '' }); sy.follow(); assert.equal(n(), 0);
});
test('pawòl: LRC ak tèks senp', () => {
  const r = sy.parseLrc('[ar:X]\n[00:12.50]Premye\n[00:05]Anvan\n[01:02.00][02:02.00]Refren'); assert.equal(r.sync, true); assert.deepEqual(r.L.map((l) => [l.t, l.x]), [[5, 'Anvan'], [12.5, 'Premye'], [62, 'Refren'], [122, 'Refren']]);
  const p = sy.parseLrc('[ti:Y]\nYon liy\n\nLòt'); assert.equal(p.sync, false); assert.deepEqual(p.L.map((l) => l.x), ['Yon liy', '', 'Lòt']);
});
test('radyo prive: kle a chanje ak modpas la', () => {
  let c = ch.saveCfg(id, { priv_on: true, priv_pass: 'abcd' }); const k = rad.privKey(c); assert.ok(rad.mayHear(c, k)); assert.ok(!rad.mayHear(c, '')); assert.ok(!rad.mayHear(c, null)); c = ch.saveCfg(id, { priv_pass: 'abce' }); assert.ok(!rad.mayHear(c, k)); assert.ok(rad.mayHear(ch.saveCfg(id, { priv_on: false }), ''));
});
test('alèt: Telegram ak Discord resevwa yon tèks', () => {
  const d = { station: 'x', on: true, title: 'T' }; assert.match(JSON.parse(hk.payload('https://api.telegram.org/bot1:a/sendMessage?chat_id=2', 'silence', d)).text, /pa gen son/); assert.match(JSON.parse(hk.payload('https://discord.com/api/webhooks/1/a', 'silence', d)).content, /\(T\)/); assert.equal(JSON.parse(hk.payload('https://egzanp.com', 'silence', d)).event, 'silence');
});
