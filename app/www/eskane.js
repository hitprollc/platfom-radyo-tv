// Eskane yon kòd QR ak kamera a. Tout fèt sou telefòn nan.
import { html, useEffect, useRef, useState } from '../../vendor/preact.js';
export function Scan({ done, close }) {
  const v = useRef(), [err, se] = useState('');
  useEffect(() => {
    let st, dead, t; const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    const lib = window.jsQR ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('../../vendor/jsqr.js', import.meta.url).href; s.onload = ok; s.onerror = no; document.head.append(s); });
    const look = () => { if (dead) return; const e = v.current; if (e?.videoWidth) { const k = Math.min(1, 720 / Math.max(e.videoWidth, e.videoHeight)); c.width = e.videoWidth * k; c.height = e.videoHeight * k; g.drawImage(e, 0, 0, c.width, c.height); const r = window.jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' }); if (r?.data) { navigator.vibrate?.(40); return done(r.data); } } t = setTimeout(look, 160); };
    Promise.all([navigator.mediaDevices ? navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } }) : Promise.reject(new Error()), lib]).then(([s]) => { st = s; if (dead) return s.getTracks().forEach((x) => x.stop()); v.current.srcObject = s; v.current.play().catch(() => {}); look(); }, () => se('Kamera a pa louvri. Bay app la dwa sou kamera a, oswa mete adrès la alamen.'));
    return () => { dead = true; clearTimeout(t); st?.getTracks().forEach((x) => x.stop()); };
  }, []);
  return html`<div class="scan" role="dialog" aria-label="Eskane kòd la"><video ref=${v} muted playsinline></video>${!err && html`<div class="fr"></div>`}<p>${err || 'Mete kòd QR la nan kare a'}</p><button class="b" onClick=${close}>Fèmen</button></div>`;
}
