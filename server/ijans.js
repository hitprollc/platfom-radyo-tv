// Mesaj ijans: yon sèl bouton mete yon mesaj sou tout chèn moun nan chwazi yo, epi li rete la jiskaske yon moun retire l.
// TV: yon gwo bann wouj ki parèt sou siyal la. Radyo: vwa moun nan (oswa yon siyal) sou mizik la, repete. Sit yo: mesaj la anlè paj la.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { FONT, MEDIA, RUN } from './config.js';
import { get, log, now, setting } from './db.js';
import { channel, channels } from './channels.js';
import { can, person, record } from './dwa.js';
import { Err, route } from './http.js';
import { emit } from './evenman.js';
import { exec } from './media.js';
import { airLang, tr } from './lang.js';
import { op } from './v1.js';
import { locked } from './banye.js';
import { makeBip, over } from './siyal.js';
import { say } from './chatekip.js';
import * as rd from './radio.js';
import * as tv from './tv.js';
import { toMp3 } from './vwa.js';

const need = (x, m, s = 400) => { if (!x) throw new Err(s, m); };
export const active = () => setting('ijans') || null;
export const wrap = (s, n) => { const L = ['']; for (const w of s.split(/\s+/)) if ((L.at(-1) + ' ' + w).trim().length > n && L.at(-1)) L.push(w); else L[L.length - 1] = (L.at(-1) + ' ' + w).trim(); return L; };
async function draw(c, a, W, H) {
  const e = (n) => Math.round(n / 2) * 2, sig = crypto.createHash('md5').update(JSON.stringify([a.text, W, H])).digest('hex').slice(0, 12), out = path.join(RUN, `banye-ijans-${c.id}-${sig}.yuv`), f = Math.round(H * .05), per = Math.floor(W * .92 / (f * .66)); let L = wrap(a.text, per); if (L.length > 4) L = [...L.slice(0, 3), L.slice(3).join(' ').slice(0, per - 1) + '…'];
  const lh = e(H * .075), gap = Math.round(f * 1.35), w = W, h = lh + e(gap * L.length + H * .05), y = e(H - h - H * .06); if (!fs.existsSync(out)) {
    const T = [tr(airLang(c.id), 'Mesaj ijans').toLocaleUpperCase('fr'), ...L].map((t, i) => { const p = path.join(RUN, `banye-ijans-${c.id}-${i}.txt`); fs.writeFileSync(p, t); return p; }), x = Math.round(W * .04), D = (i, s, yy) => `drawtext=fontfile=${FONT}:expansion=none:fontcolor=white:textfile=${T[i]}:fontsize=${s}:x=${x}:y=${yy}`;
    const r = await exec('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=0xb3161b:s=${w}x${h},format=rgba`, '-vf', [`drawbox=x=0:y=0:w=iw:h=${lh}:color=0x7a0d11:t=fill:replace=1`, D(0, Math.round(H * .036), `(${lh}-lh)/2`), ...L.map((_, i) => D(i + 1, f, lh + Math.round(H * .025) + i * gap)), 'format=yuva420p'].join(','), '-frames:v', '1', '-f', 'rawvideo', out]); if (r.code) throw new Error(r.err.slice(-200));
  }
  return { file: out, w, h, x: 0, y };
}
const last = new Map();
async function put(c, a) {
  if (c.type === 'tv') { const g = tv.state(c.id).cfg; if (!g || !c.enabled) return; locked.add(c.id); tv.tell(c.id, { do: 'banye', on: await draw(c, a, g.W, g.H), secs: 0, slide: 'f' }); return; }
  last.set(c.id, Date.now()); await over(c, a.voice && fs.existsSync(path.join(MEDIA, a.voice)) ? { file: a.voice, gain: -16 } : { file: await makeBip(), gain: -16 }, 3).catch(() => {});
}
const quiet = (c) => { locked.delete(c.id); last.delete(c.id); if (c.type === 'tv') tv.tell(c.id, { do: 'banye', on: null }); };
const mine = (a) => a.chs.map((id) => channel(id)).filter(Boolean);
/** Motè a rekòmanse pandan yon ijans: mesaj la dwe tounen. */
tv.onUp((c) => { const a = active(); if (a?.chs.includes(c.id)) put(c, a).catch((e) => log('ERÈ', 'ijans', e.message, c.id)); });
setInterval(() => { const a = active(); if (!a) return; if (a.until && a.until < now()) return stop('li fini poukont li'); for (const c of mine(a)) if (c.type === 'rd' && Date.now() - (last.get(c.id) || 0) > a.every * 1000 && rd.state(c.id).on) put(c, a); }, 3000).unref();
const drop = (f) => { if (f) fs.rm(path.join(MEDIA, f), { force: true }, () => {}); };
export function stop(who) { const a = active(); if (!a) return; setting('ijans', null); for (const c of mine(a)) quiet(c); drop(a.voice); log('AVÈTI', 'ijans', `Mesaj ijans la retire: ${who}`); say({ who: 'Ijans', text: `Mesaj ijans la retire (${who})`, kind: 'ijans' }); }

const view = (a) => a && { text: a.text, chs: a.chs, by: a.by, started: a.started, until: a.until, voice: !!a.voice, every: a.every };
route('GET /api/ijans', { see: ['live', 'grafik'] }, (cx) => ({ on: view(active()), last: setting('ijans_tèks') || [], chs: channels().filter((c) => can(cx.user, c.id, ['live'])).map((c) => ({ id: c.id, name: c.name, type: c.type, enabled: c.enabled })) }));
/** Vwa a monte anvan: konsa li deja pare lè moun nan kenbe bouton an. */
route('PUT /api/ijans/vwa', { can: ['live'], n: 0, raw: 1 }, async (cx) => { const c = channels('rd')[0]; need(c, 'Pa gen estasyon radyo'); const v = await toMp3(cx.req, c, 90, 15e6), o = setting('ijans_vwa_' + cx.user.id); if (o) drop(o.file); setting('ijans_vwa_' + cx.user.id, { file: v.file, t: now() }); return { duration: v.duration }; });
route('POST /api/ijans', { can: ['live'], n: 0 }, async (cx) => {
  const b = cx.body, text = String(b.text || '').replace(/\s+/g, ' ').trim().slice(0, 240); need(text, 'Ekri mesaj la'); const C = [...new Set([].concat(b.chs || []).map(Number))]; need(C.length && C.every((id) => channel(id) && can(cx.user, id, ['live'])), 'Chwazi omwen yon chèn ou gen dwa sou li');
  const old = active(); need(!old || old.chs.every((id) => C.includes(id) || !channel(id) || can(cx.user, id, ['live'])), 'Wòl ou pa pèmèt sa', 403); if (old) { for (const c of mine(old)) if (!C.includes(c.id)) quiet(c); drop(old.voice); } const k = 'ijans_vwa_' + cx.user.id, v = b.voice && setting(k), mins = Math.max(0, Math.min(1440, Math.round(+b.min || 0)));
  const a = { text, chs: C, by: cx.user.name, started: now(), until: mins ? now() + mins * 60 : 0, voice: v && now() - v.t < 3600 ? v.file : '', every: Math.max(20, Math.min(900, Math.round(+b.every || 60))) }; setting('ijans', a); if (v) setting(k, null);
  const L = setting('ijans_tèks') || []; setting('ijans_tèks', [text, ...L.filter((x) => x !== text)].slice(0, 6)); log('AVÈTI', 'ijans', `${cx.user.name}: ${text}`); record(cx, `mete yon mesaj ijans: ${text}`); say({ who: cx.user.name, user: cx.user.id, text, kind: 'ijans' }); emit(null, 'ijans', { on: 1, text, who: cx.user.name });
  const bad = []; await Promise.all(mine(a).map((c) => put(c, a).catch((e) => { bad.push(c.name); log('ERÈ', 'ijans', e.message, c.id); })));
  if (b.tell !== false && get('SELECT 1 FROM dests WHERE enabled=1')) { const u = person(get(`SELECT * FROM users WHERE role='admin' AND enabled=1 LIMIT 1`)); if (u) op({ user: u, ip: '', req: { method: 'POST', headers: { 'x-lang': 'ht' }, socket: {} } }, { method: 'POST', path: '/messaging/send', body: { text: `IJANS (${cx.user.name}): ${text}` } }).catch(() => {}); }
  return { on: view(a), bad };
});
route('DELETE /api/ijans', { can: ['live'], n: 'retire mesaj ijans la' }, (cx) => { const a = active(); need(!a || a.chs.every((id) => !channel(id) || can(cx.user, id, ['live'])), 'Wòl ou pa pèmèt sa', 403); stop(cx.user.name); });
