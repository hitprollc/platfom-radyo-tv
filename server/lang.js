// Lang panel la, sit yo ak mesaj sèvè a. Kreyòl la se tèks ki nan kòd la; lòt lang yo nan server/lang/*.json.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { sha } from './crypt.js';
import { setting } from './db.js';
import { translate } from './tradui.js';

export const LANGS = { ht: 'Kreyòl', fr: 'Français', en: 'English', es: 'Español' };
const WEB = path.join(ROOT, 'web'), read = (l) => JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'lang', l + '.json'), 'utf8'));
export const DICT = { fr: read('fr'), en: read('en'), es: read('es') };
const ok = (l) => (typeof l === 'string' && Object.hasOwn(LANGS, l) ? l : '');

/** Premye lang navigatè a mande ke nou genyen. */
export function accept(h) {
  const L = String(h || '').split(',').map((x) => { const [l, q] = x.trim().split(/;\s*q=/); return [l.slice(0, 2).toLowerCase(), q === undefined ? 1 : +q || 0]; }).filter(([l, q]) => q > 0 && ok(l)); return L.sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}
/** Chwa moun nan pase anvan chwa platfòm nan. "oto" swiv navigatè a. */
export const choose = (want, set, header) => ok(want.q) || ok(want.cookie) || (set === 'oto' ? accept(header) || 'ht' : ok(set) || 'ht');
/** Lang sa platfòm nan ekri pou kont li sou yon chèn: mesaj Telegram, etikèt sou videyo radyo a. */
export const airLang = (id) => { const l = setting('mak_' + id)?.lang || setting('mak')?.lang?.site; return ok(l) || 'ht'; };
export const langOf = (req) => ok(req.headers['x-lang']) || 'ht';

// ───────────── Mesaj sèvè a ─────────────
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), P = {};
/** Mesaj ki gen valè ladan yo ("{0} moun gen wòl sa a") tounen yon modèl. Sa ki pi presi a pase anvan. */
const models = (l) => P[l] ||= Object.entries(DICT[l]).filter(([k]) => /\{\d\}/.test(k) && !k.includes('.js/') && k.replace(/\{\d\}/g, '').trim().length > 3).sort((a, b) => b[0].replace(/\{\d\}/g, '').length - a[0].replace(/\{\d\}/g, '').length)
  .map(([k, v]) => { const n = []; return { re: new RegExp('^' + k.split(/(\{\d\})/).map((x) => (/^\{\d\}$/.test(x) ? (n.push(x), '([\\s\\S]*?)') : esc(x))).join('') + '$'), n, v }; });
export function tr(l, s) {
  const D = DICT[l]; if (!D || typeof s !== 'string' || !s) return s; const has = (k) => (Object.hasOwn(D, 'server/' + k) ? D['server/' + k] : Object.hasOwn(D, k) ? D[k] : null), all = has(s); if (all !== null) return all;
  for (const { re, n, v } of models(l)) { const m = re.exec(s); if (m) return v.replace(/\{\d\}/g, (x) => { const y = m[n.indexOf(x) + 1]; return has(y) ?? y; }); }
  // Jounal la: "Marie: efase yon kle API".
  const w = /^([^:]{1,60}): (.+)$/s.exec(s); if (w) { const x = tr(l, w[2]); if (x !== w[2]) return `${w[1]}: ${x}`; }
  // "relanse Icecast": fraz la, epi non bagay la.
  for (let i = s.lastIndexOf(' '); i > 0; i = s.lastIndexOf(' ', i - 1)) { const a = s.slice(0, i), b = s.slice(i + 1); if (has(a) !== null) return has(a) + ' ' + (has(b) ?? b); }
  return s;
}
/** Tradui chan sa yo sèlman nan yon repons, nenpòt kote yo ye. */
export function fields(l, out, F) {
  if (!DICT[l] || !out || typeof out !== 'object') return out; if (Array.isArray(out)) return out.map((x) => fields(l, x, F));
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, F.includes(k) && typeof v === 'string' ? tr(l, v) : fields(l, v, F)]));
}

/** Mo nou mete nan plas yon tit oswa yon non lè pa genyen. Vrè tit chante yo pa janm tradui. */
const OURS = new Set(['An dirèk', 'Estidyo', 'Estidyo nan navigatè', 'Ankodè prensipal', 'Ankodè sekou', 'Mete alamen', 'Demann piblik']);
export const ours = (o, t) => (!o || typeof o !== 'object' ? o : Array.isArray(o) ? o.map((x) => ours(x, t)) : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, OURS.has(v) && ['title', 'artist', 'playlist', 'label'].includes(k) ? t(v) : ours(v, t)])));

// ───────────── Kòd paj yo nan chak lang ─────────────
const mods = new Map(); let V;
/** Chanje chak fwa yon fichye oswa yon tradiksyon chanje, pou navigatè a pa kenbe yon ansyen kopi. */
export const ver = () => (process.env.DEV ? null : V) || (V = sha(fs.readdirSync(WEB).filter((f) => f.endsWith('.js')).sort().map((f) => fs.readFileSync(path.join(WEB, f), 'utf8')).join() + JSON.stringify(DICT)).slice(0, 12));
export function mod(l, f) {
  if (!DICT[l] || !/^[a-z0-9]+\.js$/.test(f) || !fs.existsSync(path.join(WEB, f))) return null; const k = `${ver()}/${l}/${f}`;
  if (!mods.has(k)) { if (mods.size > 200) mods.clear(); mods.set(k, translate(fs.readFileSync(path.join(WEB, f), 'utf8'), DICT[l], f).replaceAll("'./vendor/", "'/static/vendor/")); }
  return mods.get(k);
}
