import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Transform, Readable } from 'node:stream';
import { RUN, DATA, BACKUPS, MEDIA, RTMP_PORT, VERSION } from './config.js';
import { all, get, run, insert, update, now, setting, log, tx } from './db.js';
import { channel, channels, outputs, createChannel, saveCfg, slugify, TZ } from './channels.js';
import { route, Err, can, login, limit, userOf, cookie, accel, send } from './http.js';
import { KEYS, cfgPerm, diff, record, permsOn, expired } from './dwa.js';
import { hash, verify, sha } from './crypt.js';
import * as picker from './picker.js';
import * as aud from './audience.js';
import * as tv from './tv.js';
import * as rd from './radio.js';
import * as media from './media.js';
import * as retou from './retou.js';
import * as procs from './proc.js';
import * as backup from './backup.js';
import * as hooks from './hooks.js';
import { brand as brandOf, drop as dropLook, pageLang } from './mak.js';
import { langOf, ours, tr } from './lang.js';
import { reloadIcecast } from './infra.js';
import { pass2 } from './deetap.js';
import { onAir } from './studio.js';

export const need = (c, m, s = 400) => { if (!c) throw new Err(s, m); };
const CH = (cx) => { const c = channel(cx.p.ch); need(c, 'Chèn sa a pa egziste', 404); return c; };
export const audit = (cx, msg, ch, d) => { log('ENFO', 'itilizatè', `${cx.user.name}: ${msg}`, ch); record(cx, msg, ch, d); cx.noted = 1; };

