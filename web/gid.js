// Premye pa yo: akèy yon panel san chèn, ak gid 3 etap yon nouvo chèn.
import { html, useState, useRef, GET, I, Ic, store, size } from './lib.js';
import { act, say } from './ui.js';
import { upload } from './pages.js';

const KIN = [
  ['tv', I.dir, 'Chèn TV', 'Mete videyo ou yo, bati yon orè, pase an dirèk ak kamera ou oswa telefòn ou.', 'Kreye yon chèn TV'],
  ['rd', I.mus, 'Estasyon radyo', 'Mete mizik ou, kite AutoDJ a jwe 24 sou 24, pran mikwo a lè ou vle.', 'Kreye yon estasyon'],
];
/** Panel la san chèn nan espas sa a. */
export function Akey({ tv, adm, name, chs, pick }) {
  if (!adm) return html`<section class="c"><div class="emp"><p>Pa gen anyen ki asiyen ba ou nan espas sa a. Pale ak administratè a.</p></div></section>`;
  const L = chs.length ? KIN.filter(([k]) => (k === 'tv') === tv) : KIN;
  return html`<section class="ak"><header><p class="s">${name}</p><h1>${chs.length ? (tv ? 'Premye chèn TV ou' : 'Premye estasyon radyo ou') : 'Kisa ou vle mete sou antèn?'}</h1><p>Yon non sifi pou kòmanse. Ou ka chanje tout rès la pita.</p></header>
  <div class="akl">${L.map(([k, d, t, x, b]) => html`<button key=${k} class=${'ak1 ' + k} onClick=${() => pick(k)}><span class="aki"><${Ic} d=${d} s=${30} w=${1.8} /></span><b>${t}</b><span class="akx">${x}</span><span class="akb">${b}<${Ic} d="M5 12h14M13 6l6 6-6 6" s=${17} /></span></button>`)}</div></section>`;
}

/** Gid yon nouvo chèn. Li ale poukont li lè 3 etap yo fin fèt, oswa lè moun nan kache l. */
export function Gid({ cx }) {
  const g = cx.live?.start, key = 'gid' + cx.ch.id, [shut, close] = useState(() => store.get(key, false)), [up, su] = useState(null), li = useRef(), fi = useRef(), { tv, ch } = cx, stu = tv ? 'estidyo' : 'konsol';
  if (!g || shut) return null;
  const S = [
    { k: 'logo', ok: !!ch.logo, w: cx.can('grafik', 'reglaj'), t: 'Mete logo ou', x: tv ? 'Li parèt sou ekran an ak sou paj piblik la.' : 'Li parèt sou paj piblik la ak nan jwè a.', b: 'Chwazi yon imaj', go: () => li.current.click() },
    { k: 'media', ok: g.media > 0 && !g.work, busy: g.work > 0, w: cx.can('medya'), t: tv ? 'Voye premye videyo ou' : 'Voye premye mizik ou', x: g.work ? 'Fichye a rive. Platfòm nan ap prepare l pou antèn nan.' : tv ? 'Li pase sou antèn poukont li, san ou pa bezwen fè yon orè.' : 'AutoDJ a jwe yo poukont li, youn apre lòt.', b: tv ? 'Chwazi videyo' : 'Chwazi mizik', go: () => fi.current.click() },
    { k: 'live', ok: g.live, w: cx.can('live') && cx.has(stu), t: 'Pase an dirèk', x: tv ? 'Ak kamera òdinatè ou, telefòn ou oswa OBS.' : 'Ak mikwo ou, dirèkteman nan navigatè a.', b: tv ? 'Louvri estidyo a' : 'Louvri konsòl la', go: () => cx.go(stu) },
  ].filter((s) => s.w), n = S.filter((s) => s.ok).length, cur = S.find((s) => !s.ok && !s.busy)?.k;
  if (n === S.length) return null;
  const logo = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f && await act(() => upload(cx.base + '/logo', f), 'Logo a sove')) cx.reload(); };
  const media = async (e) => {
    const L = [...e.target.files]; e.target.value = ''; if (!L.length) return;
    const pl = await GET(cx.base + '/playlists').then((r) => r.find((p) => p.type === 'std')?.id ?? '', () => '');
    for (const [i, f] of L.entries()) { try { await upload(`${cx.base}/upload?name=${encodeURIComponent(f.name)}&playlist=${pl}`, f, (p) => su({ p, i, n: L.length, size: f.size })); } catch (err) { say(err.message, true); } }
    su(null); cx.poll();
  };
  return html`<section class="c gid" aria-label="Premye pa yo"><div class="gh"><div class="g"><h2>${n ? 'Kontinye konsa' : tv ? 'Mete chèn ou sou antèn' : 'Mete estasyon ou sou antèn'}</h2><p class="mu s">${n} sou ${S.length} fèt</p></div><button class="b gh0" onClick=${() => { store.set(key, true); close(true); }}>Kache gid la</button></div>
  <span class="gb"><i style=${`width:${n / S.length * 100}%`}></i></span>
  <ol>${S.map((s, i) => html`<li key=${s.k} class=${s.ok ? 'ok' : cur === s.k ? 'on' : ''}><span class="gn n">${s.ok ? html`<${Ic} d="M5 12.500l4.500 4.500L19 7.500" s=${17} w=${2.6} />` : i + 1}</span><div class="g"><b>${s.t}</b>${!s.ok && html`<p class="mu s">${s.x}</p>`}
    ${s.k === 'media' && up && html`<div role="status"><span class="gb" style="margin:9px 0 4px"><i style=${`width:${up.p * 100}%`}></i></span><p class="mu s n">${Math.round(up.p * 100)}%, ${size(up.size)}${up.n > 1 ? `, ${up.i + 1} / ${up.n}` : ''}</p></div>`}</div>
    ${!s.ok && !s.busy && !(s.k === 'media' && up) && html`<button class=${'b ' + (cur === s.k ? 'p' : '')} onClick=${s.go}>${s.b}</button>`}</li>`)}</ol>
  <input ref=${li} type="file" accept="image/*" hidden onChange=${logo} /><input ref=${fi} type="file" accept=${tv ? 'video/*' : 'audio/*'} multiple hidden onChange=${media} /></section>`;
}
