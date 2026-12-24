// Paj yon envite: li montre kamera l, li tann, epi li pale ak estidyo a an dirèk.
import { html, render, useState, useEffect, useRef, api, Logo, store, why } from './lib.js';

const tok = decodeURIComponent(location.pathname.split('/')[2] || ''), key = crypto.getRandomValues(new Uint32Array(4)).join('');
const Vid = ({ st, mute, mirror }) => { const r = useRef(); useEffect(() => { r.current.srcObject = st; if (st) r.current.play().catch(() => {}); }, [st]); return html`<video ref=${r} playsinline muted=${mute} style=${`width:100%;height:100%;object-fit:contain;${mirror ? 'transform:scaleX(-1)' : ''}`}></video>`; };
const S = { ask: '', wait: 'Estidyo a wè ou la. Tann yo kite w antre.', in: 'Ou nan estidyo a', lost: 'Koneksyon an koupe. N ap eseye ankò.' };

function App() {
  const [info, si] = useState(null), [err, se] = useState(''), [cam, sc] = useState(null), [ret, sr] = useState(null), [st, ss] = useState('ask'), [air, sa] = useState(false), [name, sn] = useState(store.get('chat', '')), [mic, sm] = useState(true), [vid, sv] = useState(true), X = useRef({}).current;
  useEffect(() => { api('GET', '/pub/envite/' + tok).then(si).catch((e) => se(e.message)); return () => X.ws?.close(); }, []);
  const open = async () => { if (!navigator.mediaDevices) return se('Navigatè a bloke kamera a. Paj la bezwen HTTPS.'); const a = { echoCancellation: true, noiseSuppression: true, autoGainControl: true }; let s; try { s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: a }); } catch { try { s = await navigator.mediaDevices.getUserMedia({ audio: a }); } catch { return se('Nou pa jwenn aksè nan kamera ak mikwo a. Bay navigatè a pèmisyon, epi rechaje paj la.'); } } sc(s); return s; };
  const call = async (s) => {
    X.pc?.close(); const pc = X.pc = new RTCPeerConnection({ iceServers: X.ice || [] }), back = new MediaStream(); X.q = [];
    for (const t of s.getTracks()) pc.addTrack(t, s); if (!s.getVideoTracks().length) pc.addTransceiver('video', { direction: 'recvonly' });
    pc.ontrack = (e) => { back.addTrack(e.track); sr(new MediaStream(back.getTracks())); }; pc.onicecandidate = (e) => e.candidate && X.ws.send(JSON.stringify({ t: 'sig', d: { ice: e.candidate } })); pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') X.ws.close(); };
    await pc.setLocalDescription(await pc.createOffer()); X.ws.send(JSON.stringify({ t: 'sig', d: { sdp: pc.localDescription } }));
  };
  const join = (s) => {
    const ws = X.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/pub/envite/${tok}`);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hi', name: X.name, key }));
    ws.onmessage = async (e) => { const m = JSON.parse(e.data), pc = X.pc; if (m.t === 'ice') X.ice = m.ice; if (m.t === 'wait') { ss('wait'); sr(null); sa(false); pc?.close(); } if (m.t === 'in') { ss('in'); call(s); } if (m.t === 'air') sa(m.on); if (m.t === 'sig' && pc) try { if (m.d.sdp) { await pc.setRemoteDescription(m.d.sdp); for (const c of X.q.splice(0)) await pc.addIceCandidate(c); } else if (m.d.ice) pc.remoteDescription ? await pc.addIceCandidate(m.d.ice) : X.q.push(m.d.ice); } catch { ws.close(); } };
    ws.onclose = (e) => { X.pc?.close(); sr(null); sa(false); if (X.bye) return; if (e.code >= 4000) { s.getTracks().forEach((t) => t.stop()); sc(null); ss('ask'); return se(why(e.reason)); } ss('lost'); setTimeout(() => !X.bye && join(s), 3000); };
  };
  const go = async (e) => { e.preventDefault(); se(''); X.bye = false; X.name = name; store.set('chat', name); const s = cam || await open(); if (s) join(s); };
  const leave = () => { X.bye = true; X.ws?.close(); cam?.getTracks().forEach((t) => t.stop()); sc(null); ss('ask'); };
  const tog = (k, on, set) => { cam.getTracks().filter((t) => t.kind === k).forEach((t) => { t.enabled = !on; }); set(!on); };
  return html`<div class="app t" style=${`--ac:${info?.color || '#cf4c10'}`}><header class="wr r" style="min-height:66px"><${Logo} /><b class="g el" style="font-size:19px;font-weight:700">${info?.name || ''}</b>${air && html`<span class="tg">Sou antèn</span>`}</header>
  <main class="wr" style=${`display:grid;gap:18px;max-width:${ret ? 1320 : 760}px`}>${info && html`<div><h1>${st === 'ask' ? 'Yo envite w nan estidyo a' : S[st]}</h1>${st === 'ask' && html`<p class="mu">Mete yon ekoutè si w genyen, pou son an pi pwòp.</p>`}</div>`}${err && html`<p class="er" role="alert">${err}</p>`}
  ${info && html`<div style=${`display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(${ret ? 420 : 300}px,100%),1fr))`}>${ret && html`<div><div class="pl"><${Vid} st=${ret} /></div><p class="s mu" style="padding-top:8px">Sa piblik la wè</p></div>`}<div><div class="pl">${cam?.getVideoTracks().length ? html`<${Vid} st=${cam} mute mirror />` : html`<p class="ms">${cam ? 'Pa gen kamera, son sèlman' : 'Kamera ou ap parèt isit la'}</p>`}</div><p class="s mu" style="padding-top:8px">Ou menm</p></div></div>
  ${st === 'ask' ? html`<form class="r" style="flex-wrap:wrap" onSubmit=${go}><input class="f" style="flex:1 1 220px" aria-label="Non ou" placeholder="Non ou" required maxlength="40" value=${name} onInput=${(e) => sn(e.target.value)} />${!cam && html`<button type="button" class="b" onClick=${open}>Teste kamera a</button>`}<button class="b p">Antre</button></form>` : html`<div class="r" style="flex-wrap:wrap"><button class="b" aria-pressed=${!mic} onClick=${() => tog('audio', mic, sm)}>${mic ? 'Koupe mikwo a' : 'Louvri mikwo a'}</button><button class="b" aria-pressed=${!vid} onClick=${() => tog('video', vid, sv)}>${vid ? 'Koupe kamera a' : 'Louvri kamera a'}</button><button class="b" onClick=${leave}>Soti</button></div>`}`}</main></div>`;
}
render(html`<${App} />`, document.getElementById('app'));
