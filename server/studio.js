// Estidyo nan navigatè a: navigatè a voye WebM sou yon WebSocket, nou konvèti l epi nou bay motè a.
import { spawn } from 'node:child_process';
import { RTMP_PORT } from './config.js';
import { secret, log } from './db.js';
import { state as rdState } from './radio.js';

const busy = new Map();
export const onAir = (id) => busy.get(id)?.by;
export function studio(ws, ch, user) {
  if (busy.has(ch.id)) { ws.close(4009, 'Yon lòt moun deja nan estidyo a'); return; }
  busy.set(ch.id, { by: user.name });
  if (ch.type === 'rd') rdState(ch.id).studioBy = user.name;
  const args = ch.type === 'tv'
    ? ['-fflags', '+genpts', '-i', 'pipe:0', '-vf', `fps=${ch.cfg.fps},scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-b:v', '4000k', '-maxrate', '4500k', '-bufsize', '6000k', '-g', String(ch.cfg.fps * 2), '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2', '-af', 'aresample=async=1', '-f', 'flv', `rtmp://127.0.0.1:${RTMP_PORT}/live/${ch.cfg.keystudio}`]
    : ['-i', 'pipe:0', '-vn', '-c:a', 'libmp3lame', '-b:a', '256k', '-ar', '44100', '-ac', '2', '-content_type', 'audio/mpeg', '-legacy_icecast', '1', '-f', 'mp3', `icecast://_estidyo:${secret('studio')}@127.0.0.1:${ch.port}/live`];
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-probesize', '500000', '-analyzeduration', '1000000', ...args], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = ''; p.stderr.on('data', (d) => { err = String(d).trim().slice(-300); }); p.stdin.on('error', () => {}); p.on('error', () => ws.close(1011));
  log('ENFO', 'estidyo', `${user.name} kòmanse yon live`, ch.id);
  ws.on('message', (d, bin) => { if (!bin) return; if (p.stdin.writableLength > 20e6) return ws.close(1013, 'Sèvè a twò chaje'); p.stdin.write(d); });
  const end = () => { if (!busy.has(ch.id)) return; busy.delete(ch.id); p.stdin.end(); setTimeout(() => p.kill('SIGKILL'), 5000).unref(); log('ENFO', 'estidyo', `${user.name} fini live la`, ch.id); };
  ws.on('close', end); ws.on('error', end);
  p.on('close', (c) => { if (c && busy.has(ch.id)) log('ERÈ', 'estidyo', err, ch.id); try { ws.close(1011, 'Ankodè a kanpe'); } catch { /* deja fèmen */ } });
}
