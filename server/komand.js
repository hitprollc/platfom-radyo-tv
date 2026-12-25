// Kòmand vwa: sèvè a tounen vwa a an tèks (ak menm motè soutit yo), li chèche ki aksyon moun nan vle, epi li montre sa li konprann.
// Li pa janm fè aksyon an poukont li: se app la ki voye l, apre moun nan fin konfime.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { RUN } from './config.js';
import { all } from './db.js';
import { channels } from './channels.js';
import { can } from './dwa.js';
import { Err, limit, readRaw, route } from './http.js';
import { LANGS, langOf, tr } from './lang.js';
import { exec } from './media.js';
import * as aud from './audience.js';
import { hear } from './soutit.js';
import * as tv from './tv.js';

export const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Distans ant de mo: motè vwa a konn ekri yon non yon ti jan diferan. */
export function dist(a, b) { let P = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const R = [i]; for (let j = 1; j <= b.length; j++) R[j] = Math.min(P[j] + 1, R[j - 1] + 1, P[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); P = R; } return P[b.length]; }
/** Ki bagay nan lis la moun nan nonmen? Retounen li ak kote li te ye nan fraz la. */
export function named(text, L, get = (x) => x.name) {
  const W = text.split(' '); let best = null;
  for (const x of L) { const n = norm(get(x)), k = n.split(' ').length; if (n.length < 2) continue; for (const len of [k, k + 1, k - 1]) for (let i = 0; len > 0 && i + len <= W.length; i++) { const g = W.slice(i, i + len).join(' '), d = Math.min(dist(g, n), dist(g.replace(/ /g, ''), n.replace(/ /g, ''))), s = 1 - d / Math.max(g.length, n.length); if (s >= .72 && (!best || s > best.s + .01 || (s > best.s - .01 && n.length > best.n))) best = { x, s, n: n.length, i, len }; } }
  return best;
}
const V = {
  restart: 'relanse relans rekomanse restart relance relancer redemarre redemarrer reinicia reiniciar', off: 'kanpe femen etenn stop arrete arreter eteindre eteins ferme apaga apagar detener para', on: 'limen demare start allume allumer demarre demarrer enciende encender iniciar', skip: 'sote pase skip next passe passer saute saltar salta siguiente',
  clip: 'klip koupe clip coupe decoupe corta cortar', ticker: 'bann bande bandeau ticker nouvel titular', logo: 'logo', banner: 'banye banner banniere', pgm: 'pwogram programme program programa sekou secours backup', cam: 'kamera kamra camera cam telefon', play: 'jwe mete play joue jouer pon tocar', rec: 'anrejistre anrejistreman enregistre enregistrer record graba grabar', count: 'konbyen combien many cuantos cuantas', what: 'kisa kounye quoi what que ahora',
};
const WORD = new Map(Object.entries(V).flatMap(([k, v]) => v.split(' ').map((w) => [w, k])));
const has = (W, k) => W.some((w) => WORD.get(w) === k), OFF = /\b(etenn|retire|wete|kache|off|enleve|enlever|cache|hide|remove|quita|quitar|fini|kanpe|stop|arrete)\b/, NUM = { yon: 1, youn: 1, un: 1, one: 1, de: 2, deux: 2, two: 2, dos: 2, twa: 3, trois: 3, three: 3, tres: 3, kat: 4, quatre: 4, four: 4, cuatro: 4, senk: 5, cinq: 5, five: 5, cinco: 5, sis: 6, six: 6, seis: 6, dis: 10, dix: 10, ten: 10, diez: 10, kenz: 15, quinze: 15, fifteen: 15, ven: 20, vingt: 20, twenty: 20, trant: 30, trente: 30, thirty: 30 };
const digit = (W) => { for (const w of W) { if (/^\d{1,3}$/.test(w)) return +w; if (w in NUM) return NUM[w]; } return 0; };
/** Tèks la → { say, call } oswa { say } pou yon repons san aksyon, oswa null. */
export function parse(user, raw, here, l = 'ht') {
  const T = (k, ...a) => tr(l, k).replace(/\{(\d)\}/g, (_, n) => a[n]), t = norm(raw); let W = t.split(' '); const L = channels().filter((c) => can(user, c.id)); if (!t || !L.length) return null;
  const hit = named(t, L), c = hit?.x || L.find((x) => x.id === +here) || (L.length === 1 ? L[0] : null); if (hit) W = W.filter((_, i) => i < hit.i || i >= hit.i + hit.len); const rest = W.join(' '), C = c && `/channels/${c.id}`, call = (method, path, body) => ({ method, path: C + path, body }), ans = (say, x, risk) => ({ say, call: x, channel: c.id, risk: !!risk });
  if (!c) return { ask: L.slice(0, 8).map((x) => ({ id: x.id, name: x.name })), say: T('Ki chèn?') };
  const isTv = c.type === 'tv', n = digit(W);
  if (has(W, 'count')) return { say: T('{0}: {1} moun kounye a', c.name, aud.countOf(c.id)) };
  if (isTv && has(W, 'logo')) { const on = !OFF.test(rest); return ans(on ? T('Mete logo a sou {0}', c.name) : T('Retire logo a sou {0}', c.name), call('PATCH', '', { cfg: { logo_on: on } })); }
  if (isTv && has(W, 'ticker')) {
    if (OFF.test(rest)) return ans(T('Etenn bann nouvèl {0}', c.name), call('PATCH', '', { cfg: { ticker_on: false } }));
    const m = /(?:bann(?:\s+nouv[eè]l)?|nouv[eè]l|bandeau|bande|ticker|titular)\b[\s,:]*(?:lan|la|yo|a)?[\s,:]*(?:di|ekri|mete|dit|[eé]cris|say|says|dice)?[\s,:]+(.{3,})$/i.exec(String(raw).trim()), x = m?.[1].trim(); return x ? ans(T('Bann nouvèl {0}: "{1}"', c.name, x), call('PATCH', '', { cfg: { ticker_on: true, ticker: x.slice(0, 500) } })) : ans(T('Limen bann nouvèl {0}', c.name), call('PATCH', '', { cfg: { ticker_on: true } }));
  }
  if (isTv && has(W, 'banner')) { if (OFF.test(rest)) return ans(T('Retire banyè a sou {0}', c.name), call('POST', '/banners/hide', {})); const B = all('SELECT id, name FROM banners WHERE channel_id=?', c.id), b = named(rest, B)?.x || (B.length === 1 ? B[0] : null); return b ? ans(T('Montre banyè {0} sou {1}', b.name, c.name), call('POST', `/banners/${b.id}/show`, {})) : { say: T('Mwen pa jwenn banyè sa a') }; }
  if (isTv && has(W, 'cam')) { const P = [...tv.state(c.id).pubs.values()], K = P.filter((p) => p.cam), p = named(rest, K)?.x || (n && K.find((x) => x.slot === 'kam' + n)) || (K.length === 1 ? K[0] : null); return p ? ans(T('Mete {0} sou antèn, {1}', p.name, c.name), call('POST', '/switch', { slot: p.slot, fade: 500 })) : { say: T('Mwen pa jwenn kamera sa a') }; }
  if (isTv && has(W, 'clip')) { const m = n || 5; return ans(T('Koupe dènye {0} minit {1}', m, c.name), call('POST', '/clips/live', { min: Math.min(60, m) })); }
  if (isTv && has(W, 'rec')) { const on = !OFF.test(rest); return ans(on ? T('Kòmanse anrejistre {0}', c.name) : T('Kanpe anrejistreman {0}', c.name), call('POST', '/rec', { on })); }
  if (has(W, 'restart')) return ans(T('Relanse {0}', c.name), call('POST', '/power', { do: 'restart' }), true);
  if (has(W, 'skip')) return ans(T('Sote tit la sou {0}', c.name), call('POST', '/skip', {}));
  if (isTv && has(W, 'pgm')) return ans(T('Tounen nan pwogram nan sou {0}', c.name), call('POST', '/switch', { slot: 'pwogram', fade: 500 }));
  if (has(W, 'play')) { const q = W.filter((w) => WORD.get(w) !== 'play' && !['chante', 'videyo', 'la', 'a', 'nan', 'sou', 'le', 'the', 'el', 'song', 'chanson'].includes(w)).join(' '), M = q.length > 1 ? named(q, all(`SELECT id, title, artist FROM media WHERE channel_id=? AND status='ok' ORDER BY id DESC LIMIT 5000`, c.id), (x) => x.title)?.x : null; return M ? ans(T('Jwe {0} apre, sou {1}', M.title, c.name), call('POST', '/queue', { media: M.id })) : { say: T('Mwen pa jwenn tit sa a') }; }
  if (has(W, 'off')) return ans(T('Kanpe {0}', c.name), call('POST', '/power', { do: 'off' }), true);
  if (has(W, 'on')) return ans(T('Limen {0}', c.name), call('POST', '/power', { do: 'on' }));
  return null;
}
const out = (cx, text) => { const r = parse(cx.user, text, cx.q.get('ch') || cx.body?.ch, langOf(cx.req)); return { text, ...(r || { say: tr(langOf(cx.req), 'Mwen pa konprann. Eseye: relanse, sote, koupe dènye 5 minit yo.') }) }; };
route('POST /api/komand', { can: true, n: 0 }, (cx) => out(cx, String(cx.body.text || '').slice(0, 600)));
let busy = false;
route('PUT /api/komand/vwa', { can: true, n: 0, raw: 1 }, async (cx) => {
  limit('komand' + cx.user.id, 30, 60); if (busy) throw new Err(503, 'Yon lòt kòmand ap pase. Eseye ankò.'); const k = crypto.randomBytes(6).toString('hex'), tmp = path.join(RUN, 'vwa-' + k), wav = path.join(RUN, `cc-kom-${k}.wav`); await readRaw(cx.req, tmp, 5e6); busy = true;
  try {
    const r = await exec('ffmpeg', ['-y', '-v', 'error', '-protocol_whitelist', 'file', '-i', tmp, '-map', '0:a:0', '-t', '20', '-af', 'highpass=f=80,dynaudnorm=p=0.9', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav], { timeout: 20000 }); if (r.code) throw new Err(400, 'Nou pa tande vwa nan anrejistreman an. Eseye ankò.');
    const l = cx.q.get('l'), text = await hear(wav, Object.hasOwn(LANGS, l) ? l : 'ht', channels().filter((c) => can(cx.user, c.id)).map((c) => c.name).join(', ')); if (!text) throw new Err(400, 'Nou pa tande vwa nan anrejistreman an. Eseye ankò.'); return out(cx, text);
  } finally { busy = false; fs.rmSync(tmp, { force: true }); fs.rmSync(wav, { force: true }); }
});
