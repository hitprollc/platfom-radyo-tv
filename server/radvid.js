// Radyo a an videyo: foto chante a, tit la ak onn son an, pou YouTube, Facebook ak lòt rezo.
// Yon sèl ankodè pou chak estasyon, menm si li ale sou plizyè rezo. Li limen sèlman lè gen yon destinasyon.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { HLS, RUN, MEDIA, FONT, ICE_PORT } from './config.js';
import { airLang, tr } from './lang.js';
import { all, setting, secret, log } from './db.js';
import { channel, channels, outputs } from './channels.js';
import { Proc, proc } from './proc.js';
import { exec } from './media.js';
import * as rd from './radio.js';

const W = 1280, H = 720, FPS = 25, S = new Map(), key = (id) => 'radvid-' + id, thin = FONT.replace('-Bold', ''), light = fs.existsSync(thin) ? thin : FONT;
export const dir = (id) => path.join(HLS, `_videyo-${id}`);
export const top = (id) => path.join(dir(id), 'index.m3u8');
/** Kase yon tit long sou de liy, epi koupe rès la. */
export function wrap(s, n, rows = 2) { const L = ['']; for (const w of String(s || '').split(/\s+/)) { if (L.at(-1) && (L.at(-1) + ' ' + w).length > n) L.push(w); else L[L.length - 1] = (L.at(-1) + ' ' + w).trim(); } if (L.length > rows) { L.length = rows; L[rows - 1] = L[rows - 1].slice(0, n - 1).trim() + '…'; } return L.map((l) => (l.length > n + 2 ? l.slice(0, n) + '…' : l)).join('\n'); }
async function paint(c) {
  const s = rd.state(c.id), n = s.live || s.on, acc = (setting('accent_rd') || '#1976d2').replace(/[^0-9a-f]/gi, ''), img = s.live ? c.logo : s.on?.thumb || c.logo, title = n?.title || c.name, art = (s.live ? s.live.name : s.on?.artist) || '';
  const sig = crypto.createHash('md5').update(JSON.stringify([title, art, img, c.name, acc, !!s.live])).digest('hex'), o = S.get(c.id) || {}; if (o.sig === sig) return; S.set(c.id, { ...o, sig });
  const out = path.join(RUN, `radvid-${c.id}.jpg`), t = (k, v) => { const f = path.join(RUN, `radvid-${c.id}-${k}.txt`); fs.writeFileSync(f, v || ' '); return `expansion=none:textfile=${f}`; }, tt = wrap(title, 24), two = tt.includes('\n');
  const fc = `[0:v]split[a][b];[a]scale=${W / 8}:${H / 8}:force_original_aspect_ratio=increase,crop=${W / 8}:${H / 8},gblur=sigma=5,eq=brightness=-0.1:saturation=1.3,scale=${W}:${H},drawbox=t=fill:color=0x0b1220@0.42[bg];[b]scale=400:400:force_original_aspect_ratio=decrease,pad=400:400:(ow-iw)/2:(oh-ih)/2:color=0x0b1220[cv];[bg][cv]overlay=80:120,drawtext=fontfile=${FONT}:text='${tr(airLang(c.id), s.live ? 'AN DIRÈK' : 'SOU ANTÈN').replace(/'/g, '’')}':fontcolor=white:fontsize=22:x=552:y=138:box=1:boxborderw=12:boxcolor=0x${s.live ? 'bb2d3b' : acc},drawtext=fontfile=${FONT}:${t('t', tt)}:fontcolor=white:fontsize=44:line_spacing=10:x=540:y=196,drawtext=fontfile=${light}:${t('a', wrap(art, 36, 1))}:fontcolor=0xd5dbe6:fontsize=30:x=540:y=${two ? 318 : 262},drawtext=fontfile=${light}:${t('n', wrap(c.name, 44, 1))}:fontcolor=0xd5dbe6:fontsize=26:x=540:y=478,format=yuvj420p`;
  const src = img && fs.existsSync(path.join(MEDIA, img)) ? ['-i', path.join(MEDIA, img)] : ['-f', 'lavfi', '-i', `gradients=s=400x400:c0=0x${acc}:c1=0x0b1220:x0=0:y0=0:x1=400:y1=400:d=1`], r = await exec('ffmpeg', ['-y', '-v', 'error', ...src, '-filter_complex', fc, '-frames:v', '1', '-q:v', '2', '-f', 'mjpeg', out + '.tmp']);
  if (r.code) return log('ERÈ', 'videyo', r.err.trim().slice(-200), c.id); fs.renameSync(out + '.tmp', out);
}
function start(c) {
  const o = outputs(c.id).filter((x) => x.enabled).sort((a, b) => (b.codec === 'mp3') - (a.codec === 'mp3') || b.bitrate - a.bitrate)[0]; if (!o) return; const d = dir(c.id), acc = (setting('accent_rd') || '#1976d2').replace(/[^0-9a-f]/gi, ''); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true });
  const p = new Proc(key(c.id), { title: 'Videyo ' + c.name, sub: 'Radyo an videyo', channel: c.id, quiet: false, cmd: 'ffmpeg', args: () => ['-v', 'error', '-nostdin', '-f', 'image2', '-loop', '1', '-framerate', '2', '-i', path.join(RUN, `radvid-${c.id}.jpg`), '-thread_queue_size', '512', '-i', `http://127.0.0.1:${ICE_PORT}/${c.slug}/${o.name}?k=${secret('internal')}`,
    '-filter_complex', `[1:a]asplit[a1][a2];[a2]aformat=channel_layouts=mono,showwaves=s=560x110:mode=cline:rate=${FPS}:colors=0xffffff:scale=sqrt:draw=full,scale=1120:110:flags=neighbor,format=yuva420p[w];[0:v]fps=${FPS},scale=${W}:${H}:out_range=tv,format=yuv420p[b];[b][w]overlay=80:560:shortest=1,format=yuv420p[v];[a1]aresample=48000:async=1[a]`, '-map', '[v]', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-b:v', '2500k', '-minrate', '2500k', '-maxrate', '2500k', '-bufsize', '5000k', '-x264-params', 'nal-hrd=cbr', '-g', String(FPS * 2), '-sc_threshold', '0', '-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-f', 'hls', '-hls_time', '2', '-hls_list_size', '6', '-hls_flags', 'delete_segments+append_list+omit_endlist+temp_file', '-hls_start_number_source', 'epoch', top(c.id)] }); p.start();
}
export function sync() {
  for (const c of channels('rd')) { const want = c.enabled && all('SELECT mode FROM restreams WHERE channel_id=? AND enabled=1', c.id).some((r) => r.mode === 'all' || rd.state(c.id).live), p = proc(key(c.id)); if (!want) { if (p) { p.stop(true); S.delete(c.id); fs.rmSync(dir(c.id), { recursive: true, force: true }); } continue; } paint(c).then(() => { if (!proc(key(c.id)) && channel(c.id)?.enabled && fs.existsSync(path.join(RUN, `radvid-${c.id}.jpg`))) start(c); }).catch((e) => log('ERÈ', 'videyo', e.message, c.id)); }
}
export const stop = async (id) => { const p = proc(key(id)); if (p) await p.stop(true); S.delete(+id); };
setInterval(sync, 2000).unref();
