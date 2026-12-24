// Fichye medya yo: analiz, foto kouvèti, volim, silans, ak vèsyon pou VOD.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { MEDIA } from './config.js';
import { get, all, run, insert, update, now, log } from './db.js';

export function exec(cmd, args, { max = 4e6, timeout = 6 * 3600e3 } = {}) {
  return new Promise((res) => {
    const c = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }); let out = '', err = '';
    c.stdout.on('data', (d) => { if (out.length < max) out += d; }); c.stderr.on('data', (d) => { err = (err + d).slice(-max); });
    const k = setTimeout(() => c.kill('SIGKILL'), timeout); c.on('error', (e) => res({ code: -1, out, err: e.message })); c.on('close', (code) => { clearTimeout(k); res({ code, out, err }); });
  });
}
export async function probe(f) {
  const r = await exec('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file', '-print_format', 'json', '-show_format', '-show_streams', f]); if (r.code) throw new Error('Fichye a pa rekonèt');
  const j = JSON.parse(r.out), v = j.streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic), a = j.streams.find((s) => s.codec_type === 'audio'), art = j.streams.find((s) => s.disposition?.attached_pic), t = Object.fromEntries(Object.entries({ ...a?.tags, ...j.format.tags }).map(([k, x]) => [k.toLowerCase(), x]));
  return { v, a, art, tags: t, duration: +j.format.duration || 0 };
}

const AUDIO = /\.(mp3|m4a|aac|ogg|opus|flac|wav|wma|aif|aiff|mp4|webm)$/i, VIDEO = /\.(mp4|m4v|mov|mkv|webm|avi|ts|mts|m2ts|mpg|mpeg|flv|wmv|3gp|ogv)$/i;
export const okExt = (type, n) => (type === 'tv' ? VIDEO : AUDIO).test(n);

export function addMedia(ch, tmp, o = {}) {
  const ext = path.extname(o.name || tmp).toLowerCase().replace(/[^.a-z0-9]/g, ''), dir = path.join(MEDIA, String(ch.id)); fs.mkdirSync(dir, { recursive: true });
  const rel = `${ch.id}/${crypto.randomBytes(9).toString('hex')}${ext}`, dst = path.join(MEDIA, rel);
  try { fs.renameSync(tmp, dst); } catch { fs.copyFileSync(tmp, dst); fs.rmSync(tmp); }
  const title = o.title || path.basename(o.name || 'Fichye', path.extname(o.name || '')).replace(/[_]+/g, ' ').trim() || 'San tit';
  const id = insert('media', { channel_id: ch.id, title: title.slice(0, 200), artist: o.artist || '', folder: o.folder || '', file: rel, size: fs.statSync(dst).size, src: o.src || 'upload', vod: o.vod ? 1 : 0, created: now() });
  if (o.playlist && get('SELECT 1 FROM playlists WHERE id=? AND channel_id=?', o.playlist, ch.id)) addTo(o.playlist, id);
  kick(); return id;
}
export function addTo(pid, mid) { run('INSERT OR IGNORE INTO playlist_items(playlist_id,media_id,pos) VALUES(?,?,(SELECT COALESCE(MAX(pos),0)+1 FROM playlist_items WHERE playlist_id=?))', pid, mid, pid); }

const gone = []; export const onRemove = (fn) => gone.push(fn);
export function removeMedia(m) {
  for (const fn of gone) fn(m);
  run('DELETE FROM media WHERE id=?', m.id);
  for (const f of [m.file, m.thumb, m.vod_file]) if (f) fs.rm(path.join(MEDIA, f), { force: true }, () => {});
}
export const used = (chId) => get('SELECT COALESCE(SUM(size),0) b FROM media WHERE channel_id=?', chId).b;

let busy = false; const done = new Set();
export const onReady = (fn) => done.add(fn);
let vodFn = null; export const onVod = (fn) => { vodFn = fn; };
export function kick() { if (!busy) loop(); }
async function loop() {
  busy = true;
  try {
    for (;;) {
      const m = get(`SELECT m.*, c.type FROM media m JOIN channels c ON c.id=m.channel_id WHERE m.status='wait' ORDER BY m.id LIMIT 1`);
      if (m) { await analyze(m); for (const fn of done) fn(m.channel_id); continue; }
      const v = get(`SELECT * FROM media WHERE vod=1 AND status='ok' AND vod_file IS NULL ORDER BY id LIMIT 1`);
      if (v) { await makeVod(v); continue; }
      break;
    }
  } finally { busy = false; }
}

