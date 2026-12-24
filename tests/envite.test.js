// Tès lyen envite yo ak dwa yo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'platfom-')); process.env.DATA_DIR = tmp; process.env.TURN_SECRET = 'x';
const { setting } = await import('../server/db.js'), ch = await import('../server/channels.js'), env = await import('../server/envite.js');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const idOf = (c) => c.id ?? c, tv = idOf(ch.createChannel({ type: 'tv', name: 'Kilti' })), rd = idOf(ch.createChannel({ type: 'rd', name: 'Rasin' }));

test('lyen an bon pou chèn pa l sèlman', () => { const t = env.invite(tv); assert.equal(env.check(t).id, tv); assert.equal(env.check(t.replace(/^\d+/, String(rd))), null); assert.equal(env.check(t + 'x'), null); assert.equal(env.check(''), null); });
test('lyen ki pase dat li pa mache', () => assert.equal(env.check(env.invite(tv, -1)), null));
test('fèmen lyen yo touye ansyen yo', () => { const t = env.invite(tv); setting('envite_' + tv, 1); assert.equal(env.check(t), null); assert.ok(env.check(env.invite(tv))); });
test('modpas TURN gen yon dat', () => { const [s, t] = env.ice('live.egzanp.com:443'); assert.equal(s.urls, 'stun:live.egzanp.com:3478'); assert.match(t.username, /^\d+:envite$/); });
