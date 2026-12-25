// Kòmansman an: premye ekran app la, kreye yon chèn, epi mete premye logo ak premye fichye a. Tout fèt nan app la.
import { html, useEffect, useRef, useState } from '../../vendor/preact.js';
import { LANG, api, upload } from './nat.js';
import { I, Ic, act, back, buzz, go, img, say, useApi } from './ek-baz.js';
import { Deko } from './deko.js';

export const LANGS = [['ht', 'Kreyòl'], ['fr', 'Français'], ['en', 'English'], ['es', 'Español']];
/** Figi yon chèn: logo li, oswa premye lèt non l. Yon radyo se yon plak k ap vire. */
export const Figi = ({ s, c, turn }) => { const l = img(s, c.logo), a = (c.name?.trim()[0] || '').toUpperCase(); return c.type === 'rd' ? html`<div class="plak" data-on=${!!turn}><span class="wou"></span><span class="mak">${l ? html`<img src=${l} alt="" />` : a || html`<${Ic} d=${I.rd} s=${34} />`}</span></div>` : html`<div class="kad">${l ? html`<img src=${l} alt="" />` : html`<b>${a || html`<${Ic} d=${I.tv} s=${54} />`}</b>`}</div>`; };

/** Playlist ki jwe tout tan an: se ladan l premye fichye yo ale, pou chèn nan jwe yo touswit. */
const gen = async (s, c) => { if (!c.can || c.can.some((x) => ['playlist', 'pib'].includes(x))) try { return (await api(s, 'GET', `/channels/${c.id}/playlists`)).find((p) => p.type === 'std' && p.enabled && !p.ad); } catch { /* wòl la pa wè yo */ } };
/** Yon fichye k ap monte kontinye menm si moun nan chanje ekran. */
export const Up = { v: null, f: new Set(), set(v) { this.v = v; for (const x of this.f) x(v); }, async send(s, c, kind, pl) {
  if (this.v) return say('Yon lòt fichye ap monte deja', true); buzz(); this.set({ id: s.id + c.id, kind, p: 0 }); if (!kind && pl === undefined) pl = (await gen(s, c))?.id;
  const r = await act(() => upload(s, `/channels/${c.id}/${kind === 'imaj' ? 'logo' : pl ? 'upload?playlist=' + pl : 'upload'}`, (p) => this.set({ id: s.id + c.id, kind, p }), kind)); this.set(null);
  const ok = r && r !== true; if (ok) { buzz(30); say(kind === 'imaj' ? 'Logo a la' : 'Fichye a monte'); } return ok; } };
export const useUp = (s, c) => { const [v, set] = useState(Up.v); useEffect(() => { Up.f.add(set); return () => Up.f.delete(set); }, []); return v && c && v.id === s.id + c.id ? v : null; };

/** Yon gwo bouton ki montre pwogrè fichye a andedan l. */
export const Send = ({ s, c, done, first }) => { const u = useUp(s, c), on = u && u.kind !== 'imaj'; return html`<button class="b pr big upb" disabled=${!!on} onClick=${async () => { if (await Up.send(s, c)) done?.(); }}>${on && html`<i style=${`width:${u.p * 100}%`}></i>`}<span class="r">${on ? html`Ap monte, <span class="n">${Math.round(u.p * 100)}%</span>` : html`<${Ic} d=${I.up} />${c.type === 'tv' ? (first ? 'Monte premye videyo a' : 'Monte yon videyo') : first ? 'Monte premye chante a' : 'Monte yon chante'}`}</span></button>`; };

/** Yon chèn ki poko gen anyen pou jwe: men kijan pou l kòmanse. */
export function Start({ s, c, on, load }) {
  const [M, , re] = useApi(s, on && c.can.some((x) => ['medya', 'gade', 'playlist'].includes(x)) ? `/channels/${c.id}/media` : null, 6000), tv = c.type === 'tv', wait = M?.items.find((m) => !['ok', 'err'].includes(m.status)), has = M?.items.some((m) => m.status === 'ok');
  return html`<div class="stt"><p>${wait ? html`Sèvè a ap prepare "${wait.title}". L ap antre sou antèn poukont li.` : has ? 'Fichye yo la, men okenn playlist pa jwe yo kounye a.' : tv ? 'Chèn nan pare. Mete yon videyo, oswa pase an dirèk ak kamera telefòn ou.' : 'Estasyon an pare. Mete yon chante, oswa pale an dirèk ak mikwo telefòn ou.'}</p>${c.can.includes('medya') && html`<${Send} s=${s} c=${c} first=${!M?.items.length} done=${() => { re(); load(); }} />`}${has && !wait ? html`<button class="b glb" onClick=${async () => { buzz(); const p = await gen(s, c); if (!p) return go(`/${s.id}/lis/${c.id}`); const O = await act(() => api(s, 'GET', `/channels/${c.id}/playlists/${p.id}/items`)); if (O && await act(() => api(s, 'PUT', `/channels/${c.id}/playlists/${p.id}/items`, { ids: [...new Set([...O.map((m) => m.id), ...M.items.filter((m) => m.status === 'ok').map((m) => m.id)])] }), 'Yo antre sou antèn')) load(); }}><${Ic} d=${I.go} fill />Jwe yo kounye a</button>` : c.can.includes('live') && html`<button class="b glb" onClick=${() => go(`/${s.id}/direk/${c.id}`)}><${Ic} d=${I.live} />Pase an dirèk</button>`}</div>`;
}

