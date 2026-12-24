// Aparans platfòm nan: tèm, lèt ak koulè. San okenn depandans, paske sèvè a sèvi ak menm fichye a pou verifye done yo.
const mk = (id, name, ac, top, side, tone, ch, font = '') => ({ id, name, ac, top, side, tone, ch, font });
/** Koulè orijinal yo soti nan app.css: lè pa gen tèm, nou pa ekri okenn koulè. */
export const ORIG = { tv: { ac: '#cf4c10', top: '#cf4c10', side: '#2b3146', tone: '#5a6380', ch: '#0fa0b8' }, rd: { ac: '#1976d2', top: '#1669bf', side: '#f7f8fa', tone: '#6c757d', ch: '#1976d2' } };
export const THEMES = [
  mk('minwi', 'Minwi', '#4f56e5', '#171a3a', '#12142c', '#4a4f8c', '#7c5cf0', 'inter'), mk('lo', 'Lò', '#a87412', '#1c1a17', '#1c1a17', '#8c7a55', '#c79a3a', 'playfair'),
  mk('karayib', 'Karayib', '#0b7a86', '#075e68', '#0b2f38', '#3f8790', '#e0813c', 'dm'), mk('kayimit', 'Kayimit', '#8a2f86', '#5a1f5c', '#2f1534', '#8a5f90', '#c9558f', 'sora'),
  mk('flanbwayan', 'Flanbwayan', '#c8222f', '#c8222f', '#2a1418', '#94656a', '#e08a2c', 'montserrat'), mk('mon', 'Mòn', '#1c7a4d', '#0f4f33', '#0f2a1e', '#5a8470', '#5fae58', 'dm'),
  mk('kafe', 'Kafe', '#9a4f24', '#3a2418', '#2a1b13', '#8c705e', '#c08a4e', 'bitter'), mk('lank', 'Lank', '#1d1f24', '#1d1f24', '#ffffff', '#6d7078', '#5b6472', 'inter'), mk('briz', 'Briz', '#2467d8', '#ffffff', '#f4f7fc', '#6683b3', '#2aa3a0', 'poppins'),
];
export const FONTS = { nunito: ['Nunito', 'Nunito'], roboto: ['Roboto', 'Roboto'], inter: ['Inter', 'Inter'], poppins: ['Poppins', 'Poppins'], montserrat: ['Montserrat', 'Montserrat'], sora: ['Sora', 'Sora'], dm: ['DM Sans', "'DM Sans'"], playfair: ['Playfair, tit yo sèlman', "'Playfair Display'"], bitter: ['Bitter, tit yo sèlman', 'Bitter'] };
export const SHAPES = { kare: ['Kare', 2, 2, 2], '': ['Orijinal'], won: ['Awondi', 14, 10, 7], anpil: ['Anpil', 22, 22, 12] };
export const SOCIAL = { facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', x: 'X', whatsapp: 'WhatsApp', telegram: 'Telegram', sit: 'Sit entènèt' };
/** Blòk ki ka deplase. a: gwo kolòn, b: ti kolòn, c: anba nèt. */
export const DASH = {
  tv: { a: [['bag', 'Odyans, disk, bann pasant'], ['graf', 'Kantite moun'], ['kat', 'Kat mond lan']], b: [['anten', 'Videyo kounye a'], ['lyen', 'Lyen difizyon yo']], c: [['ore', 'Pwochen pwogram'], ['rezo', 'Rezo sosyal'], ['sevis', 'Sèvis yo']] },
  rd: { a: [['anten', 'Sou antèn'], ['ore', 'Emisyon yo'], ['graf', 'Kantite moun'], ['siyal', 'Siyal yo']], b: [['demann', 'Demann chante'], ['dj', 'DJ ak animatè'], ['auto', 'Sèvis AutoDJ'], ['paj', 'Paj piblik'], ['fek', 'Chante ki fèk jwe']], c: [['kat', 'Kat mond lan']] },
};
export const SECT = {
  tv: { a: [['chen', 'Lòt chèn yo'], ['pwog', 'Pwogram'], ['vod', 'Gade ankò'], ['sou', 'Sou nou']] },
  rd: { c: [['chen', 'Lòt estasyon yo'], ['pawol', 'Pawòl chante']], a: [['mande', 'Mande yon chante'], ['vwa', 'Mesaj vwa'], ['pod', 'Podkas'], ['sou', 'Sou nou']], b: [['dj', 'Animatè yo'], ['fek', 'Chante ki fèk jwe'], ['pwog', 'Emisyon k ap vini']] },
};
/** Mete blòk yo nan lòd moun nan chwazi. Yon blòk ki pa nan lis li a (nouvo vèsyon) rete nan plas orijinal li. */
export function place(def, o) {
  const out = {}, H = new Set(o?.h || []), all = Object.values(def).flat().map((x) => x[0]), used = new Set(H); for (const z in def) out[z] = (o?.[z] || []).filter((x) => all.includes(x) && !used.has(x) && used.add(x)); for (const z in def) for (const [x] of def[z]) if (!used.has(x)) out[z].push(x); return { ...out, h: [...H].filter((x) => all.includes(x)) };
}
/** Menm bagay pou meni panel la: o se lòd paj yo (premye paj yon gwoup deside plas gwoup la), h se paj ki kache yo. */
export function arrange(nav, o, keep = []) { const at = (L, k, i) => { const n = L?.indexOf(k) ?? -1; return n < 0 ? 1000 + i : n; }, by = (A, L, f) => A.map((x, i) => [at(L, f(x), i), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); return nav.map((g, i) => { const r = g[2].map((p) => o?.o?.indexOf(p[0]) ?? -1).filter((x) => x >= 0); return [r.length ? Math.min(...r) : 1000 + i, [g[0], g[1], by(g[2], o?.o, (p) => p[0])]]; }).sort((a, b) => a[0] - b[0]).map((x) => x[1]).map((g) => [g[0], g[1], g[2].filter((i) => !o?.h?.includes(i[0]) || keep.includes(i[0]))]).filter((g) => g[2].length); }

// ───────────── Koulè ─────────────
export const HEX = /^#[0-9a-f]{6}$/i;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), hex = (a) => '#' + a.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v * t + y[i] * (1 - t))); };
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
/** Blan oswa nwa, sa ki pi fasil pou li sou koulè sa a. Blan gen avantaj paske li pi bèl sou bouton. */
export const onto = (c) => (contrast(c, '#ffffff') >= 3.6 ? '#ffffff' : '#15171c');
/** Fonse oswa klere yon koulè jiskaske moun ka li l sou fon an. */
export function legible(c, bg, min = 4.5) { const to = lum(bg) > .35 ? '#000000' : '#ffffff'; for (let i = 0; i <= 20; i++) { const x = mix(to, c, i / 20); if (contrast(x, bg) >= min) return x; } return to; }

const RAD = (s) => { const r = SHAPES[s]; return r?.length > 1 ? { rc: r[1] + 'px', rb: r[2] + 'px', rt: r[3] + 'px' } : {}; };
const FF = (f) => (FONTS[f] ? (['playfair', 'bitter'].includes(f) ? { fh: FONTS[f][1] + ',Georgia,serif' } : { ff: FONTS[f][1] }) : {});
export function neutral(tone, dark) {
  const m = dark ? { bg: mix(tone, '#0b0d11', .14), s1: mix(tone, '#13161c', .2), s2: mix(tone, '#1a1e26', .3), ln: mix(tone, '#232833', .42), ink: '#f1f2f6' } : { bg: mix(tone, '#ffffff', .07), s1: '#ffffff', s2: mix(tone, '#ffffff', .1), ln: mix(tone, '#ffffff', .24), ink: mix(tone, '#15181f', .2) };
  m.mu = legible(mix(tone, dark ? '#aeb4c0' : '#5b606b', .35), m.s2); m.ok = dark ? '#62cfa0' : '#13734a'; m.wa = dark ? '#ecb457' : '#8a5600'; m.er = dark ? '#ff9296' : '#bb2630'; return m;
}
const css = (o) => Object.entries(o).filter((x) => x[1]).map(([k, v]) => `--${k}:${v}`).join(';');
const own = (k) => !!k && ['ac', 'top', 'side', 'tone', 'ch'].some((x) => HEX.test(k[x] || ''));
/** Varyab CSS panel la. l: aparans platfòm nan, ty: tv oswa rd. */
export function panelCss(l, ty, dark) {
  const k = l?.[ty] || {}, r = { ...RAD(k.shape), ...FF(k.font) }; if (!own(k)) return `--ac:${ORIG[ty].ac};` + css(r); const c = { ...ORIG[ty], ...Object.fromEntries(Object.entries(k).filter(([x, v]) => x in ORIG[ty] && HEX.test(v || ''))) }, n = neutral(c.tone, dark); if (dark) c.ac = legible(c.ac, n.s1, 2.2); const side = dark && lum(c.side) > .5 ? n.s1 : c.side, si = onto(side), flat = lum(side) > .8;
  return css({ ...n, ...r, ac: c.ac, on: onto(c.ac), top: c.top, ton: onto(c.top), tac: legible(c.ac, '#ffffff', 3.6), ch: c.ch, lk: legible(c.ac, n.s1), ld: legible(c.ac, '#ffffff'), tl: legible(c.ch, n.s1), add: legible(c.ch, '#ffffff'), tln: lum(c.top) > .8 && !dark ? n.ln : '', side, si: mix(si, side, .84), sh: mix(si, side, .1), so: mix(si, side, .05), sln: flat || dark ? n.ln : 'transparent', stn: mix(si, side, .07), bb: flat ? c.top : mix('#ffffff', side, .12), bbi: flat ? onto(c.top) : onto(mix('#ffffff', side, .12)), sc: flat ? legible(c.ac, side) : si, lg: flat || lum(side) > .35 ? side : '#ffffff', lgi: flat || lum(side) > .35 ? si : '#20242e' });
}
export const siteDark = (l, c, ty) => { const m = (c?.own && c.mode) || l?.[ty]?.site || ''; return m ? m === 'fonse' : ty === 'tv'; };
const eff = (l, c, ty) => { const b = l?.[ty] || {}; return c?.own ? { ...b, ...Object.fromEntries(Object.entries(c).filter((x) => ['ac', 'top', 'tone', 'font', 'shape'].includes(x[0]) && x[1])) } : b; };
/** Player yo: koulè pa yo si yo genyen youn. */
export const plCss = (p) => (HEX.test(p?.ac || '') ? `--ac:${p.ac};--on:${onto(p.ac)}` : '');
/** Yon player sou yon lòt sit pran koulè ak lèt yo sèlman, paske fon an se chwa sit la. */
export const embCss = (l, c, ty) => { const k = eff(l, c, ty), ac = HEX.test(k.ac || '') ? k.ac : ORIG[ty].ac; return css({ ac, on: onto(ac), ...FF(k.font) }); };
/** Eske tèt sit la fonse? Sa deside ki logo pou montre. */
export const headDark = (l, c, ty) => { const k = eff(l, c, ty); return ty === 'rd' || k.top ? onto(k.top || k.ac || ORIG[ty].ac) === '#ffffff' : siteDark(l, c, ty); };
/** Varyab CSS yon sit piblik: koulè espas la, sof si chèn nan gen pwòp aparans li. */
export function siteCss(l, c, ty) {
  const k = eff(l, c, ty), dark = siteDark(l, c, ty), r = { ...RAD(k.shape), ...FF(k.font) }, nat = dark === (ty === 'tv');
  if (!own(k) && nat) return `--ac:${ORIG[ty].ac};` + css(r); const tone = HEX.test(k.tone || '') ? k.tone : ORIG[ty].tone, n = neutral(tone, dark), a0 = HEX.test(k.ac || '') ? k.ac : ORIG[ty].ac, ac = dark ? legible(a0, n.s1, 2.2) : a0, top = HEX.test(k.top || '') ? k.top : ty === 'rd' ? ac : '';
  return css({ ...n, ...r, ac, on: onto(ac), hd: ty === 'tv' && !k.top ? 'transparent' : top, hdi: ty === 'tv' && !k.top ? n.ink : onto(top || ac), act: legible(ac, n.s1, 3.6), sch: dark ? 'dark' : 'light' }) + `;color-scheme:${dark ? 'dark' : 'light'}`;
}
