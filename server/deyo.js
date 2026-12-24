// Kopi deyò sèvè a, sou nenpòt sèvis S3 (Backblaze, Cloudflare R2, Wasabi, AWS, MinIO...).
// Kopi reglaj yo ak fichye medya yo ale nan menm bokit la. Yon fichye medya pa janm chanje, kidonk li monte yon sèl fwa.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { pipeline } from 'node:stream/promises';
import { BACKUPS, DATA, MEDIA } from './config.js';
import { all, now, setting, log } from './db.js';
import { route, Err } from './http.js';
import * as backup from './backup.js';
import { fire } from './hooks.js';
import { files as makFiles } from './mak.js';

const hex = (s) => crypto.createHash('sha256').update(s).digest('hex'), mac = (k, s) => crypto.createHmac('sha256', k).update(s).digest(), enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
/** Siyati AWS v4. */
export function sign(c, method, url, headers = {}, t = new Date()) {
  const d = t.toISOString().replace(/[-:]|\.\d{3}/g, ''), day = d.slice(0, 8), scope = `${day}/${c.region}/s3/aws4_request`, H = { ...headers, host: url.host, 'x-amz-date': d, 'x-amz-content-sha256': headers['x-amz-content-sha256'] || 'UNSIGNED-PAYLOAD' }, names = Object.keys(H).sort();
  const q = [...url.searchParams].map(([k, v]) => `${enc(k)}=${enc(v)}`).sort().join('&'), canon = [method, url.pathname, q, ...names.map((n) => `${n}:${String(H[n]).trim()}`), '', names.join(';'), H['x-amz-content-sha256']].join('\n');
  const key = ['s3', 'aws4_request'].reduce(mac, mac(mac('AWS4' + c.secret, day), c.region)), sig = mac(key, ['AWS4-HMAC-SHA256', d, scope, hex(canon)].join('\n')).toString('hex');
  return { ...H, authorization: `AWS4-HMAC-SHA256 Credential=${c.key}/${scope}, SignedHeaders=${names.join(';')}, Signature=${sig}` };
}
/** Lyen ki siyen: nenpòt navigatè ka li fichye a jiskaske lè a pase. */
export function presign(c, key, secs, t = new Date(), at) {
  const u = new URL(at || c.endpoint); if (!at) u.pathname = `/${enc(c.bucket)}/${key.split('/').map(enc).join('/')}`; const d = t.toISOString().replace(/[-:]|\.\d{3}/g, ''), day = d.slice(0, 8), scope = `${day}/${c.region}/s3/aws4_request`;
  const q = Object.entries({ 'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${c.key}/${scope}`, 'X-Amz-Date': d, 'X-Amz-Expires': secs, 'X-Amz-SignedHeaders': 'host' }).map(([k, v]) => `${enc(k)}=${enc(String(v))}`).sort().join('&'), canon = ['GET', u.pathname, q, 'host:' + u.host, '', 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  return `${u.origin}${u.pathname}?${q}&X-Amz-Signature=${mac(['s3', 'aws4_request'].reduce(mac, mac(mac('AWS4' + c.secret, day), c.region)), ['AWS4-HMAC-SHA256', d, scope, hex(canon)].join('\n')).toString('hex')}`;
}
const tag = (x, n) => new RegExp(`<${n}>([^<]*)</${n}>`).exec(x)?.[1]?.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const WHY = { SignatureDoesNotMatch: 'Kle sekrè a pa bon', InvalidAccessKeyId: 'Kle aksè a pa bon', AccessDenied: 'Kle a pa gen dwa sou bokit sa a', NoSuchBucket: 'Bokit la pa egziste' };
/** body: Buffer, oswa { file, from, len }. Repons lan se yon stream. */
function call(c, method, key, q = {}, body, tries = 4) {
  const u = new URL(c.endpoint); u.pathname = `/${enc(c.bucket)}${key ? '/' + key.split('/').map(enc).join('/') : ''}`; for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  const len = body?.file ? body.len : body ? body.length : 0;
  return new Promise((ok, no) => {
    const url = new URL(u); url.search = [...u.searchParams].map(([k, v]) => `${enc(k)}=${enc(v)}`).join('&');
    const r = (url.protocol === 'https:' ? https : http).request(url, { method, headers: { ...sign(c, method, url, c.ctype && ((method === 'PUT' && !q.uploadId) || 'uploads' in q) ? { 'content-type': c.ctype } : {}), ...(['PUT', 'POST'].includes(method) && { 'content-length': len }) } }, async (s) => {
      if (s.statusCode < 300) return ok(s); const t = await s.toArray().then((a) => Buffer.concat(a).toString()).catch(() => ''), code = tag(t, 'Code'); no(Object.assign(new Error(WHY[code] || (s.statusCode === 404 ? 'Pa jwenn sou sèvis la' : `Sèvis la reponn ${s.statusCode}${code ? ' ' + code : ''}`)), { http: s.statusCode, code }));
    });
    r.setTimeout(60000, () => r.destroy(new Error('Sèvis la pa reponn'))); r.on('error', no); if (body?.file) { const f = fs.createReadStream(body.file, { start: body.from, end: body.from + body.len - 1 }); f.on('error', (e) => r.destroy(e)); f.pipe(r); } else r.end(body);
  }).catch(async (e) => { if (tries > 1 && (!e.http || e.http >= 500 || e.http === 429) && !['ENOTFOUND', 'ECONNREFUSED', 'ENOENT'].includes(e.code)) { await new Promise((z) => setTimeout(z, 1000 * 3 ** (4 - tries))); return call(c, method, key, q, body, tries - 1); } if (e.code === 'ENOTFOUND' || e.code === 'ECONNREFUSED') e.message = 'Nou pa jwenn sèvis la nan adrès sa a'; throw e; });
}
const text = async (s) => Buffer.concat(await s.toArray()).toString();
export async function list(c, prefix) {
  const L = []; let t; do { const x = await text(await call(c, 'GET', '', { 'list-type': '2', prefix, ...(t && { 'continuation-token': t }) })); for (const m of x.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) L.push({ key: tag(m[1], 'Key'), size: +tag(m[1], 'Size'), t: Date.parse(tag(m[1], 'LastModified')) / 1000 }); t = tag(x, 'IsTruncated') === 'true' && tag(x, 'NextContinuationToken'); } while (t); return L;
}
export const del = async (c, key) => { (await call(c, 'DELETE', key)).resume(); };
export const size = async (c, key) => (await list(c, key)).find((o) => o.key === key)?.size;
export const PART = { size: 64 * 2 ** 20 };
export async function put(c, key, file, onB = () => {}) {
  const size = fs.statSync(file).size; if (size <= PART.size) { (await call(c, 'PUT', key, {}, size ? { file, from: 0, len: size } : Buffer.alloc(0))).resume(); return onB(size); }
  const step = Math.max(PART.size, Math.ceil(size / 9000)), id = tag(await text(await call(c, 'POST', key, { uploads: '' })), 'UploadId');
  try {
    const E = []; for (let at = 0, n = 1; at < size; at += step, n++) { const len = Math.min(step, size - at), r = await call(c, 'PUT', key, { partNumber: n, uploadId: id }, { file, from: at, len }); r.resume(); E.push(`<Part><PartNumber>${n}</PartNumber><ETag>${r.headers.etag.replace(/"/g, '&quot;')}</ETag></Part>`); onB(len); }
    const x = await text(await call(c, 'POST', key, { uploadId: id }, Buffer.from(`<CompleteMultipartUpload>${E.join('')}</CompleteMultipartUpload>`))); if (/<Error>/.test(x)) throw new Error('Sèvis la pa rive kole moso fichye yo');
  } catch (e) { await call(c, 'DELETE', key, { uploadId: id }, undefined, 1).then((r) => r.resume()).catch(() => {}); throw e; }
}
export async function fetchTo(c, key, file) { const tmp = file + '.pati', r = await call(c, 'GET', key), n = +r.headers['content-length']; try { await pipeline(r, fs.createWriteStream(tmp, { mode: 0o600 })); if (fs.statSync(tmp).size !== n) throw new Error('Fichye a rive koupe'); fs.renameSync(tmp, file); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; } }

// ───────────── Travay la ─────────────
export const conf = () => { const c = setting('s3'); return c?.bucket ? c : null; }, S = { busy: '', p: 0, err: '' };
const chg = []; export const onChange = (fn) => chg.push(fn);
export const pre = (c) => (c.prefix ? c.prefix + '/' : ''); const localMedia = () => all(`SELECT file, thumb, CASE WHEN vod_remote<>'' THEN NULL ELSE vod_file END vod_file FROM media UNION ALL SELECT logo, NULL, NULL FROM channels UNION ALL SELECT image, file, NULL FROM (SELECT image, NULL file FROM banners UNION ALL SELECT NULL, file FROM voices UNION ALL SELECT photo, NULL FROM djs)`).flatMap((m) => [m.file, m.thumb, m.vod_file]).filter(Boolean).concat(makFiles());
async function job(name, fn) { if (S.busy) throw new Err(409, 'Yon kopi ap fèt deja'); Object.assign(S, { busy: name, p: 0, err: '' }); try { const r = await fn(conf()); return r; } catch (e) { S.err = e.message; log('ERÈ', 'kopi', 'Kopi deyò a: ' + e.message); fire(null, 'backup', { on: false, offsite: true, error: e.message }); throw e; } finally { S.busy = ''; } }
export const send = () => job('voye', async (c) => {
  const P = pre(c), dbs = await list(c, P + 'reglaj/'), last = backup.list()[0], keep = setting('bk_keep') || 14;
  if (last && !dbs.some((o) => o.key.endsWith('/' + last.file) && o.size === last.size)) { await put(c, `${P}reglaj/${last.file}`, path.join(BACKUPS, last.file)); dbs.push({ key: `${P}reglaj/${last.file}` }); }
  for (const o of dbs.sort((a, b) => (a.key < b.key ? 1 : -1)).slice(keep)) (await call(c, 'DELETE', o.key)).resume();
  let sent = 0;
  if (c.media) {
    const R = new Map((await list(c, P + 'medya/')).map((o) => [o.key.slice(P.length + 6), o.size])), L = localMedia(), need = []; let tot = 0;
    for (const f of L) { let z; try { z = fs.statSync(path.join(MEDIA, f)).size; } catch { continue; } if (R.get(f) !== z) { need.push(f); tot += z; } }
    let done = 0; for (const f of need) { if (!fs.existsSync(path.join(MEDIA, f))) continue; await put(c, `${P}medya/${f}`, path.join(MEDIA, f), (n) => { done += n; S.p = done / tot; }); sent++; }
    // Yon fichye ki efase isit la rete deyò a osi lontan ke yon kopi reglaj ka bezwen l.
    const H = new Set(L), gone = setting('s3_gone') || {}, t = now(), days = (setting('bk_every') === 'semen' ? 7 : 1) * keep, G = {}; for (const f of R.keys()) if (!H.has(f)) { G[f] = gone[f] || t; if (t - G[f] > days * 86400) { (await call(c, 'DELETE', `${P}medya/${f}`)).resume(); delete G[f]; } } setting('s3_gone', G);
  }
  setting('s3_last', now()); log('ENFO', 'kopi', `Kopi deyò a fini: ${sent} fichye medya voye`);
});
export const pull = () => job('rale', async (c) => {
  const P = pre(c), H = new Set((await list(c, P + 'medya/')).map((o) => o.key.slice(P.length + 6))), L = localMedia().filter((f) => H.has(f) && !fs.existsSync(path.join(MEDIA, f))); let i = 0;
  for (const f of L) { const p = path.resolve(MEDIA, f); if (!p.startsWith(MEDIA + path.sep)) continue; fs.mkdirSync(path.dirname(p), { recursive: true }); await fetchTo(c, `${P}medya/${f}`, p); S.p = ++i / L.length; } log('ENFO', 'kopi', `${i} fichye medya remete`); return i;
});
const FLAG = path.join(DATA, 'rale-medya');
/** Apre yon kopi remete sou yon nouvo sèvè, medya ki manke yo tounen pou kont yo. */
export function resume() {
  if (!fs.existsSync(FLAG)) return;
  try { setting('s3', JSON.parse(fs.readFileSync(FLAG, 'utf8'))); } catch { return fs.rmSync(FLAG, { force: true }); }
  pull().then(() => fs.rmSync(FLAG, { force: true })).catch(() => {}); // si sa echwe, nou eseye ankò nan pwochen demaraj la
}
backup.afterAuto(() => { if (conf()?.on) send().catch(() => {}); });

// ───────────── API ─────────────
const A = { admin: 1 }, bad = (e) => { throw e.status ? e : new Err(400, e.message); }, must = () => { const c = conf(); if (!c) throw new Err(409, 'Mete enfòmasyon sèvis la anvan'); return c; };
route('GET /api/deyo', A, () => { const { secret, ...c } = setting('s3') || { on: true, media: true, vod: false, endpoint: '', region: 'auto', bucket: '', prefix: 'platfom', key: '' }; return { cfg: { ...c, secret: secret ? '••••••••' : '' }, ready: !!conf(), last: setting('s3_last') || 0, ...S }; });
route('PATCH /api/deyo', { danger: 1, admin: 1, n: 'chanje kopi deyò a' }, async (cx) => {
  const o = setting('s3') || {}, b = cx.body, s = (k, d = '') => String(b[k] ?? o[k] ?? d).trim(), c = { on: !!(b.on ?? o.on ?? true), media: !!(b.media ?? o.media ?? true), vod: !!(b.vod ?? o.vod ?? false), endpoint: s('endpoint').replace(/\/+$/, ''), region: s('region') || 'auto', bucket: s('bucket'), prefix: s('prefix', 'platfom').replace(/^\/+|\/+$/g, ''), key: s('key'), secret: b.secret && !/^•+$/.test(b.secret) ? s('secret') : o.secret || '' };
  if (c.endpoint && !/^https?:\/\//.test(c.endpoint)) c.endpoint = 'https://' + c.endpoint; let u; try { u = new URL(c.endpoint); } catch { throw new Err(400, 'Adrès sèvis la pa bon'); }
  if (u.pathname !== '/' || u.search || u.username) throw new Err(400, 'Mete adrès sèvis la sèlman, san non bokit la'); if (!/^[A-Za-z0-9.-]{3,63}$/.test(c.bucket)) throw new Err(400, 'Non bokit la pa bon'); if (!/^[\w./-]*$/.test(c.prefix) || !/^[\w-]+$/.test(c.region)) throw new Err(400, 'Dosye a oswa rejyon an pa bon'); if (!c.key || !c.secret) throw new Err(400, 'Mete kle aksè a ak kle sekrè a');
  // Nou ekri, li epi efase yon ti fichye anvan nou sove: konsa yon move kle pa ka pase inapèsi.
  const k = pre(c) + 'tes-' + crypto.randomBytes(4).toString('hex'); try { (await call(c, 'PUT', k, {}, Buffer.from('tes'), 1)).resume(); if (await text(await call(c, 'GET', k, {}, undefined, 1)) !== 'tes') throw new Error('Sèvis la pa rann menm fichye a'); (await call(c, 'DELETE', k, {}, undefined, 1)).resume(); } catch (e) { bad(e); }
  setting('s3', c); S.err = ''; for (const fn of chg) fn(o, c); log('ENFO', 'itilizatè', `${cx.user.name}: chanje kopi deyò a`);
});
route('DELETE /api/deyo', { danger: 1, admin: 1, n: 'retire sèvis kopi deyò a' }, () => { const o = setting('s3'); setting('s3', {}); for (const fn of chg) fn(o, null); });
route('POST /api/deyo/voye', { admin: 1, n: 'voye yon kopi deyò' }, () => { must(); if (S.busy) throw new Err(409, 'Yon kopi ap fèt deja'); backup.make(); send().catch(() => {}); });
route('POST /api/deyo/rale', { admin: 1, n: 'rale medya ki manke yo' }, () => { must(); if (S.busy) throw new Err(409, 'Yon kopi ap fèt deja'); pull().catch(() => {}); });
route('GET /api/deyo/kopi', A, async () => { const c = must(); try { return (await list(c, pre(c) + 'reglaj/')).map((o) => ({ id: o.key.split('/').at(-1), size: o.size, t: o.t })).filter((o) => backup.NAME.test(o.id)).sort((a, b) => (a.id < b.id ? 1 : -1)); } catch (e) { return bad(e); } });
route('POST /api/deyo/remete/:id', { danger: 1, admin: 1, n: 'remete yon kopi deyò' }, async (cx) => {
  const c = must(), f = cx.p.id; if (!backup.NAME.test(f)) throw new Err(404, 'Pa jwenn'); try { await fetchTo(c, `${pre(c)}reglaj/${f}`, path.join(BACKUPS, f)); backup.stage(f); } catch (e) { bad(e); }
  fs.writeFileSync(FLAG, JSON.stringify(c), { mode: 0o600 }); log('ENFO', 'itilizatè', `${cx.user.name}: remete kopi deyò ${f}`); setTimeout(() => process.emit('platfom:restart'), 500);
});
