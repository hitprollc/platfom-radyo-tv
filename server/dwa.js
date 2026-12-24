// Dwa yo: ki moun ki ka fè kisa, sou ki chèn. Yon wòl se yon lis dwa; yon moun gen yon wòl pou chak chèn.
import { all, get, insert, now } from './db.js';
import { local } from './channels.js';

/** [kle, non, sa li pèmèt, gwoup] */
export const PERMS = [
  ['gade', 'Gade tout paj yo', 'Li tout reglaj yo san chanje anyen', 'Gade'],
  ['rapo', 'Rapò ak odyans', 'Estatistik, moun ki konekte, istorik ak telechajman CSV', 'Gade'],
  ['live', 'Ale an dirèk', 'Estidyo, envite, tit live la ak jingle sou chante', 'Antèn'],
  ['fil', 'Fil la', 'Sote yon tit, mete yon tit apre, chanje lòd la', 'Antèn'],
  ['grafik', 'Logo, tèks ak banyè', 'Bann nouvèl, non sou ekran, logo ak banyè', 'Antèn'],
  ['kominote', 'Chat, demann ak mesaj', 'Modere chat la, aksepte demann, koute mesaj vwa yo', 'Antèn'],
  ['medya', 'Fichye medya', 'Monte, modifye ak efase fichye yo', 'Kontni'],
  ['playlist', 'Playlist ak orè', 'Playlist, wou lè a, orè, jingle otomatik', 'Kontni'],
  ['pib', 'Piblisite ak sponsò', 'Playlist piblisite ak banyè sponsò sèlman', 'Kontni'],
  ['vod', 'Videyo sou demann ak podkas', 'Videyo piblik, soutit, klip, podkas', 'Kontni'],
  ['sosyal', 'Rezo sosyal', 'Destinasyon YouTube, Facebook ak kle yo', 'Reglaj'],
  ['dj', 'Kont DJ', 'Kreye kont DJ, foto ak modpas yo', 'Reglaj'],
  ['blokaj', 'Blokaj', 'Bloke peyi ak IP, dekonekte yon moun k ap gade', 'Reglaj'],
  ['teknik', 'Teknik', 'Limen, kanpe, kalite, son, kle difizyon, jounal', 'Reglaj'],
  ['api', 'API ak webhook', 'Webhook yo ak pwòp kle API li', 'Reglaj'],
  ['reglaj', 'Paramèt ak paj piblik', 'Non, adrès, player, radyo prive', 'Reglaj'],
];
export const KEYS = PERMS.map((p) => p[0]);

/** Dwa ki nesesè pou chanje yon reglaj chèn. */
const CFG = [
  [/^(logo_|ticker|name|clock_)/, ['grafik']], [/^(chat_|req_|vwa_|vote_)/, ['kominote']], [/^(sig_|over_|intro_id|noartist|nosong)/, ['playlist']],
  [/^(vodopen|cc_)/, ['vod']], [/^geo$/, ['blokaj']], [/^embed_sites$/, ['blokaj', 'reglaj']], [/^(dj_on|djsched)$/, ['dj']], [/^djs_on$/, ['dj', 'reglaj']], [/^rec$/, ['teknik', 'dj', 'vod']],
  [/^(fps|latency|srt|failwait|sil_|xfade|xdur|autocue|norm|lufs|comp|bass|treble)/, ['teknik']], [/^(maxview|diskgb|bwtb|retou)$/, ['teknik', 'reglaj']],
];
export const cfgPerm = (k) => CFG.find(([r]) => r.test(k))?.[1] || ['reglaj'];

export const expired = (u) => !!u.until && local().date > u.until;
/** Moun ki konekte a, ak dwa li sou chak chèn. */
export function person(u, k) {
  if (!u || !u.enabled || expired(u)) return null; const admin = u.role === 'admin', access = new Map();
  let two = admin && !!get(`SELECT two FROM roles WHERE id='admin'`)?.two;
  if (!admin) for (const a of all('SELECT a.channel_id ch, r.perms, r.two FROM access a JOIN roles r ON r.id=a.role WHERE a.user_id=?', u.id)) { access.set(a.ch, new Set(JSON.parse(a.perms))); if (a.two) two = true; }
  const me = { id: u.id, email: u.email, name: u.name, admin, access, need2: two, must2: two && !u.totp }; return k ? narrow(me, k) : me;
}
/** Yon kle API pa janm gen plis dwa pase moun ki kreye l. "sistem" nan dwa kle a = tout sistèm nan, pou administratè sèlman. */
function narrow(u, k) {
  const P = k.perms ? JSON.parse(k.perms) : null, C = k.chs ? JSON.parse(k.chs) : null; u.key = { id: k.id, name: k.name, rate: k.rate, danger: !!k.danger };
  if ((!P || P.includes('sistem')) && !C) return u; const S = P && !P.includes('sistem') ? P : KEYS, out = new Map();
  for (const ch of u.admin ? all('SELECT id FROM channels').map((c) => c.id) : u.access.keys()) if (!C || C.includes(ch)) { const had = u.admin ? null : u.access.get(ch); out.set(ch, new Set(S.filter((p) => !had || had.has(p)))); }
  return Object.assign(u, { admin: false, access: out });
}
/** want: true (nenpòt aksè sou chèn nan) oswa yon lis dwa, youn sifi. San chèn: sou nenpòt nan chèn li yo. */
export function can(u, ch, want = true) {
  if (!u || u.must2) return false; if (u.admin) return true;
  const ok = (s) => !!s && (want === true || want.some((w) => s.has(w))); return ch == null ? [...u.access.values()].some(ok) : ok(u.access.get(+ch));
}
export const permsOn = (u, ch) => (u.admin ? KEYS : [...(u.access.get(+ch) || [])]);

/** Ekri nan istorik la ki moun ki fè kisa. d: lis [kle, anvan, apre]. */
export function record(cx, msg, ch, d) { insert('istwa', { t: now(), user_id: cx.user.id, who: cx.user.name, ip: cx.ip || '', via: cx.user.key ? cx.user.key.via || 'API: ' + cx.user.key.name : '', channel_id: ch ? +ch : null, msg: String(msg).slice(0, 400), detail: d?.length ? JSON.stringify(d).slice(0, 6000) : '' }); }
const HIDE = /^(key|pass|secret|priv_pass|url)/, short = (v) => { v = typeof v === 'object' && v ? JSON.stringify(v) : v; return typeof v === 'string' && v.length > 160 ? v.slice(0, 160) + '…' : v; };
export const diff = (a, b) => Object.keys(b).filter((k) => String(a[k] ?? '') !== String(b[k] ?? '') && !(typeof b[k] === 'boolean' && !!a[k] === b[k])).map((k) => (HIDE.test(k) ? [k] : [k, short(a[k] ?? ''), short(b[k] ?? '')]));
