// Retou dèyè nan live la: nou kenbe dènye èdtan yo sou disk, nan pi bon kalite a, apa de siyal dirèk la.
// Lis siyal dirèk la rete kout pou tout moun; sèlman moun ki retounen dèyè chaje lis long lan.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './config.js';
import { channels } from './channels.js';
import { log } from './db.js';
import * as tv from './tv.js';

export const DIR = path.join(DATA, 'retou'); fs.mkdirSync(DIR, { recursive: true });
const S = new Map(), home = (id) => path.join(DIR, String(id));
const state = (id) => { let s = S.get(id); if (!s) { s = { L: [], seq: 0 }; try { s = JSON.parse(fs.readFileSync(path.join(home(id), 'lis.json'), 'utf8')); s.L = s.L.filter((x) => fs.existsSync(path.join(home(id), x.f))); if (s.L.length) s.gap = true; } catch { /* premye fwa */ } S.set(id, s); } return s; };
/** Li yon lis HLS: non, dire ak lè chak moso. */
export function parse(txt) { const L = []; let d = 0, t = 0, x = false; for (const l of txt.split('\n')) { if (l.startsWith('#EXTINF:')) d = parseFloat(l.slice(8)); else if (l.startsWith('#EXT-X-PROGRAM-DATE-TIME:')) t = Date.parse(l.slice(25)) / 1000; else if (l === '#EXT-X-DISCONTINUITY') x = true; else if (l && l[0] !== '#') { L.push({ f: l.trim(), d, t, x }); t = t ? t + d : 0; x = false; } } return L; }
export function sweep(id, src, hours) {
  const s = state(id), dir = home(id); let txt; try { txt = fs.readFileSync(path.join(src, 'index.m3u8'), 'utf8'); } catch { return; }
  const have = new Set(s.L.slice(-40).map((x) => x.f)); let add = 0; fs.mkdirSync(dir, { recursive: true });
  for (const m of parse(txt)) { if (have.has(m.f) || (s.L.length && m.t && m.t <= s.L.at(-1).t)) continue; try { fs.copyFileSync(path.join(src, m.f), path.join(dir, m.f)); } catch { continue; } if (s.gap) { m.x = true; s.gap = false; } s.L.push(m); add++; }
  if (!add) return; const min = s.L.at(-1).t - hours * 3600; while (s.L.length && s.L[0].t < min) { const o = s.L.shift(); if (o.x) s.dseq = (s.dseq || 0) + 1; s.seq++; fs.rm(path.join(dir, o.f), { force: true }, () => {}); }
  fs.writeFileSync(path.join(dir, 'lis.json'), JSON.stringify(s));
}
export function drop(id) { S.delete(id); fs.rmSync(home(id), { recursive: true, force: true }); }
/** Lis pou player a: tout fennèt la, ak yon siy pou l pa sispann tann nouvo moso. */
export function playlist(id) { const s = state(id); if (s.L.length < 3) return null; return `#EXTM3U\n#EXT-X-VERSION:6\n#EXT-X-TARGETDURATION:${Math.ceil(Math.max(...s.L.map((x) => x.d)))}\n#EXT-X-MEDIA-SEQUENCE:${s.seq}\n#EXT-X-DISCONTINUITY-SEQUENCE:${s.dseq || 0}\n#EXT-X-INDEPENDENT-SEGMENTS\n${s.L.map((x) => `${x.x ? '#EXT-X-DISCONTINUITY\n' : ''}#EXT-X-PROGRAM-DATE-TIME:${new Date(x.t * 1000).toISOString()}\n#EXTINF:${x.d.toFixed(6)},\n/retou/${id}/${x.f}`).join('\n')}\n`; }
export const span = (id) => { const s = state(id); return s.L.length < 3 ? 0 : Math.round(s.L.reduce((a, x) => a + x.d, 0)); };
/** Dènye segonn yo kòm yon lis fichye, pou fè yon klip. */
export function last(id, sec) { const s = state(id), L = []; let n = 0; for (let i = s.L.length - 1; i >= 0 && n < sec; i--) { L.unshift(path.join(home(id), s.L[i].f)); n += s.L[i].d; } return L; }
let bad = 0;
setInterval(() => { for (const c of channels('tv')) { if (!c.cfg.retou) { if (S.has(c.id) || fs.existsSync(home(c.id))) drop(c.id); continue; } const o = tv.state(c.id).cfg?.outs[0]; if (!c.enabled || !o) continue; try { sweep(c.id, path.join(tv.dir(c), o.name), c.cfg.retou); } catch (e) { if (Date.now() - bad > 600e3) { bad = Date.now(); log('ERÈ', 'retou', e.message, c.id); } } } }, 2000).unref();
