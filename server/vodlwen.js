// Videyo sou demann yo sou yon sèvis S3 (STRG, Backblaze, R2...): moun yo gade yo dirèkteman la, san yo pa pase sou sèvè a.
// Orijinal la rete isit la, kidonk nou ka toujou refè yon videyo si sèvis la chanje.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { MEDIA } from './config.js';
import { all, get, run, update, setting, log } from './db.js';
import { route } from './http.js';
import { kick, onRemove } from './media.js';
import * as s3 from './deyo.js';

const on = () => { const c = s3.conf(); return c?.vod ? c : null; }, S = { p: 0, id: 0, err: '', wait: 0 };
/** Lyen an bon pou 6 èdtan, epi li pa chanje pandan yon èdtan: konsa navigatè a ka kenbe sa li deja telechaje. */
export const link = (m) => { const c = s3.conf(); if (!c || !m.vod_remote) return null; return s3.presign(c, m.vod_remote, 6 * 3600, new Date(Math.floor(Date.now() / 3600e3) * 3600e3)); };
/** Voye navigatè a sou sèvis la. */
export function jump(res, m) { const u = link(m); if (!u) return false; res.writeHead(302, { location: u, 'cache-control': 'private, max-age=600', 'referrer-policy': 'no-referrer' }); res.end(); return true; }
/** Adrès sèvis la, pou paj yo gen dwa jwe videyo ki sòti la. */
export const origin = () => { const c = on() || (get(`SELECT 1 FROM media WHERE vod_remote<>'' LIMIT 1`) && s3.conf()); try { return c ? ' ' + new URL(c.endpoint).origin : ''; } catch { return ''; } };

let busy = false;
export async function step() {
  const c = on(); if (busy || !c || Date.now() < S.wait) return; const m = get(`SELECT * FROM media WHERE vod=1 AND vod_file IS NOT NULL AND vod_remote='' ORDER BY id LIMIT 1`); if (!m) { S.id = 0; return; } busy = true; Object.assign(S, { id: m.id, p: 0 });
  const f = path.join(MEDIA, m.vod_file), key = `${s3.pre(c)}vod/${m.id}-${crypto.randomBytes(8).toString('hex')}.mp4`;
  try {
    if (!fs.existsSync(f)) { update('media', m.id, { vod_file: null }); kick(); return; }
    const z = fs.statSync(f).size; let n = 0; await s3.put({ ...c, ctype: 'video/mp4' }, key, f, (b) => { n += b; S.p = n / z; });
    if ((await s3.size(c, key)) !== z) throw new Error('Videyo a pa rive antye sou sèvis la');
    // Pandan voye a, moun nan ka efase videyo a oswa chanje sèvis la.
    if (on()?.bucket !== c.bucket || on()?.endpoint !== c.endpoint || !get('SELECT 1 FROM media WHERE id=? AND vod_file=?', m.id, m.vod_file)) { await s3.del(c, key).catch(() => {}); return; }
    update('media', m.id, { vod_remote: key }); fs.rmSync(f, { force: true }); S.err = ''; log('ENFO', 'vod', `${m.title} sou sèvis deyò a`, m.channel_id);
  } catch (e) { S.err = e.message; S.wait = Date.now() + 300e3; log('ERÈ', 'vod', `${m.title}: ${e.message}. Nou eseye ankò nan 5 minit.`, m.channel_id); } finally { busy = false; }
  setTimeout(() => step().catch(() => {}), 50).unref();
}
setInterval(() => step().catch(() => { busy = false; }), 5000).unref();
onRemove((m) => { const c = s3.conf(); if (c && m.vod_remote) s3.del(c, m.vod_remote).catch((e) => log('AVÈTI', 'vod', `${m.title} rete sou sèvis deyò a: ${e.message}`)); });
/** Sèvis la chanje oswa etenn: videyo yo refèt isit la depi orijinal yo. */
s3.onChange((old, now) => { S.wait = 0; const same = now?.vod && old?.endpoint === now.endpoint && old?.bucket === now.bucket; if (same) return; const L = all(`SELECT id, vod_remote FROM media WHERE vod_remote<>''`); run(`UPDATE media SET vod_remote='', vod_file=NULL WHERE vod_remote<>''`); if (L.length) kick(); (async () => { if (old?.bucket) for (const m of L) await s3.del(old, m.vod_remote).catch(() => {}); })(); });
route('GET /api/deyo/vod', { role: 'admin' }, () => { const n = get(`SELECT COUNT(*) n, COALESCE(SUM(vod_remote<>''),0) r FROM media WHERE vod=1 AND status='ok'`); return { on: !!on(), all: n.n, remote: n.r, p: busy ? S.p : null, title: busy ? get('SELECT title FROM media WHERE id=?', S.id)?.title : '', err: S.err }; });
