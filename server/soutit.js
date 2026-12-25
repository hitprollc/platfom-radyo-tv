// Soutit otomatik: whisper.cpp koute videyo yo sou sèvè sa a menm, youn apre lòt, ak priyorite ki pi ba a pou live la pa soufri.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import os from 'node:os';
import { DATA, MEDIA, RUN } from './config.js';
import { all, get, run, insert, update, now, setting, log } from './db.js';
import { channel } from './channels.js';
import { route, Err, accel, send } from './http.js';
import { exec, onVod } from './media.js';
import { covers } from './radio.js';

const BIN = process.env.WHISPER_BIN || 'whisper-cli', VAD = process.env.WHISPER_VAD || '/usr/local/share/whisper/silero.bin';
const HOST = process.env.WHISPER_MODELS || 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main', DIR = path.join(DATA, 'models');
export const LANGS = { ht: 'Kreyòl ayisyen', fr: 'Français', en: 'English', es: 'Español' };
/** Chif kontwòl (sha) yo soti nan dokiman whisper.cpp v1.9.6 la. mb: gwosè fichye a; ram: memwa lib li bezwen. */
export const MODELS = {
  small: { file: 'ggml-small.bin', mb: 488, ram: 1.1, sha: '55356645c2b361a969dfd0ef2c5a50d530afd8d5' },
  turbo: { file: 'ggml-large-v3-turbo-q5_0.bin', mb: 574, ram: 1.7, sha: 'e050f7970618a659205450ad97eb95a18d69c9ee', noTr: true },
  large: { file: 'ggml-large-v3-q5_0.bin', mb: 1081, ram: 2.8, sha: 'e6e2ed78495d403bef4b7cff42ef4aaadcfea8de' },
};
const mfile = (id) => path.join(DIR, MODELS[id].file), has = (id) => !!MODELS[id] && fs.existsSync(mfile(id));
const active = () => { const m = setting('cc_model'); return has(m) ? m : Object.keys(MODELS).find(has); };

// ───────────── Tèks yo ─────────────
const p2 = (n, k = 2) => String(n).padStart(k, '0');
export const stamp = (s, sep = '.') => { const ms = Math.max(0, Math.round(s * 1000)); return `${p2(Math.floor(ms / 3600e3))}:${p2(Math.floor(ms / 60e3) % 60)}:${p2(Math.floor(ms / 1000) % 60)}${sep}${p2(ms % 1000, 3)}`; };
const vttText = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const toVtt = (L) => 'WEBVTT\n\n' + L.map((c) => `${stamp(c.a)} --> ${stamp(c.b)}\n${vttText(c.t)}\n`).join('\n');
export const toSrt = (L) => L.map((c, i) => `${i + 1}\r\n${stamp(c.a, ',')} --> ${stamp(c.b, ',')}\r\n${c.t.replace(/\n/g, '\r\n')}\r\n`).join('\r\n');
const sec = (s) => { const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/.exec(s); return m ? (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, '0') / 1000 : NaN; };
/** Li yon fichye SRT oswa VTT. */
export function parse(txt) {
  const L = [];
  for (const b of String(txt).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    const l = b.split('\n'), i = l.findIndex((x) => x.includes('-->')); if (i < 0) continue;
    const [a, z] = l[i].split('-->').map((x) => sec(x.trim().split(/\s/)[0])), t = l.slice(i + 1).join('\n').replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
    if (a >= 0 && z > a && t.trim()) L.push({ a, b: z, t });
  }
  return check(L);
}
/** Kenbe sèlman liy ki bon, nan lòd, san youn pa monte sou lòt. */
export function check(L) {
  if (!Array.isArray(L) || L.length > 20000) throw new Err(400, 'Soutit yo pa bon');
  const r = (n) => Math.round(n * 1000) / 1000, o = L.map((c) => ({ a: r(+c?.a), b: r(+c?.b), t: String(c?.t ?? '').replace(/[^\S\n]+/g, ' ').replace(/\n\s*/g, '\n').trim().slice(0, 500) })).filter((c) => c.t && c.a >= 0 && c.b > c.a && c.b < 360000).sort((x, y) => x.a - y.a);
  for (let i = 1; i < o.length; i++) if (o[i - 1].b > o[i].a) o[i - 1].b = Math.max(o[i - 1].a + .05, o[i].a);
  return o;
}
// Lè pa gen moun k ap pale, modèl la konn envante fraz li te aprann nan soutit fim. Nou retire yo, ak liy ki repete san rete.
const JUNK = /amara\.org|sous-titr(es|age) (réalisé|par |fait|st'|société radio)|subtitles? by|thanks? (you )?for watching|merci d'avoir regardé|gracias por ver/i;
export function clean(L) {
  const o = []; let n = 0;
  for (const c of L) {
    const t = c.t.replace(/[[(（*♪][^\])）*♪]*[\])）*♪]/g, ' ').replace(/[♪\ufffd]/g, '').replace(/\s+/g, ' ').trim(); if (!/[\p{L}\p{N}]/u.test(t) || JUNK.test(t)) continue;
    n = o.at(-1)?.t === t ? n + 1 : 0; if (n >= 2) continue; o.push({ ...c, t });
  }
  return check(o);
}
/** Yon moso son fini nan mitan yon fraz: retire dènye liy lan epi rekòmanse kote l te kòmanse. */
export function cut(L, len, last) { const z = L.at(-1); return !last && z && z.b > len - 2 && z.a > len / 2 ? [L.slice(0, -1), z.a] : [L, len]; }

