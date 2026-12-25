// Pyès tout ekran yo pataje: ikon, chif, fèy ki monte, mikwo, siyal TV ak radyo.
import { html, useEffect, useRef, useState } from '../../vendor/preact.js';
import { LANG, api } from './nat.js';

export const I = {
  bk: 'M15 5l-7 7 7 7', nx: 'M9 5l7 7-7 7', set: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6', add: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', ok: 'M5 12l5 5 9-10', more: 'M5 12v.01M12 12v.01M19 12v.01', pen: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', del: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  tv: 'M3 6h18v12H3zM8 21h8', rd: 'M4 9h16v11H4zM7 9l9-5M8.500 14.500a2 2 0 1 0 4 0 2 2 0 0 0-4 0M16 13v.01M16 16v.01', mix: 'M6 4v8M6 16v4M12 4v3M12 11v9M18 4v10M18 18v2M4 14h4M10 9h4M16 16h4', live: 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM8 16a5.500 5.500 0 0 1 0-8M16 8a5.500 5.500 0 0 1 0 8M5 19a10 10 0 0 1 0-14M19 5a10 10 0 0 1 0 14', al: 'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20h4', grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  sv: 'M4 4h16v7H4zM4 13h16v7H4zM8 7.500h.01M8 16.500h.01', ek: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.500a4 4 0 0 1 0 7M18 14.500a7 7 0 0 1 4 6.500', me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', chat: 'M4 5h16v11H9l-5 4z', rule: 'M4 4h6v6H4zM14 14h6v6h-6zM7 10v4a3 3 0 0 0 3 3h4', chart: 'M4 20V10M10 20V4M16 20v-7M21 20H3', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', film: 'M4 5h16v14H4zM4 9h16M4 15h16M9 5v4M15 15v4', list: 'M4 6h16M4 12h16M4 18h10', log: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h3',
  re: 'M4 12a8 8 0 1 0 3-6.200M4 4v5h5', stop: 'M7 7h10v10H7z', go: 'M8 5l11 7-11 7z', pow: 'M12 3v9M7 6a8 8 0 1 0 10 0', skip: 'M5 5l10 7-10 7zM19 5v14', qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2', up: 'M12 19V6M6 11l6-6 6 6M5 21h14', out: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', find: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5', send: 'M4 12l16-8-5 16-3-7z',
  rec: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 11v2', cut: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.500 8L20 18M8.500 16L20 6', safe: 'M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z', sos: 'M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM12 8v5M12 16v.01', horn: 'M4 10v4h4l7 5V5L8 10zM18 9a4 4 0 0 1 0 6', txt: 'M4 6h16M4 12h10M4 18h16', id: 'M3 6h18v12H3zM7 14h7M7 11h4', star: 'M12 4l2.400 5 5.600.8-4 4 1 5.700-5-2.700-5 2.700 1-5.700-4-4 5.600-.8z', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  cam2: 'M4 8h4l1.500-3h5L16 8h4v11H4zM12 16.500a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', cam: 'M3 7h12v10H3zM15 11l6-3v8l-6-3', flip: 'M4 9V7a2 2 0 0 1 2-2h11M14 2l3 3-3 3M20 15v2a2 2 0 0 1-2 2H7M10 22l-3-3 3-3', mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3', nomic: 'M4 4l16 16M9 9v2a3 3 0 0 0 4.500 2.600M15 11V6a3 3 0 0 0-5.700-1.300M5 11a7 7 0 0 0 10.500 6M12 18v3', bulb: 'M13 3L5 14h6l-1 7 8-11h-6z', phone: 'M8 3h8v18H8zM11 18h2', snd: 'M4 10v4h4l6 5V5l-6 5zM17 9a4 4 0 0 1 0 6M19.500 6.500a8 8 0 0 1 0 11', nosnd: 'M4 10v4h4l6 5V5l-6 5zM17 10l5 5M22 10l-5 5', warn: 'M12 4l9 16H3zM12 10v4M12 17v.01', dbl: 'M5 6l6 6-6 6M13 6l6 6-6 6', fp: 'M5 9a8 8 0 0 1 13.500-2.500M20 11c.3 3 0 5-.6 7M8 20c1.200-2.500 1.500-5 1.500-8a2.500 2.500 0 0 1 5 0c0 3-.3 6-1.500 9M4.500 16c.7-1.500 1-3 1-5M12 12c0 3.500-.4 6-1.500 9M17 12.500c0 2.500-.3 5-1 7.500',
};
export const Ic = ({ d, s = 22, fill }) => html`<svg aria-hidden="true" width=${s} height=${s} viewBox="0 0 24 24" fill=${fill ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d=${d} /></svg>`;
const LOC = LANG === 'ht' ? 'fr' : LANG;
export const num = (n) => Math.round(n || 0).toLocaleString(LOC), size = (b) => (b >= 1e12 ? (b / 1e12).toFixed(2) + ' TB' : b >= 1e9 ? (b / 1e9).toFixed(b >= 1e11 ? 0 : 1) + ' GB' : Math.round(b / 1e6) + ' MB');
export const mm = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${s >= 3600 ? Math.floor(s / 3600) + ':' : ''}${String(Math.floor(s % 3600 / 60)).padStart(s >= 3600 ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`; };
export const hm = (t) => new Date(t * 1000).toLocaleTimeString(LOC, { hour: 'numeric', minute: '2-digit' });
export const when = (t) => { const d = new Date(t * 1000); return d.toDateString() === new Date().toDateString() ? hm(t) : d.toLocaleString(LOC, { day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' }); };
export const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const host = (s) => s.url.replace(/^https?:\/\//, ''), img = (s, u) => (u && u !== '/static/kouveti.svg' ? (u.startsWith('http') ? u : s.url + u) : null);
/** Ti imaj yon tit. Si l pa gen imaj: yon ikon sou koulè chèn nan. */
export const Im = ({ s, u, cl = '' }) => { const x = img(s, u); return x ? html`<img class=${'im ' + cl} src=${x} alt="" loading="lazy" />` : html`<span class=${'im ick ' + cl}><${Ic} d=${cl === 'v' ? I.film : I.snd} s=${20} /></span>`; };
export const ST = { live: ['An dirèk', 'lv'], auto: ['Sou antèn', 'ok'], empty: ['Pa gen pwogram', 'wa'], down: ['Ap relanse', 'er'], off: ['Kanpe'/*#eta*/, 'mu'] };
export const go = (h) => { location.hash = h; }, back = (to) => () => (history.length > 1 ? history.back() : go(to || '/'));
export const buzz = (n = 12) => { try { navigator.vibrate?.(n); } catch { /* pa gen */ } };

/** App la mete fonksyon ki louvri yon fèy oswa yon ti mesaj isit la. */
export const UI = {}; export const say = (t, bad) => UI.toast?.({ t, bad }), sheet = (o) => UI.sheet?.(o);
export const act = async (fn, ok) => { try { const r = await fn(); if (ok) say(ok); return r ?? true; } catch (e) { say(e.message, true); return null; } };
export const ask = (t, x, yes, bad) => new Promise((ok) => sheet({ t, close: () => ok(false), el: (end) => html`<p class="mu big1">${x}</p><button class=${'b ' + (bad ? 'dg' : 'pr')} onClick=${() => { ok(true); end(); }}>${yes}</button><button class="b" onClick=${() => { ok(false); end(); }}>Anile</button>` }));
/** Yon ti fèy pou ekri yon tèks. */
export const write = (t, l, v, save, o = {}) => { let x = v || ''; sheet({ t, el: (end) => html`<label class="l">${l}${o.one ? html`<input class="f" value=${v || ''} maxlength=${o.max || 200} onInput=${(z) => { x = z.target.value; }} />` : html`<textarea class="f" onInput=${(z) => { x = z.target.value; }}>${v || ''}</textarea>`}</label><button class="b pr" onClick=${async () => { if (await act(() => save(x.trim()), o.ok ?? 'Sove')) end(); }}>${o.go || 'Sove'}</button>` }); };
/** Done ki rafrechi poukont yo pandan ekran an louvri. */
export function useApi(s, path, every) {
  const [d, set] = useState(null), [err, se] = useState(null), t = useRef(0), load = async () => { if (!path) return; const n = ++t.current; try { const r = await api(s, 'GET', path); if (n === t.current) { set(r); se(null); } } catch (e) { if (n === t.current) se(e); } };
  useEffect(() => { set(null); se(null); load(); if (!every) return () => { t.current++; }; const k = setInterval(() => !document.hidden && load(), every), v = () => !document.hidden && load(); document.addEventListener('visibilitychange', v); return () => { clearInterval(k); t.current++; document.removeEventListener('visibilitychange', v); }; }, [s.id, path, every]); return [d, err, load, set];
}
export const useTick = (ms = 1000) => { const [, f] = useState(0); useEffect(() => { const k = setInterval(() => f((x) => x + 1), ms); return () => clearInterval(k); }, [ms]); };

export const Sw = ({ on, set, l }) => html`<button type="button" class="sw" role="switch" aria-checked=${!!on} aria-label=${l} onClick=${() => { buzz(); set(!on); }}></button>`;
export const Bad = ({ e, again }) => html`<div class="emp"><p>${e.message}</p><button class="b" onClick=${again}>Eseye ankò</button></div>`;
export const Wait = () => html`<div class="emp" aria-label="Ap chaje…"><span class="spin"></span></div>`;
export const Head = ({ t, x, to, right }) => html`<header class="hd"><button class="gl no" aria-label="Retounen" onClick=${back(to)}><${Ic} d=${I.bk} s=${25} /></button><span class="g"><h1 class="el">${t}</h1>${x && html`<p class="mu s el">${x}</p>`}</span>${right}</header>`;
export const Chip = ({ on, set, children, cl = '' }) => html`<button class=${'chp ' + cl} aria-pressed=${!!on} onClick=${() => { buzz(6); set(!on); }}>${children}</button>`;
export const Tabs = ({ L, v, set }) => html`<div class="tabs" role="tablist">${L.map(([k, t]) => html`<button role="tab" aria-selected=${v === k} onClick=${() => set(k)}>${t}</button>`)}</div>`;
/** Yon bouton moun nan kenbe: dwèt la ka glise deyò li san li pa lage. */
export const Hold = ({ down, up, children, ...p }) => { const on = useRef(false), end = () => { if (!on.current) return; on.current = false; up(); }; return html`<button ...${p} onContextMenu=${(e) => e.preventDefault()} onPointerDown=${(e) => { if (e.button) return; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* yon tès */ } on.current = true; buzz(20); down(); }} onPointerUp=${end} onPointerCancel=${end} onKeyDown=${(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); on.current = true; down(); } }} onKeyUp=${(e) => { if (e.key === ' ' || e.key === 'Enter') end(); }}>${children}</button>`; };

/** Liy odyans lan. */
export const Line = ({ d, h = 96 }) => { const mx = Math.max(1, ...d) * 1.12, P = d.map((v, i) => `${(i / Math.max(1, d.length - 1) * 358).toFixed(1)} ${(h - 4 - v / mx * (h - 14)).toFixed(1)}`), l = 'M' + P.join('L'); return html`<svg viewBox=${`0 0 358 ${h}`} width="100%" height=${h} preserveAspectRatio="none" style="display:block" aria-hidden="true">${d.length > 1 && html`<path d=${`${l}L358 ${h}L0 ${h}z`} fill="var(--ac)" opacity=".18" /><path d=${l} fill="none" stroke="var(--ac)" vector-effect="non-scaling-stroke" stroke-width="2.500" stroke-linejoin="round" stroke-linecap="round" />`}</svg>`; };

/** Mikwo pou yon vwa kout: kenbe, pale, lage. */
export class Mic {
  async start() {
    this.want = true; let st; try { st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch { this.want = false; throw new Error('Bay app la dwa sou mikwo a'); }
    if (!this.want) { st.getTracks().forEach((t) => t.stop()); return false; } this.st = st; this.L = []; const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m)); this.r = new MediaRecorder(st, type ? { mimeType: type, audioBitsPerSecond: 96000 } : {}); this.r.ondataavailable = (e) => e.data.size && this.L.push(e.data); this.t = Date.now(); this.r.start(); return true;
  }
  /** Fini. Retounen vwa a, oswa null si moun nan te lage bouton an twò vit. */
  stop() { this.want = false; const r = this.r; if (!r) return Promise.resolve(null); this.r = null; return new Promise((ok) => { r.onstop = () => { this.st.getTracks().forEach((t) => t.stop()); ok(Date.now() - this.t < 500 || !this.L.length ? null : new Blob(this.L, { type: r.mimeType })); }; r.stop(); }); }
}

// ───────────── Siyal yo ─────────────
let hls; const loadHls = () => (window.Hls ? Promise.resolve() : (hls ||= new Promise((ok, no) => { const t = document.createElement('script'); t.src = new URL('../../vendor/hls.js', import.meta.url).href; t.onload = ok; t.onerror = no; document.head.append(t); })));
/** Siyal TV a. San son, li pran pi piti kalite a: sa menaje entènèt telefòn nan. */
export function Tv({ s, slug, mute, cl = '', low }) {
  const v = useRef(), H = useRef(), [ok, so] = useState(false), [n, again] = useState(0);
  useEffect(() => {
    let dead, t; const el = v.current, fail = () => { if (dead) return; so(false); t = setTimeout(() => again((x) => x + 1), 5000); }, u = `${s.url}/hls/${slug}/live.m3u8`;
    loadHls().then(() => { if (dead) return; if (window.Hls.isSupported()) { const h = H.current = new window.Hls({ liveDurationInfinity: true, capLevelToPlayerSize: true, startLevel: low ? 0 : -1, maxBufferLength: 12, backBufferLength: 10 }); if (low) h.autoLevelCapping = 0; h.on('hlsError', (_, x) => x.fatal && fail()); h.loadSource(u); h.attachMedia(el); } else { el.src = u; el.onerror = fail; } el.play().catch(() => {}); }, fail);
    return () => { dead = true; clearTimeout(t); H.current?.destroy(); H.current = null; el.onerror = null; el.removeAttribute('src'); el.load(); };
  }, [s.id, slug, n]);
  useEffect(() => { if (H.current) H.current.autoLevelCapping = low ? 0 : -1; }, [low]);
  useEffect(() => { v.current.muted = mute; if (!mute) v.current.play().catch(() => {}); }, [mute]);
  return html`<video ref=${v} class=${cl} style=${ok ? '' : 'opacity:0'} playsinline autoplay muted=${mute} onPlaying=${() => so(true)}></video>`;
}
/** Radyo a kontinye jwe pandan moun nan chanje ekran. */
export const Fm = { el: null, id: null, f: new Set(), set(id) { this.id = id; for (const x of this.f) x(id); }, stop() { if (this.el) { this.el.onerror = null; this.el.pause(); this.el.removeAttribute('src'); this.el.load(); } this.set(null); },
  async play(s, d) { this.stop(); this.set(s.id + d.id); try { const O = await api(s, 'GET', `/channels/${d.id}/outputs`), o = O.find((x) => x.enabled); if (!o || this.id !== s.id + d.id) throw 0; const el = this.el ||= new Audio(); el.src = `${s.url}/listen/${d.slug}/${o.name}${d.tok ? '?t=' + d.tok : ''}`; el.onerror = () => { this.stop(); say('Siyal la pa louvri', true); }; await el.play(); } catch (e) { if (e?.name !== 'AbortError') { this.stop(); say('Siyal la pa louvri', true); } } } };
export const useFm = (s, d) => { const [id, set] = useState(Fm.id); useEffect(() => { Fm.f.add(set); return () => Fm.f.delete(set); }, []); const on = !!d && id === s.id + d.id; return [on, () => (on ? Fm.stop() : Fm.play(s, d))]; };
/** Kote tit la rive kounye a, an segonn. */
export const useAt = (d) => { useTick(500); const off = useRef(0); useEffect(() => { if (d) off.current = d.t - Date.now() / 1000; }, [d?.t]); const n = d?.now; return n?.duration ? Math.min(n.duration, Math.max(0, Date.now() / 1000 + off.current - n.started)) : 0; };
/** Limen, kanpe oswa relanse yon chèn. */
export const power = async (s, c, k) => { if (k === 'off' && !(await ask(`Kanpe ${c.name}?`, c.type === 'tv' ? 'Moun k ap gade yo ap pèdi siyal la.' : 'Moun k ap koute yo ap pèdi siyal la.', 'Wi, kanpe l', true))) return null; if (k === 'restart' && ['live', 'auto'].includes(c.status) && !(await ask(`Relanse ${c.name}?`, 'Siyal la ka koupe kèk segonn.', 'Wi, relanse l'))) return null; return act(() => api(s, 'POST', `/channels/${c.id}/power`, { do: k }, 40000), k === 'on' ? 'Chèn nan ap limen' : k === 'off' ? 'Chèn nan kanpe' : 'Chèn nan ap relanse'); };
