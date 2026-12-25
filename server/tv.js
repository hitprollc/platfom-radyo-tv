// Jesyon chèn TV yo: motè, sous live (OBS, SRT, estidyo), anrejistreman ak rezo sosyal.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { RUN, HLS, MEDIA, ROOT, RTMP_PORT, FONT } from './config.js';
import { all, now, log, setting } from './db.js';
import { channel, channels, outputs, byKey, local, TZ } from './channels.js';
import { Proc, proc } from './proc.js';
import * as picker from './picker.js';
import * as rd from './radio.js';
import * as radvid from './radvid.js';
import * as aud from './audience.js';
import { fire } from './hooks.js';
import { addMedia, exec, probe } from './media.js';

const S = new Map();
export const state = (id) => S.get(+id) || (S.set(+id, { on: null, pending: null, live: null, shown: 'off', pubs: new Map(), items: {}, vu: 0, pos: 0 }), S.get(+id));
const eid = (id) => 'tv-' + id, rtmp = (k) => `rtmp://127.0.0.1:${RTMP_PORT}/live/${k}`;
export const accent = () => (setting('accent_tv') || '#cf4c10').replace(/[^#0-9a-f]/gi, '');
/** Moun ki vle konnen lè yon motè fèk (re)kòmanse. */
const ups = []; export const onUp = (f) => ups.push(f);
const RANK = { studio: 0, main: 1, back: 2 };
export const LABEL = { studio: 'Estidyo nan navigatè', main: 'Ankodè prensipal', back: 'Ankodè sekou' };
const called = (s, slot) => LABEL[slot] || s.pubs.get(slot)?.name || 'Kamera';
export const dir = (c) => path.join(HLS, c.slug);

function writeText(c) {
  const f = (n, t) => { const p = path.join(RUN, `tv-${c.id}-${n}.txt`), tmp = p + '.tmp'; fs.writeFileSync(tmp, String(t || ' ').replace(/[\r\n]+/g, '   ') || ' '); fs.renameSync(tmp, p); return p; };
  return { ticker: f('ticker', c.cfg.ticker), name: f('name', c.cfg.name) };
}
async function makeSlate(c, W, H) {
  const sig = crypto.createHash('md5').update([c.name, W, H, accent()].join('|')).digest('hex').slice(0, 8), out = path.join(RUN, `slate-${c.id}-${sig}.yuv`); if (fs.existsSync(out)) return out;
  const t = path.join(RUN, `slate-${c.id}.txt`); fs.writeFileSync(t, c.name);
  const base = `fontfile=${FONT}:fontcolor=white:expansion=none`;
  await exec('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=0x1c2131:s=${W}x${H}`, '-vf', `drawbox=x=(iw-${Math.round(W * .08)})/2:y=ih*0.38:w=${Math.round(W * .08)}:h=${Math.round(H * .008)}:color=0x${accent().slice(1)}:t=fill,drawtext=${base}:textfile=${t}:fontsize=${Math.round(H * .08)}:x=(w-tw)/2:y=h*0.43,drawtext=${base}:text=N ap tounen talè:fontsize=${Math.round(H * .035)}:x=(w-tw)/2:y=h*0.56,format=yuv420p`, '-frames:v', '1', '-f', 'rawvideo', out]); return out;
}

export const layers = (c) => ({ logo: !!(c.cfg.logo_on && c.logo), ticker: !!c.cfg.ticker_on, name: !!c.cfg.name_on, clock: !!c.cfg.clock_on });
export async function startTv(id) {
  const c = channel(id); if (!c) return; const run = proc(eid(id));
  // Motè a ap mache deja: efase dosye li a ta koupe antèn nan. restartTv kanpe l anvan.
  if (run?.child && run.want && c.enabled) return run;
  let R = outputs(id).filter((o) => o.enabled && o.width && o.height); if (!R.length) R = [{ name: '480p', width: 854, height: 480, bitrate: 1200, abitrate: 128 }];
  R.sort((a, b) => b.width * b.height - a.width * a.height);
  const W = R[0].width, H = R[0].height, tx = writeText(c), st = state(id);
  const cfg = {
    W, H, fps: c.cfg.fps, latency: c.cfg.latency, failwait: c.cfg.failwait, dir: dir(c), font: FONT, tz: TZ(), accent: accent().slice(1), slate: await makeSlate(c, W, H), preset: process.env.X264_PRESET,
    outs: R.map((r) => ({ name: r.name.replace(/[^a-z0-9]/gi, ''), w: r.width, h: r.height, kb: r.bitrate, ab: r.abitrate })),
    layers: layers(c), mix: c.cfg.mix || {},
    gfx: { logo: c.logo ? path.join(MEDIA, c.logo) : null, pos: c.cfg.logo_pos, size: c.cfg.logo_size, ticker: tx.ticker, name: tx.name, clock: true },
  };
  st.cfg = cfg; fs.rmSync(cfg.dir, { recursive: true, force: true }); fs.mkdirSync(cfg.dir, { recursive: true });
  const env = { ...process.env, TV_CFG: JSON.stringify(cfg) };
  let p = proc(eid(id));
  if (!p) {
    p = new Proc(eid(id), { title: 'Motè TV ' + c.name, sub: 'Miksè ak ankodè', cmd: process.execPath, args: [path.join(ROOT, 'server/tv-engine.js')], channel: id, opts: {}, onExit: () => { if (st.on) picker.endHistory(id, aud.countOf(id)); st.on = st.pending = st.live = null; st.shown = 'off'; st.stat = 0; } });
    p._started = (ch) => { ch.on('message', (m) => onMsg(id, m)); };
  }
  p.opts = { stdio: ['ignore', 'inherit', 'pipe', 'ipc'], env };
  if (c.enabled) { p.start(); syncRestreams(id); syncSrt(id); } return p;
}
export async function stopTv(id, forget) {
  for (const r of all('SELECT id FROM restreams WHERE channel_id=?', id)) await proc('rezo-' + r.id)?.stop(true);
  await proc('srt-' + id)?.stop(true); await proc(eid(id))?.stop(forget); if (forget) S.delete(+id);
}
export async function restartTv(id) { await stopTv(id); return startTv(id); }
export const startAll = () => Promise.all(channels('tv').map((c) => startTv(c.id)));
export const tell = (id, m) => { const c = proc(eid(id))?.child; if (c?.connected) c.send(m); };
export const skip = (id) => tell(id, { do: 'skip' });
export const flush = (id) => { const s = state(id); if (s.pending) s.pending = null; tell(id, { do: 'flush' }); };
export const setText = (id) => writeText(channel(id));

function onMsg(id, m) {
  const c = channel(id), s = state(id); if (!c) return;
  if (m.ev === 'up') { s.items = {}; const L = layers(c); for (const k in L) if (L[k] !== s.cfg?.layers[k]) tell(id, { do: 'kouch', k, on: L[k] }); tell(id, { do: 'son', mix: c.cfg.mix || {} }); pushLive(id); for (const f of ups) f(c); }
  if (m.ev === 'need') {
    const it = picker.take(id, now() + Math.round(m.left)); if (!it) return tell(id, { do: 'next', item: null });
    const tq = crypto.randomBytes(5).toString('hex'); s.items[tq] = s.pending = { ...it, tq, at: now() + Math.round(m.left) }; const k = Object.keys(s.items); if (k.length > 6) delete s.items[k[0]];
    tell(id, { do: 'next', item: { tq, url: path.join(MEDIA, it.file), duration: it.duration, audio: !!it.has_audio, gain: c.cfg.norm && it.gain ? Math.max(-12, Math.min(12, -16 - it.gain)).toFixed(1) : 0 } });
  }
  if (m.ev === 'show') {
    if (s.live && m.what !== 'live') { log('ENFO', 'antre', `Fen live la: ${s.live.name}`, id); fire(id, 'live', { channel: c.slug, on: false, source: s.live.slot }); s.live = null; }
    s.shown = m.what;
    if (m.what === 'file') { const it = s.items[m.tq]; if (it) { s.on = { ...it, started: now() }; if (s.pending === it) s.pending = null; picker.startHistory(id, it, aud.countOf(id)); fire(id, 'song', { channel: c.slug, title: it.title, source: it.src }); } }
    if (m.what === 'live' && s.live) { log('ENFO', 'antre', `Sou antèn: ${called(s, m.slot)}`, id); Object.assign(s.live, { slot: m.slot, name: called(s, m.slot) }); } // yon lòt kamera, menm live la
    else if (m.what === 'live') { s.on = null; s.live = { slot: m.slot, name: called(s, m.slot), title: s.pubs.get(m.slot)?.title || 'An dirèk', started: now() }; picker.startHistory(id, { title: 'An dirèk', artist: s.live.name, src: 'live' }, aud.countOf(id)); log('ENFO', 'antre', `Sou antèn: ${s.live.name}`, id); fire(id, 'live', { channel: c.slug, on: true, source: m.slot }); }
    if (m.what === 'slate') { s.on = null; picker.endHistory(id, aud.countOf(id)); }
  }
  if (m.ev === 'stall') { log('AVÈTI', 'antre', `Siyal la pa voye anyen ankò: ${called(s, m.slot)}. Pwogram sekou a pran plas la.`, id); fire(id, 'source', { channel: c.slug, down: m.slot }); }
  if (m.ev === 'bad') log('ERÈ', 'motè', `Fichye a pa ka jwe: ${s.items[m.tq]?.title || ''} ${m.msg || ''}`, id);
  if (m.ev === 'err') log('ERÈ', 'ankodè', m.msg, id);
  if (m.ev === 'stat') Object.assign(s, { vu: m.vu, pos: m.pos, drop: m.drop, stat: Date.now() });
}

// ───────────── Antre live ─────────────
/**
 * s.pick: sous moun nan chwazi nan Rejis la. San chwa (null), ankodè yo pase nan lòd RANK; "pwogram" kenbe pwogram nan menm si gen yon live.
 * Yon telefòn ki sèvi kòm kamera pa janm pran antèn poukont li: se chwa a ki mete l.
 */
export function pushLive(id, fade = 0) {
  const s = state(id), P = [...s.pubs.values()], first = s.pubs.get(s.pick), rest = P.filter((p) => p !== first && (!p.cam || p.slot === s.prev)).sort((a, b) => (RANK[a.slot] ?? 9) - (RANK[b.slot] ?? 9));
  const L = s.pick === 'pwogram' ? [] : [...(first ? [first] : []), ...rest].map((p) => ({ url: rtmp(p.key), slot: p.slot }));
  tell(id, { do: 'live', list: L, fade, hold: !L.length });
}
export function choose(id, slot, fade = 0) { const s = state(id), was = s.live?.slot; s.prev = slot && slot !== 'pwogram' && was !== slot ? was : null; s.pick = slot || null; pushLive(id, fade); }
/** Nginx mande nou si yon ankodè gen dwa voye. */
export function rtmpOn(b) {
  const k = byKey(String(b.name || '')); if (!k || !k.ch.enabled) { log('AVÈTI', 'antre', `Kle difizyon ki pa bon, depi ${b.addr}`); return false; }
  if ((k.slot === 'studio' || k.cam) && b.addr !== '127.0.0.1') return false;
  const id = k.ch.id, s = state(id), pub = { slot: k.slot, key: b.name, addr: b.addr, started: now(), title: '', cam: k.cam, name: k.name }; s.pubs.set(k.slot, pub);
  setTimeout(async () => { if (s.pubs.get(k.slot) !== pub) return; pushLive(id); if (k.ch.cfg.rec && !k.cam) record(k.ch, pub); tech(pub); }, 300);
  return true;
}
export function rtmpOff(b) { const k = byKey(String(b.name || '')); if (!k) return; const s = state(k.ch.id), p = s.pubs.get(k.slot); if (!p) return; s.pubs.delete(k.slot); p.stop?.(); pushLive(k.ch.id); }
async function tech(pub) {
  const r = await exec('ffprobe', ['-v', 'error', '-rw_timeout', '8000000', '-print_format', 'json', '-show_streams', rtmp(pub.key)], { timeout: 15000 });
  try { const j = JSON.parse(r.out).streams, v = j.find((x) => x.codec_type === 'video'), a = j.find((x) => x.codec_type === 'audio'), [n, d] = (v?.avg_frame_rate || '0/1').split('/'); pub.tech = { res: v && `${v.width}×${v.height}`, fps: Math.round(n / d) || null, vcodec: v && `${v.codec_name.toUpperCase()} ${v.profile || ''}`.trim(), acodec: a && `${a.codec_name.toUpperCase()}, ${a.sample_rate / 1000} kHz` }; } catch { /* siyal la fini anvan nou li l */ }
}
function record(c, pub) {
  const f = path.join(RUN, `rec-tv-${c.id}-${Date.now()}.mkv`), p = spawn('ffmpeg', ['-y', '-v', 'error', '-rw_timeout', '15000000', '-i', rtmp(pub.key), '-c', 'copy', f], { stdio: ['pipe', 'ignore', 'pipe'] });
  p.stdin.on('error', () => {}); p.on('error', () => {}); pub.stop = () => { p.stdin.write('q'); setTimeout(() => p.kill('SIGTERM'), 3000); };
  p.on('close', async () => { try { const d = (await probe(f)).duration; if (d < 5) return fs.rmSync(f, { force: true }); const l = local(pub.started), hh = `${String(Math.floor(l.min / 60)).padStart(2, '0')}:${String(l.min % 60).padStart(2, '0')}`; addMedia(c, f, { title: `Live ${l.date}, ${hh}`, folder: 'Anrejistreman', src: 'live', vod: c.cfg.vodopen }); log('ENFO', 'anrejistreman', 'Live la sove', c.id); } catch { fs.rmSync(f, { force: true }); } });
}
export function syncSrt(id) {
  const c = channel(id), k = 'srt-' + id, p = proc(k); if (!c.cfg.srt || !c.enabled) return p?.stop(true);
  const pass = c.cfg.keymain.slice(0, 24), url = `srt://0.0.0.0:${c.port}?mode=listener&passphrase=${pass}&pbkeylen=16&latency=300000`;
  if (!p) new Proc(k, { title: 'Antre SRT ' + c.name, sub: 'SRT', quiet: true, channel: id, cmd: 'ffmpeg', args: ['-v', 'error', '-nostdin', '-i', url, '-map', '0:v:0', '-map', '0:a:0?', '-c:v', 'copy', '-c:a', 'aac', '-ar', '48000', '-f', 'flv', rtmp(c.cfg.keymain)] }).start();
}

// ───────────── Rezo sosyal ─────────────
export function syncRestreams(id) {
  const c = channel(id); if (!c) return; const tv = c.type === 'tv', s = tv ? state(id) : rd.state(id); if (tv && !s.cfg) return;
  for (const r of all('SELECT * FROM restreams WHERE channel_id=?', id)) {
    const k = 'rezo-' + r.id, p = proc(k), on = r.enabled && c.enabled && (r.mode === 'all' || s.live), sig = r.url + r.key; if (p && (!on || p.sig !== sig)) { p.stop(true); if (!on) continue; } else if (p || !on) continue;
    const top = tv ? path.join(dir(c), s.cfg.outs[0].name, 'index.m3u8') : radvid.top(id), out = r.key ? r.url.replace(/\/+$/, '') + '/' + r.key : r.url;
    if (!fs.existsSync(top)) continue; // motè a fèk limen
    const n = new Proc(k, { title: r.name, sub: 'Rezo sosyal', channel: id, cmd: 'ffmpeg', args: ['-v', 'error', '-nostdin', '-stats', '-re', '-live_start_index', '-2', '-i', top, '-map', '0:v:0', '-map', '0:a:0', '-c', 'copy', '-bsf:a', 'aac_adtstoasc', '-max_muxing_queue_size', '2048', '-f', 'flv', out], onLine: (l) => { if (/time=/.test(l)) n.flow = Date.now(); } });
    n.sig = sig; n.start();
  }
}
setInterval(() => { for (const c of channels()) syncRestreams(c.id); }, 4000).unref();
export function restreamState(r) { const p = proc('rezo-' + r.id); return !r.enabled ? 'off' : !p ? 'wait' : p.child && p.flow && Date.now() - p.flow < 15000 ? 'ok' : p.fails ? 'err' : 'start'; }
export const restreamError = (r) => (proc('rezo-' + r.id)?.lastLine || '').replaceAll(r.key || '\0', '•••').slice(0, 160);

// Pwogram ki dwe kòmanse egzakteman a lè: nou koupe tit ki t ap jwe a.
const hard = new Map();
export function tickHard(skipRadio) {
  for (const c of channels()) { const p = picker.activeProgram(c.id), k = p ? `${p.id}@${local().date}` : ''; const old = hard.get(c.id); hard.set(c.id, k); if (old !== undefined && k && old !== k && p.hard && p.playlist_id) { picker.replan(c.id); if (c.type === 'tv') { flush(c.id); setTimeout(() => skip(c.id), 2500); } else skipRadio(c.id); } }
}
