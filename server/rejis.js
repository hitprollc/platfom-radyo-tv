// Rejis la: chwazi ki sous ki sou antèn, kouch sou ekran an, volim, destinasyon ak anrejistreman, tout an dirèk.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { MEDIA, RTMP_PORT, RUN } from './config.js';
import { all, get, log, now } from './db.js';
import { channel, local, saveCfg } from './channels.js';
import { Err, readRaw, route } from './http.js';
import { can } from './dwa.js';
import { addMedia, exec } from './media.js';
import { put } from './siyen.js';
import * as aud from './audience.js';
import * as rd from './radio.js';
import * as tv from './tv.js';
import { toMp3 } from './vwa.js';
import { over } from './siyal.js';
import { cams } from './kamera.js';

const need = (x, m, s = 400) => { if (!x) throw new Err(s, m); };
const TV = (cx) => { const c = channel(cx.p.ch); need(c?.type === 'tv', 'Chèn sa a pa egziste', 404); return c; }, RD = (cx) => { const c = channel(cx.p.ch); need(c?.type === 'rd', 'Estasyon sa a pa egziste', 404); return c; };

// ───────────── Ti imaj chak sous ─────────────
// Yon imaj chak segonn konsa, sèlman pandan yon moun ap gade Rejis la. Nou dekode imaj kle yo sèlman: sa pa koute anpil.
const eyes = new Map();
function eye(c, p) {
  const k = `${c.id}-${p.slot}`, f = `apesi-${k}.jpg`; let e = eyes.get(k);
  if (e?.key !== p.key) { e?.p.kill('SIGKILL'); e = null; }
  if (!e) {
    e = { key: p.key, p: spawn('nice', ['-n', '10', 'ffmpeg', '-y', '-v', 'error', '-nostdin', '-rw_timeout', '8000000', '-skip_frame', 'nokey', '-i', `rtmp://127.0.0.1:${RTMP_PORT}/live/${p.key}`, '-an', '-vf', 'scale=320:-2', '-fps_mode', 'passthrough', '-q:v', '6', '-update', '1', '-atomic_writing', '1', path.join(RUN, f)], { stdio: 'ignore' }) };
    const me = e; e.p.on('error', () => {}); e.p.on('close', () => { if (eyes.get(k) === me) { eyes.delete(k); fs.rmSync(path.join(RUN, f), { force: true }); } }); eyes.set(k, e);
  }
  e.seen = Date.now(); let t; try { t = fs.statSync(path.join(RUN, f)).mtimeMs; } catch { return null; } return put({ r: f, t: 'image/jpeg' }, 600) + '?v=' + Math.round(t);
}
setInterval(() => { for (const e of eyes.values()) if (Date.now() - e.seen > 20000) e.p.kill('SIGKILL'); }, 5000).unref();
process.on('exit', () => { for (const e of eyes.values()) e.p.kill('SIGKILL'); for (const r of recs.values()) r.p.kill('SIGKILL'); });

