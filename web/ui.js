// Pyès ki repete nan tout panel la: tablo, fòm, tiwa, avètisman.
import { html, useState, useEffect, Ic, I, DAYS, copy } from './lib.js';

let toast = () => {}; export const say = (t, bad) => toast({ t, bad, k: Math.random() });
export function Toast() { const [m, set] = useState(null); toast = set; useEffect(() => { if (!m) return; const k = setTimeout(() => set(null), m.bad ? 5500 : 2600); return () => clearTimeout(k); }, [m]); return m && html`<div role=${m.bad ? 'alert' : 'status'} class=${'tst' + (m.bad ? ' bad' : '')}>${m.t}</div>`; }
/** Fè yon aksyon epi di moun nan kijan sa te pase. */
export const act = async (fn, ok) => { try { const r = await fn(); if (ok) say(ok); return r ?? true; } catch (e) { say(e.message, true); return null; } };
export const cp = (t, what = 'Li') => { copy(t); say(what + ' kopye'); };

export const Sw = ({ on, set, label, dis }) => html`<button class="sw" type="button" disabled=${dis} aria-label=${label} aria-pressed=${!!on} onClick=${() => set(!on)}></button>`;
export const Seg = ({ o, v, set }) => html`<div class="sg">${o.map(([k, t]) => html`<button type="button" aria-pressed=${v === k} onClick=${() => set(k)}>${t}</button>`)}</div>`;
export const Tag = ({ c = '', children }) => html`<span class=${'tg ' + c}>${children}</span>`;
export const Main = ({ img, a, b, w = 36 }) => html`<div class="r">${img && html`<img class="im" src=${img} alt="" width=${w} height="36" loading="lazy" />`}<div><b style="font-weight:550">${a}</b>${b && html`<br /><span class="mu s">${b}</span>`}</div></div>`;
export const Card = ({ t, right, children, span, bare }) => html`<section class="c" style=${span ? 'grid-column:1/-1' : ''}><div class="ch"><h2 class="g">${t}</h2>${right}</div>${bare ? children : html`<div class="cb">${children}</div>`}</section>`;
export const Empty = ({ t, b, go }) => html`<div class="emp"><p>${t}</p>${b && html`<button class="b p" onClick=${go}>${b}</button>`}</div>`;

