import { html, render, h, Component, useState, useEffect, useRef, useMemo, useCallback } from './vendor/preact.js';
export { html, render, h, Component, useState, useEffect, useRef, useMemo, useCallback };

/** Lang paj sa a. Sèvè a mete l sou <html>, epi li voye kòd la tou tradui. */
export const LANG = globalThis.document?.documentElement.lang || 'ht', LANGS = [['ht', 'Kreyòl'], ['fr', 'Français'], ['en', 'English'], ['es', 'Español']];
/** w: 'p' pou panel la, 's' pou sit yo. Chwa a rete nan navigatè moun nan 1 an. */
export function setLang(w, l) { document.cookie = `lang_${w}=${l}; path=/; max-age=31536000; samesite=lax`; const u = new URL(location.href); if (u.searchParams.has('lang')) { u.searchParams.delete('lang'); location.replace(u); } else location.reload(); }
/** Rezon sèvè a bay lè li fèmen yon koneksyon dirèk. Tèks agoch la se kle a. */
const WHY = { 'Envitasyon sa a fèmen': 'Envitasyon sa a fèmen', 'Estidyo a louvri yon lòt kote': 'Estidyo a louvri yon lòt kote', 'Ou soti nan estidyo a': 'Ou soti nan estidyo a', 'Estidyo a plen': 'Estidyo a plen', 'Aksè ou fini': 'Aksè ou fini', 'Yon lòt moun deja nan estidyo a': 'Yon lòt moun deja nan estidyo a', 'Sèvè a twò chaje': 'Sèvè a twò chaje', 'Ankodè a kanpe': 'Ankodè a kanpe' };
export const why = (r) => WHY[r] || r;
export const LangPick = ({ w, st = '' }) => html`<select class="lgp" lang=${LANG} aria-label="Lang" style=${st} value=${LANG} onChange=${(e) => setLang(w, e.target.value)}>${LANGS.map(([k, n]) => html`<option value=${k} lang=${k} selected=${k === LANG}>${n}</option>`)}</select>`;

