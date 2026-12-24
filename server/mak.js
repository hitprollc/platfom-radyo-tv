// Pèsonalizasyon: mak platfòm nan, tèm, aranjman panel la, aparans chak sit piblik ak player yo.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { MEDIA, RUN } from './config.js';
import { all, get, now, run, setting, update } from './db.js';
import { channel, TZ } from './channels.js';
import { route, Err, accel, cookie, readRaw } from './http.js';
import { exec } from './media.js';
import { audit, need, str } from './api.js';
import { LANGS, choose } from './lang.js';
import { DASH, FONTS, HEX, ORIG, SECT, SHAPES, SOCIAL, THEMES } from '../web/look.js';

const DIR = path.join(MEDIA, 'mak'), FILE = /^[a-z]{2,8}-[0-9a-f]{16}\.(png|jpg)$/; fs.mkdirSync(DIR, { recursive: true });
const K = (ch) => (ch ? `mak_${ch}` : 'mak');
export const look = (ch) => setting(K(ch)) || {};
/** Sa tout paj yo resevwa. Aparans lan pa gen okenn sekrè ladan l. */
export const brand = () => { const l = look(); return { name: setting('brand') || 'Tanbou', tv: l.tv?.ac || setting('accent_tv') || ORIG.tv.ac, rd: l.rd?.ac || setting('accent_rd') || ORIG.rd.ac, tz: TZ(), look: l }; };
export const chLook = (c) => look(c.id);
/** ?lang= pase anvan, apre sa chwa moun nan, chwa chèn nan, epi chwa platfòm nan. */
export function pageLang(cx, w) {
  const l = look().lang || {}, m = w !== 'panel' && /^\/(?:tv|radyo|embed)\/([^/]+)$/.exec(cx.url.pathname), c = m && get('SELECT id FROM channels WHERE slug=?', m[1]);
  return choose({ q: cx.q.get('lang'), cookie: !cx.q.has('apesi') && cookie(cx.req, w === 'panel' ? 'lang_p' : 'lang_s') }, w === 'panel' ? l.panel : (c && chLook(c).lang) || l.site, cx.req.headers['accept-language']);
}

