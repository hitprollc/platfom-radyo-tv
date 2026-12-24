// Siyal radyo yo: jingle sou chante, siyal lè a, mesaj byenveni, alèt silans, wou lè a, playlist ki swiv yon dosye, radyo prive ak pawòl chante.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA, MEDIA, RUN } from './config.js';
import { all, get, insert, update, run, now, secret, tx, log } from './db.js';
import { channel, channels, bySlug, outputs, saveCfg, local } from './channels.js';
import { route, Err, limit, accel, readRaw } from './http.js';
import { exec, onReady } from './media.js';
import { reloadIcecast } from './infra.js';
import * as picker from './picker.js';
import * as rd from './radio.js';

const CH = (cx) => { const c = channel(cx.p.ch); if (c?.type !== 'rd') throw new Err(404, 'Estasyon sa a pa egziste'); return c; };

// ───────────── Son ki jwe sou chante a ─────────────
/** Mizik la bese pandan son an ap pase, epi li remonte. */
export async function over(c, m, boost = 0) {
  const g = Math.max(-12, Math.min(14, c.cfg.lufs + boost - (m.gain || c.cfg.lufs))); const r = await rd.ctl(c.id, 'over', `annotate:liq_amplify="${g.toFixed(2)} dB":${path.isAbsolute(m.file) ? m.file : path.join(MEDIA, m.file)}`).catch(() => null); if (!r?.ok) throw new Err(503, 'Estasyon an pa sou antèn'); rd.state(c.id).over = now();
}
route('POST /api/ch/:ch/over', { can: ['live'], n: 'jwe yon jingle sou chante a' }, async (cx) => { const c = CH(cx), m = get(`SELECT * FROM media WHERE id=? AND channel_id=? AND status='ok'`, +cx.body.media, c.id); if (!m) throw new Err(404, 'Fichye a pa egziste ankò'); if (m.duration > 90) throw new Err(400, 'Chwazi yon son ki dire mwens pase 90 segonn'); await over(c, m, 2); log('ENFO', 'siyal', `${cx.user.name} jwe ${m.title} sou chante a`, c.id); });