export async function api(method, url, body) {
  const r = await fetch('/api' + url, { method, headers: { 'x-req': '1', 'x-lang': LANG, ...(body !== undefined && { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && url !== '/login' && url !== '/me/pass') dispatchEvent(new Event('dekonekte'));
  if (!r.ok) throw new Error(j.error || 'Sèvè a pa reponn');
  return j;
}
export const GET = (u) => api('GET', u);

export const num = (n) => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
export const dec = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toString().replace('.', LANG === 'en' ? '.' : ',');
export const size = (b) => (b >= 1e12 ? dec(b / 1e12, 2) + '\u00a0TB' : b >= 1e9 ? dec(b / 1e9, 2) + '\u00a0GB' : b >= 1e6 ? dec(b / 1e6) + '\u00a0MB' : num(b / 1e3) + '\u00a0KB');
const p2 = (n) => String(n).padStart(2, '0');
export const mm = (s) => { s = Math.max(0, Math.floor(s || 0)); return s >= 3600 ? `${Math.floor(s / 3600)}:${p2(Math.floor(s % 3600 / 60))}:${p2(s % 60)}` : `${Math.floor(s / 60)}:${p2(s % 60)}`; };
export const long = (s) => { s = Math.floor(s || 0); return s >= 86400 ? `${Math.floor(s / 86400)} jou` : s >= 3600 ? `${Math.floor(s / 3600)} è ${p2(Math.floor(s % 3600 / 60))}` : s >= 60 ? `${Math.floor(s / 60)} min` : `${s} s`; };
export const TZ = { v: 'America/Port-au-Prince' };
const F = (o) => { try { return new Intl.DateTimeFormat('en-US', { timeZone: TZ.v, ...o }); } catch { return new Intl.DateTimeFormat('en-US', o); } };
export const hour = (t, sec) => F({ hour: LANG === 'fr' ? '2-digit' : 'numeric', minute: '2-digit', ...(LANG === 'fr' && { hourCycle: 'h23' }), ...(sec && { second: '2-digit' }) }).format(new Date(t * 1000)).replace('AM', 'a.m.').replace('PM', 'p.m.');
const mon = (w) => Array.from({ length: 12 }, (_, m) => new Intl.DateTimeFormat(LANG, { month: w, timeZone: 'UTC' }).format(new Date(Date.UTC(2026, m, 15))));
export const MO = LANG === 'ht' ? ['janvye', 'fevriye', 'mas', 'avril', 'me', 'jen', 'jiyè', 'out', 'septanm', 'oktòb', 'novanm', 'desanm'] : mon('long');
const M3 = LANG === 'ht' ? MO.map((m) => m.slice(0, 3)) : mon('short');
export const DAYS = ['Lendi', 'Madi', 'Mèkredi', 'Jedi', 'Vandredi', 'Samdi', 'Dimanch'];
export const parts = (t = Date.now() / 1000) => { const p = Object.fromEntries(F({ weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(t * 1000)).map((x) => [x.type, x.value])); return { wd: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday), d: +p.day, m: +p.month - 1, y: +p.year, min: +p.hour * 60 + +p.minute }; };
export const date = (t) => { if (!t) return '–'; const p = parts(t); return `${p.d} ${M3[p.m]} ${p.y}`; };
export const when = (t) => { if (!t) return '–'; const a = parts(t), b = parts(); return (a.d === b.d && a.m === b.m && a.y === b.y ? '' : `${a.d} ${M3[a.m]}, `) + hour(t); };
export const hm = (min) => { min %= 1440; const x = Math.floor(min / 60); if (LANG === 'fr') return `${p2(x)}:${p2(min % 60)}`; return `${x % 12 || 12}:${p2(min % 60)} ${x < 12 ? 'a.m.' : 'p.m.'}`; };
const KR = { HT: 'Ayiti', US: 'Etazini', DO: 'Repiblik Dominikèn', CA: 'Kanada', FR: 'Frans', BR: 'Brezil', CL: 'Chili', CU: 'Kiba', JM: 'Jamayik', BS: 'Bahamas', MX: 'Meksik', GP: 'Gwadloup', MQ: 'Matinik', GF: 'Giyàn', GB: 'Wayòm Ini', DE: 'Almay', ES: 'Espay', IT: 'Itali', BE: 'Bèljik', CH: 'Swis' };
let dn; try { dn = new Intl.DisplayNames(LANG === 'ht' ? 'fr' : LANG, { type: 'region' }); } catch { /* ansyen navigatè */ }
export const country = (c) => { if (!c) return 'Enkoni oswa lokal'; try { return (LANG === 'ht' && KR[c]) || dn?.of(c) || c; } catch { return c; } };
export const COUNTRIES = 'AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE ET FJ FI FR GF GP GA GM GE DE GH GR GD GT GN GW GY HT HN HK HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KW KG LA LV LB LS LR LY LT LU MG MW MY MV ML MT MQ MR MU MX MD MC MN ME MA MZ MM NA NP NL NZ NI NE NG MK NO OM PK PA PG PY PE PH PL PT PR QA RE RO RU RW KN LC VC SN RS SC SL SG SK SI SO ZA KR SS ES LK SD SR SE CH SY TW TJ TZ TH TG TT TN TR TM UG UA AE GB US UY UZ VE VN YE ZM ZW'.split(' ').map((c) => [c, country(c)]).sort((a, b) => a[1].localeCompare(b[1], 'fr'));

export const I = {
  tab: 'M3 12l9-8 9 8M5 10v10h14V10', dir: 'M3 6h12v12H3zM15 10l6-3v10l-6-3', mic: 'M9 4h6v9H9zM5 11a7 7 0 0 0 14 0M12 18v3', pwo: 'M4 5h16v16H4zM4 10h16M8 2v5M16 2v5', mus: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3M20 16a3 3 0 1 1-3-3', gra: 'M3 5h18v14H3zM3 15h18M7 9h4', sig: 'M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4', pub: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', ana: 'M4 20V10M10 20V4M16 20v-8M22 20H2', sek: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z', sev: 'M4 4h16v6H4zM4 14h16v6H4zM8 7v.01M8 17v.01',
  bar: 'M4 18V9M9 18V5M14 18v-6M19 18V3', vod: 'M3 5h18v14H3zM10 9l5 3-5 3z', soc: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.800 4M15.4 6.5l-6.800 4', zou: 'M14 6a4 4 0 0 0 5 5l-9 9a2.5 2.500 0 0 1-4-4l9-9zM14 6l3-3 4 4-2 4', set: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2 2M16.4 16.4l2 2M18.4 5.600l-2 2M7.6 16.400l-2 2', lis: 'M4 7h10M4 12h10M4 17h6M18 17V8l3-1M18 17a2 2 0 1 1-2-2', pod: 'M12 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM11 16h2l-.5 5h-1zM7 16a7 7 0 1 1 10 0', code: 'M8 6l-6 6 6 6M16 6l6 6-6 6', log: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4',
  add: 'M12 5v14M5 12h14', eye: 'M4 5h16v14H4zM8 9h8M8 13h8', no: 'M6 6l12 12M18 6L6 18', re: 'M4 12a8 8 0 1 0 3-6.2M4 4v5h5', stop: 'M7 7h10v10H7z', go: 'M8 5l11 7-11 7z', skip: 'M5 5l10 7-10 7zM19 5v14', dl: 'M12 4v11M7 11l5 5 5-5M5 20h14', ed: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', del: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', dots: 'M5 12h.01M12 12h.01M19 12h.01', ud: 'M7 10l5-5 5 5M7 14l5 5 5-5', menu: 'M4 7h16M4 12h16M4 17h16', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', drag: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
};
/** Imaj pa defo: yon ekran pou TV, yon nòt mizik pou radyo. */
export const cover = (tv) => (tv ? '/static/kouveti-tv.svg' : '/static/kouveti.svg');
export const Ic = ({ d, s = 18, w = 2 }) => html`<svg aria-hidden="true" width=${s} height=${s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=${w} stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d=${d} /></svg>`;
export const Logo = ({ bg = 'var(--ac)', fg = '#fff' }) => html`<svg aria-hidden="true" width="30" height="30" viewBox="0 0 26 26" style="flex:none"><rect width="26" height="26" rx="6" fill=${bg} /><path d="M7 7.5h12M13 7.5V19M8.6 12.2a6 6 0 0 0 0 6M17.4 12.2a6 6 0 0 1 0 6" stroke=${fg} stroke-width="2" fill="none" stroke-linecap="round" /></svg>`;

/** Mak platfòm nan: logo li mete a, oswa ti siy pa defo a, ak non an. fonse: logo a chita sou yon fon fonse. */
export const Mark = ({ b, fonse, name, st = '', size = 21, bg, fg }) => { const l = b.look || {}, f = fonse ? l.logo2 || l.logo : l.logo || l.logo2; return html`${f ? html`<img class="mrk" src=${'/mak/' + f} alt=${l.noname ? name : ''} />` : html`<${Logo} bg=${bg} fg=${fg} />`}${!(f && l.noname) && html`<b class="el" style=${`font-size:${size}px;font-weight:800;letter-spacing:-.02em;${st}`}>${name}</b>`}`; };
/** Paj la louvri kòm apèsi nan Pèsonalizasyon: li resevwa aparans lan san l pa pibliye, epi okenn bouton pa mache. */
export const APESI = new URLSearchParams(location.search).has('apesi') && parent !== window;
export function useApesi(on) { useEffect(() => { if (!APESI) return; document.getElementById('app').inert = true; const f = (e) => { if (e.origin === location.origin && e.source === parent && e.data?.mak) on(e.data); }; addEventListener('message', f); parent.postMessage({ makPare: 1 }, location.origin); return () => removeEventListener('message', f); }, []); }

/** Jwe yon siyal HLS nan yon eleman <video>. Retounen yon fonksyon pou kanpe. o: {levels, ok, fail} kite paj la jere jwe a. */
export function playHls(v, src, o) {
  const play = () => (o?.ok ? o.ok() : v.play().catch(() => {})); let t;
  if (window.Hls?.isSupported()) {
    const x = new Hls({ liveSyncDurationCount: 2, liveMaxLatencyDurationCount: 8, backBufferLength: 20, ...o?.conf }); let tries = 0;
    x.on(Hls.Events.MANIFEST_PARSED, () => { tries = 0; o?.levels?.(x.levels.map((l) => ({ height: l.height }))); play(); });
    x.on(Hls.Events.ERROR, (_, d) => { if (!d.fatal) return; if (o?.fail && d.type !== Hls.ErrorTypes.MEDIA_ERROR && ++tries > 1) return o.fail(); clearTimeout(t); t = setTimeout(() => (d.type === Hls.ErrorTypes.MEDIA_ERROR ? x.recoverMediaError() : x.loadSource(src)), 2500); });
    x.loadSource(src); x.attachMedia(v); const stop = () => { clearTimeout(t); x.destroy(); }; stop.hls = x; return stop;
  }
  // Safari sou iPhone li HLS poukont li.
  v.src = src; v.addEventListener('loadedmetadata', play, { once: true }); const re = setInterval(() => { if (v.error) { v.src = src; v.play().catch(() => {}); } }, 4000); return () => { clearInterval(re); v.removeAttribute('src'); v.load(); };
}
export const loadHls = () => window.Hls ? Promise.resolve() : (loadHls.p ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/static/vendor/hls.js'; s.onload = ok; s.onerror = no; document.head.append(s); }));
export async function copy(t) { try { await navigator.clipboard.writeText(t); } catch { const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); } }
export const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* mòd prive */ } } };