// ───────────── Validasyon: nou kite sèlman sa nou konnen ─────────────
const pick = (o, S) => { const r = {}; if (o && typeof o === 'object') for (const k in S) if (o[k] !== undefined && o[k] !== null && o[k] !== '') { const v = S[k](o[k]); if (v !== undefined && v !== '' && v !== false && !(typeof v === 'object' && !Object.keys(v).length)) r[k] = v; } return r; };
const col = (v) => { need(HEX.test(v), 'Koulè a pa bon'); return v.toLowerCase(); }, file = (v) => { need(FILE.test(v) && fs.existsSync(path.join(DIR, v)), 'Imaj la pa la ankò. Mete l ankò.'); return v; }, inn = (O) => (v) => { need(Object.hasOwn(O, v), 'Chwa a pa bon'); return v; }, yes = (v) => !!v;
const ids = (ok) => (v) => { need(Array.isArray(v) && v.length < 120, 'Lis la pa bon'); return [...new Set(v.map(String))].filter((x) => (ok ? ok.includes(x) : /^[a-z0-9]{2,12}$/.test(x))); };
const zones = (D) => { const L = Object.values(D).flat().map((x) => x[0]); return (v) => pick(v, { a: ids(L), b: ids(L), c: ids(L), h: ids(L) }); };
const colors = { ac: col, top: col, side: col, tone: col, ch: col }, form = { font: inn(FONTS), shape: inn(SHAPES) }, MODE = { fonse: 1, kle: 1 };
const link = (v) => { v = str(300)(v); if (!v) return ''; if (!/^https?:\/\//i.test(v)) v = 'https://' + v; let u; try { u = new URL(v); } catch { /* anba */ } need(u && /^https?:$/.test(u.protocol) && u.hostname.includes('.'), 'Yon lyen rezo sosyal pa bon'); return u.href; };
const nav = (v) => pick(v, { o: ids(), h: ids() });
const space = (v) => pick(v, { id: inn(Object.fromEntries(THEMES.map((t) => [t.id, 1]))), ...colors, ...form, mode: inn(MODE), site: inn(MODE), title: str(40) });
export const UI = (v) => pick(v, { tv: nav, rd: nav, dtv: zones(DASH.tv), drd: zones(DASH.rd) });
const lang = inn({ ...LANGS, oto: 1 });
const PLAT = { lang: (v) => pick(v, { panel: lang, site: lang, nopick: yes }), logo: file, logo2: file, icon: file, noname: yes, tv: space, rd: space, ui: UI, login: (v) => pick(v, { photo: file, title: str(80), msg: str(300), pos: inn({ agoch: 1, adwat: 1, mitan: 1 }) }) };
const CHAN = (ty) => ({ own: yes, lang: inn({ ...LANGS, oto: 1 }), mode: inn(MODE), ac: col, top: col, tone: col, ...form, cover: file, high: inn({ ba: 1, wo: 1 }), head: yes, about: str(2000), social: (v) => pick(v, Object.fromEntries(Object.keys(SOCIAL).map((k) => [k, link]))), sect: zones(SECT[ty]), pl: (v) => pick(v, { ac: col, logo: yes, pos: inn({ tl: 1, tr: 1, bl: 1, br: 1 }), hide: ids(['kalite', 'ekran', 'etiket', 'son', 'vote', 'cast', 'pataje', 'moun']), big: inn({ won: 1, kare: 1, san: 1 }) }) });
export const clean = (o, ty) => pick(o, ty ? CHAN(ty) : PLAT);

// ───────────── Pibliye ak ansyen vèsyon ─────────────
function publish(cx, key, next, ch) {
  const old = setting(key) || {}; if (JSON.stringify(old) !== JSON.stringify(next)) { const V = setting(key + '_v') || []; setting(key + '_v', [{ t: now(), who: cx.user.name, look: old }, ...V].slice(0, 10)); }
  setting(key, next); if (!ch) { setting('accent_tv', next.tv?.ac || ORIG.tv.ac); setting('accent_rd', next.rd?.ac || ORIG.rd.ac); icons(next); } sweep(); return next;
}
const vers = (key) => (setting(key + '_v') || []).map((v, i) => ({ i, t: v.t, who: v.who, empty: !Object.keys(v.look).length }));
const back = (key, t) => { const v = (setting(key + '_v') || []).find((x) => x.t === +t); need(v, 'Vèsyon sa a pa la ankò', 404); return v.look; };
/** Efase imaj pèsonn pa sèvi ankò. Yon imaj ki fèk monte gen 2 jou pou l pibliye. */
function sweep() { const use = all(`SELECT v FROM settings WHERE k GLOB 'mak*'`).map((r) => r.v).join(); for (const f of fs.readdirSync(DIR)) if (FILE.test(f) && !f.startsWith('ikon') && !use.includes(f) && Date.now() - fs.statSync(path.join(DIR, f)).mtimeMs > 2 * 864e5) fs.rmSync(path.join(DIR, f), { force: true }); }
export const files = () => { const use = all(`SELECT v FROM settings WHERE k GLOB 'mak*'`).map((r) => r.v).join(); return fs.readdirSync(DIR).filter((f) => FILE.test(f) && use.includes(f)).map((f) => 'mak/' + f); };
export const drop = (id) => run('DELETE FROM settings WHERE k IN (?,?)', K(id), K(id) + '_v');
setInterval(sweep, 864e5).unref();

const KIND = { logo: ['png', 900, 300], logo2: ['png', 900, 300], icon: ['png', 512, 512], cover: ['jpg', 2400, 1200], login: ['jpg', 2400, 1600] };
async function take(cx, kind) {
  const k = KIND[kind]; need(k, 'Kalite imaj la pa bon'); const tmp = path.join(RUN, 'logo-' + crypto.randomBytes(6).toString('hex')); await readRaw(cx.req, tmp, 25e6); const f = `${kind.replace('2', 'b')}-${crypto.randomBytes(8).toString('hex')}.${k[0]}`;
  const vf = kind === 'icon' ? 'scale=512:512:force_original_aspect_ratio=increase,crop=512:512,format=rgba' : `scale='min(iw,${k[1]})':'min(ih,${k[2]})':force_original_aspect_ratio=decrease,format=${k[0] === 'png' ? 'rgba' : 'yuvj420p'}`;
  const r = await exec('ffmpeg', ['-y', '-v', 'error', '-protocol_whitelist', 'file', '-i', tmp, '-frames:v', '1', '-vf', vf, ...(k[0] === 'jpg' ? ['-q:v', '3'] : []), path.join(DIR, f)], { timeout: 30000 }); fs.rmSync(tmp, { force: true }); need(!r.code, 'Imaj la pa rekonèt. Eseye yon PNG oswa JPG.'); return { file: f };
}
/** Fè gwosè navigatè ak telefòn yo mande yo. "plen" gen yon fon ak yon espas toutotou, pou Android ka koupe l an wonn. */
async function icons(l) {
  if (!l.icon) return; const src = path.join(DIR, l.icon), h = l.icon.slice(5, 21), bg = (l.tv?.ac || ORIG.tv.ac).slice(1);
  for (const [n, vf] of [['a', 'scale=192:192'], ['b', 'scale=512:512'], ['c', 'scale=64:64'], ['d', '']]) { const out = path.join(DIR, `ikon${n}-${h}.png`); await exec('ffmpeg', ['-y', '-v', 'error', '-i', src, '-frames:v', '1', '-vf', n === 'd' ? `color=0x${bg}:512x512[b];[0:v]scale=400:400[i];[b][i]overlay=56:56:shortest=1` : vf, out], { timeout: 30000 }).catch(() => {}); }
}
export const icon = (n) => { const l = look(); const f = l.icon && `ikon${n}-${l.icon.slice(5, 21)}.png`; return f && fs.existsSync(path.join(DIR, f)) ? `/mak/${f}` : null; };
export const bar = (w) => { const l = look(), k = w === 'radyo' ? l.rd : l.tv; return k?.top || k?.ac ? (w === 'panel' ? k.side || k.top || k.ac : k.top || k.ac) : { panel: '#1f2433', tv: '#161a26', radyo: '#1565b8' }[w]; };
route('GET /mak/:f', { pub: 1 }, (cx) => { if (!/^[a-z]{2,8}-[0-9a-f]{16}\.(png|jpg)$/.test(cx.p.f) || !fs.existsSync(path.join(DIR, cx.p.f))) throw new Err(404, 'Pa jwenn'); accel(cx.res, 'mak/' + cx.p.f, cx.p.f.endsWith('png') ? 'image/png' : 'image/jpeg'); return cx.res; });

const S = (o, k) => (Object.keys(o).length ? k : 'remete aparans orijinal la');
route('GET /api/mak', { admin: 1 }, () => ({ look: look(), name: setting('brand') || 'Tanbou', versions: vers('mak') }));
route('PUT /api/mak', { admin: 1 }, (cx) => { const l = clean(cx.body.look || {}); if (cx.body.name !== undefined) setting('brand', str(40, 1)(cx.body.name)); publish(cx, 'mak', l); audit(cx, S(l, 'pibliye yon nouvo aparans platfòm nan')); return { look: l }; });
route('POST /api/mak/tounen', { admin: 1 }, (cx) => { const l = clean(back('mak', cx.body.t)); publish(cx, 'mak', l); audit(cx, 'remete yon ansyen aparans platfòm nan'); return { look: l }; });
route('PUT /api/mak/imaj/:k', { admin: 1, raw: 1, n: 0 }, (cx) => { need(cx.p.k !== 'cover', 'Kalite imaj la pa bon'); return take(cx, cx.p.k); });
const C = (cx) => { const c = channel(cx.p.ch); need(c, 'Chèn sa a pa egziste', 404); return c; }, CAN = { can: ['grafik', 'reglaj'] };
route('GET /api/ch/:ch/mak', { see: ['grafik', 'reglaj'] }, (cx) => { const c = C(cx); return { look: look(c.id), versions: vers(K(c.id)) }; });
route('PUT /api/ch/:ch/mak', CAN, (cx) => { const c = C(cx), l = clean(cx.body.look || {}, c.type); publish(cx, K(c.id), l, c.id); audit(cx, S(l, 'pibliye yon nouvo aparans sit la'), c.id); return { look: l }; });
route('POST /api/ch/:ch/mak/tounen', CAN, (cx) => { const c = C(cx), l = clean(back(K(c.id), cx.body.t), c.type); publish(cx, K(c.id), l, c.id); audit(cx, 'remete yon ansyen aparans sit la', c.id); return { look: l }; });
route('PUT /api/ch/:ch/mak/imaj', { ...CAN, raw: 1, n: 0 }, (cx) => { C(cx); return take(cx, 'cover'); });
// Chak moun ka aranje meni li ak tablodbò li pou kont li.
route('PUT /api/me/ui', { nokey: 1, me: 1, n: 0 }, (cx) => { const u = cx.body.ui ? UI(cx.body.ui) : {}; update('users', cx.user.id, { ui: Object.keys(u).length ? JSON.stringify(u) : '' }); return { ui: u }; });