// ───────────── Anrejistre pwogram nan ─────────────
const recs = new Map();
export const recOf = (id) => (recs.has(+id) ? { started: recs.get(+id).t } : null);
function record(c, who) {
  const o = tv.state(c.id).cfg?.outs[0], top = o && path.join(tv.dir(c), o.name, 'index.m3u8'); need(top && fs.existsSync(top), 'Chèn nan pa limen', 409); if (recs.has(c.id)) return;
  const f = path.join(RUN, `pgm-${c.id}-${Date.now()}.mp4`), p = spawn('ffmpeg', ['-y', '-v', 'error', '-live_start_index', '-1', '-i', top, '-map', '0:v:0', '-map', '0:a:0', '-c', 'copy', '-bsf:a', 'aac_adtstoasc', '-movflags', '+frag_keyframe+empty_moov+default_base_moof', f], { stdio: ['pipe', 'ignore', 'ignore'] }), r = { p, t: now() };
  p.stdin.on('error', () => {}); p.on('error', () => {}); recs.set(c.id, r); log('ENFO', 'anrejistreman', `${who} kòmanse anrejistre`, c.id);
  p.on('close', async () => {
    recs.delete(c.id); let ok = false; try { ok = fs.statSync(f).size > 50000; } catch { /* anyen pa t anrejistre */ } if (!ok) return fs.rmSync(f, { force: true });
    const g = f.replace(/\.mp4$/, '-b.mp4'), x = await exec('ffmpeg', ['-y', '-v', 'error', '-i', f, '-c', 'copy', '-movflags', '+faststart', g]), l = local(r.t); if (!x.code) fs.rmSync(f, { force: true }); else fs.rmSync(g, { force: true });
    addMedia(c, x.code ? f : g, { name: 'anrejistreman.mp4', title: `Anrejistreman ${l.date}, ${String(Math.floor(l.min / 60)).padStart(2, '0')}:${String(l.min % 60).padStart(2, '0')}`, folder: 'Anrejistreman', src: 'live' });
  });
}
const stopRec = (id) => { const r = recs.get(+id); if (!r) return; r.p.stdin.write('q'); setTimeout(() => r.p.kill('SIGTERM'), 8000).unref(); };
route('POST /api/ch/:ch/rec', { can: ['live', 'teknik'], n: 'anrejistre pwogram nan' }, (cx) => { const c = TV(cx); if (cx.body.on) record(c, cx.user.name); else stopRec(c.id); return { on: !!cx.body.on }; });

// ───────────── Eta Rejis la ─────────────
const KIND = { studio: 'studio', main: 'enc', back: 'enc' };
route('GET /api/ch/:ch/rejis', { see: ['live', 'grafik', 'teknik'], tr: (o, t) => ({ ...o, sources: o.sources.map((s) => (s.kind === 'cam' ? s : { ...s, name: t(s.name) })) }) }, (cx) => {
  const c = TV(cx), s = tv.state(c.id), C = cams(c.id), L = tv.layers(c), look = can(cx.user, c.id, ['live', 'gade']);
  const src = [...s.pubs.values()].map((p) => { const k = C.find((x) => x.slot === p.slot); return { slot: p.slot, name: p.name || tv.LABEL[p.slot], kind: KIND[p.slot] || 'cam', started: p.started, res: p.tech?.res || '', bat: k?.bat ?? null, late: k?.late || 0, img: look ? eye(c, p) : null, ok: true }; });
  for (const k of C) if (!s.pubs.has(k.slot)) src.push({ slot: k.slot, name: k.name, kind: 'cam', started: k.started, res: '', bat: k.bat ?? null, late: k.late || 0, img: null, ok: false });
  return { t: now(), enabled: c.enabled, pick: s.pick || null, on: s.shown === 'live' ? s.live?.slot || null : s.shown === 'file' ? 'pwogram' : null, title: s.live?.title || s.on?.title || '', sources: src, layers: L, logo: !!c.logo, ticker: c.cfg.ticker, name: c.cfg.name,
    mix: { file: 1, live: 1, master: 1, ...c.cfg.mix }, vu: Math.round((s.vu || 0)), rec: recOf(c.id), viewers: aud.countOf(c.id), banners: all('SELECT id, name, kind, body FROM banners WHERE channel_id=? ORDER BY id DESC LIMIT 40', c.id), restreams: all('SELECT * FROM restreams WHERE channel_id=? ORDER BY id', c.id).map((r) => ({ id: r.id, name: r.name, enabled: !!r.enabled, state: tv.restreamState(r) })) };
});
route('POST /api/ch/:ch/rejis/sous', { can: ['live'], n: 'chanje sous ki sou antèn' }, (cx) => {
  const c = TV(cx), k = String(cx.body.slot || ''), s = tv.state(c.id); need(!k || k === 'pwogram' || s.pubs.has(k), 'Sous sa a pa konekte ankò', 409);
  tv.choose(c.id, k, Math.max(0, Math.min(3000, +cx.body.fade || 0))); cx.what = s.pubs.get(k)?.name || tv.LABEL[k] || k; return { pick: s.pick };
});
route('POST /api/ch/:ch/rejis/son', { can: ['live', 'teknik'], n: 0 }, (cx) => {
  const c = TV(cx), m = { file: 1, live: 1, master: 1, ...c.cfg.mix }; for (const k of ['file', 'live', 'master']) if (cx.body[k] !== undefined) { const v = +cx.body[k]; need(v >= 0 && v <= 2, 'Volim nan dwe ant 0 ak 2'); m[k] = Math.round(v * 100) / 100; }
  saveCfg(c.id, { mix: m }); tv.tell(c.id, { do: 'son', mix: m }); return m;
});

