// Voye kamera oswa mikwo telefòn nan bay sèvè a san pèdi anyen: chak moso rete sou telefòn nan jiskaske sèvè a di li resevwa l.
// Menm kòd la sèvi nan paj kamera a ak nan app admin an.
const DB = 'voye';
const db = () => new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => { r.result.createObjectStore('ses', { keyPath: 'id' }); r.result.createObjectStore('moso'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let D; const st = async (n, m, f) => { D ||= db(); const t = (await D).transaction(n, m), r = f(t.objectStore(n)); return new Promise((ok, no) => { t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); };
const key = (id, seg, n) => [id, seg, n];
const pick = (v) => ['video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].filter((m) => m.startsWith(v ? 'video' : 'audio')).find((m) => window.MediaRecorder?.isTypeSupported(m));

/**
 * net: { put(path, blob), post(path, body) } sou /api/pub/voye. ses: { id, k, type }. on(eta) rele chak fwa eta a chanje.
 * eta: { net, on, late, sec, end, done }
 */
export class Voye {
  constructor(net, ses, stream, on, opt = {}) {
    Object.assign(this, { net, ses, stream, on, opt, segs: {}, seg: -1, live: [], back: [], bits: opt.bits || 2.5e6, t0: Date.now(), turn: Date.now(), st: { net: true, on: false, late: 0, sec: 0, end: false, done: null } });
    st('ses', 'readwrite', (o) => o.put({ id: ses.id, k: ses.k, url: opt.url || '', key: opt.sid || '', segs: {}, t: Date.now() })).catch(() => { this.mem = new Map(); });
    this.rotate(); this.timer = setInterval(() => this.beat(), 2000); this.pump(true); this.pump(false);
  }
  set(o) { Object.assign(this.st, o); this.st.late = this.live.length + this.back.length; this.st.sec = Math.round((Date.now() - this.t0) / 1000); this.on({ ...this.st }); }
  async save(seg, n, blob) { if (this.mem) return void this.mem.set(`${seg}-${n}`, blob); try { const buf = await blob.arrayBuffer(); await st('moso', 'readwrite', (o) => o.put(buf, key(this.ses.id, seg, n))); await st('ses', 'readwrite', (o) => o.put({ id: this.ses.id, k: this.ses.k, url: this.opt.url || '', key: this.opt.sid || '', segs: { ...this.segs }, end: this.st.end, t: this.t0 })); } catch { this.mem ||= new Map(); this.mem.set(`${seg}-${n}`, blob); } }
  async read(seg, n) { const m = this.mem?.get(`${seg}-${n}`); if (m) return m; const b = await st('moso', 'readonly', (o) => o.get(key(this.ses.id, seg, n))); return b && new Blob([b]); }
  async free(seg, n) { this.mem?.delete(`${seg}-${n}`); await st('moso', 'readwrite', (o) => o.delete(key(this.ses.id, seg, n))).catch(() => {}); }
  /** Yon nouvo bout: live la reprann nan prezan, sa ki te rete yo pase dèyè. */
  rotate() {
    const old = this.rec, seg = ++this.seg, v = this.stream.getVideoTracks().length > 0; this.back.push(...this.live); this.live = []; this.segs[seg] = 0; let n = 0, q = Promise.resolve();
    const type = pick(v), r = this.rec = new MediaRecorder(this.stream, { ...(type && { mimeType: type }), ...(v ? { videoBitsPerSecond: this.bits, audioBitsPerSecond: 128000 } : { audioBitsPerSecond: 160000 }) });
    r.ondataavailable = (e) => { if (!e.data.size) return; const i = n++; this.segs[seg] = n; q = q.then(() => this.save(seg, i, e.data)).then(() => { (seg === this.seg ? this.live : this.back).push([seg, i]); this.set({}); this.wake?.(); this.wake2?.(); }); };
    r.onstop = () => { if (r === this.rec && this.st.end) q.then(() => this.last?.()); }; r.start(1000); if (old && old.state !== 'inactive') old.stop();
  }
  /** Vire kamera a: anrejistrè a pa ka chanje sous, kidonk nou fè yon nouvo bout. */
  swap(stream) { this.stream = stream; this.rotate(); }
  async pump(front) {
    let wait = 500;
    for (;;) {
      if (this.dead) return; const L = front ? this.live : this.back; if (!L.length || (!front && !this.st.net)) { await new Promise((ok) => { this[front ? 'wake' : 'wake2'] = ok; setTimeout(ok, 1000); }); continue; }
      const [seg, n] = L[0], blob = await this.read(seg, n).catch(() => null); if (!blob) { L.shift(); continue; }
      try {
        await this.net.put(`${this.ses.id}/${seg}/${n}?k=${this.ses.k}`, blob); const i = L.findIndex((x) => x[0] === seg && x[1] === n), M = i >= 0 ? L : this.back, j = i >= 0 ? i : M.findIndex((x) => x[0] === seg && x[1] === n); if (j >= 0) M.splice(j, 1); this.free(seg, n); wait = 500;
        // Rezo a tounen apre yon koupi, oswa li twò dousman: rekòmanse live la nan prezan.
        if (front) { const late = this.live.length; if (!this.st.end && ((this.lost && Date.now() - this.lost > 3000) || late > 8)) { if (!this.lost && this.bits > 6e5) this.bits = Math.round(this.bits / 2); this.rotate(); } this.lost = 0; }
        this.set({ net: true });
      } catch (e) { if (e.http === 404) { this.gone(); return; } if (front) { this.lost ||= Date.now(); this.set({ net: false }); } await new Promise((ok) => setTimeout(ok, wait)); wait = Math.min(wait * 2, 4000); }
    }
  }
  async beat() {
    let bat = null; try { bat = Math.round((this.b ||= await navigator.getBattery()).level * 100); } catch { /* navigatè a pa bay li */ }
    try {
      const r = await this.net.post(`${this.ses.id}?k=${this.ses.k}`, { segs: this.segs, bat, end: this.st.end }); if (r.out && !this.st.end) return this.stop();
      if (r.dead && !this.st.end && Date.now() - this.turn > 8000) { this.turn = Date.now(); this.rotate(); }
      // Yon moso sèvè a pa genyen, men ki pa nan okenn fil: voye l ankò.
      for (const [s, n] of r.missing) if ((s !== this.seg || this.st.end) && ![...this.live, ...this.back].some((x) => x[0] === s && x[1] === n)) this.back.push([s, n]);
      this.set({ on: r.on, done: r.done }); if (this.st.end && r.done) { this.dead = true; clearInterval(this.timer); await wipe(this.ses.id); this.fini?.(); }
    } catch (e) { if (e.http === 404) this.gone(); else this.set({ on: false, net: false }); }
  }
  gone() { this.dead = true; clearInterval(this.timer); wipe(this.ses.id); this.set({ end: true, on: false, done: 'ale' }); }
  /** Fini live la. Retounen lè tout moso yo rive sou sèvè a. */
  stop() { if (this.st.end) return this.p; this.set({ end: true, on: false }); this.p = new Promise((ok) => { this.fini = ok; }); const r = this.rec, go = () => { this.beat(); }; this.last = go; if (r.state === 'inactive') go(); else r.stop(); return this.p; }
}
const wipe = async (id) => { await st('ses', 'readwrite', (o) => o.delete(id)).catch(() => {}); await st('moso', 'readwrite', (o) => o.delete(IDBKeyRange.bound([id], [id, []]))).catch(() => {}); };
/** Moso ki te rete sou telefòn nan lè app la te fèmen: voye yo kounye a. net(ses) bay koneksyon an oswa null. */
export async function rest(net) {
  let L = []; try { L = await st('ses', 'readonly', (o) => o.getAll()); } catch { return 0; } let n = 0;
  for (const s of L) { const w = net(s); if (!w) { if (Date.now() - s.t > 3 * 86400e3) await wipe(s.id); continue; } const K = await st('moso', 'readonly', (o) => o.getAllKeys(IDBKeyRange.bound([s.id], [s.id, []])));
    try { for (const k of K) { const b = await st('moso', 'readonly', (o) => o.get(k)); await w.put(`${s.id}/${k[1]}/${k[2]}?k=${s.k}`, new Blob([b])); await st('moso', 'readwrite', (o) => o.delete(k)); n++; } await w.post(`${s.id}?k=${s.k}`, { segs: s.segs, end: true }); await wipe(s.id); } catch (e) { if (e.http === 404) await wipe(s.id); } } return n;
}
/** Koneksyon ak fetch: pou paj kamera a, ak app la nan yon navigatè. */
export const web = (base = '') => { const go = async (m, p, body, h) => { const r = await fetch(`${base}/api/pub/voye/${p}`, { method: m, body, headers: h, credentials: 'omit', signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Object.assign(new Error(String(r.status)), { http: r.status }); return r.json(); }; return { put: (p, b) => go('PUT', p, b, { 'content-type': 'application/octet-stream' }), post: (p, b) => go('POST', p, JSON.stringify(b), { 'content-type': 'application/json' }) }; };
