// Banyè sou ekran an: dènye nouvèl ak imaj sponsò. Yo parèt sou siyal la san motè a pa rekòmanse.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { MEDIA, RUN, FONT } from './config.js';
import { all, get, insert, update, run, now, log } from './db.js';
import { channel } from './channels.js';
import { route, Err, accel, readRaw } from './http.js';
import { exec } from './media.js';
import * as tv from './tv.js';
import * as aud from './audience.js';

/** Chèn ki gen yon mesaj ijans sou ekran an: anyen pa ka ranplase l. */
export const locked = new Set();
const on = new Map(); // chèn → { id, until }
const box = (s) => `fontfile=${FONT}:expansion=none:${s}`;
/** Desine banyè a yon fwa, nan gwosè egzak ekran an. Motè a kole l sou chak imaj. */
async function render(c, b, W, H) {
  const acc = tv.accent().slice(1), sig = crypto.createHash('md5').update(JSON.stringify([b.kind, b.label, b.body, b.image, b.pos, b.size, W, H, acc, c.cfg.name_on])).digest('hex').slice(0, 12), out = path.join(RUN, `banye-${b.id}-${sig}`), e = (n) => Math.round(n / 2) * 2;
  if (!fs.existsSync(out + '.json')) {
    for (const f of fs.readdirSync(RUN)) if (f.startsWith(`banye-${b.id}-`)) fs.rmSync(path.join(RUN, f), { force: true });
    let w, h, x, y, r;
    if (b.kind === 'flash') {
      // De ranje: etikèt la anlè sou koulè chèn nan, tèks la anba. Tèks long vin pi piti pou l antre.
      const lh = e(H * .062), bh = e(H * .1), f1 = Math.round(H * .034), t1 = path.join(RUN, `banye-${b.id}-a.txt`), t2 = path.join(RUN, `banye-${b.id}-b.txt`); fs.writeFileSync(t1, b.label || ' '); fs.writeFileSync(t2, b.body || ' ');
      const f2 = Math.max(Math.round(H * .024), Math.min(Math.round(H * .046), Math.floor(W * .9 / (Math.max(1, [...b.body].length) * .62)))); w = W; h = lh + bh; x = 0; y = e(H * (c.cfg.name_on ? .65 : .76)); const lw = e(Math.min(W * .9, [...b.label].length * f1 * .72 + H * .06));
      r = await exec('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=black@0:s=${w}x${h},format=rgba`, '-vf', `drawbox=x=0:y=${lh}:w=iw:h=${bh}:color=0x10141c@0.94:t=fill:replace=1,drawbox=x=0:y=0:w=${lw}:h=${lh}:color=0x${acc}:t=fill:replace=1,drawtext=${box(`textfile=${t1}:fontcolor=white:fontsize=${f1}:x=${Math.round(H * .03)}:y=(${lh}-lh)/2`)},drawtext=${box(`textfile=${t2}:fontcolor=white:fontsize=${f2}:x=${Math.round(H * .03)}:y=${lh}+(${bh}-lh)/2`)},format=yuva420p`, '-frames:v', '1', '-f', 'rawvideo', out + '.yuv']); for (const f of [t1, t2]) fs.rmSync(f, { force: true });
    } else {
      const f = path.join(MEDIA, b.image), p = JSON.parse((await exec('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', f])).out || '{}').streams?.[0]; if (!p) throw new Error('Imaj la pa ka li');
      const k = Math.min(W * b.size / 100 / p.width, H * .9 / p.height); w = Math.max(2, e(p.width * k)); h = Math.max(2, e(p.height * k)); const m = e(H * .05); x = b.pos[1] === 'l' ? m : b.pos[1] === 'r' ? W - w - m : e((W - w) / 2); y = b.pos[0] === 't' ? m : H - h - m; x = Math.max(0, x); y = Math.max(0, y);
      r = await exec('ffmpeg', ['-y', '-v', 'error', '-i', f, '-vf', `scale=${w}:${h}:flags=lanczos,format=yuva420p`, '-frames:v', '1', '-f', 'rawvideo', out + '.yuv']);
    }
    if (r.code) throw new Error('Banyè a pa ka desine'); fs.writeFileSync(out + '.json', JSON.stringify({ w, h, x, y }));
  }
  return { file: out + '.yuv', ...JSON.parse(fs.readFileSync(out + '.json', 'utf8')) };
}
export async function show(c, b) {
  const g = tv.state(c.id).cfg; if (!g || !c.enabled) throw new Err(409, 'Chèn nan pa limen'); if (locked.has(c.id)) throw new Err(409, 'Gen yon mesaj ijans sou ekran an'); const r = await render(c, b, g.W, g.H), n = aud.countOf(c.id), t = now();
  tv.tell(c.id, { do: 'banye', on: r, secs: b.secs, slide: b.kind === 'flash' ? 'l' : 'f' }); on.set(c.id, { id: b.id, until: b.secs ? t + b.secs : Infinity }); update('banners', b.id, { shown: b.shown + 1, seen: b.seen + n, last: t }); log('ENFO', 'banyè', `Sou ekran: ${b.name} (${n} moun)`, c.id);
}
export function hide(id) { tv.tell(id, { do: 'banye', on: null }); on.delete(+id); }
setInterval(async () => {
  const t = now(); for (const [k, o] of on) if (o.until <= t) on.delete(k);
  for (const b of all('SELECT * FROM banners WHERE enabled=1 AND every>0 AND secs>0')) { if (on.has(b.channel_id) || t - (b.last || b.created) < b.every * 60) continue; const c = channel(b.channel_id); if (c.enabled) await show(c, b).catch(() => {}); }
}, 3000).unref();