const Bo = ({ s, k, n }) => html`<button class=${'bo ' + k} onClick=${() => { buzz(); go(`/${s.id}/nouvo/${k}`); }}><${Deko} kind=${k} n=${n} /><span class="shade"></span><span class="bot r"><span class="g"><b>${k === 'tv' ? 'Yon chèn TV' : 'Yon estasyon radyo'}</b><span>${k === 'tv' ? 'Videyo, live, grafik, YouTube ak Facebook' : 'Mizik, jingle, DJ ak vwa w sou antèn'}</span></span><span class="gl ac"><${Ic} d=${I.nx} /></span></span></button>`;
/** Yon sèvè ki poko gen chèn: TV anwo, radyo anba, epi moun nan chwazi. */
export const Chwa = ({ s, me, top, only }) => html`<div class=${'hom chw ' + (only || '')}>${me?.user.admin ? html`<div class="bos">${(only ? [only] : ['tv', 'rd']).map((k) => html`<${Bo} key=${k} s=${s} k=${k} n=${0} />`)}</div>` : html`<${Deko} kind=${only || 'de'} /><span class="shade"></span>${me && html`<div class="mid ctr"><p class="big2">Poko gen chèn pou ou</p><p>Mande yon administratè ba w aksè sou youn.</p></div>`}`}${top}${me?.user.admin && !only && html`<header class="hey"><p>${s.name}</p><h1>Kisa n ap mete sou antèn?</h1></header>`}</div>`;

/** Non an, epi chèn nan fèt. Apre sa: logo, premye fichye, oswa dirèk. */
export function Nouvo({ s, me, kind, cs, load }) {
  const tv = kind !== 'rd', k = tv ? 'tv' : 'rd', [name, sn] = useState(''), [busy, sb] = useState(false), [c, sc] = useState(null), box = useRef(), up = useUp(s, c), x = (c && cs.find((y) => y.id === c.id)) || c || { type: k, name }, n = c ? c.id : cs.length;
  const make = async (e) => { e.preventDefault(); if (!name.trim() || busy) return; sb(true); box.current?.blur(); const r = await act(() => api(s, 'POST', '/channels', { type: k, name: name.trim(), descr: '' }, 40000)); sb(false); if (r) { buzz(60); sc(r); load(); } };
  if (me && !me.user.admin) return html`<div class="ful emp"><p>Se yon administratè ki ka kreye chèn.</p><button class="b" onClick=${back(`/${s.id}/ch`)}>Retounen</button></div>`;
  return html`<div class=${'ful nvo imv ' + k}><${Deko} kind=${k} n=${n} e=${c ? 1 : name.length / 30} /><span class="shade"></span><div class="r tp"><button class="gl" aria-label="Fèmen" onClick=${back(`/${s.id}/ch`)}><${Ic} d=${I.x} /></button></div>
  <div class="nvf"><${Figi} s=${s} c=${x} turn=${!!c} />${c && html`<button class="gl ac add" aria-label=${x.logo ? 'Chanje logo a' : 'Mete yon logo'} disabled=${!!up} onClick=${async () => { if (await Up.send(s, c, 'imaj')) load(); }}>${up?.kind === 'imaj' ? html`<span class="spin"></span>` : html`<${Ic} d=${x.logo ? I.pen : I.cam2} />`}</button>`}</div>
  ${c ? html`<div class="nvb"><div class="mid"><span class="tag ok"><${Ic} d=${I.ok} s=${15} />Li kreye</span><h1>${c.name}</h1><p>${x.logo ? 'Bèl! Kounye a, ba l yon bagay pou l jwe.' : 'Peze ti kamera a pou mete logo w. Epi ba l yon bagay pou l jwe.'}</p></div><${Send} s=${s} c=${c} first done=${() => { load(); go(`/${s.id}/ch/${c.id}`); }} /><div class="g2"><button class="b glb" onClick=${() => go(`/${s.id}/direk/${c.id}`)}><${Ic} d=${I.live} />An dirèk</button><button class="b glb" onClick=${() => go(`/${s.id}/ch/${c.id}`)}>Wè chèn nan</button></div></div>`
  : html`<form class="nvb" onSubmit=${make}><label class="mid"><span>${tv ? 'Kijan chèn TV a rele?' : 'Kijan estasyon an rele?'}</span><input ref=${box} class="nvn" value=${name} maxlength="60" autocomplete="off" autocapitalize="words" enterkeyhint="done" placeholder=${tv ? 'Non TV a' : 'Non radyo a'} onInput=${(e) => sn(e.target.value)} /></label><button class="b pr big" disabled=${!name.trim() || busy}>${busy ? 'Ap kreye…' : tv ? 'Kreye chèn nan' : 'Kreye estasyon an'}</button><p class="s" style="text-align:center">${tv ? '2 kalite videyo, yon paj piblik ak yon jwè ap pare touswit.' : '2 siyal son, yon paj piblik ak yon jwè ap pare touswit.'}</p></form>`}</div>`;
}

/** Premye ekran an, anvan okenn sèvè konekte. */
export const Hello = () => html`<div class="ful hel imv"><${Deko} kind="de" /><span class="shade"></span><div class="r tp"><span class="g"></span><select class="gls" aria-label="Lang" onChange=${(e) => { localStorage.setItem('lang', e.target.value); location.reload(); }}>${LANGS.map(([k, n]) => html`<option value=${k} selected=${k === LANG}>${n}</option>`)}</select></div>
<div class="duo" aria-hidden="true"><${Figi} c=${{ type: 'rd' }} turn /><${Figi} c=${{ type: 'tv' }} /></div>
<div class="nvb"><h1>Radyo w ak TV w, nan pòch ou</h1><p>Pase an dirèk, swiv odyans lan epi jere ekip ou, kote w ye a.</p><button class="b pr big" onClick=${() => go('/ajoute')}>Konekte sèvè mwen</button><button class="b" style="background:none" onClick=${() => go('/reglaj')}>Reglaj app la</button></div></div>`;
