// Vwa nan radyo a: mesaj koutè yo, vwa animatè a ant de chante, ak vòt sou chante yo.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { MEDIA, RUN } from './config.js';
import { all, get, insert, update, run, now, secret, log } from './db.js';
import { channel, bySlug } from './channels.js';
import { route, Err, limit, accel, readRaw } from './http.js';
import { exec, probe } from './media.js';
import { sha } from './crypt.js';
import { allowed } from './geo.js';
import * as picker from './picker.js';
import * as rd from './radio.js';
import { fire } from './hooks.js';
import { covers } from './radio.js';

/** Nenpòt anrejistreman navigatè a → MP3 pwòp: san silans devan, menm volim ak yon chante. */
export async function toMp3(req, c, max, bytes = 12e6) {
  const tmp = path.join(RUN, 'vwa-' + crypto.randomBytes(8).toString('hex')), rel = `${c.id}/vwa-${crypto.randomBytes(8).toString('hex')}.mp3`, out = path.join(MEDIA, rel); await readRaw(req, tmp, bytes); fs.mkdirSync(path.dirname(out), { recursive: true });
  const r = await exec('ffmpeg', ['-y', '-v', 'error', '-protocol_whitelist', 'file', '-i', tmp, '-map', '0:a:0', '-t', String(max), '-af', 'highpass=f=80,silenceremove=start_periods=1:start_threshold=-48dB,loudnorm=I=-16:TP=-1.5:LRA=9,aresample=44100', '-ac', '2', '-b:a', '160k', out], { timeout: 60000 }); fs.rmSync(tmp, { force: true });
  let d = 0; try { if (!r.code) d = (await probe(out)).duration; } catch { /* anba a */ } if (!(d > 1)) { fs.rmSync(out, { force: true }); throw new Err(400, 'Nou pa tande vwa nan anrejistreman an. Eseye ankò.'); } return { file: rel, duration: d };
}
const toMedia = (c, v, title, artist, folder, src) => insert('media', { channel_id: c.id, title, artist, folder, file: v.file, size: fs.statSync(path.join(MEDIA, v.file)).size, duration: v.duration, has_audio: 1, gain: -16, src, status: 'ok', created: now() });
const CH = (cx) => { const c = channel(cx.p.ch); if (c?.type !== 'rd') throw new Err(404, 'Estasyon sa a pa egziste'); return c; }, PUB = (cx) => { const c = bySlug(cx.p.slug); if (c?.type !== 'rd' || !c.cfg.pubopen) throw new Err(404, 'Estasyon sa a pa egziste'); if (!rd.mayHear(c, cx.q.get('t'))) throw new Err(403, 'Radyo sa a prive'); if (!allowed(c, cx.ip)) throw new Err(451, 'Estasyon sa a pa disponib nan zòn ou'); return c; };

// ───────────── Mesaj koutè yo ─────────────
let conv = 0;
route('POST /api/pub/ch/:slug/vwa', { pub: 1, raw: 1 }, async (cx) => {
  const c = PUB(cx), g = c.cfg, T = (k, n) => (cx.q.get(k) || '').replace(/\s+/g, ' ').trim().slice(0, n); if (!g.vwa_on) throw new Err(403, 'Mesaj vwa yo fèmen'); const who = T('who', 40); if (!who) throw new Err(400, 'Ekri non ou'); limit('vwa' + c.id + cx.ip, 4, 1800);
  if (get(`SELECT 1 FROM blocks WHERE channel_id=? AND kind='ip' AND value=?`, c.id, cx.ip)) throw new Err(403, 'Ou pa ka voye mesaj sou estasyon sa a'); if (get(`SELECT COUNT(*) n FROM voices WHERE channel_id=? AND status='new'`, c.id).n >= 200) throw new Err(429, 'Bwat mesaj la plen pou kounye a'); if (conv >= 3) throw new Err(503, 'Anpil moun ap voye mesaj. Eseye ankò talè.');
  conv++; try { const v = await toMp3(cx.req, c, g.vwa_max, 6e6); insert('voices', { channel_id: c.id, who, place: T('place', 60), ...v, ip: cx.ip, created: now() }); fire(c.id, 'voice', { station: c.slug, who: who || '-' }); } finally { conv--; }
});
const V = (cx) => { const c = CH(cx), v = get('SELECT * FROM voices WHERE id=? AND channel_id=?', +cx.p.id, c.id); if (!v) throw new Err(404, 'Mesaj la pa egziste ankò'); return [c, v]; };
route('GET /api/ch/:ch/voices', { see: ['kominote', 'live'] }, (cx) => all('SELECT id, who, place, duration, status, aired, created FROM voices WHERE channel_id=? ORDER BY id DESC LIMIT 300', CH(cx).id));
route('GET /api/ch/:ch/voices/:id/son', { see: ['kominote', 'live'] }, (cx) => { const [, v] = V(cx); accel(cx.res, v.file, 'audio/mpeg'); return cx.res; });
route('POST /api/ch/:ch/voices/:id/air', { can: ['kominote'], n: 'voye yon mesaj vwa sou antèn' }, (cx) => {
  // Nou kopye fichye a: mesaj la ka efase apre san istorik la pa kraze.
  const [c, v] = V(cx), f = v.file.replace('vwa-', 'vwa-a' + crypto.randomBytes(3).toString('hex')); fs.copyFileSync(path.join(MEDIA, v.file), path.join(MEDIA, f)); const id = toMedia(c, { file: f, duration: v.duration }, 'Mesaj ' + v.who, v.place, 'Mesaj koutè', 'vwa'); picker.addNext(c.id, id); update('voices', v.id, { status: 'ok', aired: now() }); log('ENFO', 'vwa', `${cx.user.name} mete mesaj ${v.who} nan fil la`, c.id);
});
route('PATCH /api/ch/:ch/voices/:id', { can: ['kominote'], n: 'trete yon mesaj vwa' }, (cx) => { const [, v] = V(cx); update('voices', v.id, { status: cx.body.status === 'no' ? 'no' : 'new' }); });
const drop = (v) => { run('DELETE FROM voices WHERE id=?', v.id); fs.rmSync(path.join(MEDIA, v.file), { force: true }); };
route('DELETE /api/ch/:ch/voices/:id', { can: ['kominote'], n: 'efase yon mesaj vwa' }, (cx) => drop(V(cx)[1]));
setInterval(() => { for (const v of all('SELECT * FROM voices WHERE created<?', now() - 60 * 86400)) drop(v); }, 6 * 3600e3).unref();