// ───────────── Radyo: pale sou mizik la ─────────────
/** Moun nan kenbe bouton an, li pale, li lage l: mizik la bese epi vwa a pase. */
route('PUT /api/ch/:ch/pale', { can: ['live'], n: 'pale sou mizik la', raw: 1 }, async (cx) => {
  const c = RD(cx), v = await toMp3(cx.req, c, 120, 20e6), f = path.join(MEDIA, v.file); setTimeout(() => fs.rmSync(f, { force: true }), (v.duration + 60) * 1000).unref();
  await over(c, { file: v.file, gain: -16 }, 3); return { duration: v.duration };
});
route('GET /api/ch/:ch/jingles', { see: ['live', 'medya'] }, (cx) => { const c = RD(cx); return all(`SELECT DISTINCT m.id, m.title, m.artist, m.duration, m.thumb FROM media m LEFT JOIN playlist_items i ON i.media_id=m.id LEFT JOIN playlists p ON p.id=i.playlist_id WHERE m.channel_id=? AND m.status='ok' AND m.duration<=60 AND m.src<>'vwa' ORDER BY p.type IN ('songs','minutes','hourly') DESC, m.title LIMIT 60`, c.id).map((m) => ({ id: m.id, title: m.title, artist: m.artist, duration: m.duration, thumb: rd.covers(m) })); });
// Fòm son yon tit: 80 ba, kalkile yon sèl fwa epi ki rete nan memwa.
const waves = new Map();
function wave(m) {
  if (waves.has(m.id)) return waves.get(m.id); const w = new Promise((ok) => {
    const p = spawn('nice', ['-n', '10', 'ffmpeg', '-v', 'error', '-nostdin', '-i', path.join(MEDIA, m.file), '-map', '0:a:0', '-ac', '1', '-ar', '4000', '-f', 's16le', '-'], { stdio: ['ignore', 'pipe', 'ignore'] }), N = 80, step = Math.max(1, m.duration * 4000 / N), S = new Float64Array(N), C = new Float64Array(N); let i = 0, odd = null;
    p.stdout.on('data', (b) => { if (odd) { b = Buffer.concat([odd, b]); odd = null; } if (b.length % 2) { odd = b.subarray(-1); b = b.subarray(0, -1); } for (let o = 0; o < b.length; o += 2, i++) { const k = Math.min(N - 1, Math.floor(i / step)), v = b.readInt16LE(o); S[k] += v * v; C[k]++; } });
    p.on('error', () => ok([])); p.on('close', () => { const R = Array.from(S, (v, k) => Math.sqrt(v / (C[k] || 1))), mx = Math.max(1, ...R); ok(i ? R.map((v) => Math.round(v / mx * 100)) : []); });
  }); waves.set(m.id, w); if (waves.size > 300) waves.delete(waves.keys().next().value); return w;
}
route('GET /api/ch/:ch/media/:id/fom', { see: ['live', 'medya'] }, async (cx) => { const m = media(cx.p.id, +cx.p.ch); need(m, 'Fichye a pa egziste', 404); return { wave: await wave(m) }; });
export const media = (id, ch) => get(`SELECT * FROM media WHERE id=? AND channel_id=? AND status='ok'`, +id, ch);
