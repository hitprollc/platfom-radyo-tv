// Paj kamera a: yon telefòn eskane kòd la, epi li tounen yon kamera pou chèn nan. Pa gen anyen pou enstale.
import { html, render, useEffect, useRef, useState } from './vendor/preact.js';
import { Voye, rest, web } from './voye.js';

const tok = location.pathname.split('/')[2], api = async (m, body) => { const r = await fetch('/api/pub/kamera/' + tok, { method: m, headers: { 'content-type': 'application/json', 'x-lang': document.documentElement.lang }, body: body && JSON.stringify(body) }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Sèvè a pa reponn'); return j; };
const Ic = ({ d, s = 26 }) => html`<svg aria-hidden="true" width=${s} height=${s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d=${d} /></svg>`;
const I = { flip: 'M4 9V7a2 2 0 0 1 2-2h11M14 2l3 3-3 3M20 15v2a2 2 0 0 1-2 2H7M10 22l-3-3 3-3', mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3', off: 'M4 4l16 16M9 9v2a3 3 0 0 0 4.500 2.600M15 11V6a3 3 0 0 0-5.700-1.300M5 11a7 7 0 0 0 10.500 6M12 18v3', bulb: 'M13 2L5 13h6l-1 9 8-11h-6z' };
const mm = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, cam = (f) => navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: f }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });

function App() {
  const [i, si] = useState(null), [e, se] = useState(''), [name, sn] = useState(localStorage.getItem('kam-non') || ''), [busy, sb] = useState(false), [s, ss] = useState(null), [mute, sm] = useState(false), [lamp, sl] = useState(null), V = useRef(), W = useRef(), F = useRef('environment'), Z = useRef();
  useEffect(() => { api('GET').then((r) => { si(r); document.documentElement.style.setProperty('--ac', r.color); }, (x) => se(x.message)); rest(() => web()).catch(() => {}); }, []);
  const show = (st) => { V.current.srcObject = st; const t = st.getVideoTracks()[0]; sl(t.getCapabilities?.().torch ? false : null); };
  const awake = async () => { try { Z.current = await navigator.wakeLock.request('screen'); } catch { /* pa gen */ } }; useEffect(() => { const f = () => { if (!document.hidden && W.current && !W.current.st.end) awake(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  const go = async (ev) => {
    ev.preventDefault(); se(''); sb(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Navigatè sa a pa ka voye kamera a. Eseye ak Chrome.'); let st; try { st = await cam(F.current); } catch { throw new Error('Bay paj sa a pèmisyon pou l sèvi ak kamera a ak mikwo a.'); }
      const r = await api('POST', { name }).catch((x) => { st.getTracks().forEach((t) => t.stop()); throw x; }); localStorage.setItem('kam-non', name); W.current = new Voye(web(), r, st, ss); show(st); awake();
    } catch (x) { se(x.message); } sb(false);
  };
  const flip = async () => { const old = W.current.stream; old.getVideoTracks().forEach((t) => t.stop()); F.current = F.current === 'user' ? 'environment' : 'user'; try { const st = await cam(F.current); st.getAudioTracks().forEach((t) => { t.enabled = !mute; }); old.getTracks().forEach((t) => t.stop()); W.current.swap(st); show(st); } catch { se('Lòt kamera a pa louvri'); } };
  const quit = async () => { W.current.stop(); W.current.stream.getTracks().forEach((t) => t.stop()); Z.current?.release?.(); }, live = s && !s.end;
  return html`<video ref=${V} class=${F.current === 'user' ? 'mir' : ''} autoplay playsinline muted hidden=${!live}></video>
  ${live ? html`<header><span class=${'tag ' + (s.on ? 'on' : '')}>${s.on ? 'SOU ANTÈN' : 'Pare'}</span><span class="tag n">${mm(s.sec)}</span></header>
    ${!s.net && html`<div class="card" role="status"><b>Rezo a koupe</b><p>Telefòn nan ap kontinye anrejistre. Sa ki manke yo ap rive lè rezo a tounen.</p></div>`}${s.net && s.late > 6 && html`<div class="card" role="status"><p>${s.late} moso ap rive toujou.</p></div>`}
    <footer><button class="r" aria-label="Vire kamera a" onClick=${flip}><${Ic} d=${I.flip} /></button><button class="stop" onClick=${quit}>Fini</button><button class="r" aria-pressed=${mute} aria-label=${mute ? 'Limen mikwo a' : 'Fèmen mikwo a'} onClick=${() => { W.current.stream.getAudioTracks().forEach((t) => { t.enabled = mute; }); sm(!mute); }}><${Ic} d=${mute ? I.off : I.mic} /></button>${lamp !== null && html`<button class="r" aria-pressed=${lamp} aria-label="Limyè" onClick=${() => { W.current.stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: !lamp }] }).then(() => sl(!lamp), () => {}); }}><${Ic} d=${I.bulb} /></button>`}</footer>`
    : s ? html`<main><h1>${s.done ? 'Mèsi, li fini' : 'Pa fèmen paj la'}</h1><p>${s.done ? 'Tout videyo a rive sou sèvè a.' : s.late ? html`${s.late} moso ap rive toujou.` : 'Sèvè a ap kole videyo a.'}</p>${s.done && html`<button class="go" onClick=${() => location.reload()}>Filme ankò</button>`}</main>`
    : html`<main>${i ? html`<p class="k">${i.brand}</p><h1>Vin yon kamera pou ${i.name}</h1><p>Moun ki nan rejis la ap wè imaj ou, epi se li ki deside kilè w sou antèn.</p><form onSubmit=${go}><label>Non kamera sa a<input value=${name} maxlength="40" placeholder="Egzanp: Foul la" onInput=${(x) => sn(x.target.value)} /></label><button class="go" disabled=${busy}>${busy ? 'Ap louvri…' : 'Louvri kamera a'}</button></form>` : !e && html`<p>Ap chaje…</p>`}${e && html`<p class="er" role="alert">${e}</p>`}</main>`}`;
}
render(html`<${App} />`, document.getElementById('app'));