async function analyze(m) {
  const f = path.join(MEDIA, m.file), set = (o) => update('media', m.id, o);
  try {
    set({ status: 'work' }); const p = await probe(f), tv = m.type === 'tv';
    if (tv ? !p.v : !p.a) throw new Error(tv ? 'Pa gen videyo ladan l' : 'Pa gen son ladan l');
    if (!(p.duration > 0)) { // Yon anrejistreman ki koupe sanzatann pa ekri dire li.
      const r = await exec('ffmpeg', ['-v', 'error', '-stats', '-i', f, '-c', 'copy', '-f', 'null', '-']), t = [...r.err.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].at(-1); if (t) p.duration = +t[1] * 3600 + +t[2] * 60 + +t[3]; if (!p.duration) throw new Error('Dire a pa rekonèt');
    }
    const o = { duration: p.duration, width: p.v?.width ?? null, height: p.v?.height ?? null, has_audio: p.a ? 1 : 0 };
    if (p.tags.title && m.src === 'upload') o.title = String(p.tags.title).slice(0, 200);
    if (p.tags.artist && !m.artist) o.artist = String(p.tags.artist).slice(0, 200);
    if (p.tags.album) o.album = String(p.tags.album).slice(0, 200); if (p.tags.genre) o.genre = String(p.tags.genre).slice(0, 80);
    const ly = Object.entries(p.tags).find(([k]) => /^(unsynced|sync(ed)?)?lyrics/.test(k)); if (ly && !m.lyrics) o.lyrics = String(ly[1]).replace(/\r\n?/g, '\n').trim().slice(0, 20000);
    if (p.a) {
      const r = await exec('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-map', '0:a:0', '-af', 'silencedetect=n=-48dB:d=0.4,ebur128=framelog=quiet', '-f', 'null', '-']);
      const I = r.err.match(/I:\s+(-?[\d.]+) LUFS/g)?.at(-1)?.match(/-?[\d.]+/); if (I && +I[0] > -60) o.gain = +I[0];
      let a = 0, b = p.duration; const st = [...r.err.matchAll(/silence_start: (-?[\d.]+)/g)].map((x) => +x[1]), en = [...r.err.matchAll(/silence_end: ([\d.]+)/g)].map((x) => +x[1]);
      if (st.length && st[0] <= .05 && en.length) a = Math.max(0, en[0] - .05);
      if (st.length && (en.length < st.length || en.at(-1) >= p.duration - .15)) b = Math.min(p.duration, st.at(-1) + .3);
      if (b - a > 1 && !tv) { o.cue_in = a; o.cue_out = b; }
    }
    const th = m.file.replace(/\.[^.]*$/, '') + '.jpg', tf = path.join(MEDIA, th);
    if (tv) await exec('ffmpeg', ['-y', '-v', 'error', '-ss', String(Math.min(p.duration * .2, 30)), '-i', f, '-frames:v', '1', '-vf', 'scale=640:360:force_original_aspect_ratio=increase,crop=640:360', '-q:v', '4', tf]);
    else if (p.art || p.v) await exec('ffmpeg', ['-y', '-v', 'error', '-i', f, '-map', '0:v:0', '-frames:v', '1', '-vf', 'scale=500:500:force_original_aspect_ratio=increase,crop=500:500', '-q:v', '4', tf]);
    if (fs.existsSync(tf)) o.thumb = th;
    set({ ...o, status: 'ok', error: null }); log('ENFO', 'medya', `Fichye trete: ${o.title || m.title}`, m.channel_id);
  } catch (e) { set({ status: 'bad', error: e.message.slice(0, 200) }); log('ERÈ', 'medya', `${m.title}: ${e.message}`, m.channel_id); }
}

async function makeVod(m) {
  // Navigatè yo li MP4 H.264. Si videyo a deja konsa, nou sèlman deplase endèks la devan.
  const f = path.join(MEDIA, m.file), rel = m.file.replace(/\.[^.]*$/, '') + '-vod.mp4', out = path.join(MEDIA, rel);
  try {
    const p = await probe(f), cv = p.v?.codec_name === 'h264' && /^yuvj?420p$/.test(p.v.pix_fmt), ca = !p.a || p.a.codec_name === 'aac';
    const r = await exec('nice', ['-n', '15', 'ffmpeg', '-y', '-v', 'error', '-i', f, '-map', '0:v:0', '-map', '0:a:0?', ...(cv ? ['-c:v', 'copy'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2']), ...(ca ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '160k']), '-movflags', '+faststart', out]);
    if (r.code) throw new Error(r.err.trim().split('\n').at(-1) || 'konvèsyon an echwe');
    update('media', m.id, { vod_file: rel }); log('ENFO', 'vod', `Videyo sou demann pare: ${m.title}`, m.channel_id); vodFn?.(m);
  } catch (e) { fs.rmSync(out, { force: true }); update('media', m.id, { vod: 0, error: 'VOD: ' + e.message.slice(0, 180) }); log('ERÈ', 'vod', `${m.title}: ${e.message}`, m.channel_id); }
}
export function resume() { run(`UPDATE media SET status='wait' WHERE status='work'`); kick(); }
export const mediaList = (id) => all('SELECT * FROM media WHERE channel_id=? ORDER BY id DESC', id);