// ───────────── Validasyon ─────────────
export const str = (max = 200, min = 0) => (v) => { v = String(v ?? '').trim(); need(v.length >= min, 'Ranpli tout chan ki nesesè yo'); need(v.length <= max, `Tèks la twò long (${max} maksimòm)`); return v; };
const int = (a, b) => (v) => { v = Math.round(Number(v)); need(Number.isFinite(v) && v >= a && v <= b, `Chif la dwe ant ${a} ak ${b}`); return v; };
export const bool = (v) => (v === true || v === 1 || v === '1' ? 1 : 0);
export const one = (...L) => (v) => { need(L.includes(v), 'Chwa a pa bon'); return v; };
export const rx = (re, m) => (v) => { v = String(v ?? '').trim(); need(re.test(v), m); return v; };
const streamUrl = rx(/^(rtmps?|srt):\/\/[^\s'"\\|]+$/i, 'Adrès la dwe kòmanse ak rtmp://, rtmps:// oswa srt://');
const owned = (t) => (v, c) => { if (v === '' || v == null) return null; need(get(`SELECT 1 FROM ${t} WHERE id=? AND channel_id=?`, +v, c.id), 'Chwa a pa egziste ankò'); return +v; };

const CFG = {
  tv: { fps: one(24, 25, 30, 50, 60), latency: one('ba', 'ba2', 'nomal'), srt: bool, rec: bool, failwait: int(1, 20), maxview: int(1, 100000), diskgb: int(1, 100000), bwtb: int(1, 10000), logo_on: bool, logo_pos: one('tl', 'tr', 'bl', 'br'), logo_size: int(4, 40), ticker_on: bool, ticker: str(1000), name_on: bool, name: str(120), clock_on: bool, pubopen: bool, autoplay: bool, vodopen: bool, cc_auto: bool, cc_lang: one('ht', 'fr', 'en', 'es'), cc_public: bool, retou: one(0, 1, 2, 4), embed_sites: str(1000), chat_on: bool, chat_links: bool, chat_wait: int(0, 600), chat_words: str(2000), geo: one('none', 'allow', 'deny'), norm: bool },
  rd: { xfade: one('entelijan', 'nomal', 'etenn'), xdur: int(0, 12), autocue: bool, noartist: int(0, 600), nosong: int(0, 1440), norm: bool, lufs: int(-24, -8), comp: one('etenn', 'dous', 'radyo', 'fo'), bass: int(-12, 12), treble: int(-12, 12), maxview: int(1, 100000), diskgb: int(1, 100000), bwtb: int(1, 10000), dj_on: bool, rec: bool, djsched: bool, req_on: bool, req_wait: int(0, 240), req_song: int(0, 1440), req_ok: bool, vwa_on: bool, vwa_max: int(10, 120), vote_on: bool, vote_dj: bool, sig_on: bool, sig_bip: bool, sig_live: bool, over_pl: (v, c) => owned('playlists')(v || null, c) || 0, over_every: int(3, 240), intro_id: (v, c) => owned('media')(v || null, c) || 0, sil_on: bool, sil_sec: int(5, 300), sil_skip: bool, priv_on: bool, priv_pass: str(60), pawol_on: bool, djs_on: bool, pubopen: bool, autoplay: bool, embed_sites: str(1000), geo: one('none', 'allow', 'deny') },
};
const RESTART = { tv: ['fps', 'latency', 'failwait', 'logo_pos', 'logo_size', 'srt'], rd: ['xfade', 'xdur', 'norm', 'comp', 'bass', 'treble', 'dj_on', 'rec', 'sil_on', 'sil_sec'] };
const dirty = new Set();
const SECRET = ['keymain', 'keyback', 'keystudio', 'priv_pass'];

const RES = {
  playlists: { cols: { name: str(100, 1), descr: str(200), type: one('std', 'sched', 'songs', 'minutes', 'hourly', 'fallback'), weight: int(1, 25), every: int(1, 1000), ordering: one('shuffle', 'seq', 'random'), enabled: bool, ad: bool, folder: str(100), until: rx(/^(\d{4}-\d\d-\d\d)?$/, 'Dat la pa bon') }, make: { created: now }, after: (c) => picker.replan(c.id), name: 'playlist', can: ['playlist', 'pib'], see: ['medya', 'fil', 'live'], may: mayPl },
  schedule: { cols: { title: str(100, 1), kind: one('playlist', 'live'), playlist_id: owned('playlists'), dj_id: owned('djs'), days: rx(/^[0-6]{1,7}$/, 'Chwazi omwen yon jou'), start: int(0, 1439), stop: int(0, 1440), hard: bool }, check: noClash, after: (c) => picker.replan(c.id), name: 'pwogram', can: ['playlist'], see: ['live', 'dj'] },
  djs: { cols: { name: str(80, 1), username: rx(/^[A-Za-z0-9_.-]{2,40}$/, 'Non itilizatè a: lèt ak chif sèlman'), bio: str(400), enabled: bool }, pass: 1, hide: ['pass'], remove: (d) => { if (d.photo) fs.rm(path.join(MEDIA, d.photo), { force: true }, () => {}); }, name: 'DJ', can: ['dj'], see: ['playlist'] },
  outputs: { cols: { name: str(40, 1), codec: one('mp3', 'aac', 'opus', 'h264'), width: int(160, 3840), height: int(90, 2160), bitrate: int(16, 20000), abitrate: int(0, 320), enabled: bool }, prep: prepOutput, after: (c) => { dirty.add(c.id); if (c.type === 'rd') { reloadIcecast(); welcome(c.id).catch(() => {}); } }, name: 'kalite', can: ['teknik'], see: true },
  restreams: { cols: { name: str(80, 1), url: streamUrl, key: rx(/^[^\s'"\\|]{0,300}$/, 'Kle a pa bon'), mode: one('all', 'live'), enabled: bool }, secret: ['key'], after: (c) => tv.syncRestreams(c.id), remove: (r) => procs.proc('rezo-' + r.id)?.stop(true), name: 'destinasyon', can: ['sosyal'], see: [] },
  episodes: { cols: { title: str(200, 1), descr: str(4000), media_id: owned('media'), public: bool }, make: { created: now }, name: 'epizòd', can: ['vod'], see: [] },
  blocks: { cols: { kind: one('ip', 'country', 'chat'), value: str(60, 2), note: str(200) }, prep: (o) => { if (o.kind === 'country') { o.value = o.value.toUpperCase(); need(/^[A-Z]{2}$/.test(o.value), 'Kòd peyi a gen 2 lèt, tankou HT'); } if (o.kind === 'ip') need(/^\d{1,3}(\.\d{1,3}){3}(\/(\d|[12]\d|3[0-2]))?$|^[0-9a-f:]+$/i.test(o.value), 'Adrès IP a pa bon'); }, make: { created: now }, after: (c) => { for (const s of aud.list(c.id)) if (!allowedNow(c, s.ip)) kick(c, s); }, name: 'blokaj', can: ['blokaj', 'kominote'], see: [], may: (cx, c, o) => o.kind === 'chat' || can(cx.user, c.id, ['blokaj']) },
  webhooks: { cols: { name: str(80, 1), url: rx(/^https?:\/\/\S+$/i, 'Adrès la dwe kòmanse ak https://'), events: rx(/^(song|live|source|silence|channel|request|voice)(,(song|live|source|silence|channel|request|voice))*$/, 'Chwazi omwen yon evènman'), secret: str(200), enabled: bool }, secret: ['secret'], name: 'webhook', can: ['api'], see: [] },
};
import { welcome } from './siyal.js';
import { allowed as allowedNow } from './geo.js';

/** Moun ki gen dwa piblisite sèlman ka manyen playlist piblisite yo, pa lòt yo. */
function mayPl(cx, c, p) { return can(cx.user, c.id, ['playlist']) || (!!p.ad && can(cx.user, c.id, ['pib'])); }
const mayAdd = (cx, c, id) => { if (!id) return; const p = get('SELECT ad FROM playlists WHERE id=? AND channel_id=?', id, c.id); need(p && mayPl(cx, c, p), 'Wòl ou pa pèmèt ou chanje playlist sa a', 403); };
function noClash(o, c, id) {
  need(o.start !== o.stop % 1440 || o.stop === 1440, 'Lè li fini an dwe diferan ak lè li kòmanse a');
  const span = (e) => { const L = []; for (const d of e.days) { const a = +d * 1440 + e.start, z = +d * 1440 + (e.stop <= e.start ? e.stop + 1440 : e.stop); if (z > 10080) L.push([a, 10080], [0, z - 10080]); else L.push([a, z]); } return L; };
  for (const e of all('SELECT * FROM schedule WHERE channel_id=? AND id<>?', c.id, id || 0)) if (span(e).some(([a, b]) => span(o).some(([x, y]) => a < y && x < b))) throw new Err(409, `Gen yon lòt pwogram nan lè sa a: ${e.title}`);
  if (o.kind === 'playlist') need(o.playlist_id, 'Chwazi yon playlist pou pwogram nan');
}
function prepOutput(o, c, id) {
  if (c.type === 'tv') { o.codec = 'h264'; need(o.width && o.height, 'Mete lajè ak wotè'); o.width -= o.width % 2; o.height -= o.height % 2; o.name = o.name.replace(/[^A-Za-z0-9]/g, ''); need(o.name, 'Non an bezwen lèt oswa chif'); } else { need(['mp3', 'aac', 'opus'].includes(o.codec), 'Fòma a pa bon'); need(o.bitrate <= 320, 'Debi son an pa ka depase 320'); o.width = o.height = null; if (o.codec === 'mp3') need([32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320].includes(o.bitrate), 'Pou MP3, chwazi 64, 96, 128, 160, 192, 256 oswa 320'); o.name = o.name.toLowerCase().replace(/[^a-z0-9._-]/g, ''); need(o.name, 'Non an bezwen lèt oswa chif'); }
  need(!get('SELECT 1 FROM outputs WHERE channel_id=? AND name=? AND id<>?', c.id, o.name, id || 0), 'Gen yon kalite ki gen non sa a deja');
}
const EXTRA = {
  playlists: (c) => all(`SELECT p.*, (SELECT COUNT(*) FROM playlist_items i WHERE i.playlist_id=p.id) n, (SELECT COALESCE(SUM(m.duration),0) FROM playlist_items i JOIN media m ON m.id=i.media_id WHERE i.playlist_id=p.id) dur, (SELECT COUNT(*) FROM history h WHERE h.channel_id=p.channel_id AND h.playlist=p.name) passed FROM playlists p WHERE p.channel_id=? ORDER BY p.id`, c.id).map(({ state, ...p }) => p),
  schedule: (c) => all('SELECT s.*, p.name playlist, d.name dj FROM schedule s LEFT JOIN playlists p ON p.id=s.playlist_id LEFT JOIN djs d ON d.id=s.dj_id WHERE s.channel_id=? ORDER BY s.start', c.id),
  episodes: (c) => all('SELECT e.*, m.duration, m.size, m.thumb IS NOT NULL has_thumb FROM episodes e LEFT JOIN media m ON m.id=e.media_id WHERE e.channel_id=? ORDER BY e.id DESC', c.id),
  restreams: (c) => all('SELECT * FROM restreams WHERE channel_id=? ORDER BY id', c.id).map((r) => ({ ...r, state: tv.restreamState(r), err: tv.restreamError(r) })),
  outputs: (c) => { const L = aud.list(c.id); return outputs(c.id).map((o) => ({ ...o, listeners: L.filter((s) => s.quality === o.name).length })); },
};
const view = (R, r, u) => { r = { ...r }; for (const h of R.hide || []) delete r[h]; for (const h of R.secret || []) if (r[h]) r[h] = can(u, r.channel_id, R.can) ? r[h] : '••••'; return r; };

for (const [name, R] of Object.entries(RES)) {
  const may = (cx, c, o) => need(!R.may || R.may(cx, c, o), 'Wòl ou pa pèmèt sa', 403);
  route(`GET /api/ch/:ch/${name}`, { see: R.see === true ? true : [...R.can, ...R.see] }, (cx) => { const c = CH(cx); return (EXTRA[name] ? EXTRA[name](c) : all(`SELECT * FROM ${name} WHERE channel_id=? ORDER BY id DESC`, c.id)).map((r) => view(R, r, cx.user)); });
  const clean = async (cx, c, old) => {
    const o = {}; for (const k in R.cols) if (cx.body[k] !== undefined) o[k] = R.cols[k](cx.body[k], c); else if (!old && R.cols[k] !== bool && ['name', 'title', 'url', 'username', 'days', 'start', 'stop', 'bitrate', 'value', 'kind'].includes(k)) o[k] = R.cols[k](undefined, c);
    const full = { ...old, ...o }; R.check?.(full, c, old?.id); if (R.prep) { R.prep(full, c, old?.id); for (const k in R.cols) if (full[k] !== undefined && (!old || full[k] !== old[k])) o[k] = full[k]; }
    if (R.pass && (cx.body.pass || !old)) { need(String(cx.body.pass || '').length >= 6, 'Modpas la bezwen 6 karaktè omwen'); o.pass = await hash(String(cx.body.pass)); } return o;
  };
  const guard = (f) => { try { return f(); } catch (e) { if (/UNIQUE/.test(e.message)) throw new Err(409, 'Non sa a deja pran'); throw e; } };
  route(`POST /api/ch/:ch/${name}`, { can: R.can }, async (cx) => { const c = CH(cx), o = await clean(cx, c); may(cx, c, o); const id = guard(() => insert(name, { channel_id: c.id, ...o, ...Object.fromEntries(Object.entries(R.make || {}).map(([k, f]) => [k, f()])) })); R.after?.(c); audit(cx, `ajoute ${R.name} ${o.name || o.title || o.value || ''}`, c.id); return { id }; });
  route(`PATCH /api/ch/:ch/${name}/:id`, { can: R.can }, async (cx) => { const c = CH(cx), old = get(`SELECT * FROM ${name} WHERE id=? AND channel_id=?`, +cx.p.id, c.id); need(old, 'Li pa egziste ankò', 404); may(cx, c, old); const o = await clean(cx, c, old); may(cx, c, { ...old, ...o }); guard(() => update(name, old.id, o)); R.after?.(c); audit(cx, `modifye ${R.name} ${old.name || old.title || old.value || ''}`, c.id, diff(old, o)); return { id: old.id }; });
  route(`DELETE /api/ch/:ch/${name}/:id`, { can: R.can }, (cx) => { const c = CH(cx), old = get(`SELECT * FROM ${name} WHERE id=? AND channel_id=?`, +cx.p.id, c.id); need(old, 'Li pa egziste ankò', 404); may(cx, c, old); R.remove?.(old); run(`DELETE FROM ${name} WHERE id=?`, old.id); R.after?.(c); audit(cx, `efase ${R.name} ${old.name || old.title || old.value || ''}`, c.id); });
}

// ───────────── Kont ak koneksyon ─────────────
const brand = () => ({ ...brandOf(), host: setting('host') || '' });
const meOf = (u) => u && { id: u.id, name: u.name, email: u.email, admin: u.admin, must2: u.must2, ui: JSON.parse(get('SELECT ui FROM users WHERE id=?', u.id)?.ui || 'null') };
export const checkPass = (p) => need(String(p || '').length >= 10, 'Modpas la bezwen 10 karaktè omwen');
route('GET /api/me', { pub: 1 }, (cx) => ({ setup: !get('SELECT 1 FROM users LIMIT 1'), user: meOf(userOf(cx.req)), brand: brand(), version: VERSION, rtmp: RTMP_PORT }));
route('POST /api/setup', { pub: 1 }, async (cx) => {
  limit('setup' + cx.ip, 10, 600); need(!get('SELECT 1 FROM users LIMIT 1'), 'Platfòm nan deja konfigire', 409);
  // Moun ki enstale a resevwa yon kòd nan jounal la: konsa pèsonn lòt pa ka pran sèvè a anvan l.
  need(String(cx.body.code || '').trim() === setting('setup_code'), 'Kòd enstalasyon an pa bon', 403);
  const email = str(200, 3)(cx.body.email).toLowerCase(), name = str(80, 1)(cx.body.name); checkPass(cx.body.pass); const pass = await hash(cx.body.pass);
  need(!get('SELECT 1 FROM users LIMIT 1'), 'Platfòm nan deja konfigire', 409);
  const id = insert('users', { email, name, pass, role: 'admin', created: now() }); if (cx.body.brand) setting('brand', str(40, 1)(cx.body.brand)); if (cx.body.tz) saveTz(cx.body.tz);
  setting('setup_code', ''); login(cx.req, cx.res, { id }); return { ok: true };
});
route('POST /api/login', { pub: 1 }, async (cx) => {
  const e = String(cx.body.email || '').toLowerCase().trim(); limit('in' + cx.ip, 40, 600); limit('in' + e, 10, 600);
  const u = get('SELECT * FROM users WHERE email=? AND enabled=1', e), ok = await verify(String(cx.body.pass || ''), u?.pass || 's1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');
  if (!ok || !u) { log('AVÈTI', 'itilizatè', `Koneksyon echwe pou ${e.slice(0, 80)} depi ${cx.ip}`); throw new Err(401, 'Imèl oswa modpas la pa bon'); }
  if (u.totp) { if (!cx.body.code) return { two: true }; if (!pass2(u, cx.body.code)) { log('AVÈTI', 'itilizatè', `Move kòd 2 etap pou ${e} depi ${cx.ip}`); throw new Err(401, 'Kòd la pa bon'); } }
  if (expired(u)) throw new Err(403, 'Aksè ou a fini. Pale ak administratè a.');
  login(cx.req, cx.res, u); log('ENFO', 'itilizatè', `${u.name} konekte`); record({ user: u, ip: cx.ip }, 'konekte');
});
route('POST /api/logout', { nokey: 1, me: 1, n: 'dekonekte' }, (cx) => { run('DELETE FROM sessions WHERE hash=?', sha(cookie(cx.req, 'sid') || '')); cx.res.setHeader('set-cookie', 'sid=; Path=/; Max-Age=0'); });
route('POST /api/me/pass', { nokey: 1, me: 1, n: 'chanje modpas li' }, async (cx) => { limit('pw' + cx.user.id, 10, 600); const u = get('SELECT * FROM users WHERE id=?', cx.user.id); need(await verify(String(cx.body.old || ''), u.pass), 'Ansyen modpas la pa bon'); checkPass(cx.body.pass); update('users', u.id, { pass: await hash(cx.body.pass) }); run('DELETE FROM sessions WHERE user_id=? AND hash<>?', u.id, sha(cookie(cx.req, 'sid') || '')); });

/** Yon moun pa ka bay yon kle plis dwa pase sa li genyen. */
const keyIn = (cx, old) => {
  const b = cx.body, o = {}; if (b.name !== undefined || !old) o.name = str(80, 1)(b.name);
  if (b.perms !== undefined || !old) { const P = [].concat(b.perms || []); need(P.length, 'Chwazi omwen yon dwa'); if (P.includes('sistem')) { need(cx.user.admin, 'Se yon administratè sèlman ki ka bay dwa sa a', 403); o.perms = '["sistem"]'; } else { need(P.every((p) => KEYS.includes(p) && can(cx.user, null, [p])), 'Ou pa ka bay yon dwa ou pa genyen', 403); o.perms = JSON.stringify(P); } }
  if (b.chs !== undefined) { const C = [].concat(b.chs || []).map(Number); need(C.every((c) => channel(c) && can(cx.user, c)), 'Chèn sa a pa egziste'); o.chs = C.length ? JSON.stringify(C) : ''; }
  if (b.until !== undefined) { const d = rx(/^(\d{4}-\d\d-\d\d)?$/, 'Dat la pa bon')(b.until); o.until = d ? Math.floor(Date.parse(d + 'T23:59:59Z') / 1000) : 0; }
  if (b.ips !== undefined) { const L = String(b.ips || '').split(/[\s,]+/).filter(Boolean); need(L.length <= 50 && L.every((x) => { const [a, n, z] = x.split('/'), v = net.isIP(a); return v && z === undefined && (n === undefined || (/^\d+$/.test(n) && +n <= (v === 6 ? 128 : 32))); }), 'Yon IP pa bon. Egzanp: 203.0.113.7 oswa 203.0.113.0/24'); o.ips = L.join('\n'); }
  if (b.rate !== undefined) o.rate = int(1, 6000)(b.rate); if (b.enabled !== undefined) o.enabled = bool(b.enabled); if (b.danger !== undefined) o.danger = bool(b.danger);
  const P = o.perms ?? old?.perms, C = o.chs ?? old?.chs; need(!(P === '["sistem"]' && C), 'Dwa sou tout sistèm nan pa mache ak yon lis chèn'); return o;
};
const KEYV = (k) => ({ ...k, hash: undefined, perms: k.perms ? JSON.parse(k.perms) : ['sistem'], chs: k.chs ? JSON.parse(k.chs) : [], until: k.until ? new Date(k.until * 1000).toISOString().slice(0, 10) : '', over: !!k.until && k.until < now() });
const KEY = (cx) => { const k = get('SELECT * FROM apikeys WHERE id=?', +cx.p.id); need(k && (k.user_id === cx.user.id || cx.user.admin), 'Kle a pa egziste ankò', 404); return k; };
route('GET /api/apikeys', { nokey: 1, can: ['api'] }, (cx) => all('SELECT k.*, u.name who FROM apikeys k JOIN users u ON u.id=k.user_id WHERE k.user_id=? OR ? ORDER BY k.id DESC', cx.user.id, cx.user.admin ? 1 : 0).map(KEYV));
route('POST /api/apikeys', { nokey: 1, can: ['api'] }, (cx) => { const o = keyIn(cx), k = 'pk_' + crypto.randomBytes(24).toString('base64url'); insert('apikeys', { ...o, hash: sha(k), prefix: k.slice(0, 7), user_id: cx.user.id, created: now() }); audit(cx, `kreye kle API ${o.name}`); return { key: k }; });
route('PATCH /api/apikeys/:id', { nokey: 1, can: ['api'] }, (cx) => { const k = KEY(cx); need(k.user_id === cx.user.id || Object.keys(cx.body).every((x) => x === 'enabled'), 'Se moun ki kreye kle a sèlman ki ka modifye l', 403); const o = keyIn(cx, k); update('apikeys', k.id, o); audit(cx, `modifye kle API ${k.name}`, null, diff(k, o)); });
route('DELETE /api/apikeys/:id', { nokey: 1, can: ['api'] }, (cx) => { const k = KEY(cx); run('DELETE FROM apikeys WHERE id=?', k.id); audit(cx, `efase kle API ${k.name}`); });

function saveTz(z) { try { new Intl.DateTimeFormat('en', { timeZone: z }); } catch { throw new Err(400, 'Zòn lè a pa egziste'); } setting('tz', z); }
route('GET /api/settings', { admin: 1 }, () => ({ ...brand(), look: undefined, bk_auto: setting('bk_auto') !== false, bk_every: setting('bk_every') || 'jou', bk_keep: setting('bk_keep') || 14, stats_days: setting('stats_days') || 365 }));
route('PATCH /api/settings', { admin: 1 }, (cx) => { const b = cx.body; if (b.name !== undefined) setting('brand', str(40, 1)(b.name)); if (b.tz) { saveTz(b.tz); for (const c of channels()) picker.replan(c.id); } if (b.host !== undefined) setting('host', rx(/^([a-z0-9.-]+(:\d+)?)?$/i, 'Mete non domèn nan sèlman, tankou live.egzanp.com')(b.host)); if (b.bk_auto !== undefined) setting('bk_auto', !!b.bk_auto); if (b.bk_every) setting('bk_every', one('jou', 'semen')(b.bk_every)); if (b.bk_keep) setting('bk_keep', int(1, 90)(b.bk_keep)); if (b.stats_days) setting('stats_days', int(30, 3650)(b.stats_days)); audit(cx, 'chanje reglaj platfòm nan'); return brand(); });

// ───────────── Chèn ─────────────
const now1 = (c) => { const s = c.type === 'tv' ? tv.state(c.id) : rd.state(c.id); return { s, title: s.live ? s.live.title : s.on?.title || '', artist: s.live ? s.live.name : s.on?.artist || '' }; };
const status = (c) => { const p = procs.proc((c.type === 'tv' ? 'tv-' : 'radyo-') + c.id), s = now1(c).s; return !c.enabled ? 'off' : p?.state !== 'ok' ? 'down' : s.live ? 'live' : s.on ? 'auto' : 'empty'; };
const brief = (c) => { const n = now1(c); return { id: c.id, type: c.type, name: c.name, slug: c.slug, descr: c.descr, enabled: c.enabled, logo: c.logo ? `/api/pub/logo/${c.id}?v=${path.basename(c.logo).slice(0, 8)}` : null, viewers: aud.countOf(c.id), status: status(c), title: n.title, artist: n.artist }; };
const start = (c) => (c.type === 'tv' ? tv.startTv(c.id) : rd.startRadio(c.id)), stop = (c, f) => (c.type === 'tv' ? tv.stopTv(c.id, f) : rd.stopRadio(c.id, f));
export async function restart(c) { dirty.delete(c.id); await stop(c); return start(channel(c.id)); }

route('GET /api/channels', { see: true }, (cx) => channels().filter((c) => can(cx.user, c.id)).map((c) => ({ ...brief(c), can: permsOn(cx.user, c.id) })));
route('POST /api/channels', { admin: 1 }, async (cx) => { const c = createChannel({ type: one('tv', 'rd')(cx.body.type), name: str(60, 1)(cx.body.name), descr: str(300)(cx.body.descr) }, (x) => tr(langOf(cx.req), x)); await start(c); audit(cx, `kreye ${c.name}`, c.id); return brief(c); });
route('GET /api/ch/:ch', { see: true }, (cx) => { const c = CH(cx), cfg = { ...c.cfg }; for (const k of SECRET) if (!can(cx.user, c.id, k === 'priv_pass' ? ['reglaj'] : ['teknik'])) delete cfg[k]; return { ...brief(c), port: c.port, cfg, ok: [...Object.keys(CFG[c.type]).filter((k) => can(cx.user, c.id, cfgPerm(k))), ...(can(cx.user, c.id, ['reglaj']) ? ['cname', 'descr', 'slug'] : [])], dirty: dirty.has(c.id) }; });
route('PATCH /api/ch/:ch', { can: KEYS.slice(2) }, async (cx) => {
  const c = CH(cx), b = cx.body, o = {}, cfg = {}; if (b.name !== undefined) o.name = str(60, 1)(b.name); if (b.descr !== undefined) o.descr = str(300)(b.descr);
  if (b.slug !== undefined && b.slug !== c.slug) { o.slug = slugify(b.slug); need(!get('SELECT 1 FROM channels WHERE slug=? AND id<>?', o.slug, c.id), 'Adrès sa a deja pran', 409); }
  for (const [k, v] of Object.entries(b.cfg || {})) { const f = CFG[c.type][k]; need(f, `Reglaj enkoni: ${k}`); cfg[k] = f(v, c); if (f === bool) cfg[k] = !!cfg[k]; }
  if (cfg.priv_on || (c.cfg.priv_on && 'priv_pass' in cfg)) need((cfg.priv_pass ?? c.cfg.priv_pass).length >= 4, 'Mete yon modpas ki gen 4 karaktè omwen');
  need(!(Object.keys(o).length && !can(cx.user, c.id, ['reglaj'])), 'Wòl ou pa pèmèt ou chanje non oswa adrès la', 403);
  for (const k in cfg) if (cfg[k] !== c.cfg[k]) need(can(cx.user, c.id, cfgPerm(k)), 'Wòl ou pa pèmèt ou chanje reglaj sa a', 403);
  if (Object.keys(o).length) update('channels', c.id, o); if (Object.keys(cfg).length) saveCfg(c.id, cfg);
  if (o.name || o.slug || RESTART[c.type].some((k) => k in cfg && cfg[k] !== c.cfg[k])) dirty.add(c.id);
  if (c.type === 'tv') { if ('ticker' in cfg || 'name' in cfg) tv.setText(c.id); const L = tv.layers(channel(c.id)), O = tv.layers(c); for (const k in L) if (L[k] !== O[k]) tv.tell(c.id, { do: 'kouch', k, on: L[k] }); const g = tv.state(c.id).cfg; if (L.logo && g && g.gfx.logo !== path.join(MEDIA, c.logo)) dirty.add(c.id); } if (c.type === 'rd') { reloadIcecast(); if ('intro_id' in cfg || 'lufs' in cfg) await welcome(c.id); if ('priv_on' in cfg || 'priv_pass' in cfg) for (const s of aud.list(c.id)) if (channel(c.id).cfg.priv_on && s.ice) rd.kickListener(s).catch(() => {}); } audit(cx, `chanje reglaj ${c.name}`, c.id, [...diff(c, o), ...diff(c.cfg, cfg)]); return { dirty: dirty.has(c.id) };
});
route('DELETE /api/ch/:ch', { danger: 1, admin: 1 }, async (cx) => { const c = CH(cx); need(cx.body.confirm === c.name, 'Ekri non an egzakteman pou konfime'); await stop(c, true); run('DELETE FROM channels WHERE id=?', c.id); dropLook(c.id); fs.rmSync(path.join(MEDIA, String(c.id)), { recursive: true, force: true }); if (c.type === 'tv') { fs.rmSync(tv.dir(c), { recursive: true, force: true }); retou.drop(c.id); } else reloadIcecast(); audit(cx, `efase ${c.name}`); });
route('POST /api/ch/:ch/power', { can: ['teknik'] }, async (cx) => { const c = CH(cx), a = one('on', 'off', 'restart')(cx.body.do); audit(cx, { on: 'limen', off: 'kanpe', restart: 'rekòmanse' }[a] + ' ' + c.name, c.id); if (a === 'restart') { update('channels', c.id, { enabled: 1 }); await restart(c); } else { update('channels', c.id, { enabled: a === 'on' ? 1 : 0 }); if (a === 'on') await start(channel(c.id)); else await stop(c); } if (a !== 'restart') hooks.fire(c.id, 'channel', { on: a === 'on', why: a, name: c.name }); });
route('PUT /api/ch/:ch/logo', { can: ['grafik', 'reglaj'], n: 'chanje logo a', raw: 1 }, async (cx) => {
  const c = CH(cx), tmp = path.join(RUN, 'logo-' + crypto.randomBytes(6).toString('hex')); await save(cx.req, tmp, 15e6); const rel = `${c.id}/${crypto.randomBytes(8).toString('hex')}.png`; fs.mkdirSync(path.join(MEDIA, String(c.id)), { recursive: true });
  const r = await media.exec('ffmpeg', ['-y', '-v', 'error', '-protocol_whitelist', 'file', '-i', tmp, '-frames:v', '1', '-vf', 'scale=800:800:force_original_aspect_ratio=decrease,format=rgba', path.join(MEDIA, rel)], { timeout: 30000 }); fs.rmSync(tmp, { force: true }); need(!r.code, 'Imaj la pa rekonèt. Eseye yon PNG oswa JPG.'); if (c.logo) fs.rm(path.join(MEDIA, c.logo), { force: true }, () => {}); update('channels', c.id, { logo: rel }); if (c.type === 'tv' && c.cfg.logo_on) dirty.add(c.id); return brief(channel(c.id));
});
route('POST /api/ch/:ch/newkey', { can: ['teknik'] }, (cx) => { const c = CH(cx), s = one('main', 'back')(cx.body.slot), k = crypto.randomBytes(12).toString('hex'); saveCfg(c.id, { ['key' + s]: k }); if (s === 'main') { procs.proc('srt-' + c.id)?.stop(true).then(() => tv.syncSrt(c.id)); } audit(cx, 'chanje kle difizyon an', c.id); return { key: k }; });

const qrow = (q) => ({ qid: q.qid, id: q.id, title: q.title, artist: q.artist, duration: q.duration, thumb: rd.covers(q), src: q.src, playlist: q.playlist, manual: !!q.manual });
export function upcoming(c) {
  const s = now1(c).s, cueLen = (m) => (c.type === 'rd' && c.cfg.autocue && m.cue_out > m.cue_in ? m.cue_out - m.cue_in : m.duration); let t = s.live ? now() : s.on ? s.on.started + cueLen(s.on) : now(); t = Math.max(t, now());
  const L = []; if (s.pending) L.push({ ...qrow(s.pending), at: t, locked: true }); if (s.pending) t += cueLen(s.pending);
  for (const q of picker.fill(c.id, t)) { L.push({ ...qrow(q), at: t }); t += cueLen(q); } return L;
}
/** Sa ki fèt deja nan 3 premye pa yo. */
const first = (c) => ({ media: get('SELECT COUNT(*) n FROM media WHERE channel_id=?', c.id).n, work: get(`SELECT COUNT(*) n FROM media WHERE channel_id=? AND status IN ('wait','work')`, c.id).n, live: !!now1(c).s.live || !!get(`SELECT 1 x FROM history WHERE channel_id=? AND src='live' LIMIT 1`, c.id) });
route('GET /api/ch/:ch/live', { see: true, tr: ours }, (cx) => {
  const c = CH(cx), { s } = now1(c), on = s.on, b = brief(c), rep = c.cfg;
  const L = aud.list(c.id), by = (k) => { const m = {}; for (const x of L) m[x[k]] = (m[x[k]] || 0) + 1; return Object.entries(m).sort((a, z) => z[1] - a[1]); };
  return {
    ...b, t: now(), dirty: dirty.has(c.id), max: rep.maxview, uniq: new Set(L.map((x) => x.ip)).size, countries: by('country'), quality: by('quality'),
    now: s.live ? { live: true, title: s.live.title, artist: s.live.name, started: s.live.started, slot: s.live.slot, thumb: b.logo } : on ? { id: on.id, title: on.title, artist: on.artist, duration: on.duration, started: on.started, pos: c.type === 'tv' ? s.pos : null, thumb: rd.covers(on), playlist: on.playlist || { manual: 'Mete alamen', request: 'Demann piblik' }[on.src] || '' } : null,
    next: upcoming(c), history: all('SELECT h.*, m.thumb FROM history h LEFT JOIN media m ON m.id=h.media_id WHERE h.channel_id=? AND h.ended IS NOT NULL ORDER BY h.id DESC LIMIT 6', c.id).map((h) => ({ title: h.title, artist: h.artist, started: h.started, d: (h.n1 ?? h.n0) - h.n0, thumb: rd.covers(h.thumb ? { id: h.media_id, thumb: 1 } : null) })),
    programs: picker.upcomingPrograms(c.id, 4), disk: media.used(c.id), diskmax: roof(c), start: first(c), month: aud.month(c.id), peak: aud.peak(c.id), vu: s.vu, drop: s.drop, studio: onAir(c.id) || null,
    up: procs.usage(procs.proc((c.type === 'tv' ? 'tv-' : 'radyo-') + c.id) || { id: 'x' }).up, silent: s.silent || null, tok: c.type === 'rd' && rep.priv_on ? rd.privKey(c) : null, waiting: get(`SELECT COUNT(*) n FROM requests WHERE channel_id=? AND status='wait'`, c.id).n,
    restreams: all('SELECT * FROM restreams WHERE channel_id=?', c.id).map((r) => ({ id: r.id, name: r.name, state: tv.restreamState(r) })), voices: c.type === 'rd' ? get(`SELECT COUNT(*) n FROM voices WHERE channel_id=? AND status='new'`, c.id).n : undefined,
    pubs: c.type === 'tv' ? [...s.pubs.values()].map((p) => ({ slot: p.slot, label: p.name || tv.LABEL[p.slot], addr: p.addr, started: p.started, tech: p.tech })) : undefined,
    canvas: s.cfg && { w: s.cfg.W, h: s.cfg.H, fps: s.cfg.fps, kb: s.cfg.outs[0].kb },
  };
});
route('GET /api/ch/:ch/chart', { see: true }, (cx) => aud.chart(CH(cx).id, cx.q.get('r') || '24'));
route('POST /api/ch/:ch/skip', { can: ['fil', 'live'] }, async (cx) => { const c = CH(cx); if (c.type === 'tv') tv.skip(c.id); else await rd.skip(c.id).catch(() => { throw new Err(409, 'AutoDJ a pa limen'); }); audit(cx, 'sote tit la', c.id); });
route('POST /api/ch/:ch/livetitle', { can: ['live'], n: 'chanje tit live la' }, (cx) => { const c = CH(cx), l = (c.type === 'tv' ? tv : rd).state(c.id).live, t = String(cx.body.title || '').trim().slice(0, 160); if (!l) throw new Err(409, 'Pa gen live kounye a'); if (t) l.title = t; });
route('POST /api/ch/:ch/kickdj', { can: ['teknik', 'dj'], n: 'dekonekte DJ a' }, async (cx) => { await rd.kickDj(CH(cx).id).catch(() => {}); });

route('POST /api/ch/:ch/queue', { can: ['fil', 'live'], n: 'mete nan fil la:' }, (cx) => { const c = CH(cx); cx.what = get('SELECT title FROM media WHERE id=? AND channel_id=?', +cx.body.media, c.id)?.title; need(picker.addNext(c.id, +cx.body.media, !!cx.body.last), 'Fichye sa a poko pare'); if (c.type === 'tv' && cx.body.now) { tv.flush(c.id); setTimeout(() => tv.skip(c.id), 1500); } });
route('DELETE /api/ch/:ch/queue/:id', { can: ['fil'], n: 'retire yon tit nan fil la' }, (cx) => { run('DELETE FROM queue WHERE id=? AND channel_id=?', +cx.p.id, CH(cx).id); });
route('POST /api/ch/:ch/queue/order', { can: ['fil'], n: 'chanje lòd fil la' }, (cx) => { const c = CH(cx), ids = [].concat(cx.body.ids).map(Number); tx(() => ids.forEach((q, i) => run('UPDATE queue SET pos=?, manual=1 WHERE id=? AND channel_id=?', i + 1, q, c.id))); });
route('POST /api/ch/:ch/queue/clear', { can: ['fil'], n: 'vide fil la' }, (cx) => { run('DELETE FROM queue WHERE channel_id=?', CH(cx).id); });

// ───────────── Medya ─────────────
async function save(src, file, max) { let n = 0; const lim = new Transform({ transform(d, _, cb) { n += d.length; cb(n > max ? new Err(413, 'Pa gen ase espas pou fichye sa a') : null, d); } }); try { await pipeline(src, lim, fs.createWriteStream(file)); } catch (e) { fs.rmSync(file, { force: true }); throw e; } return n; }
const room = (c) => { const s = fs.statfsSync(DATA); return Math.min(c.cfg.diskgb * 1e9 - media.used(c.id), s.bavail * s.bsize - 5e8); };
/** Vrè limit espas yon chèn: reglaj li a, san li pa janm depase sa disk sèvè a ka pran toujou. */
const roof = (c) => { const u = media.used(c.id); return u + Math.max(0, room(c)); };
route('GET /api/ch/:ch/media', { see: ['medya', 'playlist', 'pib', 'vod', 'fil', 'live', 'kominote'] }, (cx) => { const c = CH(cx), pl = {}; for (const r of all('SELECT i.media_id m, p.id, p.name FROM playlist_items i JOIN playlists p ON p.id=i.playlist_id WHERE p.channel_id=?', c.id)) (pl[r.m] ||= []).push({ id: r.id, name: r.name }); return { items: media.mediaList(c.id).map((m) => ({ ...m, file: undefined, vod_file: undefined, lyrics: undefined, vod_remote: undefined, vod_far: !!m.vod_remote, lyr: !!m.lyrics, vod_ready: !!m.vod_file, thumb: rd.covers(m), playlists: pl[m.id] || [] })), used: media.used(c.id), max: roof(c) }; });
route('PUT /api/ch/:ch/upload', { can: ['medya'], n: 'monte fichye', raw: 1 }, async (cx) => { const c = CH(cx), name = path.basename(cx.q.get('name') || ''); cx.what = name; mayAdd(cx, c, +cx.q.get('playlist')); need(media.okExt(c.type, name), c.type === 'tv' ? 'Se fichye videyo sèlman: MP4, MKV, MOV, WebM, AVI, TS' : 'Se fichye son sèlman: MP3, M4A, AAC, OGG, OPUS, FLAC, WAV'); const tmp = path.join(RUN, 'up-' + crypto.randomBytes(8).toString('hex')); await save(cx.req, tmp, room(c)); return { id: media.addMedia(c, tmp, { name, playlist: +cx.q.get('playlist') || 0, folder: str(100)(cx.q.get('folder')), src: 'upload' }) }; });
route('POST /api/ch/:ch/fetch', { can: ['medya'], n: 'rale fichye depi yon lyen' }, async (cx) => {
  const c = CH(cx); mayAdd(cx, c, +cx.body.playlist); let u = String(cx.body.url || ''), r; for (let i = 0; i < 5; i++) { try { await hooks.safeUrl(u); } catch (e) { throw new Err(400, e.code ? 'Nou pa jwenn sit sa a' : e.message); } r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(3600e3) }).catch(() => { throw new Err(400, 'Sit la pa reponn'); }); if (r.status < 300 || r.status > 399) break; u = new URL(r.headers.get('location'), u).href; }
  need(r.ok, `Sit la reponn ${r.status}`); let name = path.basename(decodeURIComponent(new URL(u).pathname)) || 'fichye'; if (!media.okExt(c.type, name)) { const e = { 'video/mp4': '.mp4', 'video/webm': '.webm', 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/ogg': '.ogg' }[(r.headers.get('content-type') || '').split(';')[0]]; need(e && media.okExt(c.type, 'x' + e), 'Lyen sa a pa mennen sou yon fichye medya dirèk'); name += e; }
  const tmp = path.join(RUN, 'up-' + crypto.randomBytes(8).toString('hex')); save(Readable.fromWeb(r.body), tmp, room(c)).then(() => media.addMedia(c, tmp, { name, playlist: +cx.body.playlist || 0 })).catch((e) => log('ERÈ', 'medya', `${name}: ${e.message}`, c.id)); return { name };
});
const M = (cx) => { const m = get('SELECT * FROM media WHERE id=? AND channel_id=?', +cx.p.id, CH(cx).id); need(m, 'Fichye a pa egziste ankò', 404); cx.what = m.title; return m; };
route('PATCH /api/ch/:ch/media/:id', { can: ['medya', 'vod'], n: 'modifye fichye' }, (cx) => { const m = M(cx), b = cx.body, o = {}; for (const [k, f] of Object.entries({ title: str(200, 1), artist: str(200), album: str(200), genre: str(80), folder: str(100), vod: bool })) if (b[k] !== undefined) o[k] = f(b[k]); const ch = { id: m.channel_id };
  if (!can(cx.user, ch.id, ['medya'])) need(Object.keys(o).every((k) => k === 'vod' || o[k] === m[k]) && !b.playlists, 'Wòl ou pa pèmèt ou modifye fichye yo', 403);
  if (b.playlists) { const W = new Set([].concat(b.playlists).map(Number)), H = new Set(all('SELECT playlist_id p FROM playlist_items WHERE media_id=?', m.id).map((x) => x.p)); for (const p of new Set([...W, ...H])) if (W.has(p) !== H.has(p)) mayAdd(cx, ch, p); }
  cx.d = diff(m, o); update('media', m.id, o); if (b.playlists) tx(() => { const W = new Set([].concat(b.playlists).map(Number)); for (const p of all('SELECT id FROM playlists WHERE channel_id=?', m.channel_id)) if (W.has(p.id)) media.addTo(p.id, m.id); else run('DELETE FROM playlist_items WHERE playlist_id=? AND media_id=?', p.id, m.id); }); if (b.playlists) picker.replan(m.channel_id); media.kick(); });
route('DELETE /api/ch/:ch/media/:id', { can: ['medya'] }, (cx) => { const m = M(cx); media.removeMedia(m); audit(cx, `efase fichye ${m.title}`, m.channel_id); });
route('GET /api/ch/:ch/media/:id/file', { see: ['medya', 'playlist', 'pib', 'vod', 'fil', 'live', 'kominote'] }, (cx) => { const m = M(cx); accel(cx.res, m.file, m.file.endsWith('.mp3') ? 'audio/mpeg' : m.file.endsWith('.mp4') ? 'video/mp4' : 'application/octet-stream', cx.q.get('dl') && m.title + path.extname(m.file)); return cx.res; });
route('GET /api/ch/:ch/playlists/:id/items', { see: ['medya', 'playlist', 'pib', 'fil', 'live'] }, (cx) => all('SELECT m.id, m.title, m.artist, m.duration, m.thumb, i.pos FROM playlist_items i JOIN media m ON m.id=i.media_id JOIN playlists p ON p.id=i.playlist_id WHERE p.id=? AND p.channel_id=? ORDER BY i.pos', +cx.p.id, CH(cx).id).map((m) => ({ ...m, thumb: rd.covers(m) })));
route('PUT /api/ch/:ch/playlists/:id/items', { can: ['playlist', 'pib'], n: 'chanje tit ki nan playlist' }, (cx) => { const c = CH(cx), p = get('SELECT id,name,ad FROM playlists WHERE id=? AND channel_id=?', +cx.p.id, c.id); need(p, 'Playlist la pa egziste ankò', 404); mayAdd(cx, c, p.id); cx.what = p.name; const ids = [...new Set([].concat(cx.body.ids).map(Number))]; tx(() => { run('DELETE FROM playlist_items WHERE playlist_id=?', p.id); ids.forEach((m, i) => { if (get('SELECT 1 FROM media WHERE id=? AND channel_id=?', m, c.id)) run('INSERT INTO playlist_items(playlist_id,media_id,pos) VALUES(?,?,?)', p.id, m, i + 1); }); }); picker.replan(c.id); });

// ───────────── Demann, chat, odyans, rapò ─────────────
route('GET /api/ch/:ch/requests', { see: ['kominote', 'live'] }, (cx) => all(`SELECT r.id, r.who, r.created, r.status, m.title, m.artist, m.id mid, m.thumb FROM requests r JOIN media m ON m.id=r.media_id WHERE r.channel_id=? AND (r.status IN ('wait','ok') OR r.created>?) ORDER BY r.id DESC LIMIT 200`, CH(cx).id, now() - 86400).map((r) => ({ ...r, thumb: rd.covers(r.thumb && { id: r.mid, thumb: 1 }) })));
route('PATCH /api/ch/:ch/requests/:id', { can: ['kominote'], n: 'reponn yon demann chante' }, (cx) => { const c = CH(cx); run('UPDATE requests SET status=? WHERE id=? AND channel_id=?', one('ok', 'no')(cx.body.status), +cx.p.id, c.id); picker.replan(c.id); });
route('GET /api/ch/:ch/chat', { see: ['kominote', 'live'] }, (cx) => all('SELECT id,name,text,ip,t,hidden,staff FROM chat WHERE channel_id=? ORDER BY id DESC LIMIT 200', CH(cx).id));
route('POST /api/ch/:ch/chat', { can: ['kominote', 'live'], n: 'ekri nan chat la' }, (cx) => { insert('chat', { channel_id: CH(cx).id, name: cx.user.name, text: str(500, 1)(cx.body.text), t: now(), staff: 1 }); });
route('PATCH /api/ch/:ch/chat/:id', { can: ['kominote'], n: 'kache oswa montre yon mesaj chat' }, (cx) => { run('UPDATE chat SET hidden=? WHERE id=? AND channel_id=?', bool(cx.body.hidden), +cx.p.id, CH(cx).id); });
const kick = (c, s) => { aud.ban(c.id, s.ip, 5); if (s.ice) rd.kickListener(s).catch(() => {}); else aud.close(s.sid); };
route('GET /api/ch/:ch/audience', { see: ['rapo', 'blokaj'], tr: ['device', 'client', 'quality'] }, (cx) => aud.list(CH(cx).id).map((s) => ({ id: s.sid, ip: s.ip, country: s.country, device: s.device, client: s.client, quality: s.quality, started: s.started })).sort((a, b) => a.started - b.started));
route('DELETE /api/ch/:ch/audience/:id', { can: ['blokaj'] }, (cx) => { const c = CH(cx), s = aud.session(cx.p.id); need(s && s.ch === c.id, 'Moun sa a deja ale', 404); kick(c, s); audit(cx, `fèmen koneksyon ${s.ip}`, c.id); });
route('GET /api/ch/:ch/history', { see: ['rapo', 'fil', 'live'], tr: ours }, (cx) => all('SELECT h.*, m.thumb FROM history h LEFT JOIN media m ON m.id=h.media_id WHERE h.channel_id=? ORDER BY h.id DESC LIMIT 500', CH(cx).id).map((h) => ({ ...h, thumb: rd.covers(h.thumb && { id: h.media_id, thumb: 1 }) })));
export function report(chId, days) {
  const t0 = now() - days * 86400, W = 'channel_id=? AND started>=?', top = (col, n = 6) => all(`SELECT ${col} k, COUNT(*) n FROM audience WHERE ${W} GROUP BY k ORDER BY n DESC LIMIT ${n}`, chId, t0);
  const d = 'COALESCE(ended,?)-started', a = get(`SELECT COUNT(DISTINCT ip) u, COUNT(*) n, COALESCE(AVG(${d}),0) avg, COALESCE(SUM(${d}),0) sum FROM audience WHERE ${W}`, now(), now(), chId, t0);
  const dur = get(`SELECT SUM(x<300) a, SUM(x>=300 AND x<1800) b, SUM(x>=1800 AND x<3600) c, SUM(x>=3600) d FROM (SELECT ${d} x FROM audience WHERE ${W})`, now(), chId, t0);
  const eff = (s) => all(`SELECT title, artist, SUM(n1-n0) n FROM history WHERE channel_id=? AND started>=? AND n1 IS NOT NULL AND src<>'jingle' GROUP BY title, artist HAVING n ${s > 0 ? '>' : '<'} 0 ORDER BY n ${s > 0 ? 'DESC' : 'ASC'} LIMIT 5`, chId, t0);
  return { unique: a.u, sessions: a.n, avg: a.avg, hours: a.sum / 3600, peak: aud.peak(chId, days * 86400), countries: top('country'), devices: top('device'), clients: top('client'), quality: top('quality'), refs: all(`SELECT CASE WHEN ref='' THEN 'Dirèk' ELSE substr(ref, instr(ref,'//')+2, CASE instr(substr(ref, instr(ref,'//')+2),'/') WHEN 0 THEN 200 ELSE instr(substr(ref, instr(ref,'//')+2),'/')-1 END) END k, COUNT(*) n FROM audience WHERE ${W} GROUP BY k ORDER BY n DESC LIMIT 6`, chId, t0), durations: [dur.a || 0, dur.b || 0, dur.c || 0, dur.d || 0], gain: eff(1), loss: eff(-1), top: all(`SELECT title, artist, COUNT(*) n FROM history WHERE channel_id=? AND started>=? AND src<>'jingle' GROUP BY title, artist ORDER BY n DESC LIMIT 6`, chId, t0) };
}
route('GET /api/ch/:ch/report', { see: ['rapo'], tr: (o, t) => ({ ...o, ...Object.fromEntries(['devices', 'clients', 'quality', 'refs'].map((k) => [k, o[k].map((r) => ({ ...r, k: t(r.k) }))])) }) }, (cx) => report(CH(cx).id, Math.min(365, Math.max(1, +cx.q.get('days') || 7))));
route('GET /api/ch/:ch/report.csv', { see: ['rapo'] }, (cx) => { const T = (s) => tr(pageLang(cx, 'panel'), s), c = CH(cx), q = (v) => { v = String(v ?? ''); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; }, d = (t) => (t ? new Date(t * 1000).toISOString() : ''); cx.res.setHeader('content-disposition', `attachment; filename="rapo-${c.slug}.csv"`); send(cx.res, 200, '\ufeff' + [T('Kòmanse,Fini,IP,Peyi,Aparèy,Navigatè,Kalite,MB'), ...all('SELECT * FROM audience WHERE channel_id=? AND started>=? ORDER BY id', c.id, now() - 30 * 86400).map((r) => [d(r.started), d(r.ended), r.ip, r.country, T(r.device), T(r.client), r.quality, (r.bytes / 1e6).toFixed(1)].map(q).join(','))].join('\r\n'), 'text/csv; charset=utf-8'); return cx.res; });
route('GET /api/ch/:ch/logs', { see: ['teknik'], tr: ['src', 'msg'] }, (cx) => all('SELECT id,t,level,src,msg FROM logs WHERE channel_id=? ORDER BY id DESC LIMIT 300', CH(cx).id));
route('POST /api/ch/:ch/webhooks/:id/test', { can: ['api'], n: 'teste yon webhook' }, async (cx) => { const h = get('SELECT * FROM webhooks WHERE id=? AND channel_id=?', +cx.p.id, CH(cx).id); need(h, 'Webhook la pa egziste', 404); need(await hooks.test(h), 'Sit la pa aksepte mesaj la: ' + get('SELECT last FROM webhooks WHERE id=?', h.id).last); });

// ───────────── Sistèm ─────────────
let cpu0 = os.cpus(), cpuP = [], net0 = null, netR = { rx: 0, tx: 0 };
const netNow = () => { try { let r = 0, x = 0; for (const l of fs.readFileSync('/proc/net/dev', 'utf8').split('\n').slice(2)) { const [n, s] = l.split(':'); if (!s || n.trim() === 'lo') continue; const f = s.trim().split(/\s+/); r += +f[0]; x += +f[8]; } return { r, x, t: Date.now() }; } catch { return null; } };
setInterval(() => { const c = os.cpus(); cpuP = c.map((k, i) => { const a = cpu0[i]?.times || k.times, b = k.times, idle = b.idle - a.idle, tot = Object.keys(b).reduce((s, x) => s + b[x] - a[x], 0); return tot ? Math.round((1 - idle / tot) * 100) : 0; }); cpu0 = c; const n = netNow(); if (n && net0) { const s = (n.t - net0.t) / 1000; netR = { rx: Math.max(0, (n.r - net0.r) * 8 / s), tx: Math.max(0, (n.x - net0.x) * 8 / s) }; } net0 = n; }, 3000).unref();
const mem = () => { try { const m = fs.readFileSync('/proc/meminfo', 'utf8'), g = (k) => +m.match(new RegExp(k + ':\\s+(\\d+)'))[1] * 1024; return { total: g('MemTotal'), used: g('MemTotal') - g('MemAvailable') }; } catch { return { total: os.totalmem(), used: os.totalmem() - os.freemem() }; } };
route('GET /api/system', { see: ['teknik'], tr: ['title', 'sub', 'err'] }, (cx) => { const s = fs.statfsSync(DATA), seen = (p) => cx.user.admin || (p.channel && can(cx.user, p.channel, ['gade', 'teknik'])); return { cpu: cpuP, load: os.loadavg(), mem: mem(), disk: { total: s.blocks * s.bsize, used: (s.blocks - s.bfree) * s.bsize }, net: netR, up: os.uptime(), version: VERSION, services: procs.list().filter(seen).map((p) => ({ id: p.id, title: p.title, sub: p.sub, state: p.state, channel: p.channel, ...procs.usage(p) })) }; });
route('POST /api/system/restart', { admin: 1 }, async (cx) => { const p = procs.proc(String(cx.body.id)); need(p, 'Sèvis la pa egziste', 404); audit(cx, 'relanse ' + p.title, p.channel); if (p.id === 'nginx') { setTimeout(() => p.restart(), 300); return; } if (p.channel && /^(tv|radyo)-/.test(p.id)) return void await restart(channel(p.channel)); await p.restart(); });
route('GET /api/logs', { admin: 1, tr: ['src', 'msg'] }, () => all('SELECT l.id,l.t,l.level,l.src,l.msg,c.name channel FROM logs l LEFT JOIN channels c ON c.id=l.channel_id ORDER BY l.id DESC LIMIT 400'));
route('GET /api/backups', { admin: 1 }, () => backup.list());
route('POST /api/backups', { admin: 1 }, (cx) => { audit(cx, 'fè yon kopi sekou'); return { file: backup.make() }; });
route('GET /api/backups/:id/file', { danger: 1, admin: 1 }, (cx) => { need(backup.NAME.test(cx.p.id) && fs.existsSync(path.join(BACKUPS, cx.p.id)), 'Pa jwenn', 404); cx.res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${cx.p.id}"` }); fs.createReadStream(path.join(BACKUPS, cx.p.id)).pipe(cx.res); return cx.res; });
route('DELETE /api/backups/:id', { danger: 1, admin: 1 }, (cx) => { need(backup.NAME.test(cx.p.id), 'Pa jwenn', 404); fs.rmSync(path.join(BACKUPS, cx.p.id), { force: true }); audit(cx, 'efase kopi ' + cx.p.id); });
route('POST /api/backups/:id/restore', { danger: 1, admin: 1 }, (cx) => { try { backup.stage(cx.p.id); } catch (e) { throw new Err(400, e.message); } audit(cx, 'remete kopi ' + cx.p.id); setTimeout(() => process.emit('platfom:restart'), 500); });

// Netwayaj chak jounen
setInterval(() => { const t = now(), d = setting('stats_days') || 365; run('DELETE FROM logs WHERE t<?', t - 30 * 86400); run('DELETE FROM istwa WHERE t<?', t - 365 * 86400); run('DELETE FROM audience WHERE started<?', t - d * 86400); run('DELETE FROM samples WHERE t<?', t - d * 86400); run('DELETE FROM history WHERE started<?', t - d * 86400); run('DELETE FROM chat WHERE t<?', t - 30 * 86400); }, 6 * 3600e3).unref();
