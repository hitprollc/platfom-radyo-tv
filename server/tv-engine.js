// Motè yon chèn TV, nan pwòp pwosesis pa li.
//
// Yon sèl ankodè rete louvri tout tan. Chak 1/fps segonn, miksè a ba li egzakteman yon imaj ak
// kantite son ki koresponn. Sous yo (fichye, live, imaj datant) dekode apa an fòma brit, kidonk
// nou ka pase soti nan youn ale nan lòt san siyal la pa janm koupe pou moun k ap gade.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const say = (m) => process.connected && process.send(m);
const C = JSON.parse(process.env.TV_CFG);
const { W, H, fps } = C, RATE = 48000, FB = W * H * 3 / 2, SPF = RATE / fps, AB = SPF * 4;
const vf = `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=bicubic,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=${fps}:start_time=0,format=yuv420p`;

/** Yon kouran oktè ki bay moso ak gwosè egzak. */
class Pipe {
  constructor(st) { this.q = []; this.n = 0; this.end = false; this.st = st; st.on('data', (d) => { this.q.push(d); this.n += d.length; this.on?.(); }); st.on('end', () => { this.end = true; this.on?.(); }); st.on('error', () => { this.end = true; }); }
  take(size) {
    if (this.n < size) return null; const out = Buffer.allocUnsafe(size); let o = 0;
    while (o < size) { const h = this.q[0], k = Math.min(h.length, size - o); h.copy(out, o, 0, k); o += k; if (k === h.length) this.q.shift(); else this.q[0] = h.subarray(k); }
    this.n -= size; return out;
  }
  rest() { const b = Buffer.concat(this.q); this.q = []; this.n = 0; return b; }
}

class Source {
  constructor(o) {
    Object.assign(this, o); this.frames = 0; this.born = Date.now(); this.last = 0;
    const inp = o.live ? ['-fflags', 'nobuffer', '-analyzeduration', '3000000', '-probesize', '3000000', '-rw_timeout', '6000000', '-i', o.url] : [...(o.seek ? ['-ss', String(o.seek)] : []), '-i', o.url];
    const af = ['aresample=48000:async=1:first_pts=0', ...(o.gain ? [`volume=${o.gain}dB`] : [])].join(',');
    this.audio = o.audio !== false;
    this.p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-threads', '2', ...inp, '-map', '0:v:0', '-vf', vf, '-f', 'rawvideo', 'pipe:3', ...(this.audio ? ['-map', '0:a:0', '-af', af, '-ac', '2', '-ar', '48000', '-f', 's16le', 'pipe:4'] : [])], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
    this.p.stderr.on('data', (d) => { this.err = String(d).trim().slice(-300); });
    this.p.on('error', (e) => { this.err = e.message; this.dead = true; }); this.p.on('close', () => { this.dead = true; });
    this.v = new Pipe(this.p.stdio[3]); this.a = new Pipe(this.p.stdio[4]);
    this.v.on = this.a.on = () => this.flow();
  }
  // Nou sèlman frennen dekodè a lè TOU DE kouran yo gen ase, sinon youn ta ka bloke lòt.
  // Yon live pa janm frennen: next() sote imaj si li pran reta.
  flow() { if (this.live) return; const full = this.v.n > FB * 10 && (!this.audio || this.a.n > AB * 10 || this.a.end), stop = full || this.v.n > FB * 60; if (stop !== this.held) { this.held = stop; for (const x of [this.v, this.a]) stop ? x.st.pause() : x.st.resume(); } }
  get ready() { return this.v.n >= FB * 3 || (this.v.end && this.v.n >= FB); }
  get done() { return this.v.n < FB && this.v.end; }
  next() {
    // Live: si revèy moun k ap voye a pi vit pase pa nou, nou sote yon imaj ansanm ak son li.
    if (this.live && this.v.n > FB * fps * .8) { this.v.take(FB); if (this.audio) this.a.take(AB); }
    const needA = this.audio && !this.a.end && this.a.n < AB;
    if (this.v.n < FB || (needA && !this.live && this.a.n < AB)) return null;
    const v = this.v.take(FB); let a = this.audio ? this.a.take(AB) : null;
    if (!a && this.audio && this.a.end && this.a.n) { a = Buffer.alloc(AB); this.a.rest().copy(a); }
    this.frames++; this.last = Date.now(); this.flow(); return { v, a };
  }
  /** Sekou k ap tann: li kenbe dènye demi segonn nan sèlman, konsa li pare pou pran plas la touswit. */
  idle() { while (this.v.n > FB * Math.ceil(fps * .6)) { this.v.take(FB); if (this.audio) this.a.take(AB); } }
  kill() { this.v.on = this.a.on = null; for (const x of [this.v, this.a]) { x.st.destroy(); x.q = []; x.n = 0; } this.p.kill('SIGKILL'); }
  get pos() { return this.frames / fps; }
}