// ───────────── Vwa ant de chante ─────────────
route('PUT /api/ch/:ch/track', { can: ['live', 'fil'], n: 'mete yon vwa ant chante', raw: 1 }, async (cx) => {
  const c = CH(cx), after = +cx.q.get('after') || 0, pl = +cx.q.get('playlist') || 0; const v = await toMp3(cx.req, c, 600, 60e6), t = (cx.q.get('title') || '').trim().slice(0, 100) || 'Vwa ' + cx.user.name, id = toMedia(c, v, t, cx.user.name, 'Vwa', 'vwa');
  if (pl && get('SELECT 1 FROM playlists WHERE id=? AND channel_id=?', pl, c.id)) run('INSERT INTO playlist_items(playlist_id,media_id,pos) VALUES(?,?,(SELECT COALESCE(MAX(pos),0)+1 FROM playlist_items WHERE playlist_id=?))', pl, id, pl);
  else if (!picker.addAfter(c.id, id, after)) picker.addNext(c.id, id); return { id, duration: v.duration };
});

// ───────────── Vòt ─────────────
const voter = (ip) => sha(ip + secret('vot')).slice(0, 20);
route('POST /api/pub/ch/:slug/vote', { pub: 1 }, (cx) => {
  const c = PUB(cx), v = Math.sign(+cx.body.v || 0), id = +cx.body.id, s = rd.state(c.id); if (!c.cfg.vote_on) throw new Err(403, 'Vòt yo fèmen'); limit('vot' + cx.ip, 40, 600);
  if (s.on?.id !== id && !get('SELECT 1 FROM history WHERE channel_id=? AND media_id=? AND started>?', c.id, id, now() - 1200)) throw new Err(409, 'Chante sa a pa sou antèn ankò');
  if (v) run('INSERT INTO votes(media_id,who,v,t) VALUES(?,?,?,?) ON CONFLICT DO UPDATE SET v=excluded.v, t=excluded.t', id, voter(cx.ip), v, now()); else run('DELETE FROM votes WHERE media_id=? AND who=?', id, voter(cx.ip)); return tally(id, cx.ip);
});
export const tally = (id, ip) => { const r = get('SELECT COALESCE(SUM(v>0),0) up, COALESCE(SUM(v<0),0) dn FROM votes WHERE media_id=?', id); return { ...r, me: get('SELECT v FROM votes WHERE media_id=? AND who=?', id, voter(ip))?.v || 0 }; };
route('GET /api/ch/:ch/votes', { see: ['kominote', 'rapo', 'playlist'] }, (cx) => all(`SELECT m.id, m.title, m.artist, m.thumb, m.plays, SUM(v.v>0) up, SUM(v.v<0) dn, SUM(v.v) score, MAX(v.t) last FROM votes v JOIN media m ON m.id=v.media_id WHERE m.channel_id=? GROUP BY m.id ORDER BY score DESC, up DESC LIMIT 500`, CH(cx).id).map((m) => ({ ...m, thumb: covers(m) })));
