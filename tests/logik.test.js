// Tès lojik la: orè, playlist, wòl, blokaj ak kopi sekou. Yo itilize yon baz vid nan yon dosye tanporè.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'platfom-')); process.env.DATA_DIR = tmp;
const db = await import('../server/db.js'), ch = await import('../server/channels.js'), pick = await import('../server/picker.js'), geo = await import('../server/geo.js'), http = await import('../server/http.js'), bk = await import('../server/backup.js'), crypt = await import('../server/crypt.js');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const made = ch.createChannel({ type: 'rd', name: 'Rasin FM' }), id = made.id ?? made, C = () => ch.channel(id);
const song = (title, artist, pl) => { const m = db.insert('media', { channel_id: id, title, artist, file: 'x', duration: 200, status: 'ok', created: 1 }); if (pl) db.insert('playlist_items', { playlist_id: pl, media_id: m, pos: m }); return m; };
const list = (o) => db.insert('playlists', { channel_id: id, name: 'P', ...o });
// Lendi 7 desanm 2026, a midi nan Pòtoprens (UTC-5)
const mon = Date.UTC(2026, 11, 7, 17) / 1000, H = 3600;

test('orè: pwogram nòmal ak pwogram ki pase minwi', () => {
  db.insert('schedule', { channel_id: id, title: 'Midi', days: '0', start: 720, stop: 780 }); db.insert('schedule', { channel_id: id, title: 'Lannwit', days: '0', start: 1380, stop: 120 });
  assert.equal(pick.activeProgram(id, mon + 60).title, 'Midi'); assert.equal(pick.activeProgram(id, mon + H), null);
  assert.equal(pick.activeProgram(id, mon + 11.5 * H).title, 'Lannwit'); assert.equal(pick.activeProgram(id, mon + 13 * H).title, 'Lannwit', 'li kontinye nan demen'); assert.equal(pick.activeProgram(id, mon + 14 * H), null);
  const up = pick.upcomingPrograms(id, 2, mon + 60); assert.equal(up[0].on, true); assert.equal(up[1].from, mon + 11 * H);
  db.run('DELETE FROM schedule');
});
test('melanje: tout tit yo pase yon fwa anvan youn repete', () => {
  const p = list({ ordering: 'shuffle' }); for (let i = 0; i < 6; i++) song('T' + i, 'A' + i, p);
  const got = Array.from({ length: 6 }, () => pick.pickFrom(db.get('SELECT * FROM playlists WHERE id=?', p), {}, [], mon).id); assert.equal(new Set(got).size, 6);
});
test('youn apre lòt: swiv lòd la epi rekòmanse', () => {
  const p = list({ ordering: 'seq' }), ids = ['a', 'b', 'c'].map((t) => song(t, '', p)); const next = () => pick.pickFrom(db.get('SELECT * FROM playlists WHERE id=?', p), {}, [], mon).id;
  assert.deepEqual([next(), next(), next(), next()], [...ids, ids[0]]);
});
test('menm atis pa jwe youn dèyè lòt lè gen lòt chwa', () => {
  const p = list({ ordering: 'random' }); song('x1', 'Menm', p); const o = song('x2', 'Lòt', p); for (let i = 0; i < 20; i++) assert.equal(pick.pickFrom(db.get('SELECT * FROM playlists WHERE id=?', p), {}, [{ id: 0, artist: 'menm' }], mon).id, o);
});
test('wòl: chak moun rete nan chèn pa l', () => {
  const u = (role, channels = []) => ({ role, channels }); assert.ok(http.can(u('admin'), 9, 'admin')); assert.ok(http.can(u('manager', [1]), 1, 'manager')); assert.ok(!http.can(u('manager', [1]), 2, 'viewer')); assert.ok(!http.can(u('dj', [1]), 1, 'manager')); assert.ok(!http.can(null, 1));
});
test('blokaj IP ak ranje', () => {
  db.insert('blocks', { channel_id: id, kind: 'ip', value: '203.0.113.0/24', created: 1 }); assert.equal(geo.allowed(C(), '203.0.113.77'), false); assert.equal(geo.allowed(C(), '203.0.114.1'), true);
});
test('modpas', async () => { const h = await crypt.hash('yon bon modpas'); assert.ok(await crypt.verify('yon bon modpas', h)); assert.ok(!(await crypt.verify('lòt', h))); });
test('kopi sekou: fèt epi verifye', () => { const f = bk.make(); assert.ok(bk.list().some((b) => b.file === f)); bk.stage(f); assert.ok(fs.existsSync(path.join(tmp, 'remete.db'))); assert.throws(() => bk.stage('../platfom.db')); });
