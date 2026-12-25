// App admin an: yon sèl kay pou plizyè sèvè. Tout pase nan API jesyon an (/api/v1). Chak ekran nan pwòp fichye li (ek-*.js).
import { html, render, useEffect, useRef, useState } from '../../vendor/preact.js';
import { N, alerts, allow, api, box, dark, lock, pref, road, widget } from './nat.js';
import { Bad, Fm, I, Ic, UI, Wait, buzz, go, say, useApi } from './ek-baz.js';
import { Home, pick, servers, trouble } from './ek-chen.js';
import { Rejis, Studio } from './ek-rejis.js';
import { Air, Live } from './ek-direk.js';
import { Chat, Cut, Rules, Tools, Urgent } from './ek-zouti.js';
import { Lists, Logs, Media, Plan, Queue, Stats } from './ek-lis.js';
import { Add, Alerts, Prefs, System, Team, plan, tell, words } from './ek-sis.js';
import { rest } from './voye.js';

const wideQ = matchMedia('(min-width:900px) and (min-height:560px)');
/** Ekran ki kouvri tout telefòn nan ak yon imaj: ti ikon anwo yo dwe klè menm nan tèm klè a. */
const DARK = ['ch', '', 'direk', 'ijans', 'rejis'];
function Server({ s, L, at, wide }) {
  const [cs, e, load] = useApi(s, '/channels', 4000), [b = 'ch', id, x] = at, [last, sl] = useState(pref.get('wè' + s.id, 0)), [ev] = useApi(s, '/events/history?types=channel,service,disk,backup,silence,ijans', 15000), [chat] = useApi(s, '/team/chat?after=' + pref.get('chat' + s.id, 0), 15000), [, r] = useState(0);
  const seen = (n) => { if (n > last) { pref.set('wè' + s.id, n); sl(n); } }, read = (n) => { if (n > pref.get('chat' + s.id, 0)) { pref.set('chat' + s.id, n); r((y) => y + 1); } };
  useEffect(() => { api(s, 'GET', '/').then((i) => { if (i.user?.id && i.user.id !== pref.get('uid' + s.id, 0)) { pref.set('uid' + s.id, i.user.id); if (alerts.can) alerts.state().then((a) => a.mode !== 'non' && alerts.set(plan(a.mode, L))).catch(() => {}); } }, () => {}); }, [s.id]);
  useEffect(() => { dark(DARK.includes(b) || undefined); }, [b, cs?.length]);
  if (!cs) return html`<div class="ful emp" style="align-content:center">${e ? html`<${Bad} e=${e} again=${load} />` : html`<${Wait} />`}<button class="b" onClick=${() => servers(L, s)}>Lòt sèvè</button></div>`;
  const old = b === 'al' ? 'alet' : b === 'sv' ? 'seve' : b === 'ek' ? 'moun' : b, kind = pick.kind(s, cs), c = (id && cs.find((y) => y.id === +id)) || pick.of(s, cs, kind), tab = { ch: 'ch', '': 'ch', rejis: 'rejis', direk: 'direk', alet: 'alet' }[old] || 'zouti', bad = trouble(cs).length + (tab === 'alet' ? 0 : (ev || []).filter((y) => y.id > last && ['er', 'wa'].includes(tell(y)[0])).length), un = old === 'chat' ? 0 : (chat?.items || []).filter((m) => !m.me && m.id > pref.get('chat' + s.id, 0)).length;
  const kd = UI.kind = c?.type || kind, dock = ['ch', '', 'alet', 'zouti'].includes(old) || wide, T = [['ch', 'Chèn', I.tv], ['rejis', kd === 'rd' ? 'Estidyo' : 'Rejis', I.mix], ['direk', 'Dirèk', I.live], ['alet', 'Alèt', I.al, bad], ['zouti', 'Zouti', I.grid, un]], tap = (k) => { buzz(8); if (k === 'rejis') return c ? go(`/${s.id}/rejis/${c.id}`) : 0; const h = `#/${s.id}/${k}`; if (dock && k !== 'direk') location.replace(h); else location.hash = h; };
  const P = { s, c, cs, L, load, wide }, scr = !c && !['seve', 'moun', 'alet', 'zouti'].includes(old) ? html`<${Home} ...${P} />` : { ch: () => html`<${Home} key=${s.id} ...${P} want=${id} />`, rejis: () => (c.type === 'tv' ? html`<${Rejis} key=${c.id} ...${P} />` : html`<${Studio} key=${c.id} ...${P} />`), direk: () => html`<${Live} ...${P} />`, alet: () => html`<${Alerts} ...${P} seen=${seen} />`, zouti: () => html`<${Tools} ...${P} chat=${un} />`, koupe: () => html`<${Cut} key=${x || ''} ...${P} id=${x} />`, reg: () => html`<${Rules} ...${P} />`, ijans: () => html`<${Urgent} ...${P} />`, chat: () => html`<${Chat} ...${P} seen=${read} />`, fil: () => html`<${Queue} ...${P} />`, lis: () => html`<${Lists} ...${P} />`, medya: () => html`<${Media} ...${P} />`, pwogram: () => html`<${Plan} ...${P} />`, odyans: () => html`<${Stats} ...${P} />`, jounal: () => html`<${Logs} ...${P} />`, seve: () => html`<${System} ...${P} />`, moun: () => html`<${Team} ...${P} />` }[old || 'ch'];
  return html`<div class=${'app ' + kd} data-dock=${dock}><div class="scr" key=${old + (id || '')}>${typeof scr === 'function' ? scr() : scr || html`<${Home} ...${P} />`}</div>${dock && html`<nav class="dk" aria-label="Navigasyon">${T.map(([k, t, d, n]) => html`<button aria-current=${tab === k ? 'page' : undefined} class=${k === 'direk' ? 'lv' : ''} onClick=${() => tap(k)}><span><${Ic} d=${d} s=${24} /></span>${t}${n > 0 && html`<i class="bd n">${n > 9 ? '9+' : n}</i>`}</button>`)}</nav>`}
  ${e && old !== 'direk' && html`<div class="off" role="status">Sèvè a pa reponn. M ap eseye ankò…</div>`}${Air.v && old !== 'direk' && html`<button class=${'airp ' + old} onClick=${() => go(`/${s.id}/direk`)}><i class="dot"></i>Ou sou antèn</button>`}</div>`;
}
const Hello = () => html`<div class="ful hello"><div class="mid"><img src="ikon-192.png" alt="" width="96" height="96" /><h1>Jere radyo ak TV ou nenpòt kote</h1><p>Konekte sèvè kote platfòm nan enstale a. Ou ka mete plizyè.</p></div><button class="b pr big" onClick=${() => go('/ajoute')}>Ajoute yon sèvè</button><button class="b" onClick=${() => go('/reglaj')}>Lang ak reglaj</button></div>`;
const Sheet = ({ o, end }) => { const y = useRef(null), [d, sd] = useState(0); return html`<div class=${'ov ' + (UI.kind || '')} onClick=${(e) => e.target === e.currentTarget && end()}><div class="sh" role="dialog" aria-modal="true" aria-label=${o.t} style=${d ? `transform:translateY(${d}px);transition:none` : ''}><div class="grab r" onPointerDown=${(e) => { if (e.target.closest('button')) return; y.current = e.clientY; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* yon tès */ } }} onPointerMove=${(e) => { if (y.current !== null) sd(Math.max(0, e.clientY - y.current)); }} onPointerUp=${() => { y.current = null; if (d > 90) end(); sd(0); }}><h2 class="g">${o.t}</h2><button class="ic" aria-label="Fèmen" onClick=${end}><${Ic} d=${I.x} s=${20} /></button></div><div class="shb">${o.el(() => UI.sheet(null))}</div></div></div>`; };
function App({ first }) {
  const [L, sL] = useState(first), [h, sh] = useState(location.hash.slice(2)), [m, sm] = useState(null), [S, sS] = useState(null), [lk, sk] = useState(pref.get('fèmen', false) && !!N), [wide, sw] = useState(wideQ.matches), hid = useRef(0), n = useRef(0); UI.toast = sm; UI.sheet = (o) => sS(o && { ...o, n: ++n.current });
  useEffect(() => { const f = () => { sh(location.hash.slice(2)); sS(null); }, q = () => sw(wideQ.matches); addEventListener('hashchange', f); wideQ.addEventListener('change', q); return () => { removeEventListener('hashchange', f); wideQ.removeEventListener('change', q); }; }, []);
  useEffect(() => { if (!m) return; const k = setTimeout(() => sm(null), m.bad ? 5000 : 2400); return () => clearTimeout(k); }, [m]);
  const un = () => lock.ask('Louvri app la').then(() => sk(false), () => {}); useEffect(() => { if (lk) un(); }, [lk]);
  // Apre 1 minit nan background, app la fèmen ankò. Pandan yon live li rete louvri.
  useEffect(() => { const f = () => { if (document.hidden) hid.current = Date.now(); else if (hid.current && Date.now() - hid.current > 60000 && pref.get('fèmen', false) && N && !Air.v) sk(true); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  // Moso yon live ki te rete sou telefòn nan lè app la te fèmen.
  useEffect(() => { rest((o) => { const s = L.find((x) => x.id === o.key); return s ? road(s) : null; }).then((k) => k && say('Rès dènye live la rive sou sèvè a'), () => {}); }, []);
  const save = async (x) => { await box.set(x); sL(x); allow(x.map((s) => ({ url: s.url, pin: s.pin || '' }))); widget(words()); if (alerts.can) { const a = await alerts.state().catch(() => null); if (a && a.mode !== 'non') alerts.set(plan(a.mode, x)).catch(() => {}); } };
  const [a, ...at] = h.split('/'), s = L.find((x) => x.id === a) || (!a && (L.find((x) => x.id === pref.get('sèvè')) || L[0])), end = () => { S?.close?.(); sS(null); }; useEffect(() => { if (s) { if (pref.get('sèvè') !== s.id) { pref.set('sèvè', s.id); widget(words()); } } else { Fm.stop(); dark(); } }, [s?.id, a]); useEffect(() => { if (['ajoute', 'reglaj'].includes(a)) dark(); }, [a]);
  globalThis.__bak = () => { if (S) { end(); return true; } if (s && at[0] && at[0] !== 'ch' && history.length < 2) { go(`/${s.id}/ch`); return true; } return false; };
  if (lk) return html`<button class="ful lok" onClick=${un}><span class="mid"><img src="ikon-192.png" alt="" width="96" height="96" /><b class="big2">App la fèmen</b></span><span class="mid"><span class="fpr ring"><${Ic} d=${I.fp} s=${44} /></span>Peze pou louvri l</span></button>`;
  return html`${a === 'ajoute' ? html`<div class="app"><div class="scr"><${Add} L=${L} save=${save} /></div></div>` : a === 'reglaj' ? html`<div class="app"><div class="scr"><${Prefs} L=${L} save=${save} /></div></div>` : s ? html`<${Server} key=${s.id} s=${s} L=${L} at=${at} wide=${wide} />` : html`<${Hello} />`}
  ${S && html`<${Sheet} key=${S.n} o=${S} end=${end} />`}${m && html`<div role=${m.bad ? 'alert' : 'status'} class=${'tst ' + (m.bad ? 'bad' : '')}>${m.t}</div>`}`;
}
// Yon kòd QR eskane ak kamera telefòn nan louvri /app/#k=KÒD.
if (/^#k=[A-Z0-9]+/i.test(location.hash)) { sessionStorage.setItem('kod', location.origin + '/app/' + location.hash); history.replaceState(null, '', '#/ajoute'); }
globalThis.__kod = (u) => { sessionStorage.setItem('kod', u); if (location.hash === '#/ajoute') location.reload(); else location.hash = '/ajoute'; };
globalThis.__ale = (x) => { location.hash = x; };
/** Android di konbyen plas ba anwo ak ba anba telefòn nan pran. */
globalThis.__bò = (t, b) => { const r = document.documentElement.style; r.setProperty('--t', t + 'px'); r.setProperty('--b', b + 'px'); };
dark(); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => dark());
box.get().then((L) => { if (alerts.can) alerts.state().then((a) => a.mode !== 'non' && alerts.set(plan(a.mode, L))).catch(() => {}); widget(words()); allow(L.map((s) => ({ url: s.url, pin: s.pin || '' }))); render(html`<${App} first=${L} />`, document.getElementById('app')); N?.call(0, 'pare', '{}'); });