const CH = (cx) => { const c = channel(cx.p.ch); if (c?.type !== 'tv') throw new Err(404, 'Chèn sa a pa egziste'); return c; }, B = (cx) => { const c = CH(cx), b = get('SELECT * FROM banners WHERE id=? AND channel_id=?', +cx.p.id, c.id); if (!b) throw new Err(404, 'Banyè a pa egziste ankò'); return [c, b]; };
const clean = (v, o = {}) => {
  const s = (k, n) => String(v[k] ?? o[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, n), i = (k, d, a, z) => { const n = Math.round(Number(v[k] ?? o[k] ?? d)); if (!(n >= a && n <= z)) throw new Err(400, `Chif la dwe ant ${a} ak ${z}`); return n; }, r = { name: s('name', 80), kind: (v.kind ?? o.kind) === 'image' ? 'image' : 'flash', label: s('label', 40), body: s('body', 160), pos: ['tl', 'tr', 'tc', 'bl', 'br', 'bc'].includes(v.pos ?? o.pos) ? v.pos ?? o.pos : 'bc', size: i('size', 60, 5, 100), secs: i('secs', 15, 0, 3600), every: i('every', 0, 0, 1440), enabled: (v.enabled ?? o.enabled ?? 1) ? 1 : 0 };
  if (!r.name) throw new Err(400, 'Mete yon non'); if (r.kind === 'flash' && !r.body) throw new Err(400, 'Ekri tèks la'); if (r.every && !r.secs) throw new Err(400, 'Yon banyè otomatik bezwen yon dire'); return r;
};
route('GET /api/ch/:ch/banners', { see: ['grafik', 'pib', 'live'] }, (cx) => { const c = CH(cx), o = on.get(c.id); return all('SELECT * FROM banners WHERE channel_id=? ORDER BY id DESC', c.id).map((b) => ({ ...b, image: b.image ? `/api/ch/${c.id}/banners/${b.id}/image?v=${path.basename(b.image).slice(0, 8)}` : null, on: o?.id === b.id })); });
route('POST /api/ch/:ch/banners', { can: ['grafik', 'pib'], n: 'kreye yon banyè' }, (cx) => ({ id: insert('banners', { channel_id: CH(cx).id, ...clean(cx.body), created: now() }) }));
route('PATCH /api/ch/:ch/banners/:id', { can: ['grafik', 'pib'], n: 'modifye yon banyè' }, (cx) => { const [, b] = B(cx); update('banners', b.id, clean(cx.body, b)); });
route('DELETE /api/ch/:ch/banners/:id', { can: ['grafik', 'pib'], n: 'efase yon banyè' }, (cx) => { const [c, b] = B(cx); if (on.get(c.id)?.id === b.id) hide(c.id); run('DELETE FROM banners WHERE id=?', b.id); if (b.image) fs.rmSync(path.join(MEDIA, b.image), { force: true }); });
route('PUT /api/ch/:ch/banners/:id/image', { can: ['grafik', 'pib'], n: 'chanje imaj yon banyè', raw: 1 }, async (cx) => {
  const [c, b] = B(cx), tmp = path.join(RUN, 'up-' + crypto.randomBytes(8).toString('hex')), rel = `${c.id}/${crypto.randomBytes(8).toString('hex')}.png`; await readRaw(cx.req, tmp, 15e6); fs.mkdirSync(path.join(MEDIA, String(c.id)), { recursive: true });
  const r = await exec('ffmpeg', ['-y', '-v', 'error', '-protocol_whitelist', 'file', '-i', tmp, '-frames:v', '1', '-vf', 'scale=1920:1080:force_original_aspect_ratio=decrease,format=rgba', path.join(MEDIA, rel)], { timeout: 30000 }); fs.rmSync(tmp, { force: true }); if (r.code) throw new Err(400, 'Imaj la pa rekonèt. Eseye yon PNG oswa JPG.');
  if (b.image) fs.rmSync(path.join(MEDIA, b.image), { force: true }); update('banners', b.id, { image: rel });
});
route('GET /api/ch/:ch/banners/:id/image', { see: ['grafik', 'pib', 'live'] }, (cx) => { const [, b] = B(cx); if (!b.image) throw new Err(404, 'Pa jwenn'); accel(cx.res, b.image, 'image/png'); return cx.res; });
route('POST /api/ch/:ch/banners/:id/show', { can: ['grafik', 'pib', 'live'], n: 'montre yon banyè' }, async (cx) => { const [c, b] = B(cx); if (b.kind === 'image' && !b.image) throw new Err(400, 'Mete yon imaj anvan'); try { await show(c, b); } catch (e) { throw e.status ? e : new Err(400, e.message); } });
route('POST /api/ch/:ch/banners/hide', { can: ['grafik', 'pib', 'live'], n: 'retire banyè a' }, (cx) => { const c = CH(cx); if (locked.has(c.id)) throw new Err(409, 'Gen yon mesaj ijans sou ekran an'); hide(c.id); });
