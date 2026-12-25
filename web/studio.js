// Estidyo ki nan navigatè a: konsòl DJ pou radyo, ak miksè videyo pou TV.
// Motè yo viv andeyò paj yo, konsa yon live pa koupe lè w ale sou yon lòt paj nan panel la.
import { html, useState, useEffect, useRef, GET, api, mm, why } from './lib.js';
import { say, act, cp, Sw, Input } from './ui.js';

const Vu = ({ get, h = 46 }) => { const r = useRef(); useEffect(() => { let on = true; const f = () => { if (!on) return; const v = get(); for (const [i, e] of [...r.current.children].entries()) e.style.clipPath = `inset(${100 - Math.max(0, v - i * 3)}% 0 0 0)`; setTimeout(f, 80); }; f(); return () => { on = false; }; }, []); return html`<div class="vu" ref=${r} style=${`height:${h}px`}><i></i><i></i></div>`; };
const meter = (an) => { const b = new Uint8Array(an.fftSize); return () => { an.getByteTimeDomainData(b); let m = 0; for (const x of b) m = Math.max(m, Math.abs(x - 128)); return Math.min(100, m ? Math.max(0, 100 + 20 * Math.log10(m / 128) * 2) : 0); }; };
const insecure = !window.isSecureContext;
const NoHttps = () => insecure && html`<div class="wrn"><span class="g">Kamera ak mikwo bezwen HTTPS. Mete yon non domèn sou sèvè a pou w ka itilize yo.</span></div>`;