export function Input({ f, v, set, vals }) {
  const id = 'f-' + f.k, o = typeof f.o === 'function' ? f.o(vals) : f.o, num = (e) => set(e.target.value === '' ? '' : +e.target.value);
  switch (f.t) {
    case 'sw': return html`<${Sw} on=${v} set=${set} label=${f.l} />`;
    case 'seg': return html`<${Seg} o=${o} v=${v} set=${set} />`;
    case 'sel': return html`<select class="f" id=${id} value=${(f.none ? v || '' : v) ?? ''} onChange=${(e) => set(e.target.value === '' ? null : isNaN(e.target.value) ? e.target.value : +e.target.value)}>${f.none && html`<option value="">${f.none}</option>`}${o.map(([k, t]) => html`<option value=${k} selected=${k === v}>${t}</option>`)}</select>`;
    case 'range': return html`<div class="r" style="width:100%"><input type="range" id=${id} aria-label=${f.l} min=${f.a} max=${f.b} step=${f.st || 1} value=${v} onInput=${num} /><span class="n" style="flex:none;min-width:66px;text-align:right">${v}${f.u || ''}</span></div>`;
    case 'num': return html`<input class="f n" type="number" id=${id} min=${f.a} max=${f.b} value=${v} onInput=${num} />`;
    case 'area': return html`<textarea class="f" id=${id} value=${v ?? ''} onInput=${(e) => set(e.target.value)}></textarea>`;
    case 'time': return html`<input class="f" type="time" id=${id} value=${`${String(Math.floor(v % 1440 / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`} onChange=${(e) => { const [h, m] = e.target.value.split(':').map(Number); if (!isNaN(h)) set(h * 60 + m); }} />`;
    case 'days': return html`<div class="days">${DAYS.map((d, i) => html`<button type="button" class=${'b ' + (v.includes(i) ? 'p' : '')} aria-pressed=${v.includes(i)} aria-label=${d} onClick=${() => set(v.includes(i) ? v.replace(String(i), '') : [...v + i].sort().join(''))}>${d.slice(0, 3)}</button>`)}</div>`;
    case 'multi': return html`<div>${o.length ? o.map(([k, t]) => html`<label class="chk"><input type="checkbox" checked=${v.includes(k)} onChange=${() => set(v.includes(k) ? v.filter((x) => x !== k) : [...v, k])} /><span>${t}</span></label>`) : html`<p class="mu s">${f.empty || 'Pa gen anyen pou chwazi.'}</p>`}</div>`;
    case 'color': return html`<input class="f" type="color" id=${id} value=${v} onInput=${(e) => set(e.target.value)} />`;
    case 'copy': return html`<div class="r" style="gap:6px;width:100%"><span class="f mo el g" style="display:block;line-height:34px">${v}</span><button type="button" class="b" onClick=${() => cp(v, f.l)}>Kopye</button></div>`;
    default: return html`<input class="f" id=${id} type=${{ pass: 'password', date: 'date', email: 'email' }[f.t] || 'text'} autocomplete=${f.t === 'pass' ? 'new-password' : 'off'} placeholder=${f.ph || ''} value=${v ?? ''} onInput=${(e) => set(e.target.value)} />`;
  }
}

/** Yon kat reglaj: chak liy se yon chan, ak yon sèl bouton Sove. */
export function Form({ t, fs, vals, save, right }) {
  const [d, set] = useState({}), [busy, sb] = useState(false), v = { ...vals, ...d }, n = Object.keys(d).length, L = fs.filter((f) => f && (!f.show || f.show(v)));
  return html`<section class="c"><div class="ch"><h2 class="g">${t}</h2>${right}${save && html`<button class=${'b ' + (n ? 'p' : 'gh mu')} disabled=${!n || busy} onClick=${async () => { sb(true); if (await act(() => save(d), 'Chanjman yo sove')) set({}); sb(false); }}>${n ? 'Sove chanjman yo' : 'Ajou'}</button>`}</div>
  ${L.map((f) => html`<div class="li w" key=${f.k} style="padding-block:12px;gap:8px 18px"><div style="flex:1 1 210px"><label for=${'f-' + f.k} style="font-weight:550">${f.l}</label>${f.x && html`<br /><span class="mu s">${f.x}</span>`}</div><div style=${`flex:${['copy', 'area'].includes(f.t) ? '1 1 300px' : f.t === 'sw' ? '0 0 44px' : f.t === 'seg' || f.t === 'color' ? '0 1 auto' : '0 1 240px'};display:flex;justify-content:flex-end`}><fieldset disabled=${!!f.dis}><${Input} f=${f} v=${v[f.k]} vals=${v} set=${(x) => set({ ...d, [f.k]: x })} /></fieldset></div></div>`)}</section>`;
}

/** Tiwa ki louvri adwat pou ajoute oswa modifye. */
export function Drawer({ t, fs, vals, save, del, close, saveT = 'Sove', extra }) {
  const [v, set] = useState(vals), [busy, sb] = useState(false), [sure, ss] = useState(false);
  useEffect(() => { const k = (e) => e.key === 'Escape' && close(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const go = async (e) => { e?.preventDefault(); sb(true); try { const r = await save(v); if (r !== false) close(); } catch (x) { say(x.message, true); } sb(false); };
  return html`<button class="ov" aria-label="Fèmen" onClick=${close}></button><form class="dr" role="dialog" aria-label=${t} onSubmit=${go}><div class="ch"><h2 class="g">${t}</h2><button type="button" class="b" onClick=${close}>Fèmen</button></div>
  <div class="cb gd" style="flex:1;overflow-y:auto;align-content:start;gap:15px">${fs.filter((f) => f && (!f.show || f.show(v))).map((f) => html`<div key=${f.k}><label class="mu s" for=${'f-' + f.k} style="display:block;margin-bottom:5px">${f.l}</label><${Input} f=${f} v=${v[f.k]} vals=${v} set=${(x) => set((o) => ({ ...o, [f.k]: x, ...f.also?.(x, o) }))} />${f.x && html`<p class="mu s" style="margin-top:4px">${f.x}</p>`}</div>`)}${extra?.(v, set)}</div>
  <div class="cb r" style="border-top:1px solid var(--ln)"><button class="b p g" disabled=${busy}>${busy ? 'Tann' : saveT}</button>${del && html`<button type="button" class="b dg" onClick=${async () => { if (!sure) return ss(true); if (await act(del, 'Efase')) close(); }}>${sure ? 'Wi, efase l' : 'Efase'}</button>`}</div></form>`;
}

/**
 * Tablo ak rechèch, triye, ajoute, modifye ak efase.
 * cols: [tit, rann(liy), valè pou triye ak chèche]
 */
export function Table({ t, rows, cols, add, addT, edit, del, x, note, empty, tools, max = 100, onMove }) {
  const [q, sq] = useState(''), [so, ss] = useState(null), [sure, sr] = useState(null), [n, sn] = useState(max), [drag, sd] = useState(null);
  const val = (c, r) => { const v = c[2] ? c[2](r) : ''; return v ?? ''; };
  let R = rows || []; const lq = q.trim().toLowerCase(); if (lq) R = R.filter((r) => cols.some((c) => String(val(c, r)).toLowerCase().includes(lq)));
  if (so) R = [...R].sort((a, b) => { const p = val(cols[so[0]], a), z = val(cols[so[0]], b); return so[1] * (typeof p === 'number' && typeof z === 'number' ? p - z : String(p).localeCompare(String(z), 'fr', { numeric: true })); });
  const acts = edit || del || x;
  return html`<section class="c" style="grid-column:1/-1"><div class="ch"><h2 class="g">${t}</h2><span class="s mu n">${rows ? `${R.length} sou ${rows.length}` : ''}</span></div>
  <div class="tls">${add && html`<button class="b p add" onClick=${add}><${Ic} d=${I.add} s=${16} />${addT}</button>`}${tools}<span class="g"></span><div class="r" style="gap:0;flex:0 1 300px"><input class="f" aria-label=${'Chèche nan ' + t} placeholder="Chèche" value=${q} onInput=${(e) => sq(e.target.value)} style="border-radius:5px 0 0 5px" /><button class="b gy" onClick=${() => sq('')} style="border-radius:0 5px 5px 0;margin-left:-1px">Netwaye</button></div></div>
  ${rows && !rows.length ? html`<${Empty} t=${empty || 'Poko gen anyen la.'} b=${add && addT} go=${add} />` : html`<div class="sc"><table class="t"><thead><tr>${onMove && html`<th style="width:30px"></th>`}${cols.map((c, i) => html`<th scope="col">${c[2] ? html`<button class="b gh" style="padding:0;color:inherit" onClick=${() => ss([i, so?.[0] === i ? -so[1] : 1])}>${c[0]}${so?.[0] === i ? (so[1] > 0 ? ' ↑' : ' ↓') : ''}</button>` : c[0]}</th>`)}${acts && html`<th scope="col" style="text-align:right">Aksyon</th>`}</tr></thead>
  <tbody>${R.slice(0, n).map((r, i) => html`<tr key=${r.qid ?? r.id} class=${drag === i ? 'dragging' : ''} draggable=${!!onMove && !r.locked} onDragStart=${onMove && (() => sd(i))} onDragOver=${onMove && ((e) => e.preventDefault())} onDrop=${onMove && (() => { if (drag !== null && drag !== i) onMove(drag, i); sd(null); })} onDragEnd=${onMove && (() => sd(null))}>${onMove && html`<td class="drg">${!r.locked && html`<${Ic} d=${I.drag} />`}</td>`}${cols.map((c) => html`<td data-l=${typeof c[0] === 'string' ? c[0] : ''}>${c[1](r)}</td>`)}
  ${acts && html`<td class="ta"><div class="r act" style="justify-content:flex-end;gap:6px">${[].concat(x?.(r) || []).filter(Boolean).map((b) => html`<button class="b x" disabled=${b.dis} onClick=${b.go}><span>${b.t}</span></button>`)}${edit && html`<button class="b e" title="Modifye" aria-label=${'Modifye ' + (r.name || r.title || '')} onClick=${() => edit(r)}><span>Modifye</span><${Ic} d=${I.ed} s=${16} w=${1.9} /></button>`}${del && !r.locked && html`<button class=${'b dg' + (sure === (r.qid ?? r.id) ? ' x' : '')} title="Efase" aria-label=${'Efase ' + (r.name || r.title || '')} onClick=${async () => { const k = r.qid ?? r.id; if (sure !== k) { sr(k); setTimeout(() => sr((z) => (z === k ? null : z)), 3500); return; } sr(null); await act(() => del(r), 'Efase'); }}><span>${sure === (r.qid ?? r.id) ? 'Konfime' : 'Efase'}</span>${sure !== (r.qid ?? r.id) && html`<${Ic} d=${I.del} s=${16} w=${1.9} />`}</button>`}</div></td>`}</tr>`)}</tbody></table></div>`}
  ${R.length > n && html`<div class="cb" style="text-align:center"><button class="b" onClick=${() => sn(n + 100)}>Montre plis</button></div>`}
  ${note && html`<div class="s mu" style="padding:9px 16px;border-top:1px solid var(--ln)">${note}</div>`}${rows && rows.length > 0 && !R.length && html`<p class="emp">Pa gen rezilta. Eseye yon lòt mo.</p>`}</section>`;
}

export const Bars = ({ t, L, f = (v) => v, max }) => { const m = max || Math.max(1, ...L.map((r) => r[1])); return html`<${Card} t=${t}>${L.length ? html`<div class="gd" style="gap:12px">${L.map((r) => html`<div><div class="r sb" style="margin-bottom:5px"><span class="el">${r[0]}</span><b class="n" style="font-weight:550">${f(r[1])}</b></div><span class="tr"><span style=${`width:${Math.min(100, r[1] / m * 100)}%`}></span></span></div>`)}</div>` : html`<p class="mu">Poko gen ase done pou montre.</p>`}<//>`; };
export const Kpis = ({ L, k6 }) => html`<section class=${'c ks ' + (k6 ? 'k6' : '')}>${L.map(([t, v, x, p]) => html`<div><p class="mu s">${t}</p><p class="n" style="font-size:24px;font-weight:600;letter-spacing:-.02em;margin:2px 0 3px;line-height:1.25">${v}</p><p class="mu s n">${x}</p>${p !== undefined && html`<span class="tr" style="margin-top:9px"><span style=${`width:${Math.min(100, p)}%`}></span></span>`}</div>`)}</section>`;
