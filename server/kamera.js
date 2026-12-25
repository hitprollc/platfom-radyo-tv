// Telefòn yo kòm kamera, ak live ki pa pèdi anyen.
// Telefòn nan anrejistre an ti moso. Li voye yo youn apre lòt; moso ki rate paske rezo a tonbe rete sou telefòn nan, epi yo rive apre.
// Moun k ap gade yo wè live la (oswa sekou a pandan koupi a); anrejistreman final la konplè.
// Yon "bout" (seg) se yon anrejistreman ki pa koupe. Apre yon koupi, telefòn nan kòmanse yon nouvo bout pou live la rete an dirèk.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import qr from 'qrcode-generator';
import { DATA, RTMP_PORT, RUN } from './config.js';
import { all, get, insert, log, now, run, secret, setting, update } from './db.js';
import { camKeys, channel, local } from './channels.js';
import { Err, limit, readRaw, route } from './http.js';
import { print } from './app.js';
import { addMedia, exec } from './media.js';
import * as rd from './radio.js';
import * as tv from './tv.js';

const need = (x, m, s = 400) => { if (!x) throw new Err(s, m); }, DIR = path.join(DATA, 'voye'), MAX = 6, S = new Map(); // id → sesyon ki louvri
const mac = (s) => crypto.createHmac('sha256', secret('kamera')).update(s).digest('base64url').slice(0, 22), ver = (id) => setting('kamera_' + id) || 0;
const same = (a, b) => { a = Buffer.from(String(a || '')); b = Buffer.from(String(b)); return a.length === b.length && crypto.timingSafeEqual(a, b); };
export const cams = (ch) => [...S.values()].filter((s) => s.ch === +ch && !s.end);