// ───────────── Ankodè a ─────────────
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'");
function encoder() {
  const g = C.gfx, fc = [], out = []; let v = '0:v';
  const inputs = ['-probesize', '32', '-analyzeduration', '0', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${W}x${H}`, '-r', String(fps), '-thread_queue_size', '16', '-i', 'pipe:3', '-probesize', '32', '-analyzeduration', '0', '-f', 's16le', '-ar', '48000', '-ac', '2', '-thread_queue_size', '64', '-i', 'pipe:4'];
  // Tout kouch yo toujou la: nou limen oswa etenn yo san rekòmanse ankodè a.
  const L = C.layers, en = (k) => `:enable=${L[k] ? 1 : 0}`;
  if (g.logo) {
    inputs.push('-loop', '1', '-framerate', '1', '-i', g.logo); const m = Math.round(H * .04), x = g.pos[1] === 'r' ? `W-w-${m}` : m, y = g.pos[0] === 't' ? m : `H-h-${m}`;
    fc.push(`[2:v]scale=${Math.round(W * g.size / 100 / 2) * 2}:-2,format=yuva420p[lg]`, `[${v}][lg]overlay@logo=${x}:${y}:shortest=0:eof_action=repeat${en('logo')}[v1]`); v = 'v1';
  }
  const fs1 = Math.round(H * .036), D = (k, o) => `drawtext@${k}=` + Object.entries({ fontfile: esc(C.font), fontcolor: 'white', ...o }).map(([k, x]) => `${k}=${x}`).join(':') + en(k);
  const chain = [];
  if (g.ticker) { const bh = Math.round(H * .07); chain.push(`drawbox@ticker=x=0:y=ih-${bh}:w=iw:h=${bh}:color=0x12161f@0.88:t=fill${en('ticker')}`, D('ticker', { textfile: esc(g.ticker), reload: 1, expansion: 'none', fontsize: fs1, y: `h-${bh}+(${bh}-lh)/2`, x: `w-mod(t*${Math.round(W * .09)}\\,w+tw)` })); }
  if (g.name) chain.push(D('name', { textfile: esc(g.name), reload: 1, expansion: 'none', fontsize: Math.round(H * .042), x: Math.round(W * .05), y: `h-${Math.round(H * .17)}`, box: 1, boxcolor: '0x' + C.accent + '@0.95', boxborderw: Math.round(H * .014) }));
  if (g.clock) chain.push(D('clock', { text: "'%{localtime\\:%H\\\\\\:%M}'", fontsize: fs1, x: g.pos === 'tl' && g.logo ? `w-tw-${Math.round(H * .04)}` : Math.round(H * .04), y: Math.round(H * .045), box: 1, boxcolor: 'black@0.55', boxborderw: 8 }));
  if (chain.length) { fc.push(`[${v}]${chain.join(',')}[v2]`); v = 'v2'; }
  const R = C.outs; fc.push(`[${v}]split=${R.length}${R.map((_, i) => `[s${i}]`).join('')}`);
  R.forEach((r, i) => fc.push(`[s${i}]${r.w === W && r.h === H ? 'null' : `scale=${r.w}:${r.h}:flags=bicubic`}[o${i}]`));
  const seg = { ba: 1, ba2: 2, nomal: 4 }[C.latency] || 4;
  R.forEach((r, i) => out.push('-map', `[o${i}]`, '-map', '1:a', `-b:v:${i}`, r.kb + 'k', `-maxrate:v:${i}`, Math.round(r.kb * 1.1) + 'k', `-bufsize:v:${i}`, r.kb * 2 + 'k', `-b:a:${i}`, r.ab + 'k'));
  return ['-hide_banner', '-loglevel', 'warning', ...inputs, '-filter_complex', fc.join(';'), ...out,
    '-c:v', 'libx264', '-preset', C.preset || 'veryfast', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-g', String(fps * Math.min(2, seg)), '-keyint_min', String(fps * Math.min(2, seg)), '-sc_threshold', '0', '-c:a', 'aac', '-ar', '48000', '-ac', '2',
    '-f', 'hls', '-hls_time', String(seg), '-hls_list_size', String(Math.max(6, Math.ceil(24 / seg))), '-hls_delete_threshold', '4', '-hls_flags', 'delete_segments+append_list+discont_start+omit_endlist+independent_segments+temp_file+program_date_time',
    '-hls_start_number_source', 'epoch', '-hls_segment_filename', `${C.dir}/%v/${Date.now().toString(36)}-%d.ts`, '-master_pl_name', 'master.m3u8', '-var_stream_map', R.map((r, i) => `v:${i},a:${i},name:${r.name}`).join(' '), `${C.dir}/%v/index.m3u8`];
}
let E = null, closing = false;
function startEnc() {
  for (const r of C.outs) fs.mkdirSync(path.join(C.dir, r.name), { recursive: true });
  const p = spawn('ffmpeg', encoder(), { stdio: ['pipe', 'ignore', 'pipe', 'pipe', 'pipe'], env: { ...process.env, TZ: C.tz } });
  E = { p, v: p.stdio[3], a: p.stdio[4], block: false }; for (const s of [E.v, E.a, p.stdin]) s.on('error', () => {});
  let last = ''; p.stderr.on('data', (d) => { last = String(d).trim().slice(-400); });
  p.on('close', (c) => { if (closing) return; say({ ev: 'err', msg: `Ankodè a kanpe (${c}): ${last}` }); setTimeout(() => process.exit(1), 100); });
}

// ───────────── Miksè a ─────────────
const black = Buffer.alloc(FB); black.fill(16, 0, W * H); black.fill(128, W * H);
let slate = C.slate && fs.existsSync(C.slate) ? fs.readFileSync(C.slate) : black; if (slate.length !== FB) slate = black;
let cur = null, nxt = null, live = null, lastV = slate, lastWas = '', asked = 0, shown = 'slate', vu = 0, drop = 0, ticks = 0, stall = 0;
let liveList = []; // sous live ki disponib, nan lòd priyorite
const silent = Buffer.alloc(AB);

function ask() { if (!nxt && Date.now() - asked > 2500) { asked = Date.now(); say({ ev: 'need', left: cur ? Math.max(0, cur.duration - cur.pos) : 0 }); } }
function onSwitch(k, src) { if (shown === k) return; shown = k; say({ ev: 'show', what: k.split(':')[0], tq: src?.tq, slot: src?.slot }); }
function wantLive() {
  const w = liveList[0], has = (x) => x && liveList.some((l) => l.url === x.url);
  if (spare && (spare.dead || !has(spare))) { if (spare.dead) spareWait = Date.now() + 3000; spare.kill(); spare = null; }
  if (live && !has(live)) {
    // Retounen nan pwogram nan: live la rete sou ekran an jiskaske pwochen videyo a pare.
    if (!w && Date.now() < hold && !live.dead) { ask(); if (!nxt?.ready) return; }
    live.kill(); live = null;
  }
  if (!live && spare) { live = spare; spare = null; live.last = Date.now(); }
  if (w && !live) live = new Source({ live: true, ...w });
  // Yon dezyèm sous toujou cho: swa youn ki gen plis priyorite, swa sekou a.
  const s2 = live && live.url !== w.url ? w : liveList[1];
  if (s2 && spare?.url !== s2.url && Date.now() > spareWait) { spare?.kill(); spare = new Source({ live: true, ...s2 }); }
  if (spare?.url === w?.url && spare?.v.n >= FB * Math.ceil(fps * .4)) { live.kill(); live = spare; spare = null; }
  spare?.idle();
  if (live?.dead && !live.v.n) { const k = Date.now() - live.born; if (live.err) say({ ev: 'err', msg: 'Antre live: ' + live.err }); live.kill(); live = null; if (k < 3000) { const u = liveList.shift(); setTimeout(() => { if (u && !liveList.includes(u)) liveList.push(u); }, 3000); } }
}
let spare = null, spareWait = 0, hold = 0;
function pull() {
  wantLive();
  if (live) {
    if (!live.go && live.v.n >= FB * Math.ceil(fps * .4)) { live.go = true; if (cur) { cur.kill(); cur = null; } }
    if (live.go) {
      const f = live.next(); if (f) { onSwitch('live:' + live.slot, live); return f; }
      if (Date.now() - live.last < C.failwait * 1000) { onSwitch('live:' + live.slot, live); return { v: lastV, a: null, rep: 1 }; }
      if (!live.stalled) { live.stalled = true; say({ ev: 'stall', slot: live.slot }); }
      if (spare?.ready) { const u = liveList.findIndex((l) => l.url === live.url), x = u >= 0 && liveList.splice(u, 1)[0]; if (x) setTimeout(() => { if (!liveList.some((l) => l.url === x.url)) liveList.push(x); }, 10000); live.kill(); live = spare; spare = null; return pull(); }
      live.go = false; // pa gen done: pwogram nan reprann, live la ap tounen si l reviv
    }
  }
  for (let i = 0; i < 2; i++) {
    if (!cur) { if (nxt?.ready) { cur = nxt; nxt = null; stall = 0; } else { if (nxt?.dead && !nxt.v.n) { say({ ev: 'bad', tq: nxt.tq, msg: nxt.err }); nxt = null; } ask(); break; } }
    const f = cur.next();
    if (f) { onSwitch('file:' + cur.tq, cur); stall = 0; if (cur.duration - cur.pos < 8) ask(); return f; }
    if (cur.done || cur.dead || ++stall > fps * 8) { say({ ev: 'end', tq: cur.tq }); cur.kill(); cur = null; continue; }
    return { v: lastV, a: null, rep: 1 };
  }
  onSwitch('slate'); return { v: slate, a: null };
}
// ───────────── Banyè ─────────────
let ban = null;
/** Kole banyè a sou yon kopi imaj la. k: 0 → 1 pandan l ap antre oswa soti. */
function stamp(src) {
  const t = Date.now(), B = ban; if (B.end && t >= B.end + 400) { ban = null; return src; } let k = Math.min(1, (t - B.t0) / 400); if (B.end && t > B.end) k = Math.max(0, 1 - (t - B.end) / 400); k = k * k * (3 - 2 * k);
  const out = Buffer.from(src), { w, h, x, y, d } = B, n = w * h, cn = n / 4, dx = B.slide === 'l' ? Math.round(-w * (1 - k) / 2) * 2 : 0, fade = B.slide === 'l' ? 256 : Math.round(k * 256);
  const plane = (from, pw, ph, px, py, off, step, W2, base) => { for (let r = 0; r < ph; r++) { let i = from + r * pw, a = n + cn * 2 + r * step * w, o = base + (py + r) * W2 + px + off; for (let c = 0; c < pw; c++, i++, a += step, o++) { if (px + off + c < 0) continue; const al = (d[a] * fade) >> 8; if (al > 250) out[o] = d[i]; else if (al) out[o] = (d[i] * al + out[o] * (255 - al)) / 255; } } };
  plane(0, w, h, x, y, dx, 1, W, 0); plane(n, w / 2, h / 2, x / 2, y / 2, dx / 2, 2, W / 2, W * H); plane(n + cn, w / 2, h / 2, x / 2, y / 2, dx / 2, 2, W / 2, W * H * 5 / 4); return out;
}
// ───────────── Fonn ant de sous, ak volim yo ─────────────
let fade = 0, fadeEnd = 0, mixT = null; const mix = { file: 1, live: 1, master: 1, ...C.mix };
/** Dènye imaj ansyen sous la disparèt ti pa ti pa sou nouvo a. */
function blend(to) {
  const k = Math.min(256, Math.round((ticks - mixT.t) / mixT.n * 256)); if (k >= 256) { mixT = null; return to; }
  const from = mixT.from, out = Buffer.allocUnsafe(FB), j = 256 - k; for (let i = 0; i < FB; i++) out[i] = (to[i] * k + from[i] * j) >> 8; return out;
}
function gain(a, g) { if (g === 1) return a; const o = Buffer.allocUnsafe(AB); for (let i = 0; i < AB; i += 2) { const x = a.readInt16LE(i) * g; o.writeInt16LE(x > 32767 ? 32767 : x < -32768 ? -32768 : x | 0, i); } return o; }
const layer = (k, on) => { const T = k === 'ticker' ? ['drawbox@ticker', 'drawtext@ticker'] : [(k === 'logo' ? 'overlay@' : 'drawtext@') + k]; for (const t of T) E.p.stdin.write(`c${t} -1 enable ${on ? 1 : 0}\n`); };
function tick() {
  ticks++;
  if (E.v.writableLength > FB * 12) { drop++; return; } // ankodè a twò lou pou sèvè a
  const was = shown, old = lastV, f = pull(); lastV = f.v; let a = f.a || silent;
  if (was !== shown && fade && Date.now() < fadeEnd) { mixT = { from: old, t: ticks, n: Math.max(1, Math.round(fade * fps / 1000)) }; fade = 0; }
  if (a !== silent) a = gain(a, mix.master * (shown[0] === 'l' ? mix.live : mix.file));
  if (shown !== lastWas && f.a) { // ti monte dous pou son an pa fè "klak" lè sous la chanje
    a = Buffer.from(a); for (let i = 0; i < SPF; i++) for (let c = 0; c < 2; c++) { const o = i * 4 + c * 2; a.writeInt16LE(Math.round(a.readInt16LE(o) * i / SPF), o); } lastWas = shown;
  }
  if (ticks % 3 === 0) { let m = 0; for (let o = 0; o < AB; o += 32) m = Math.max(m, Math.abs(a.readInt16LE(o))); vu = Math.max(m / 32768, vu * .8); }
  const img = mixT ? blend(f.v) : f.v; E.v.write(ban ? stamp(img) : img); E.a.write(a);
}
startEnc(); say({ ev: 'up' });
const t0 = process.hrtime.bigint(); let n = 0;
(function loop() {
  if (closing) return;
  const el = Number(process.hrtime.bigint() - t0) / 1e9, due = Math.floor(el * fps);
  if (due - n > fps * 2) n = due - 1; // machin nan te jele: pa eseye rattrape tout
  let k = 0; while (n < due && k++ < 4) { n++; tick(); }
  setTimeout(loop, Math.max(1, (n + 1) / fps * 1000 - Number(process.hrtime.bigint() - t0) / 1e6));
})();
setInterval(() => say({ ev: 'stat', shown: shown.split(':')[0], tq: cur?.tq, slot: live?.go ? live.slot : null, pos: cur ? cur.pos : 0, vu: Math.round(vu * 100), drop }), 1000);

process.on('message', (m) => {
  if (m.do === 'next') { if (nxt) nxt.kill(); nxt = m.item ? new Source(m.item) : null; if (!m.item) asked = Date.now() + 2000; }
  if (m.do === 'skip') { if (cur) { say({ ev: 'end', tq: cur.tq }); cur.kill(); cur = null; } }
  if (m.do === 'flush') { nxt?.kill(); nxt = null; asked = 0; }
  if (m.do === 'live') { liveList = m.list; fade = m.fade || 0; fadeEnd = Date.now() + 8000; hold = m.hold ? Date.now() + 6000 : 0; }
  if (m.do === 'son') Object.assign(mix, m.mix);
  if (m.do === 'kouch') layer(m.k, m.on);
  if (m.do === 'banye') {
    if (!m.on) { if (ban) ban.end = Math.min(ban.end || Infinity, Date.now()); return; }
    try { const d = fs.readFileSync(m.on.file); if (d.length === m.on.w * m.on.h * 2.5 && m.on.x + m.on.w <= W && m.on.y + m.on.h <= H) ban = { ...m.on, d, t0: Date.now(), end: m.secs ? Date.now() + m.secs * 1000 : 0, slide: m.slide }; } catch (e) { say({ ev: 'err', msg: 'Banyè: ' + e.message }); }
  }
});
function quit() { if (closing) return; closing = true; for (const s of [cur, nxt, live, spare]) s?.kill(); E.v.end(); E.a.end(); E.p.on('close', () => process.exit(0)); setTimeout(() => { E.p.kill('SIGKILL'); process.exit(0); }, 2500); }
process.on('SIGTERM', quit); process.on('disconnect', quit);
