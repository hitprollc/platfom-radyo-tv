// Tès soutit yo: fichye SRT/VTT, netwayaj, koupe moso, ak yon travay konplè ak yon fo motè.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'soutit-')); process.env.DATA_DIR = tmp; process.env.LOG = 'off';
// Fo motè a: chak apèl bay twa liy, epi dènye a koupe nan fen moso a.
fs.writeFileSync(path.join(tmp, 'whisper'), `#!${process.execPath}\nconst a=process.argv,v=(k)=>a[a.indexOf(k)+1],fs=require('fs');const n=Math.round(fs.statSync(v('-f')).size/32000);fs.appendFileSync('${tmp}/apel',JSON.stringify({l:v('-l'),tr:a.includes('-tr'),n})+'\\n');console.error('whisper_print_progress_callback: progress = 50%');const s=(x,y,t)=>({offsets:{from:x*1000,to:y*1000},text:t});fs.writeFileSync(v('-of')+'.json',JSON.stringify({transcription:[s(1,3,' Bonjou tout moun'),s(4,5,' [Mizik]'),s(n-5,n-.5,' Fraz ki koupe')]}));\n`, { mode: 0o755 });
process.env.WHISPER_BIN = path.join(tmp, 'whisper');
const db = await import('../server/db.js'), ch = await import('../server/channels.js'), st = await import('../server/soutit.js');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('SRT ak VTT: ale retou san pèdi anyen', () => {
  const L = [{ a: 1.5, b: 3.25, t: 'Bonjou <tout> moun & zanmi\nKòman nou ye?' }, { a: 3725.004, b: 3727, t: 'Orevwa' }];
  const P = L.map((c) => ({ ...c, t: c.t.replace(/[<>]/g, '') })); assert.deepEqual(st.parse(st.toSrt(P)), P); assert.deepEqual(st.parse(st.toVtt(L)), L); assert.match(st.toSrt(L), /01:02:05,004 --> 01:02:07,000/);
  assert.deepEqual(st.parse('\ufeffWEBVTT\r\n\r\n00:01.000 --> 00:02.000 align:start\r\n<v Jan>Alo</v>\r\n'), [{ a: 1, b: 2, t: 'Alo' }]); assert.deepEqual(st.parse('pa yon soutit'), []);
});
test('netwayaj: bri, fraz envante, repetisyon ak liy ki monte youn sou lòt', () => {
  const L = st.clean([[0, 1, '[Mizik]'], [1, 2, ' Sous-titres réalisés par la communauté d\'Amara.org'], [2, 4, 'Alo'], [3, 5, 'Alo'], [5, 6, 'Alo'], [6, 7, 'Alo'], [8, 9, '...'], [9, 10, 'Mèsi']].map(([a, b, t]) => ({ a, b, t })));
  assert.deepEqual(L, [{ a: 2, b: 3, t: 'Alo' }, { a: 3, b: 5, t: 'Alo' }, { a: 9, b: 10, t: 'Mèsi' }]);
});
test('travay konplè: long videyo fèt pa moso, san fraz koupe, epi vèsyon anglè a tradui', async () => {
  const c = ch.channel((() => { const m = ch.createChannel({ type: 'tv', name: 'Tele' }); return m.id ?? m; })()); fs.mkdirSync(path.join(tmp, 'media', String(c.id)), { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=300:r=16000:d=900', path.join(tmp, 'media', String(c.id), 'a.wav')]);
  const id = db.insert('media', { channel_id: c.id, title: 'Long', file: c.id + '/a.wav', duration: 900, has_audio: 1, vod: 1, vod_file: 'x', status: 'ok', created: 1 });
  const wait = async (n) => { for (let i = 0; i < 100; i++) { const r = db.get('SELECT * FROM captions WHERE id=?', n); if (['ok', 'bad'].includes(r.status)) return r; await new Promise((z) => setTimeout(z, 100)); } };
  const a = st.ask(id, 'ht'); assert.equal(db.get('SELECT status FROM captions WHERE id=?', a).status, 'wait', 'li tann yon modèl');
  fs.mkdirSync(path.join(tmp, 'models')); fs.writeFileSync(path.join(tmp, 'models', st.MODELS.small.file), 'x'); st.kick(); const b = st.ask(id, 'ht', 'en');
  const r = await wait(a); assert.equal(r.status, 'ok', r.error); assert.deepEqual(JSON.parse(r.cues), [{ a: 1, b: 3, t: 'Bonjou tout moun' }, { a: 596, b: 598, t: 'Bonjou tout moun' }, { a: 895, b: 899.5, t: 'Fraz ki koupe' }]);
  assert.equal((await wait(b)).status, 'ok'); assert.deepEqual(fs.readFileSync(tmp + '/apel', 'utf8').trim().split('\n').map(JSON.parse), [false, false, true, true].map((tr, i) => ({ l: 'ht', tr, n: i % 2 ? 305 : 600 })));
  assert.equal(st.publicVtt(id, 'ht'), undefined, 'kache jiskaske yon moun pibliye l'); db.update('captions', a, { public: 1 }); assert.match(st.publicVtt(id, 'ht'), /^WEBVTT\n\n00:00:01\.000/); assert.equal(st.publicCaps(id).length, 1);
  db.run('DELETE FROM media WHERE id=?', id); assert.equal(db.get('SELECT COUNT(*) n FROM captions').n, 0);
});
test('telechaje modèl: kontinye apre yon koupi, epi refize yon move fichye', async () => {
  const data = Buffer.alloc(300000, 7), sha = (await import('node:crypto')).createHash('sha1').update(data).digest('hex'); let hits = 0; Object.assign(st.MODELS, { tes: { file: 'tes.bin', mb: 1, ram: 0, sha } });
  const s = http.createServer((q, r) => { hits++; const from = +(/bytes=(\d+)/.exec(q.headers.range || '')?.[1] || 0); r.writeHead(from ? 206 : 200, { 'content-length': data.length - from }); if (hits === 1) { r.write(data.subarray(0, 100000)); setTimeout(() => r.destroy(), 100); } else r.end(data.subarray(from)); }).listen(0); await new Promise((z) => s.once('listening', z));
  const base = 'http://127.0.0.1:' + s.address().port, f = path.join(tmp, 'models/tes.bin'); await st.download('tes', base); assert.equal(hits, 2); assert.ok(fs.readFileSync(f).equals(data)); fs.rmSync(f);
  st.MODELS.tes.sha = 'x'; await st.download('tes', base); assert.equal(fs.existsSync(f), false); delete st.MODELS.tes; s.close();
});
