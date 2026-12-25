// Chat ekip la: mesaj ekri ak vwa, sou pwòp sèvè a. Bouton "kenbe pou pale" a voye yon vwa ki jwe touswit kay lòt yo.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { MEDIA, RUN } from './config.js';
import { all, get, insert, now, run } from './db.js';
import { emit } from './evenman.js';
import { Err, limit, readRaw, route } from './http.js';
import { exec, probe } from './media.js';
import { put } from './siyen.js';

const DIR = path.join(MEDIA, 'ekip'), on = new Map(); // moun ki gen chat la louvri kounye a
const view = (m, me) => ({ id: m.id, t: m.t, who: m.who, me: !!me && m.user_id === me, text: m.text, dur: m.dur, kind: m.kind, url: m.file ? put({ m: m.file, t: 'audio/mp4' }, 6 * 3600) : null });
export function say({ user = null, who, text = '', file = '', dur = 0, kind = '' }) { const m = { t: now(), user_id: user, who, text, file, dur, kind }, id = insert('tmsg', m); emit(null, 'team', { who, user, text: text.slice(0, 160), voice: file ? Math.max(1, Math.round(dur)) : 0, kind }); return { ...m, id }; }
route('GET /api/team/chat', { see: true }, (cx) => {
  const a = +cx.q.get('after') || 0, t = Date.now(); if (cx.q.has('on')) on.set(cx.user.id, { n: cx.user.name, t }); for (const [k, v] of on) if (t - v.t > 15000) on.delete(k); const last = +cx.q.get('before') || 0;
  const L = last ? all('SELECT * FROM (SELECT * FROM tmsg WHERE id<? ORDER BY id DESC LIMIT 60) ORDER BY id', last) : all('SELECT * FROM (SELECT * FROM tmsg WHERE id>? ORDER BY id DESC LIMIT 80) ORDER BY id', a);
  return { t: now(), last: get('SELECT MAX(id) n FROM tmsg').n || 0, on: [...on].filter(([k]) => k !== cx.user.id).map(([, v]) => v.n), items: L.map((m) => view(m, cx.user.id)) };
});
route('POST /api/team/chat', { can: true, n: 0 }, (cx) => { const text = String(cx.body.text || '').trim().slice(0, 2000); if (!text) throw new Err(400, 'Ekri mesaj la'); limit('ekip' + cx.user.id, 60, 60); return view(say({ user: cx.user.id, who: cx.user.name, text }), cx.user.id); });
route('PUT /api/team/chat/voice', { can: true, n: 0, raw: 1 }, async (cx) => {
  limit('ekip' + cx.user.id, 60, 60); const tmp = path.join(RUN, 'vwa-' + crypto.randomBytes(8).toString('hex')), rel = `ekip/${crypto.randomBytes(10).toString('hex')}.m4a`, out = path.join(MEDIA, rel); await readRaw(cx.req, tmp, 12e6); fs.mkdirSync(DIR, { recursive: true });
  const r = await exec('ffmpeg', ['-y', '-v', 'error', '-protocol_whitelist', 'file', '-i', tmp, '-map', '0:a:0', '-t', '300', '-af', 'highpass=f=80,dynaudnorm=p=0.9', '-ac', '1', '-ar', '44100', '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', out], { timeout: 60000 }); fs.rmSync(tmp, { force: true });
  let d = 0; try { if (!r.code) d = (await probe(out)).duration; } catch { /* anba a */ } if (!(d > .4)) { fs.rmSync(out, { force: true }); throw new Err(400, 'Nou pa tande vwa nan anrejistreman an. Eseye ankò.'); } return view(say({ user: cx.user.id, who: cx.user.name, file: rel, dur: d }), cx.user.id);
});
const drop = (m) => { run('DELETE FROM tmsg WHERE id=?', m.id); if (m.file) fs.rm(path.join(MEDIA, m.file), { force: true }, () => {}); };
route('DELETE /api/team/chat/:id', { can: true, n: 0 }, (cx) => { const m = get('SELECT * FROM tmsg WHERE id=?', +cx.p.id); if (!m) throw new Err(404, 'Mesaj la pa egziste ankò'); if (m.user_id !== cx.user.id && !cx.user.admin) throw new Err(403, 'Wòl ou pa pèmèt sa'); drop(m); });
setInterval(() => { for (const m of all('SELECT * FROM tmsg WHERE t<?', now() - 90 * 86400)) drop(m); }, 6 * 3600e3).unref();