// ───────────── Lyen ak kòd QR ─────────────
export function link(id, hours = 24) { const e = now() + hours * 3600, b = `${id}.${e}`; return `${b}.${mac(`${b}.${ver(id)}`)}`; }
export function check(tok) { const [id, e, m] = String(tok).split('.'); if (!m || !same(m, mac(`${id}.${e}.${ver(id)}`)) || +e < now()) return null; const c = channel(id); return c?.type === 'tv' && c.enabled ? c : null; }
const HTTPS = +process.env.HTTPS_PORT && +process.env.HTTPS_PORT !== 443 ? ':' + process.env.HTTPS_PORT : '';
route('POST /api/ch/:ch/kamera', { can: ['live'], n: 'fè yon kòd kamera' }, (cx) => {
  const c = channel(cx.p.ch); need(c?.type === 'tv', 'Chèn sa a pa egziste', 404); let u = String(cx.body.url || `${cx.req.headers['x-forwarded-proto'] || 'http'}://${cx.req.headers['x-forwarded-host'] || cx.req.headers.host}`).replace(/\/+$/, ''); need(/^https?:\/\/[^\s/?#]+$/.test(u) && u.length < 200, 'Adrès la pa bon');
  // Yon navigatè pa bay kamera a sou yon paj ki pa chifre.
  const ip = /^http:\/\/(\[[0-9a-f:]+\]|[\d.]+)(:\d+)?$/i.exec(u); if (ip && print() && !ip[2]) u = `https://${ip[1]}${HTTPS}`;
  const l = `${u}/kamera/${link(c.id)}`, q = qr(0, 'M'); q.addData(l); q.make(); return { link: l, hours: 24, qr: 'data:image/svg+xml;base64,' + Buffer.from(q.createSvgTag({ cellSize: 4, margin: 16, scalable: true })).toString('base64') };
});
route('DELETE /api/ch/:ch/kamera', { can: ['live'], n: 'fèmen kòd kamera yo' }, (cx) => { const c = channel(cx.p.ch); need(c, 'Chèn sa a pa egziste', 404); setting('kamera_' + c.id, ver(c.id) + 1); for (const s of cams(c.id)) if (s.guest) { s.out = true; close(s); } });
route('GET /api/pub/kamera/:tok', { pub: 1 }, (cx) => { limit('kamera:' + cx.ip, 60, 60); const c = check(cx.p.tok); need(c, 'Kòd sa a fini. Mande yon lòt.', 404); return { name: c.name, brand: setting('brand') || 'Tanbou', color: setting('accent_tv') || '#cf4c10' }; });

// ───────────── Louvri yon sesyon ─────────────
const free = () => { const s = fs.statfsSync(DATA); return s.bavail * s.bsize; };
function start(c, name, o = {}) {
  need(c.enabled, 'Chèn nan pa limen', 409); need(cams(c.id).length < MAX, 'Gen twòp telefòn konekte deja', 409); need(free() > 2e9, 'Disk sèvè a prèske plen', 507);
  if (c.type === 'rd') need(!cams(c.id).length && !rd.state(c.id).live, 'Gen yon moun sou antèn deja', 409);
  const k = crypto.randomBytes(18).toString('base64url'), t = now(), used = new Set(cams(c.id).map((s) => s.slot)), n = [1, 2, 3, 4, 5, 6].find((i) => !used.has('kam' + i));
  const s = { ch: c.id, type: c.type, slot: 'kam' + n, name: String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Kamera ' + n, k, key: crypto.randomBytes(12).toString('hex'), guest: !!o.guest, air: !!o.air, w: o.air ? 0 : 1, started: t, last: Date.now(), segs: {}, got: {}, late: 0, live: null };
  s.id = insert('voye', { channel_id: c.id, k, slot: s.slot, name: s.name, created: t, last: t }); S.set(s.id, s); fs.mkdirSync(path.join(DIR, String(s.id)), { recursive: true });
  if (c.type === 'tv') camKeys.set(s.key, { id: c.id, slot: s.slot, name: s.name }); log('ENFO', 'kamera', `${s.name} konekte`, c.id); return { id: s.id, k, slot: s.slot, name: s.name, type: c.type };
}
route('POST /api/ch/:ch/voye', { can: ['live'], n: 'louvri yon live ak telefòn li' }, (cx) => { const c = channel(cx.p.ch); need(c, 'Chèn sa a pa egziste', 404); return start(c, cx.body.name || cx.user.name, { air: cx.body.air !== false }); });
route('POST /api/pub/kamera/:tok', { pub: 1 }, (cx) => { limit('kamera-ouvri:' + cx.ip, 20, 600); const c = check(cx.p.tok); need(c, 'Kòd sa a fini. Mande yon lòt.', 404); return start(c, cx.body.name, { guest: true }); });

// ───────────── Live la: yon ankodè pou chak bout ─────────────
function pipe(s, seg) {
  s.live?.p.stdin.end(); const c = channel(s.ch), old = s.live?.p; if (old) setTimeout(() => old.kill('SIGKILL'), 3000).unref();
  const out = s.type === 'tv'
    ? ['-vf', `fps=${c.cfg.fps},scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:black,setsar=1,format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-b:v', '3000k', '-maxrate', '3500k', '-bufsize', '4000k', '-g', String(c.cfg.fps), '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2', '-af', 'aresample=async=1', '-f', 'flv', `rtmp://127.0.0.1:${RTMP_PORT}/live/${s.key}`]
    : ['-vn', '-c:a', 'libmp3lame', '-b:a', '256k', '-ar', '44100', '-ac', '2', '-content_type', 'audio/mpeg', '-legacy_icecast', '1', '-f', 'mp3', `icecast://_estidyo:${secret('studio')}@127.0.0.1:${c.port}/live`];
  if (s.type === 'rd') rd.state(s.ch).studioBy = s.name;
  const go = () => {
    if (s.end || s.live?.seg !== seg) return; const p = s.live.p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-fflags', '+genpts', '-probesize', '500000', '-analyzeduration', '1000000', '-i', 'pipe:0', ...out], { stdio: ['pipe', 'ignore', 'pipe'] });
    let err = ''; p.stderr.on('data', (d) => { err = String(d).trim().slice(-300); }); p.stdin.on('error', () => {}); p.on('error', () => {}); p.on('close', (x) => { if (x && !s.end && s.live?.p === p) { log('AVÈTI', 'kamera', `${s.name}: ${err}`, s.ch); s.live.dead = true; } }); for (const b of s.live.wait) p.stdin.write(b); s.live.wait = [];
  };
  s.live = { seg, next: 0, wait: [], p: { stdin: { write: (b) => s.live.wait.push(b), end() {} }, kill() {} } };
  // Nouvo ankodè a tann ansyen an lage plas la.
  old ? setTimeout(go, 700) : go();
}
/** Yon telefòn k ap ale an dirèk (pa sèlman kòm kamera) pran antèn nan depi siyal li rive. */
setInterval(() => { for (const s of S.values()) {
  if (s.air && !s.w && s.type === 'tv' && tv.state(s.ch).pubs.has(s.slot)) { s.w = 1; tv.choose(s.ch, s.slot, 500); }
  if (!s.end && Date.now() - s.last > 90000) close(s); // telefòn nan disparèt: live la fini, men moso ki manke yo ka rive toujou
} }, 500).unref();

const home = (s) => path.join(DIR, String(s.id)), file = (s, seg, n) => path.join(home(s), `${seg}-${n}`);
const SES = (cx) => {
  const id = +cx.p.id; let s = S.get(id); if (!s) { const r = get(`SELECT * FROM voye WHERE id=? AND status<>'ok'`, id); if (r) { s = load(r); S.set(id, s); } }
  need(s && same(cx.q.get('k'), s.k), 'Sesyon sa a pa egziste ankò', 404);
  // Sèvè a te rekòmanse pandan live la: telefòn nan la toujou, kidonk live la reprann.
  if (s.back && !cx.body?.end) { const c = channel(s.ch); s.back = false; if (c?.enabled && !cams(c.id).some((x) => x.slot === s.slot)) { Object.assign(s, { end: false, key: crypto.randomBytes(12).toString('hex'), last: Date.now(), w: 1, air: false }); if (s.type === 'tv') camKeys.set(s.key, { id: c.id, slot: s.slot, name: s.name }); update('voye', s.id, { status: 'on' }); } }
  return s;
};
/** Yon sesyon ki te louvri lè sèvè a te etenn: moso yo sou disk la toujou. */
function load(r) { const s = { id: r.id, ch: r.channel_id, type: channel(r.channel_id)?.type, slot: r.slot, name: r.name, k: r.k, key: '', end: true, back: r.status === 'on', started: r.created, last: r.last * 1000, segs: JSON.parse(r.segs), got: {}, late: 0, live: null, w: 1 }; for (const f of fs.existsSync(home(s)) ? fs.readdirSync(home(s)) : []) { const m = /^(\d+)-(\d+)$/.exec(f); if (m) (s.got[m[1]] ||= new Set()).add(+m[2]); } return s; }
route('PUT /api/pub/voye/:id/:seg/:n', { pub: 1, raw: 1 }, async (cx) => {
  const s = SES(cx), seg = +cx.p.seg, n = +cx.p.n; need(Number.isInteger(seg) && Number.isInteger(n) && seg >= 0 && seg < 1000 && n >= 0 && n < 100000, 'Done yo pa bon'); if (free() < 1e9) { log('ERÈ', 'kamera', 'Disk sèvè a prèske plen', s.ch); throw new Err(507, 'Disk sèvè a prèske plen'); }
  const f = file(s, seg, n), tmp = `${f}.${crypto.randomBytes(3).toString('hex')}`; await readRaw(cx.req, tmp, 12e6); fs.renameSync(tmp, f); (s.got[seg] ||= new Set()).add(n); s.last = Date.now();
  if (s.end) return { ok: true, end: true }; if (seg > (s.live?.seg ?? -1) && n === 0) pipe(s, seg);
  if (s.live?.seg === seg && n === s.live.next && !s.live.dead) { s.live.next++; if ((s.live.p.stdin.writableLength || 0) < 20e6) s.live.p.stdin.write(fs.readFileSync(f)); } else if (s.live?.seg === seg && n > s.live.next) s.live.stuck = true; return { ok: true };
});
const holes = (s) => { const L = []; for (const k in s.segs) for (let i = 0; i < s.segs[k] && L.length < 500; i++) if (!s.got[k]?.has(i)) L.push([+k, i]); return L; };
/** Telefòn nan di konbyen moso li genyen; sèvè a di sa ki manke, ak si kamera sa a sou antèn. */
route('POST /api/pub/voye/:id', { pub: 1 }, (cx) => {
  const s = SES(cx), b = cx.body; s.last = Date.now(); if (b.bat !== undefined) s.bat = b.bat === null ? null : Math.max(0, Math.min(100, Math.round(+b.bat || 0)));
  if (b.segs && typeof b.segs === 'object') { const o = {}; for (const [k, v] of Object.entries(b.segs).slice(0, 1000)) if (/^\d{1,3}$/.test(k) && Number.isInteger(v) && v >= 0 && v < 100000) o[k] = v; s.segs = o; update('voye', s.id, { segs: JSON.stringify(o), last: now() }); }
  const H = holes(s); s.late = H.length; if (b.end) { s.told = true; close(s); if (!H.length) finish(s); }
  const st = s.type === 'tv' ? tv.state(s.ch) : rd.state(s.ch); return { on: !s.end && (s.type === 'tv' ? st.live?.slot === s.slot && st.shown === 'live' : !!st.live), end: !!s.end, out: !!s.out, dead: !s.end && (!s.live || !!s.live.dead || !!s.live.stuck), missing: H, done: s.fin || null };
});
function close(s) {
  if (s.end) return; s.end = true; s.ended = Date.now(); s.live?.p.stdin.end(); const p = s.live?.p; if (p) setTimeout(() => p.kill('SIGKILL'), 5000).unref();
  setTimeout(() => camKeys.delete(s.key), 6000).unref(); if (s.type === 'tv' && tv.state(s.ch).pick === s.slot) tv.choose(s.ch, null, 500); log('ENFO', 'kamera', `${s.name} fini`, s.ch); update('voye', s.id, { status: 'tann', last: now() });
}

// ───────────── Anrejistreman konplè a ─────────────
const Q = []; let going = false;
export function finish(s) { if (s.fin) return; s.fin = 'ap fèt'; Q.push(s); loop(); }
async function loop() { if (going) return; going = true; while (Q.length) { const s = Q.shift(); try { await join(s); } catch (e) { log('ERÈ', 'kamera', `${s.name}: ${e.message}`, s.ch); update('voye', s.id, { status: 'rate' }); s.fin = 'rate'; } } going = false; }
async function join(s) {
  const c = channel(s.ch), L = [], tvc = s.type === 'tv', wipe = () => { S.delete(s.id); fs.rmSync(home(s), { recursive: true, force: true }); }; if (!c) return wipe();
  for (const k of Object.keys(s.got).map(Number).sort((a, b) => a - b)) {
    const raw = path.join(home(s), `bout-${k}.webm`), out = path.join(home(s), `bout-${k}.mkv`), w = fs.createWriteStream(raw); if (!s.got[k].has(0)) { w.end(); continue; } // san premye moso a, rès la pa ka li
    for (const n of [...s.got[k]].sort((a, b) => a - b)) await new Promise((ok, no) => { const r = fs.createReadStream(file(s, k, n)); r.on('error', no); r.on('end', ok); r.pipe(w, { end: false }); }); await new Promise((ok) => w.end(ok));
    const r = await exec('nice', ['-n', '15', 'ffmpeg', '-y', '-v', 'error', '-fflags', '+genpts', '-err_detect', 'ignore_err', '-i', raw, ...(tvc ? ['-map', '0:v:0', '-map', '0:a:0?', '-vf', `fps=${c.cfg.fps},scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:black,setsar=1,format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20'] : ['-vn']), '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-af', 'aresample=async=1', out]); fs.rmSync(raw, { force: true }); if (!r.code && fs.existsSync(out) && fs.statSync(out).size > 5000) L.push(out);
  }
  if (!L.length) { update('voye', s.id, { status: 'ok' }); s.fin = 'vid'; return wipe(); }
  const lis = path.join(home(s), 'lis.txt'), out = path.join(RUN, `pgm-voye-${s.id}.${tvc ? 'mp4' : 'm4a'}`); fs.writeFileSync(lis, L.map((f) => `file '${f}'`).join('\n')); const r = await exec('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', lis, '-c', 'copy', '-movflags', '+faststart', out]); if (r.code) throw new Error(r.err.slice(-200));
  const l = local(s.started), miss = holes(s).length, id = addMedia(c, out, { title: `${s.name}, ${l.date} ${String(Math.floor(l.min / 60)).padStart(2, '0')}:${String(l.min % 60).padStart(2, '0')}`, folder: 'Anrejistreman', src: 'live' });
  update('voye', s.id, { status: 'ok', media_id: id }); s.fin = 'ok'; log(miss ? 'AVÈTI' : 'ENFO', 'kamera', miss ? `${s.name}: anrejistreman an sove, men ${miss} segonn pa janm rive` : `${s.name}: anrejistreman konplè a sove`, c.id); setTimeout(wipe, 60000).unref();
}
/** Yon live ki fini men ki gen moso ki manke: nou tann telefòn nan 12 èdtan, epi nou sove sa nou genyen. */
function sweep() { for (const s of S.values()) if (s.end && !s.fin && Date.now() - s.last > (s.told && !holes(s).length ? 5000 : 12 * 3600e3)) finish(s); }
setInterval(sweep, 20000).unref();
export function resume() { for (const r of all(`SELECT * FROM voye WHERE status IN ('on','tann')`)) { S.set(r.id, load(r)); if (r.status === 'on') update('voye', r.id, { status: 'tann' }); } run(`DELETE FROM voye WHERE status='ok' AND created<?`, now() - 90 * 86400); }
route('GET /api/ch/:ch/voye', { see: ['live', 'medya'] }, (cx) => all('SELECT id, name, status, media_id, created, last FROM voye WHERE channel_id=? ORDER BY id DESC LIMIT 30', +cx.p.ch).map((r) => ({ ...r, late: S.has(r.id) ? holes(S.get(r.id)).length : 0 })));
route('DELETE /api/ch/:ch/voye/:slot', { can: ['live'], n: 'dekonekte yon kamera' }, (cx) => { const s = cams(cx.p.ch).find((x) => x.slot === cx.p.slot); need(s, 'Kamera sa a deja ale', 404); s.out = true; close(s); });