// ───────────── Travay yo ─────────────
const CHUNK = 600; let busy = false, child = null, cur = null; const dl = { id: null, p: 0, err: '' };
process.on('exit', () => child?.kill('SIGKILL'));
const memFree = () => { try { return +/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1] / 1048576; } catch { return os.freemem() / 2 ** 30; } };
function whisper(args, onP) {
  return new Promise((res) => {
    const c = child = spawn('nice', ['-n', '19', BIN, ...args], { stdio: ['ignore', 'ignore', 'pipe'] }); let err = ''; c.stderr.on('data', (d) => { err = (err + d).slice(-3000); const p = [...String(d).matchAll(/progress =\s*(\d+)%/g)].at(-1); if (p) onP(Math.min(100, +p[1]) / 100); });
    c.on('error', (e) => { child = null; res({ code: -1, err: e.message }); }); c.on('close', (code) => { child = null; res({ code: code ?? -1, err }); });
  });
}
async function work(j) {
  const m = get('SELECT * FROM media WHERE id=?', j.media_id), id = active(), M = MODELS[id], wav = path.join(RUN, `cc-${j.id}.wav`), out = path.join(RUN, `cc-${j.id}`), alive = () => get('SELECT 1 FROM captions WHERE id=? AND status=?', j.id, 'work');
  cur = { id: j.id, p: 0 }; update('captions', j.id, { status: 'work', error: '', model: id });
  try {
    if (!m.has_audio) throw new Error('Videyo sa a pa gen son'); if (j.src !== j.lang && M.noTr) throw new Error('Modèl sa a pa ka tradui. Enstale yon lòt modèl pou vèsyon anglè a.');
    const mem = memFree(); if (mem < M.ram) throw new Error(`Pa gen ase memwa lib: li bezwen ${String(M.ram).replace('.', ',')} GB, gen ${mem.toFixed(1).replace('.', ',')} GB`);
    let L = JSON.parse(j.cues), at = j.pos;
    while (at < m.duration - .3) {
      const len = Math.min(CHUNK, m.duration - at), last = at + len >= m.duration - .3;
      const f = await exec('nice', ['-n', '19', 'ffmpeg', '-y', '-v', 'error', '-ss', String(at), '-t', String(len), '-i', path.join(MEDIA, m.file), '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav]); if (f.code) throw new Error('Nou pa ka li son an'); if (!alive()) return;
      fs.rmSync(out + '.json', { force: true });
      const r = await whisper(['-m', mfile(id), '-f', wav, '-l', j.src, ...(j.src !== j.lang ? ['-tr'] : []), '-t', String(Math.max(1, Math.ceil(os.availableParallelism() / 2))), '-ml', '84', '-sow', '-sns', '-mc', '64', ...(fs.existsSync(VAD) ? ['--vad', '-vm', VAD] : []), '-pp', '-oj', '-of', out], (p) => { cur.p = (at + p * len) / m.duration; });
      if (!alive()) return; if (r.code || !fs.existsSync(out + '.json')) throw new Error(r.code === -1 ? 'Motè soutit la kanpe. Souvan se memwa ki manke, oswa yon pwosesè ki twò ansyen (li dwe gen AVX2).' : 'Motè soutit la bay yon erè: ' + (r.err.trim().split('\n').at(-1) || r.code));
      const raw = JSON.parse(fs.readFileSync(out + '.json', 'utf8')).transcription.map((s) => ({ a: s.offsets.from / 1000, b: Math.min(len, s.offsets.to / 1000), t: s.text }));
      const [keep, step] = cut(raw.filter((c) => c.b > c.a), len, last); L = clean([...L, ...keep.map((c) => ({ ...c, a: c.a + at, b: c.b + at }))]); at = last ? m.duration : at + step;
      update('captions', j.id, { cues: JSON.stringify(L), pos: at }); cur.p = at / m.duration;
    }
    const c = channel(m.channel_id); update('captions', j.id, { status: 'ok', public: L.length && c.cfg.cc_public ? 1 : 0, updated: now() }); log('ENFO', 'soutit', `Soutit pare (${LANGS[j.lang]}, ${L.length} liy): ${m.title}`, m.channel_id);
  } catch (e) { if (alive()) { update('captions', j.id, { status: 'bad', error: e.message.slice(0, 200) }); log('ERÈ', 'soutit', `${m.title}: ${e.message}`, m.channel_id); } }
  finally { cur = null; for (const f of [wav, out + '.json']) fs.rmSync(f, { force: true }); }
}
export async function kick() {
  if (busy) return; busy = true;
  try { for (;;) { const j = active() && get(`SELECT * FROM captions WHERE status='wait' ORDER BY id LIMIT 1`); if (!j) break; await work(j); } } catch (e) { log('ERÈ', 'soutit', e.message); } finally { busy = false; }
}
/** Mete yon videyo nan fil la. src: lang moun yo pale; lang: lang soutit la. */
export function ask(mid, src, lang = src) {
  const o = get('SELECT id FROM captions WHERE media_id=? AND lang=?', mid, lang); if (o) drop(o.id);
  const id = insert('captions', { media_id: mid, src, lang, status: 'wait', created: now(), updated: now() }); kick(); return id;
}
function drop(id) { run('DELETE FROM captions WHERE id=?', id); if (cur?.id === id) child?.kill('SIGKILL'); }
onVod((m) => { const c = channel(m.channel_id); if (c.cfg.cc_auto && active() && m.has_audio && !get('SELECT 1 FROM captions WHERE media_id=?', m.id)) ask(m.id, c.cfg.cc_lang); });
export function resume() { run(`UPDATE captions SET status='wait' WHERE status='work'`); for (const f of fs.readdirSync(RUN)) if (/^cc-\d+\./.test(f)) fs.rmSync(path.join(RUN, f), { force: true }); kick(); }

// ───────────── Modèl yo ─────────────
export async function download(id, base = HOST) {
  const M = MODELS[id], out = mfile(id), tmp = out + '.pati'; fs.mkdirSync(DIR, { recursive: true }); Object.assign(dl, { id, p: 0, err: '' });
  try {
    const s = fs.statfsSync(DATA); if (s.bavail * s.bsize < M.mb * 1e6 + 1e9) throw new Error('Pa gen ase espas sou disk la');
    for (let k = 0; ; k++) {
      try {
        let n = fs.existsSync(tmp) ? fs.statSync(tmp).size : 0; const r = await fetch(`${base}/${M.file}`, n ? { headers: { range: `bytes=${n}-` } } : {});
        if (r.status !== 416) {
          if (!r.ok) throw new Error(`Sit modèl yo reponn ${r.status}`); if (n && r.status !== 206) n = 0; const total = n + (+r.headers.get('content-length') || M.mb * 1e6), fd = fs.openSync(tmp, n ? 'a' : 'w');
          try { for await (const d of r.body) { fs.writeSync(fd, d); n += d.length; dl.p = Math.min(1, n / total); if (n > M.mb * 1.2e6) throw new Error('Fichye a twò gwo'); } } finally { fs.closeSync(fd); }
        }
        const h = crypto.createHash('sha1'); for await (const d of fs.createReadStream(tmp)) h.update(d); if (h.digest('hex') !== M.sha) { fs.rmSync(tmp); throw new Error('Fichye a pa koresponn ak chif kontwòl la'); }
        fs.renameSync(tmp, out); break;
      } catch (e) { if (k >= 4) throw e; await new Promise((z) => setTimeout(z, 1000 * 2 ** k)); }
    }
    setting('cc_model', id); log('ENFO', 'soutit', 'Modèl soutit enstale: ' + id); dl.id = null; kick();
  } catch (e) { Object.assign(dl, { id: null, err: e.message === 'fetch failed' ? 'Nou pa ka rive sou sit modèl yo' : e.message }); log('ERÈ', 'soutit', 'Modèl la pa telechaje: ' + dl.err); }
}
const cores = os.availableParallelism(), ramGb = os.totalmem() / 2 ** 30;
const engine = () => ({ active: active() || null, loading: dl.id, p: dl.p, err: dl.err, cores, ram: ramGb, models: Object.entries(MODELS).map(([id, m]) => ({ id, mb: m.mb, ram: m.ram, tr: !m.noTr, on: has(id) })) });
const mod = (cx) => { if (!Object.hasOwn(MODELS, cx.p.id)) throw new Err(404, 'Modèl sa a pa egziste'); return cx.p.id; };
route('POST /api/soutit/model/:id', { admin: 1, n: 'enstale yon modèl soutit' }, (cx) => { const id = mod(cx); if (has(id)) { setting('cc_model', id); kick(); return; } if (dl.id) throw new Err(409, 'Yon modèl ap telechaje deja'); download(id); });
route('DELETE /api/soutit/model/:id', { admin: 1, n: 'efase yon modèl soutit' }, (cx) => { const id = mod(cx); if (cur && active() === id) throw new Err(409, 'Modèl la ap travay kounye a'); fs.rmSync(mfile(id), { force: true }); });

// ───────────── API ─────────────
const CH = (cx) => { const c = channel(cx.p.ch); if (c?.type !== 'tv') throw new Err(404, 'Chèn sa a pa egziste'); return c; };
const V = (c, id) => { const m = get('SELECT * FROM media WHERE id=? AND channel_id=? AND vod=1', +id, c.id); if (!m) throw new Err(404, 'Videyo a pa nan Videyo sou demann'); return m; };
import { jump } from './vodlwen.js';
const CAP = (cx) => { const r = get('SELECT s.*, m.title, m.duration, m.vod_file, m.vod_remote FROM captions s JOIN media m ON m.id=s.media_id WHERE s.id=? AND m.channel_id=?', +cx.p.id, CH(cx).id); if (!r) throw new Err(404, 'Soutit sa a pa egziste ankò'); return r; };
const lang = (v) => { if (!Object.hasOwn(LANGS, v)) throw new Err(400, 'Chwazi yon lang'); return v; };
route('GET /api/ch/:ch/captions', { see: ['vod'] }, (cx) => {
  const c = CH(cx), by = {}; for (const s of all(`SELECT s.id, s.media_id, s.src, s.lang, s.status, s.error, s.public, s.edited, s.pos, json_array_length(s.cues) n FROM captions s JOIN media m ON m.id=s.media_id WHERE m.channel_id=? ORDER BY s.id`, c.id)) (by[s.media_id] ||= []).push({ ...s, p: s.status === 'work' && cur?.id === s.id ? cur.p : 0 });
  return { engine: engine(), items: all('SELECT id, title, duration, thumb, created, has_audio, vod_file IS NOT NULL ready FROM media WHERE channel_id=? AND vod=1 ORDER BY id DESC', c.id).map((m) => ({ ...m, thumb: covers(m), caps: by[m.id] || [] })) };
});
route('POST /api/ch/:ch/captions', { can: ['vod'], n: 'mande soutit' }, (cx) => {
  const c = CH(cx), m = V(c, cx.body.media), l = lang(cx.body.lang); if (!active()) throw new Err(409, 'Enstale yon modèl anvan'); if (!m.has_audio) throw new Err(400, 'Videyo sa a pa gen son');
  if (cx.body.en && l !== 'en' && MODELS[active()].noTr) throw new Err(400, 'Modèl ki aktif la pa ka tradui an anglè'); ask(m.id, l); if (cx.body.en && l !== 'en') ask(m.id, l, 'en');
});
route('POST /api/ch/:ch/captions/import', { can: ['vod'], n: 'mete yon fichye soutit' }, (cx) => { const m = V(CH(cx), cx.body.media), l = lang(cx.body.lang), L = parse(cx.body.text || ''); if (!L.length) throw new Err(400, 'Nou pa jwenn soutit nan fichye a. Li dwe SRT oswa VTT.'); const o = get('SELECT id FROM captions WHERE media_id=? AND lang=?', m.id, l); if (o) drop(o.id); return { id: insert('captions', { media_id: m.id, src: l, lang: l, status: 'ok', cues: JSON.stringify(L), pos: m.duration, edited: 1, created: now(), updated: now() }), n: L.length }; });
route('GET /api/ch/:ch/captions/:id', { see: ['vod'] }, (cx) => { const { vod_file, vod_remote: _, ...r } = CAP(cx); return { ...r, ready: !!vod_file, cues: JSON.parse(r.cues) }; });
route('PATCH /api/ch/:ch/captions/:id', { can: ['vod'], n: 'korije yon soutit' }, (cx) => { const r = CAP(cx), b = cx.body, o = { updated: now() }; if (r.status !== 'ok') throw new Err(409, 'Soutit sa a poko pare'); if (b.cues !== undefined) { o.cues = JSON.stringify(check(b.cues)); o.edited = 1; } if (b.public !== undefined) o.public = b.public ? 1 : 0; update('captions', r.id, o); });
route('DELETE /api/ch/:ch/captions/:id', { can: ['vod'], n: 'efase yon soutit' }, (cx) => { drop(CAP(cx).id); });
route('GET /api/ch/:ch/captions/:id/video', { see: ['vod'] }, (cx) => { const r = CAP(cx); if (!r.vod_file) throw new Err(404, 'Videyo a poko pare'); if (!jump(cx.res, r)) accel(cx.res, r.vod_file, 'video/mp4'); return cx.res; });
route('GET /api/ch/:ch/captions/:id/file', { see: ['vod'] }, (cx) => { const r = CAP(cx), f = cx.q.get('f') === 'vtt' ? 'vtt' : 'srt', L = JSON.parse(r.cues); cx.res.setHeader('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${r.title}.${r.lang}.${f}`)}`); send(cx.res, 200, f === 'vtt' ? toVtt(L) : toSrt(L), f === 'vtt' ? 'text/vtt; charset=utf-8' : 'application/x-subrip; charset=utf-8'); return cx.res; });

/** Pou player piblik la. */
export const publicCaps = (mid) => all(`SELECT lang, updated FROM captions WHERE media_id=? AND status='ok' AND public=1 ORDER BY id`, mid).map((s) => ({ lang: s.lang, name: LANGS[s.lang], url: `/vod/${mid}/${s.lang}.vtt?v=${s.updated}` }));
export const publicVtt = (mid, l) => { const r = get(`SELECT cues FROM captions WHERE media_id=? AND lang=? AND status='ok' AND public=1`, mid, l); return r && toVtt(JSON.parse(r.cues)); };
/** Koute yon ti anrejistreman kout (kòmand vwa) epi bay tèks la. non: non chèn yo, pou motè a ekri yo byen. */
export async function hear(wav, lang, non = '') {
  const id = active(); if (!id) throw new Err(409, 'Pou kòmand vwa, enstale yon modèl soutit nan panel la anvan. Ou ka ekri kòmand lan tou.'); if (memFree() < MODELS[id].ram) throw new Err(503, 'Sèvè a pa gen ase memwa lib pou koute vwa a kounye a');
  const out = wav.replace(/\.wav$/, ''), r = await exec(BIN, ['-m', mfile(id), '-f', wav, '-l', lang, '-t', String(Math.max(1, os.availableParallelism() - 1)), '-sns', '-oj', '-of', out, ...(non ? ['--prompt', non.slice(0, 300)] : [])], { timeout: 60000 }); let L = []; try { L = JSON.parse(fs.readFileSync(out + '.json', 'utf8')).transcription.map((s) => ({ a: s.offsets.from / 1000, b: s.offsets.to / 1000 + .01, t: s.text })); } catch { /* anba a */ } fs.rmSync(out + '.json', { force: true });
  if (r.code) throw new Err(500, 'Motè vwa a pa mache'); return clean(L).map((c) => c.t).join(' ').trim();
}
