// Klip: koupe yon bout nan yon videyo oswa nan live la, nan fòma pou chak rezo.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { MEDIA, RUN } from './config.js';
import { get, log } from './db.js';
import { channel } from './channels.js';
import { route, Err } from './http.js';
import { addMedia, exec, probe } from './media.js';
import { toSrt } from './soutit.js';
import * as retou from './retou.js';

const Q = []; let busy = null, child = null; const recent = []; process.on('exit', () => child?.kill('SIGKILL'));
export const SHAPES = { wide: [1280, 720], tall: [1080, 1920], square: [1080, 1080] };
/** Filtè a: koupe pou ranpli kad la (ak pwen ou chwazi a), oswa kite tout imaj la ak yon fon flou. */
export function filter(shape, fit, x, sub) {
  const [w, h] = SHAPES[shape], tail = `setsar=1${sub ? `,subtitles=${sub}:force_style='Fontname=DejaVu Sans,Bold=1,Fontsize=${shape === 'wide' ? 20 : 13},Outline=2,Shadow=0,MarginV=${shape === 'wide' ? 24 : 60}'` : ''},format=yuv420p[v]`;
  if (fit === 'blur') return `[0:v]split[a][b];[a]scale=${w / 4}:${h / 4}:force_original_aspect_ratio=increase,crop=${w / 4}:${h / 4},gblur=sigma=12,eq=brightness=-0.12,scale=${w}:${h}[bg];[b]scale=${w}:${h}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,${tail}`;
  return `[0:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}:(iw-ow)*${(x / 100).toFixed(3)}:(ih-oh)/2,${tail}`;
}
async function loop() {
  if (busy) return; while ((busy = Q.shift())) { const j = busy, out = path.join(RUN, `klip-${j.key}.mp4`), srt = path.join(RUN, `klip-${j.key}.srt`); try {
    if (j.cues) fs.writeFileSync(srt, toSrt(j.cues));
    const p = await probe(j.file); await new Promise((ok, no) => {
      child = spawn('nice', ['-n', '15', 'ffmpeg', '-y', '-v', 'error', '-nostdin', '-progress', 'pipe:1', '-ss', String(j.a), '-t', String(j.b - j.a), '-i', j.file, '-filter_complex', filter(j.shape, j.fit, j.x, j.cues && srt), '-map', '[v]', ...(p.a ? ['-map', '0:a:0', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2'] : []), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-r', '30', '-movflags', '+faststart', out], { stdio: ['ignore', 'pipe', 'pipe'] }); let err = '';
      child.stdout.on('data', (d) => { const t = /out_time_us=(\d+)/.exec(d); if (t) j.p = Math.min(1, t[1] / 1e6 / (j.b - j.a)); }); child.stderr.on('data', (d) => { err = String(d).slice(-300); }); child.on('error', no); child.on('close', (c) => { child = null; c ? no(new Error(err.trim() || 'koupe a echwe')) : ok(); }); });
    addMedia(channel(j.ch), out, { name: j.title + '.mp4', title: j.title, folder: 'Klip', src: 'klip', vod: j.vod }); j.ok = true;
  } catch (e) { j.err = e.message.slice(0, 200); log('ERÈ', 'klip', `${j.title}: ${j.err}`, j.ch); fs.rmSync(out, { force: true }); } fs.rmSync(srt, { force: true }); if (j.err) { recent.unshift(j); recent.length = Math.min(5, recent.length); } } busy = null;
}
const CH = (cx) => { const c = channel(cx.p.ch); if (c?.type !== 'tv') throw new Err(404, 'Chèn sa a pa egziste'); return c; };
route('GET /api/ch/:ch/clips', { see: ['vod'] }, (cx) => { const c = CH(cx); return { span: retou.span(c.id), jobs: [busy, ...Q, ...recent].filter((j) => j?.ch === c.id).map((j) => ({ key: j.key, title: j.title, p: j.p, err: j.err || '', on: j === busy })) }; });
route('POST /api/ch/:ch/clips', { can: ['vod'], n: 'fè yon klip' }, (cx) => {
  const c = CH(cx), b = cx.body, m = get(`SELECT * FROM media WHERE id=? AND channel_id=? AND status='ok'`, +b.media, c.id); if (!m) throw new Err(404, 'Videyo a pa pare'); const a = Math.max(0, +b.a || 0), z = Math.min(m.duration, +b.b || 0); if (!(z - a >= 1)) throw new Err(400, 'Klip la dwe dire omwen 1 segonn'); if (z - a > 3600) throw new Err(400, 'Yon klip pa ka depase 1 èdtan'); if (!SHAPES[b.shape]) throw new Err(400, 'Chwazi yon fòma'); if (Q.length > 20) throw new Err(429, 'Gen twòp klip k ap tann');
  const title = String(b.title || '').replace(/\s+/g, ' ').trim().slice(0, 150) || 'Klip: ' + m.title; let cues; if (b.sub) { const s = get(`SELECT cues FROM captions WHERE id=? AND media_id=? AND status='ok'`, +b.sub, m.id); if (!s) throw new Err(404, 'Soutit la pa pare'); cues = JSON.parse(s.cues).filter((q) => q.b > a && q.a < z).map((q) => ({ a: Math.max(0, q.a - a), b: Math.min(z, q.b) - a, t: q.t })); if (!cues.length) cues = null; }
  const j = { key: crypto.randomBytes(5).toString('hex'), ch: c.id, title, file: path.join(MEDIA, m.file), a, b: z, shape: b.shape, fit: b.fit === 'blur' ? 'blur' : 'crop', x: Math.max(0, Math.min(100, +b.x || 0)), cues, vod: !!b.vod, p: 0 }; Q.push(j); loop(); return { key: j.key };
});
/** Pran dènye minit live la, san rekonvèti: li tounen yon videyo ou ka koupe. */
route('POST /api/ch/:ch/clips/live', { can: ['vod'], n: 'fè yon klip nan live la' }, async (cx) => {
  const c = CH(cx), min = Math.max(1, Math.min(60, +cx.body.min || 5)), L = retou.last(c.id, min * 60); if (!L.length) throw new Err(409, 'Limen "Retounen dèyè" anvan, epi tann kèk minit'); const k = crypto.randomBytes(5).toString('hex'), lis = path.join(RUN, `klip-${k}.txt`), out = path.join(RUN, `klip-${k}.mp4`);
  fs.writeFileSync(lis, L.map((f) => `file '${f}'`).join('\n')); const r = await exec('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', lis, '-c', 'copy', '-bsf:a', 'aac_adtstoasc', '-movflags', '+faststart', out]); fs.rmSync(lis, { force: true }); if (r.code) { fs.rmSync(out, { force: true }); throw new Err(500, 'Nou pa ka kole moso live yo'); }
  return { id: addMedia(c, out, { name: 'live.mp4', title: `Dènye ${min} minit yo`, folder: 'Klip', src: 'klip' }) };
});