/** Koneksyon ki voye son oswa imaj bay sèvè a. Li relanse si entènèt la koupe. */
class Uplink {
  constructor(id, stream, opt, change) { Object.assign(this, { id, stream, opt, change, state: 'off', tries: 0 }); }
  start() { this.want = true; this.since = Date.now() / 1000; this.open(); }
  open() {
    this.set('wait'); const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ch/${this.id}/studio`); ws.binaryType = 'arraybuffer';
    ws.onopen = () => {
      if (!this.want) return ws.close();
      const mt = this.opt.types.find((t) => MediaRecorder.isTypeSupported(t)), r = this.rec = new MediaRecorder(this.stream, { mimeType: mt, ...this.opt.bits });
      r.ondataavailable = async (e) => { if (!e.data.size || ws.readyState !== 1) return; if (ws.bufferedAmount > 12e6) { say('Koneksyon ou twò lant pou live la', true); return ws.close(); } ws.send(await e.data.arrayBuffer()); };
      r.start(250); this.set('on'); this.ok = setTimeout(() => { this.tries = 0; }, 15000);
    };
    ws.onclose = (e) => {
      clearTimeout(this.ok); try { this.rec?.stop(); } catch { /* deja kanpe */ } this.rec = null; if (!this.want) return this.set('off');
      if (e.code === 4009 || ++this.tries > 6) { this.want = false; this.set('off'); return say(why(e.reason) || 'Live la koupe. Tcheke koneksyon ou.', true); }
      this.set('wait'); setTimeout(() => this.want && this.open(), 1500 * this.tries);
    };
  }
  set(s) { this.state = s; this.change(); }
  stop() { this.want = false; try { this.rec?.stop(); } catch { /* deja kanpe */ } const w = this.ws; setTimeout(() => w?.close(), 400); this.set('off'); }
}


const eng = new Map();
addEventListener('beforeunload', (e) => { if ([...eng.values()].some((x) => x.up?.want)) e.preventDefault(); });
const engine = (C, ch) => { if (!eng.has(ch.id)) eng.set(ch.id, new C(ch)); return eng.get(ch.id); };
/** Kole yon konpozan sou yon motè: li rann ankò chak fwa motè a chanje. */
function useEngine(C, ch) {
  const e = engine(C, ch), [, t] = useState(0);
  useEffect(() => { e.subs.add(t); return () => { e.subs.delete(t); if (!e.up?.want) { e.close(); eng.delete(ch.id); } }; }, [e]); return e;
}
class Base { constructor(ch) { this.ch = ch; this.subs = new Set(); this.ac = new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 }); this.n = 0; } bump() { for (const f of this.subs) f(++this.n); } gain(v = 1, to) { const g = this.ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; } an(src) { const a = this.ac.createAnalyser(); a.fftSize = 1024; src.connect(a); return meter(a); } wake() { if (this.ac.state !== 'running') this.ac.resume(); } }
const ramp = (p, v, t, ac) => { p.cancelScheduledValues(ac.currentTime); p.setTargetAtTime(v, ac.currentTime, t); };

// ───────────── Konsòl DJ ─────────────
class Dj extends Base {
  constructor(ch) {
    super(ch); const ac = this.ac, lim = ac.createDynamicsCompressor(); Object.assign(this, { xf: 50, mic: false, micV: 90, duck: 70, mon: true });
    lim.threshold.value = -3; lim.ratio.value = 20; lim.attack.value = .002; lim.release.value = .15;
    this.out = ac.createMediaStreamDestination(); lim.connect(this.out); this.monG = this.gain(1, ac.destination); this.music = this.gain(1, lim); this.music.connect(this.monG); this.micG = this.gain(0, lim); this.pads = this.gain(.9, lim); this.pads.connect(this.monG); this.lv = this.an(lim); this.micLv = () => 0;
    this.decks = ['A', 'B'].map((n) => { const el = new Audio(), src = ac.createMediaElementSource(el), eq = [['lowshelf', 120], ['peaking', 1000], ['highshelf', 6000]].map(([type, f]) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = .8; return b; }), vol = this.gain(1), cf = this.gain(1, this.music); [src, ...eq, vol, cf].reduce((a, b) => (a.connect(b), b)); const d = { n, el, eq, eqv: [0, 0, 0], vol, cf, v: 100, m: null, rate: 0, lv: this.an(vol) }; for (const e of ['play', 'pause', 'ended']) el.addEventListener(e, () => { this.bump(); if (e === 'play') this.title(d); }); el.addEventListener('ended', () => this.auto && this.next(d)); el.onerror = () => d.m && say(`Navigatè a pa ka li ${d.m.title}`, true); return d; });
    this.fade(50); this.up = new Uplink(ch.id, this.out.stream, { types: ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'], bits: { audioBitsPerSecond: 256000 } }, () => this.bump());
  }
  load(d, m) { d.m = m; d.el.src = `/api/ch/${this.ch.id}/media/${m.id}/file`; d.el.load(); d.wave = null; this.bump(); this.wave(d, m); }
  async wave(d, m) { if (m.duration > 900 || m.size > 60e6) return; try { const b = await (await fetch(d.el.src)).arrayBuffer(), a = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(b), x = a.getChannelData(0), N = 300, s = Math.floor(x.length / N), L = []; for (let i = 0; i < N; i++) { let p = 0; for (let j = 0; j < s; j += 8) p = Math.max(p, Math.abs(x[i * s + j])); L.push(p); } const top = Math.max(.05, ...L); if (d.m === m) { d.wave = L.map((v) => v / top); this.bump(); } } catch { /* pa gen fòm onn, platin nan mache kanmenm */ } }
  toggle(d) { this.wake(); d.el.paused ? d.el.play().catch(() => say('Pa gen chante sou platin sa a', true)) : d.el.pause(); }
  fade(v) { this.xf = v; const a = v / 100 * Math.PI / 2; ramp(this.decks[0].cf.gain, Math.cos(a), .01, this.ac); ramp(this.decks[1].cf.gain, Math.sin(a), .01, this.ac); this.bump(); }
  glide(to, sec = 6) { clearInterval(this.gl); const from = this.xf, t0 = Date.now(); this.gl = setInterval(() => { const p = Math.min(1, (Date.now() - t0) / sec / 1000); this.fade(from + (to - from) * p); if (p === 1) { clearInterval(this.gl); const old = this.decks[to ? 0 : 1]; old.el.pause(); } }, 40); }
  next(d) { const o = this.decks.find((x) => x !== d); if (o.m && o.el.paused) { o.el.play(); this.glide(o.n === 'B' ? 100 : 0, 1); } }
  mixTo() { const [a, b] = this.decks, to = a.el.paused !== b.el.paused ? (a.el.paused ? a : b) : this.xf < 50 ? b : a; if (!to.m) return say(`Mete yon chante sou Platin ${to.n} anvan`, true); this.wake(); to.el.play(); this.glide(to.n === 'B' ? 100 : 0); }
  eq(d, i, v) { d.eqv[i] = v; d.eq[i].gain.value = v; this.bump(); }
  async setMic(on) {
    this.wake(); if (on && !this.micS) { try { this.micS = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); } catch { return say(insecure ? 'Mikwo a bezwen HTTPS' : 'Navigatè a pa jwenn aksè nan mikwo a', true); } const s = this.ac.createMediaStreamSource(this.micS); s.connect(this.micG); this.micLv = this.an(this.micG); }
    this.mic = on; ramp(this.micG.gain, on ? this.micV / 100 * 1.4 : 0, .03, this.ac); ramp(this.music.gain, on ? 1 - this.duck / 100 : 1, on ? .08 : .4, this.ac); this.bump();
  }
  monitor(on) { this.mon = on; this.monG.gain.value = on ? 1 : 0; this.bump(); }
  async pad(m) { this.wake(); try { m.buf ||= await this.ac.decodeAudioData(await (await fetch(`/api/ch/${this.ch.id}/media/${m.id}/file`)).arrayBuffer()); } catch { return say('Navigatè a pa ka li fichye sa a', true); } if (this.padS) { try { this.padS.stop(); } catch { /* fini deja */ } if (this.padM === m) { this.padS = this.padM = null; return this.bump(); } } const s = this.ac.createBufferSource(); s.buffer = m.buf; s.connect(this.pads); s.start(); s.onended = () => { if (this.padS === s) { this.padS = this.padM = null; this.bump(); } }; this.padS = s; this.padM = m; this.bump(); }
  /** Piblik la wè tit chante k ap jwe sou platin nan. */
  title(d) { if (this.up.state === 'on' && d.m) api('POST', `/ch/${this.ch.id}/livetitle`, { title: [d.m.artist, d.m.title].filter(Boolean).join(', ') }).catch(() => {}); }
  air() { this.wake(); if (this.up.want) return this.up.stop(); this.up.start(); setTimeout(() => { const d = this.decks.find((x) => !x.el.paused); if (d) this.title(d); }, 4000); }
  close() { this.up.want && this.up.stop(); clearInterval(this.gl); this.decks.forEach((d) => { d.m = null; d.el.pause(); d.el.removeAttribute('src'); }); this.micS?.getTracks().forEach((t) => t.stop()); this.ac.close(); }
}
function Deck({ E, d }) {
  const [, t] = useState(0); useEffect(() => { const k = setInterval(() => t((x) => x + 1), 250); return () => clearInterval(k); }, []);
  const el = d.el, D = d.m?.duration || 0, p = el.currentTime || 0, play = !el.paused, W = d.wave || Array(300).fill(.06), path = (a, b) => W.slice(a, b).map((v, i) => `M${a + i + .5} ${20 - v * 18}V${20 + v * 18 + .5}`).join(''), k = Math.round(p / (D || 1) * 300);
  return html`<section class="c"><div class="ch"><h2 class="g">Platin ${d.n}</h2><span class=${'tg ' + (play ? 'ok dt' : '')}>${play ? 'Ap jwe' : d.m ? 'Pare' : 'Vid'}</span></div><div class="cb"><div class="r" style="gap:14px"><img class="im" src=${d.m?.thumb || '/static/kouveti.svg'} alt="" width="72" height="72" /><div class="g"><b class="el" style="display:block;font-size:16px;font-weight:600">${d.m?.title || 'Chwazi yon chante'}</b><span class="mu el" style="display:block">${d.m?.artist || ''}</span><span class="mu s n">${mm(p)} / ${mm(D)}${D ? `, rete ${mm(D - p)}` : ''}</span></div><${Vu} get=${d.lv} h=${60} /></div>
  <div style="margin:14px 0;cursor:pointer" onClick=${(e) => { const b = e.currentTarget.getBoundingClientRect(); if (d.m) el.currentTime = (e.clientX - b.left) / b.width * D; t((x) => x + 1); }}><svg role="img" aria-label="Fòm onn chante a" viewBox="0 0 300 40" preserveAspectRatio="none" style="width:100%;height:48px;display:block"><path d=${path(k, 300)} stroke="var(--mu)" stroke-opacity=".45" /><path d=${path(0, k) || 'M0 20'} stroke="var(--ac)" /></svg></div>
  <div class="r w" style="gap:7px"><button class=${'b ' + (play ? '' : 'p')} disabled=${!d.m} onClick=${() => E.toggle(d)}>${play ? 'Poze' : 'Jwe'}</button><button class="b" disabled=${!d.m} onClick=${() => { el.currentTime = 0; t((x) => x + 1); }}>Tounen okòmansman</button></div>
  ${[['Volim', d.v, 0, 100, (v) => { d.v = v; d.vol.gain.value = v / 100; E.bump(); }], ['Vitès', d.rate, -10, 10, (v) => { d.rate = v; el.preservesPitch = true; el.playbackRate = 1 + v / 100; E.bump(); }, '%'], ...['Bas', 'Mitan', 'Klète'].map((n, i) => [n, d.eqv[i], -15, 15, (v) => E.eq(d, i, v), ' dB'])].map(([n, v, a, b, f, u]) => html`<div class="r" style="margin-top:9px"><span class="s mu" style="width:52px">${n}</span><input type="range" min=${a} max=${b} aria-label=${`${n}, platin ${d.n}`} value=${v} onInput=${(e) => f(+e.target.value)} onDblClick=${() => f(n === 'Volim' ? 100 : 0)} /><span class="s n" style="width:46px;text-align:right">${v}${u || ''}</span></div>`)}</div></section>`;
}
const Air = ({ E, L }) => { const s = E.up.state, [, t] = useState(0); useEffect(() => { const k = setInterval(() => t((x) => x + 1), 1000); return () => clearInterval(k); }, []); const seen = s === 'on' && L?.now?.live; return { tag: html`<span class=${'tg ' + (s === 'off' ? '' : seen ? 'lv dt' : 'wa dt')}>${s === 'off' ? 'Pa sou antèn' : seen ? 'Sou antèn ' + mm(Date.now() / 1000 - E.up.since) : 'Ap konekte'}</span>` }; };

export function Console({ cx }) {
  const E = useEngine(Dj, cx.ch), [M, sm] = useState([]), [pls, sp] = useState([]), [q, sq] = useState(''), air = E.up.want, tag = Air({ E, L: cx.live }).tag;
  useEffect(() => { GET(cx.base + '/media').then((d) => sm(d.items.filter((m) => m.status === 'ok'))); GET(cx.base + '/playlists').then(sp); }, []);
  const adId = new Set(pls.filter((p) => p.ad).map((p) => p.id)), pads = M.filter((m) => m.playlists.some((p) => adId.has(p.id)) || m.duration < 30).slice(0, 12), lib = M.filter((m) => (m.title + ' ' + m.artist).toLowerCase().includes(q.toLowerCase())).slice(0, 60);
  return html`<${NoHttps} /><div class="gd g2 kon"><div class="gd"><div class="gd" style="grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr))">${E.decks.map((d) => html`<${Deck} key=${d.n} E=${E} d=${d} />`)}</div>
  <section class="c cb"><div class="r sb s mu"><span>Platin A</span><span>Pase youn sou lòt</span><span>Platin B</span></div><input type="range" min="0" max="100" step=".5" aria-label="Pase soti Platin A rive Platin B" value=${E.xf} onInput=${(e) => { clearInterval(E.gl); E.fade(+e.target.value); }} /><div class="r w" style="gap:14px;margin-top:10px"><button class="b" onClick=${() => E.mixTo()}>Melanje otomatik</button><label class="r s"><${Sw} on=${E.auto} label="Kontinye pou kont li" set=${(v) => { E.auto = v; E.bump(); }} />Jwe lòt platin nan lè youn fini</label></div></section>
  <section class="c"><div class="ch"><h2>Bouton rapid</h2></div><div class="cb" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px">${pads.length ? pads.map((m) => html`<button class=${'b ' + (E.padM === m ? 'p' : '')} style="min-height:52px;white-space:normal;line-height:1.25" onClick=${() => E.pad(m)}><span class="el" style="max-width:100%">${m.title}</span></button>`) : html`<p class="mu" style="grid-column:1/-1">Jingle ak son kout (mwens pase 30 s) ou mete nan Medya ap parèt isit la.</p>`}</div></section></div>
  <div class="gd"><section class="c"><div class="ch"><h2 class="g">Antèn</h2>${tag}</div><div class="cb gd"><div class="r"><button class=${'b g ' + (air ? 'dg' : 'p')} style="min-height:44px" onClick=${() => E.air()}>${air ? 'Kite antèn nan' : 'Pran antèn nan'}</button><${Vu} get=${E.lv} /></div><div class="r"><button class=${'b g ' + (E.mic ? 'p' : '')} style="min-height:44px" aria-pressed=${E.mic} onClick=${() => E.setMic(!E.mic)}>${E.mic ? 'Mikwo louvri' : 'Louvri mikwo a'}</button><${Vu} get=${() => E.micLv()} /></div>
  ${[['Volim mikwo', 'micV', '%'], ['Bese mizik lè w ap pale', 'duck', '%']].map(([n, k, u]) => html`<div><div class="r sb s"><span class="mu">${n}</span><span class="n">${E[k]}${u}</span></div><input type="range" min="0" max="100" aria-label=${n} value=${E[k]} onInput=${(e) => { E[k] = +e.target.value; E.mic ? E.setMic(true) : E.bump(); }} /></div>`)}<label class="r"><${Sw} on=${E.mon} label="Tande mizik la isit la" set=${(v) => E.monitor(v)} /><span>Tande mizik la isit la</span></label><p class="mu s">${air ? 'Ou ka louvri lòt paj nan panel la, live la ap kontinye. Pa fèmen onglè a.' : 'AutoDJ a ap bese poukont li lè w pran antèn nan, epi l ap tounen lè w fini.'}</p></div></section>
  <section class="c"><div class="ch"><h2>Mizik ki pare</h2></div><div class="cb" style="padding-bottom:8px"><input class="f" aria-label="Chèche yon chante" placeholder="Chèche yon chante" value=${q} onInput=${(e) => sq(e.target.value)} /></div><div style="max-height:520px;overflow-y:auto">${lib.map((l) => html`<div class="li" key=${l.id} style="padding-block:8px"><div class="g"><b class="el" style="display:block;font-weight:550">${l.title}</b><span class="mu s el" style="display:block">${l.artist ? l.artist + ', ' : ''}${mm(l.duration)}</span></div>${E.decks.map((d) => html`<button class="b ic" aria-label=${`Mete ${l.title} sou Platin ${d.n}`} disabled=${!d.el.paused} onClick=${() => E.load(d, l)}>${d.n}</button>`)}</div>`)}${!lib.length && html`<p class="emp">Pa gen chante. Mete yo nan paj Medya a.</p>`}</div></section></div></div>`;
}

// ───────────── Estidyo videyo ─────────────
const W = 1280, H = 720, FPS = 30;
class Tv extends Base {
  constructor(ch) {
    super(ch); const cv = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; }; Object.assign(this, { srcs: [], pv: 0, pm: 0, lay: 'full', pmLay: 'full', second: 0, pmSecond: 0, gx: { logo: !!ch.logo, name: false, tick: false }, name: '', role: '', tick: '', dur: .5, tx: 0 });
    this.pgm = cv(); this.pvw = cv(); this.tmp = cv(); this.g = this.pgm.getContext('2d', { alpha: false }); this.p = this.pvw.getContext('2d', { alpha: false }); this.t = this.tmp.getContext('2d', { alpha: false });
    if (ch.logo) { this.logo = new Image(); this.logo.src = ch.logo; }
    const lim = this.ac.createDynamicsCompressor(); lim.threshold.value = -3; lim.ratio.value = 20; this.out = this.ac.createMediaStreamDestination(); lim.connect(this.out); this.bus = this.gain(1, lim); this.lv = this.an(lim); const z = this.ac.createConstantSource(); z.offset.value = 0; z.connect(lim); z.start();
    // Yon Worker bay kadans lan: navigatè a ralanti rAF lè onglè a kache.
    this.wk = new Worker(URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${1000 / FPS})`], { type: 'text/javascript' }))); this.wk.onmessage = () => this.draw();
    const vs = this.pgm.captureStream(FPS); this.up = new Uplink(ch.id, new MediaStream([...vs.getVideoTracks(), ...this.out.stream.getAudioTracks()]), { types: ['video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/webm'], bits: { videoBitsPerSecond: 5e6, audioBitsPerSecond: 160000 } }, () => this.bump());
    this.wait = []; this.adm = new Set(); this.guests(); this.hear = true; this.monG = this.gain(1, this.ac.destination);
    this.srcs.push({ id: 0, t: 'Ekran nwa', kind: 'none' }); this.nid = 1;
  }
  get(id) { return this.srcs.find((s) => s.id === id); }
  add(s) { s.id = this.nid++; s.v ??= 100; this.srcs.push(s); this.pv = s.id; this.bump(); return s; }
  audio(s, node) { s.g = this.gain(s.v / 100, this.bus); node.connect(s.g); s.lv = this.an(s.g); for (const g of this.srcs) if (g.back && g !== s) s.g.connect(g.back); }
  // ── Envite a distans ──
  guests() {
    const ws = this.gs = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ch/${this.ch.id}/envite`);
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'ice') this.ice = m.ice; if (m.t === 'join') { if (this.adm.has(m.key)) this.admit(m); else { this.wait.push(m); say(`${m.name} ap tann nan pòt la`); } } if (m.t === 'left') { this.wait = this.wait.filter((g) => g.id !== m.id); const s = this.srcs.find((x) => x.gid === m.id); if (s) this.del(s.id); } if (m.t === 'sig') this.signal(m.id, m.d).catch(() => say('Koneksyon envite a echwe', true)); this.bump(); };
    ws.onclose = (e) => { this.wait = []; for (const s of this.srcs.filter((x) => x.gid)) this.del(s.id); this.bump(); if (!this.gone && e.code !== 4002) setTimeout(() => !this.gone && this.guests(), 3000); };
  }
  send(m) { if (this.gs.readyState === 1) this.gs.send(JSON.stringify(m)); }
  /** Chak envite tande tout son yo sof pa l, konsa li pa gen eko. */
  admit(g) {
    this.wake(); this.wait = this.wait.filter((x) => x.id !== g.id); if (g.key) this.adm.add(g.key); const back = this.ac.createMediaStreamDestination(), st = new MediaStream(), el = document.createElement('video'), pc = new RTCPeerConnection({ iceServers: this.ice || [] });
    el.muted = true; el.playsInline = true; el.srcObject = st; const s = { id: this.nid++, t: g.name, kind: 'guest', gid: g.id, key: g.key, el, pc, back, v: 100, ice: [] }; for (const x of this.srcs) x.g?.connect(back); this.srcs.push(s);
    pc.onicecandidate = (e) => e.candidate && this.send({ t: 'sig', id: g.id, d: { ice: e.candidate } }); pc.onconnectionstatechange = () => { s.st8 = pc.connectionState; this.bump(); };
    pc.ontrack = ({ track }) => { st.addTrack(track); el.play().catch(() => {}); if (track.kind === 'audio' && !s.g) { const n = this.ac.createMediaStreamSource(new MediaStream([track])); this.audio(s, n); s.g.connect(this.monG); } this.bump(); };
    this.send({ t: 'in', id: g.id }); this.send({ t: 'air', id: g.id, on: this.up.want }); this.bump();
  }
  async signal(id, d) {
    const s = this.srcs.find((x) => x.gid === id); if (!s) return; const pc = s.pc;
    if (d.sdp) { await pc.setRemoteDescription(d.sdp); if (!pc.getSenders().some((x) => x.track)) { pc.addTrack(this.pgm.captureStream(20).getVideoTracks()[0], s.back.stream); pc.addTrack(s.back.stream.getAudioTracks()[0], s.back.stream); } await pc.setLocalDescription(await pc.createAnswer()); this.send({ t: 'sig', id, d: { sdp: pc.localDescription } }); for (const c of s.ice.splice(0)) await pc.addIceCandidate(c); }
    else if (d.ice) pc.remoteDescription ? await pc.addIceCandidate(d.ice) : s.ice.push(d.ice);
  }
  kick(s) { this.adm.delete(s.key); this.send({ t: 'out', id: s.gid }); this.del(s.id); }
  hears(on) { this.hear = on; this.monG.gain.value = on ? 1 : 0; this.bump(); }
  stream(st, t, kind) { const el = document.createElement('video'); el.muted = true; el.playsInline = true; el.srcObject = st; el.play(); const s = this.add({ t, kind, el, st }); if (st.getAudioTracks().length) this.audio(s, this.ac.createMediaStreamSource(st)); st.getVideoTracks()[0]?.addEventListener('ended', () => this.del(s.id)); }
  async cam(id, label) { this.wake(); try { this.stream(await navigator.mediaDevices.getUserMedia({ video: { deviceId: id ? { exact: id } : undefined, width: { ideal: W }, height: { ideal: H }, frameRate: { ideal: FPS } } }), label || 'Kamera ' + (this.srcs.filter((s) => s.kind === 'cam').length + 1), 'cam'); } catch { say(insecure ? 'Kamera a bezwen HTTPS' : 'Navigatè a pa jwenn aksè nan kamera a', true); } }
  async mic(id, label) { this.wake(); try { const st = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: true, noiseSuppression: true } }), s = { id: this.nid++, t: label || 'Mikwo', kind: 'mic', st, v: 100 }; this.srcs.push(s); this.audio(s, this.ac.createMediaStreamSource(st)); this.bump(); } catch { say(insecure ? 'Mikwo a bezwen HTTPS' : 'Navigatè a pa jwenn aksè nan mikwo a', true); } }
  async screen() { this.wake(); try { this.stream(await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: FPS }, audio: true }), 'Ekran òdinatè', 'screen'); } catch { /* moun nan anile */ } }
  video(m) { this.wake(); const el = document.createElement('video'); el.playsInline = true; el.preload = 'auto'; el.src = `/api/ch/${this.ch.id}/media/${m.id}/file`; el.onerror = () => { say(`Navigatè a pa ka li ${m.title}. Eseye yon fichye MP4.`, true); this.del(s.id); }; const s = this.add({ t: m.title, kind: 'video', el }); this.audio(s, this.ac.createMediaElementSource(el)); el.addEventListener('ended', () => this.bump()); }
  image(f) { const el = new Image(); el.onload = () => this.add({ t: f.name.replace(/\.\w+$/, ''), kind: 'img', el }); el.onerror = () => say('Imaj sa a pa ka louvri', true); el.src = URL.createObjectURL(f); }
  del(id) { const s = this.get(id); if (!s || !id) return; s.st?.getTracks().forEach((t) => t.stop()); s.pc?.close(); s.back?.stream.getTracks().forEach((t) => t.stop()); if (s.kind === 'video') { s.el.onerror = null; s.el.pause(); s.el.removeAttribute('src'); } s.g?.disconnect(); this.srcs = this.srcs.filter((x) => x !== s); for (const k of ['pv', 'pm', 'second', 'pmSecond']) if (this[k] === id) this[k] = 0; this.bump(); }
  vol(s, v) { s.v = v; if (s.g && !s.mute) ramp(s.g.gain, v / 100, .02, this.ac); this.bump(); }
  mute(s) { s.mute = !s.mute; ramp(s.g.gain, s.mute ? 0 : s.v / 100, .02, this.ac); this.bump(); }
  take(kind) {
    this.wake(); if (this.tr) return; const n = [this.pv, this.lay, this.second], o = [this.pm, this.pmLay, this.pmSecond]; for (const i of [n[0], n[2]]) { const s = this.get(i); if (s?.kind === 'video' && s.el.paused) { s.el.currentTime = 0; s.el.play(); } }
    const done = () => { [this.pm, this.pmLay, this.pmSecond] = n; this.pv = o[0]; for (const s of this.srcs) if (s.kind === 'video' && s.id !== n[0] && s.id !== n[2]) s.el.pause(); this.tr = null; this.bump(); };
    if (kind === 'cut') done(); else this.tr = { kind, n, t0: performance.now(), done };
  }
  fit(g, s, x, y, w, h, cover) { if (!s || s.kind === 'none' || !s.el) return; const iw = s.el.videoWidth || s.el.naturalWidth, ih = s.el.videoHeight || s.el.naturalHeight; if (!iw) return; const k = (cover ? Math.max : Math.min)(w / iw, h / ih), dw = iw * k, dh = ih * k; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); try { g.drawImage(s.el, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); } catch { /* imaj la poko pare */ } g.restore(); }
  scene(g, [a, lay, b]) {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H); const A = this.get(a), B = this.get(b);
    if (lay === 'pip') { this.fit(g, A, 0, 0, W, H); if (B?.el) { g.fillStyle = '#fff'; g.fillRect(W - 392, 36, 356, 202); this.fit(g, B, W - 390, 38, 352, 198, 1); } }
    else if (lay === 'duo') { this.fit(g, A, 0, 90, W / 2 - 4, 540, 1); this.fit(g, B, W / 2 + 4, 90, W / 2 - 4, 540, 1); } else this.fit(g, A, 0, 0, W, H);
  }
  over(g) {
    const ac = getComputedStyle(document.querySelector('.app')).getPropertyValue('--ac') || '#cf4c10', X = this.gx;
    if (X.logo && this.logo?.naturalWidth) { const w = 130, h = w * this.logo.naturalHeight / this.logo.naturalWidth; g.drawImage(this.logo, W - w - 36, 32, w, h); }
    if (X.name && this.name) { const y = X.tick ? 540 : 580; g.font = '700 34px Nunito,sans-serif'; const w = Math.min(W - 128, g.measureText(this.name).width + 44); g.fillStyle = ac; g.fillRect(64, y, w, 54); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(this.name, 86, y + 29, w - 44); if (this.role) { g.font = '600 24px Nunito,sans-serif'; const r = Math.min(W - 128, g.measureText(this.role).width + 44); g.fillStyle = '#10141c'; g.fillRect(64, y + 54, r, 42); g.fillStyle = '#fff'; g.fillText(this.role, 86, y + 76, r - 44); } }
    if (X.tick && this.tick) { g.fillStyle = '#10141c'; g.fillRect(0, H - 54, W, 54); g.font = '600 26px Nunito,sans-serif'; g.fillStyle = '#fff'; g.textBaseline = 'middle'; const w = g.measureText(this.tick).width + 120; this.tx = (this.tx + 110 / FPS) % w; for (let x = -this.tx; x < W; x += w) g.fillText(this.tick, x + 40, H - 25); }
  }
  draw() {
    const g = this.g, now = [this.pm, this.pmLay, this.pmSecond], T = this.tr; this.scene(g, now);
    if (T) { const p = Math.min(1, (performance.now() - T.t0) / 1000 / this.dur), e = p * p * (3 - 2 * p); this.scene(this.t, T.n); if (T.kind === 'fade') { g.globalAlpha = e; g.drawImage(this.tmp, 0, 0); g.globalAlpha = 1; } else g.drawImage(this.tmp, W * (1 - e), 0); if (p === 1) T.done(); }
    this.over(g); if (this.subs.size && !document.hidden) this.scene(this.p, [this.pv, this.lay, this.second]);
  }
  /** Si anyen poko sou antèn nan, sa ki nan preparasyon an monte: moun k ap kòmanse pa dwe difize yon ekran nwa. */
  air() { this.wake(); if (!this.up.want && !this.pm && this.pv) this.take('cut'); this.up.want ? this.up.stop() : this.up.start(); for (const s of this.srcs) if (s.gid) this.send({ t: 'air', id: s.gid, on: this.up.want }); }
  close() { this.gone = true; this.up.want && this.up.stop(); this.gs.close(); this.wk.terminate(); for (const s of [...this.srcs]) this.del(s.id); this.ac.close(); }
}
const Mount = ({ el, label }) => { const r = useRef(); useEffect(() => { el.className = 'pv'; el.setAttribute('role', 'img'); el.setAttribute('aria-label', label); r.current.append(el); return () => el.remove(); }, [el]); return html`<div ref=${r}></div>`; };
function Thumb({ s }) { const r = useRef(); useEffect(() => { const f = () => { const g = r.current.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 192, 108); if (!s.el) return; const iw = s.el.videoWidth || s.el.naturalWidth, ih = s.el.videoHeight || s.el.naturalHeight; if (!iw) return; const k = Math.min(192 / iw, 108 / ih); try { g.drawImage(s.el, (192 - iw * k) / 2, (108 - ih * k) / 2, iw * k, ih * k); } catch { /* poko pare */ } }; f(); const k = setInterval(f, s.kind === 'img' || !s.el ? 4000 : 250); return () => clearInterval(k); }, [s]); return html`<canvas ref=${r} width="192" height="108" class="pv" style="border-radius:6px"></canvas>`; }

function Guests({ E, cx }) {
  const [u, su] = useState(''), G = E.srcs.filter((s) => s.gid), make = () => act(async () => { const l = location.origin + (await api('POST', cx.base + '/invite')).path; su(l); cp(l, 'Lyen an'); });
  return html`<section class="c"><div class="ch"><h2 class="g">Envite</h2><button class="b" onClick=${make}>Envite yon moun</button></div>${E.wait.map((g) => html`<div class="li" key=${g.id}><div class="g"><b class="el" style="display:block;font-weight:550">${g.name}</b><span class="s mu">Ap tann</span></div><button class="b p" onClick=${() => E.admit(g)}>Kite l antre</button><button class="b" onClick=${() => E.send({ t: 'out', id: g.id })}>Refize</button></div>`)}
  <div class="cb gd" style="gap:10px">${u ? html`<div class="r" style="gap:6px"><span class="f mo el g" style="display:block;line-height:34px">${u}</span><button class="b" onClick=${() => cp(u, 'Lyen an')}>Kopye</button></div><p class="s mu">Lyen an mache pandan 24 èdtan. Pèsonn pa antre san ou pa aksepte l.</p><button class="b" onClick=${() => act(async () => { await api('DELETE', cx.base + '/invite'); su(''); }, 'Ansyen lyen yo pa mache ankò')}>Fèmen lyen yo</button>` : html`<p class="mu s">Voye yon lyen bay yon moun. Li antre ak kamera li, san li pa enstale anyen.</p>`}${G.length > 0 && html`<label class="r"><${Sw} on=${E.hear} label="Tande envite yo" set=${(v) => E.hears(v)} /><span>Tande envite yo isit la</span></label>`}</div></section>`;
}

export function Studio({ cx }) {
  const E = useEngine(Tv, cx.ch), [M, sm] = useState([]), [dv, sd] = useState([]), [pk, sp] = useState(false), img = useRef(), air = E.up.want, tag = Air({ E, L: cx.live }).tag, vis = E.srcs.filter((s) => s.kind !== 'mic'), aud = E.srcs.filter((s) => s.g), set = (k, v) => { E[k] = v; E.bump(); };
  const devs = () => navigator.mediaDevices?.enumerateDevices().then((L) => sd(L.filter((d) => d.label))); useEffect(() => { GET(cx.base + '/media').then((d) => sm(d.items.filter((m) => m.status === 'ok'))); devs(); }, [E.srcs.length]);
  const cams = dv.filter((d) => d.kind === 'videoinput'), mics = dv.filter((d) => d.kind === 'audioinput'), L2 = E.lay !== 'full';
  return html`<${NoHttps} /><div class="gd g2"><div class="gd"><div class="gd" style="grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr))"><section class="c"><div class="ch"><h2 class="g">Preparasyon</h2><span class="tg ok el" style="max-width:55%">${E.get(E.pv)?.t}</span></div><div style="position:relative"><${Mount} el=${E.pvw} label="Sa ki pral pase" />${E.srcs.length === 1 && html`<div class="pvh"><p>Kisa ou vle montre?</p><button class="b p" onClick=${() => E.cam().then(devs)}>Limen kamera a</button></div>`}</div></section><section class="c"><div class="ch"><h2 class="g">Sou antèn</h2>${tag}</div><${Mount} el=${E.pgm} label="Sa piblik la wè" /></section></div>
  <div class="r w"><button class="b p" onClick=${() => E.take('cut')}>Chanje sèk</button><button class="b" onClick=${() => E.take('fade')}>Fondi</button><button class="b" onClick=${() => E.take('slide')}>Glise</button><select class="f" style="width:96px" aria-label="Dire tranzisyon an" value=${E.dur} onChange=${(e) => set('dur', +e.target.value)}>${[.3, .5, 1, 2].map((n) => html`<option value=${n} selected=${n === E.dur}>${String(n).replace('.', ',')} s</option>`)}</select><span class="g"></span><${Vu} get=${E.lv} h=${36} /><button class=${'b ' + (air ? 'dg' : 'p')} style="min-height:42px" onClick=${() => E.air()}>${air ? 'Kanpe live la' : 'Ale an dirèk'}</button></div>
  <section class="c"><div class="ch"><h2 class="g">Sous yo</h2></div><div class="tls"><button class="b" onClick=${() => E.cam().then(devs)}>Ajoute kamera</button>${cams.length > 1 && html`<select class="f" style="width:190px" aria-label="Chwazi yon kamera" onChange=${(e) => { const d = cams.find((x) => x.deviceId === e.target.value); e.target.value = ''; if (d) E.cam(d.deviceId, d.label.slice(0, 28)); }}><option value="">Lòt kamera</option>${cams.map((d) => html`<option value=${d.deviceId}>${d.label}</option>`)}</select>`}<button class="b" onClick=${() => E.screen()}>Pataje ekran</button><button class="b" onClick=${() => sp(!pk)} aria-expanded=${pk}>Videyo nan fichye yo</button><button class="b" onClick=${() => img.current.click()}>Imaj</button><input ref=${img} type="file" accept="image/*" hidden onChange=${(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) E.image(f); }} /></div>
  ${pk && html`<div style="max-height:240px;overflow-y:auto;border-block:1px solid var(--ln)">${M.map((m) => html`<div class="li" style="padding-block:7px"><img class="im" src=${m.thumb} alt="" width="58" height="34" /><b class="g el" style="font-weight:550">${m.title}</b><span class="mu s n">${mm(m.duration)}</span><button class="b" onClick=${() => { E.video(m); sp(false); }}>Ajoute</button></div>`)}${!M.length && html`<p class="emp">Poko gen videyo.</p>`}</div>`}
  <div class="cb" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(150px,46%),1fr));gap:12px">${vis.map((s) => html`<div key=${s.id} style="position:relative"><button onClick=${() => set('pv', s.id)} aria-pressed=${E.pv === s.id} style=${`border:0;background:none;padding:0;cursor:pointer;text-align:left;width:100%;color:inherit;border-radius:6px;box-shadow:${E.pm === s.id ? '0 0 0 3px #d3323c' : E.pv === s.id ? '0 0 0 3px #1f8a5b' : 'none'}`}><${Thumb} s=${s} /></button><div class="r s" style="padding-top:7px;gap:6px"><span class="el g">${s.t}</span>${s.id > 0 && html`<button class="b gh s" style="padding:0;min-height:0" onClick=${() => (s.gid ? E.kick(s) : E.del(s.id))}>Retire</button>`}</div>${s.gid && s.st8 !== 'connected' && html`<span class="s mu">${s.st8 === 'failed' ? 'Koneksyon echwe' : 'Ap konekte'}</span>`}</div>`)}</div>
  <div class="tls" style="border-top:1px solid var(--ln)"><span class="s mu">Dispozisyon</span><${Input} f=${{ t: 'seg', o: [['full', 'Yon sèl'], ['pip', 'Ti kare anwo'], ['duo', 'Kòtakòt']] }} v=${E.lay} set=${(v) => set('lay', v)} />${L2 && html`<select class="f" style="width:200px" aria-label="Dezyèm sous" value=${E.second} onChange=${(e) => set('second', +e.target.value)}><option value="0">Dezyèm sous</option>${vis.filter((s) => s.id).map((s) => html`<option value=${s.id} selected=${s.id === E.second}>${s.t}</option>`)}</select>`}</div></section></div>
  <div class="gd"><${Guests} E=${E} cx=${cx} /><section class="c"><div class="ch"><h2 class="g">Miksè</h2><button class="b" onClick=${() => E.mic().then(devs)}>Ajoute mikwo</button></div>${mics.length > 1 && html`<div class="cb" style="padding-bottom:0"><select class="f" aria-label="Chwazi yon mikwo" onChange=${(e) => { const d = mics.find((x) => x.deviceId === e.target.value); e.target.value = ''; if (d) E.mic(d.deviceId, d.label.slice(0, 20)); }}><option value="">Lòt mikwo</option>${mics.map((d) => html`<option value=${d.deviceId}>${d.label}</option>`)}</select></div>`}<div class="cb r w" style="align-items:stretch;justify-content:space-around">${aud.length ? aud.map((m) => html`<div key=${m.id} style="display:grid;gap:8px;justify-items:center;max-width:96px"><div class="r" style="gap:6px;height:170px;align-items:stretch"><input type="range" min="0" max="150" value=${m.v} onInput=${(e) => E.vol(m, +e.target.value)} aria-label=${m.t} style="writing-mode:vertical-lr;direction:rtl;width:26px;height:170px" /><${Vu} get=${m.lv} h=${170} /></div><span class="s el" style="max-width:96px">${m.t}</span><button class=${'b ' + (m.mute ? 'dg' : '')} aria-pressed=${!!m.mute} onClick=${() => E.mute(m)}>${m.mute ? 'Koupe'/*#eta*/ : 'Louvri'/*#eta*/}</button>${m.kind === 'mic' && html`<button class="b gh s" style="padding:0" onClick=${() => E.del(m.id)}>Retire</button>`}</div>`) : html`<p class="mu">Poko gen son. Ajoute yon mikwo oswa yon videyo.</p>`}</div></section>
  <section class="c"><div class="ch"><h2>Grafik sou ekran</h2></div>${[['logo', 'Logo chèn nan'], ['name', 'Non moun k ap pale a'], ['tick', 'Bann nouvèl']].map(([k, t]) => html`<div class="li"><span class="g">${t}</span><${Sw} on=${E.gx[k]} dis=${k === 'logo' && !cx.ch.logo} label=${t} set=${(v) => { E.gx[k] = v; E.bump(); }} /></div>`)}<div class="cb gd" style="gap:10px">${[['name', 'Non moun k ap pale a'], ['role', 'Tit oswa fonksyon'], ['tick', 'Tèks bann nouvèl la']].map(([k, t]) => html`<label class="s mu">${t}<input class="f" value=${E[k]} onInput=${(e) => set(k, e.target.value)} style="margin-top:5px" /></label>`)}</div></section>${air && html`<p class="mu s">Ou ka louvri lòt paj nan panel la, live la ap kontinye. Pa fèmen onglè a.</p>`}</div></div>`;
}