const BIP = path.join(DATA, 'bip.wav');
/** Senk ti bip, epi yon long ki tonbe egzakteman sou lè a. */
export async function makeBip() { if (fs.existsSync(BIP)) return BIP; const e = "'if(lt(t,5),if(lt(mod(t,1),0.1),0.5*sin(2*PI*1000*t),0),if(lt(t,5.5),0.5*sin(2*PI*1000*t),0))'"; await exec('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `aevalsrc=${e}:s=44100:d=5.7`, '-ac', '2', BIP]); return BIP; }
/** Vwa pou yon lè: yon fichye nan dosye "Lè" ki gen non ki kòmanse ak chif lè a, tankou 08 oswa 8h. */
export const hourVoice = (chId, h) => all(`SELECT * FROM media WHERE channel_id=? AND folder='Lè' AND status='ok'`, chId).find((m) => { const x = m.title.trim().match(/^(\d{1,2})(?!\d)/); return x && +x[1] === h; });
const fired = new Map();
async function clock() {
  const t = Date.now() / 1000;
  for (const c of channels('rd')) {
    const g = c.cfg, s = rd.state(c.id); if (!c.enabled) continue; const live = !!s.live;
    if (g.sig_on && (g.sig_live || !live)) {
      const to = 3600 - (local(Math.floor(t)).sec + (local(Math.floor(t)).min % 60) * 60 + t % 1), key = Math.round((t + to) / 60), h = Math.floor(local(Math.floor(t + 30)).min / 60), F = fired.get(c.id) || {}; fired.set(c.id, F);
      if (g.sig_bip && to < 5.3 && to > 3 && F.bip !== key) { F.bip = key; over(c, { file: await makeBip(), gain: -14 }, -4).catch(() => {}); }
      const k2 = Math.round(t / 3600); if (to > 3560 && to < 3599 && F.voice !== k2) { F.voice = k2; const m = hourVoice(c.id, Math.floor(local(Math.floor(t)).min / 60)); if (m) over(c, m, 1).catch(() => {}); } void h;
    }
    if (g.over_pl && !live && s.on && s.on.duration > 60 && !['jingle', 'vwa'].includes(s.on.src) && s.on.folder !== 'Vwa') {
      const p = (t - s.on.started) / s.on.duration; if (p > .2 && p < .75 && t - (s.over || 0) > g.over_every * 60) { s.over = t; const pl = get('SELECT * FROM playlists WHERE id=? AND channel_id=?', g.over_pl, c.id), m = pl && picker.pickFrom(pl, { noartist: 0, nosong: 0 }, [], Math.floor(t)); if (m && m.duration <= 90) over(c, m, 1).catch(() => {}); }
    }
  }
}
setInterval(() => clock().catch((e) => log('ERÈ', 'siyal', e.message)), 400).unref();

// ───────────── Mesaj byenveni ─────────────
export const INTRO = path.join(DATA, 'intro');
/** Icecast voye fichye sa a bay chak moun ki konekte, anvan siyal la. Li dwe gen menm kodèk ak menm debi ak siyal la. */
export async function welcome(id) {
  const c = channel(id); if (c?.type !== 'rd') return; const m = c.cfg.intro_id && get(`SELECT * FROM media WHERE id=? AND channel_id=? AND status='ok'`, c.cfg.intro_id, id), want = {}; fs.mkdirSync(INTRO, { recursive: true });
  if (m) for (const o of outputs(id).filter((o) => o.enabled && o.codec !== 'opus')) {
    const f = `${id}-${crypto.createHash('md5').update([m.file, o.codec, o.bitrate, c.cfg.lufs].join()).digest('hex').slice(0, 12)}.${o.codec}`; want[o.name] = f; if (fs.existsSync(path.join(INTRO, f))) continue;
    const r = await exec('ffmpeg', ['-y', '-v', 'error', '-i', path.join(MEDIA, m.file), '-map', '0:a:0', '-t', '30', '-af', `loudnorm=I=${c.cfg.lufs}:TP=-1.5`, '-ar', '44100', '-ac', '2', '-b:a', o.bitrate + 'k', ...(o.codec === 'mp3' ? ['-c:a', 'libmp3lame', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3'] : ['-c:a', 'aac', '-f', 'adts']), path.join(INTRO, f + '.tmp')]);
    if (r.code) { log('ERÈ', 'siyal', 'Mesaj byenveni a pa ka prepare', id); delete want[o.name]; continue; } fs.renameSync(path.join(INTRO, f + '.tmp'), path.join(INTRO, f)); fs.chmodSync(path.join(INTRO, f), 0o644);
  }
  const keep = new Set(Object.values(want)); for (const f of fs.readdirSync(INTRO)) if (f.startsWith(id + '-') && !keep.has(f)) fs.rmSync(path.join(INTRO, f), { force: true });
  if (JSON.stringify(c.cfg.intro_files || {}) !== JSON.stringify(want)) saveCfg(id, { intro_files: want }); reloadIcecast();
}

// ───────────── Playlist ki swiv yon dosye ─────────────
export function follow() {
  for (const p of all(`SELECT id, channel_id, folder FROM playlists WHERE folder<>''`)) {
    const add = all(`SELECT id FROM media WHERE channel_id=? AND folder=? AND status='ok' AND id NOT IN (SELECT media_id FROM playlist_items WHERE playlist_id=?) ORDER BY title`, p.channel_id, p.folder, p.id), del = all('SELECT i.media_id id FROM playlist_items i JOIN media m ON m.id=i.media_id WHERE i.playlist_id=? AND m.folder<>?', p.id, p.folder);
    if (add.length || del.length) tx(() => { for (const m of del) run('DELETE FROM playlist_items WHERE playlist_id=? AND media_id=?', p.id, m.id); let n = get('SELECT COALESCE(MAX(pos),0) n FROM playlist_items WHERE playlist_id=?', p.id).n; for (const m of add) run('INSERT OR IGNORE INTO playlist_items(playlist_id,media_id,pos) VALUES(?,?,?)', p.id, m.id, ++n); });
  }
}
setInterval(follow, 3000).unref(); onReady(follow);
route('GET /api/ch/:ch/folders', { see: ['medya', 'playlist', 'pib', 'vod', 'fil', 'live', 'kominote'] }, (cx) => all(`SELECT f name, SUM(k) n FROM (SELECT folder f, 1 k FROM media WHERE channel_id=? UNION ALL SELECT folder, 0 FROM playlists WHERE channel_id=?) WHERE f<>'' GROUP BY f ORDER BY f`, +cx.p.ch, +cx.p.ch));

// ───────────── Wou lè a ─────────────
const steps = (c, v) => { if (!Array.isArray(v) || !v.length || v.length > 60) throw new Err(400, 'Mete omwen yon etap nan wou a'); return JSON.stringify(v.map((s) => { const pl = +s.pl || 0, n = Math.round(+s.n); if (pl && !get('SELECT 1 FROM playlists WHERE id=? AND channel_id=?', pl, c.id)) throw new Err(400, 'Yon playlist nan wou a pa egziste ankò'); if (!(n >= 1 && n <= 30)) throw new Err(400, 'Chak etap ka gen 1 rive 30 tit'); return { pl, n }; })); };
const hours = (v) => { const L = [...new Set([].concat(v ?? []).map(Number))].filter((h) => Number.isInteger(h) && h >= 0 && h < 24).sort((a, b) => a - b); return L.join(','); };
const clockIn = (c, b) => { const name = String(b.name || '').trim().slice(0, 80); if (!name) throw new Err(400, 'Mete yon non'); return { name, hours: hours(b.hours), steps: steps(c, b.steps), enabled: b.enabled === false || b.enabled === 0 ? 0 : 1, state: '{}' }; };
route('GET /api/ch/:ch/clocks', { see: ['playlist'] }, (cx) => { const c = CH(cx), on = picker.clockAt(c.id, now())?.id; return all('SELECT * FROM clocks WHERE channel_id=? ORDER BY id', c.id).map((k) => ({ id: k.id, name: k.name, enabled: k.enabled, hours: k.hours ? k.hours.split(',').map(Number) : [], steps: JSON.parse(k.steps), on: k.id === on })); });
route('POST /api/ch/:ch/clocks', { can: ['playlist'], n: 'kreye yon wou lè' }, (cx) => { const c = CH(cx), id = insert('clocks', { channel_id: c.id, ...clockIn(c, cx.body) }); picker.replan(c.id); return { id }; });
route('PATCH /api/ch/:ch/clocks/:id', { can: ['playlist'], n: 'modifye yon wou lè' }, (cx) => { const c = CH(cx), k = get('SELECT * FROM clocks WHERE id=? AND channel_id=?', +cx.p.id, c.id); if (!k) throw new Err(404, 'Wou sa a pa egziste ankò'); update('clocks', k.id, 'steps' in cx.body ? clockIn(c, cx.body) : { enabled: cx.body.enabled ? 1 : 0 }); picker.replan(c.id); });
route('DELETE /api/ch/:ch/clocks/:id', { can: ['playlist'], n: 'efase yon wou lè' }, (cx) => { const c = CH(cx); run('DELETE FROM clocks WHERE id=? AND channel_id=?', +cx.p.id, c.id); picker.replan(c.id); });

// ───────────── Radyo prive ─────────────
route('POST /api/pub/ch/:slug/kle', { pub: 1 }, (cx) => {
  const c = bySlug(cx.p.slug); if (c?.type !== 'rd' || !c.cfg.pubopen) throw new Err(404, 'Estasyon sa a pa egziste'); limit('kle' + cx.ip, 10, 600); const h = (s) => crypto.createHash('sha256').update(String(s)).digest();
  if (c.cfg.priv_on && !crypto.timingSafeEqual(h(cx.body.pass || ''), h(c.cfg.priv_pass))) throw new Err(403, 'Modpas la pa bon'); return { t: rd.privKey(c) };
});

// ───────────── Foto DJ yo ─────────────
const D = (cx) => { const c = CH(cx), d = get('SELECT * FROM djs WHERE id=? AND channel_id=?', +cx.p.id, c.id); if (!d) throw new Err(404, 'DJ a pa egziste ankò'); return [c, d]; };
route('PUT /api/ch/:ch/djs/:id/photo', { can: ['dj'], n: 'chanje foto yon DJ', raw: 1 }, async (cx) => {
  const [c, d] = D(cx), tmp = path.join(RUN, 'logo-' + crypto.randomBytes(6).toString('hex')), rel = `${c.id}/dj-${crypto.randomBytes(8).toString('hex')}.jpg`; await readRaw(cx.req, tmp, 15e6); fs.mkdirSync(path.join(MEDIA, String(c.id)), { recursive: true });
  const r = await exec('ffmpeg', ['-y', '-v', 'error', '-protocol_whitelist', 'file', '-i', tmp, '-frames:v', '1', '-vf', 'scale=600:600:force_original_aspect_ratio=increase,crop=600:600,format=yuvj420p', '-q:v', '3', path.join(MEDIA, rel)], { timeout: 30000 }); fs.rmSync(tmp, { force: true }); if (r.code) throw new Err(400, 'Imaj la pa rekonèt. Eseye yon PNG oswa JPG.');
  if (d.photo) fs.rm(path.join(MEDIA, d.photo), { force: true }, () => {}); update('djs', d.id, { photo: rel });
});
route('GET /api/pub/dj/:id', { pub: 1 }, (cx) => { const d = get('SELECT photo FROM djs WHERE id=?', +cx.p.id); if (!d?.photo) throw new Err(404, 'Pa jwenn'); accel(cx.res, d.photo, 'image/jpeg'); return cx.res; });

// ───────────── Pawòl chante ─────────────
route('GET /api/ch/:ch/media/:id/pawol', { see: ['medya'] }, (cx) => ({ text: get('SELECT lyrics FROM media WHERE id=? AND channel_id=?', +cx.p.id, +cx.p.ch)?.lyrics || '' }));
route('PUT /api/ch/:ch/media/:id/pawol', { can: ['medya'], n: 'chanje pawòl yon chante' }, (cx) => { const m = get('SELECT id FROM media WHERE id=? AND channel_id=?', +cx.p.id, +cx.p.ch); if (!m) throw new Err(404, 'Fichye a pa egziste ankò'); update('media', m.id, { lyrics: cleanLyrics(cx.body.text) }); });
export const cleanLyrics = (s) => String(s || '').replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 20000);
/** Fòma LRC: [01:23.40] pawòl la. Liy san lè yo pase jan yo ye. */
export function parseLrc(s) {
  const L = [], off = +(s.match(/^\[offset:\s*([+-]?\d+)\]/im)?.[1] || 0) / 1000; let timed = false;
  for (const l of s.split('\n')) { const T = [...l.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)]; if (T.length) { timed = true; const x = l.replace(/\[[^\]]*\]/g, '').replace(/<\d+:[\d.]+>/g, '').trim(); for (const t of T) L.push({ t: Math.max(0, +t[1] * 60 + +t[2].replace(':', '.') - off), x }); } else if (!/^\[[a-z#]+:.*\]$/i.test(l.trim())) L.push({ t: null, x: l.trim() }); }
  return timed ? { sync: true, L: L.filter((l) => l.t !== null).sort((a, b) => a.t - b.t) } : { sync: false, L };
}
route('GET /api/pub/ch/:slug/pawol', { pub: 1 }, (cx) => { const c = bySlug(cx.p.slug); if (c?.type !== 'rd' || !c.cfg.pubopen || !rd.mayHear(c, cx.q.get('t'))) throw new Err(404, 'Pa jwenn'); const o = rd.state(c.id).on, s = c.cfg.pawol_on && o && !rd.state(c.id).live && get('SELECT lyrics FROM media WHERE id=?', o.id)?.lyrics; return s ? { id: o.id, ...parseLrc(s) } : { id: o?.id ?? null, L: [] }; });
