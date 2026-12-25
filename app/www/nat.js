// Pon ant app la ak telefòn nan. Sou Android, demann yo pase nan kòd natif la, ki konpare sètifika a. Nan yon navigatè, se fetch.
export const N = globalThis.Natif || null;
const wait = new Map(); let n = 0;
globalThis.__natif = (id, ok, v) => { const w = wait.get(id); if (!w) return; if (w.prog && v?.p !== undefined) return w.prog(v.p); wait.delete(id); if (ok) w.ok(v); else w.no(Object.assign(new Error(v?.m || 'Erè'), v)); };
const call = (what, a = {}, prog) => new Promise((ok, no) => { const id = ++n; wait.set(id, { ok, no, prog }); N.call(id, what, JSON.stringify(a)); });

export const LANG = document.documentElement.lang;
/** Kle yo rete nan yon kòf Android chifre. Nan yon navigatè, yo rete nan navigatè a. */
export const box = { get: async () => { try { return JSON.parse((N ? (await call('li')).v : localStorage.getItem('sevè')) || '[]'); } catch { return []; } }, set: (L) => (N ? call('ekri', { v: JSON.stringify(L) }) : Promise.resolve(localStorage.setItem('sevè', JSON.stringify(L)))) };
export const pref = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('p-' + k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem('p-' + k, JSON.stringify(v)) };

export class Net extends Error {}
async function raw(s, method, path, body, ms = 15000) {
  const h = { 'x-lang': LANG, ...(s.key && { authorization: 'Bearer ' + s.key }), ...(body !== undefined && { 'content-type': 'application/json' }) }, b = body === undefined ? undefined : JSON.stringify(body);
  if (N) { try { return await call('demann', { url: s.url + path, method, headers: h, body: b, pin: s.pin || '', ms }); } catch (e) { throw Object.assign(new Net(e.kod === 'sètifika' ? 'Sètifika sèvè a chanje. Konekte l ankò si se ou ki chanje l.' : 'Sèvè a pa reponn'), { kod: e.kod, print: e.print }); } }
  let r; try { r = await fetch(s.url + path, { method, headers: h, body: b, credentials: 'omit', signal: AbortSignal.timeout(ms) }); } catch { throw new Net('Sèvè a pa reponn'); } return { s: r.status, b: await r.text() };
}
/** Yon demann sou API a. */
export async function api(s, method, path, body, ms) {
  const r = await raw(s, method, '/api/v1' + path, body, ms); let j; try { j = JSON.parse(r.b); } catch { j = null; } if (r.s >= 200 && r.s < 300 && j !== null) return j;
  throw Object.assign(new Error(j?.error || (r.s === 404 && !j ? 'Adrès sa a pa yon platfòm' : 'Sèvè a pa reponn')), { http: r.s });
}
export async function pair(url, code, pin) { const r = await raw({ url, pin }, 'POST', '/api/pub/app', { code, device: await device() }); let j; try { j = JSON.parse(r.b); } catch { j = {}; } if (r.s !== 200 || !j.key) throw new Error(j.error || 'Adrès sa a pa yon platfòm'); return j; }
/** Ki sètifika sèvè a genyen. ok: telefòn nan rekonèt li; san sa, moun nan dwe konfime anprent lan. */
export const probe = (url) => (N ? call('sètifika', { url }) : fetch(url + '/api/v1', { credentials: 'omit', signal: AbortSignal.timeout(8000) }).then(() => ({ ok: true })));
export const device = async () => (N ? (await call('enfo')).non : /iPhone|iPad/.exec(navigator.userAgent)?.[0] || (/Android/.test(navigator.userAgent) ? 'Android' : 'Navigatè'));
export const lock = { can: () => (N ? call('anprent?').then((r) => r.ok) : Promise.resolve(false)), ask: (t) => call('anprent', { t }) };
export const alerts = { can: !!N, set: (v) => call('alèt', v), state: () => call('alèt?') };
/** Chwazi yon fichye epi monte l. kind "imaj": foto sèlman. Null si moun nan pa chwazi anyen. */
export const upload = (s, path, prog, kind) => (N ? call('monte', { url: s.url + '/api/v1' + path, key: s.key, pin: s.pin || '', kind }, prog) : new Promise((ok, no) => {
  const i = document.createElement('input'); i.type = 'file'; i.accept = kind === 'imaj' ? 'image/*' : 'audio/*,video/*'; i.oncancel = () => ok(null); i.onchange = () => { const f = i.files[0]; if (!f) return ok(null); const x = new XMLHttpRequest(); x.open('PUT', `${s.url}/api/v1${path}${path.includes('?') ? '&' : '?'}name=${encodeURIComponent(f.name)}`); x.setRequestHeader('authorization', 'Bearer ' + s.key); x.upload.onprogress = (e) => prog(e.loaded / e.total); x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch { /* pa JSON */ } if (x.status < 300) ok({ name: f.name }); else no(new Error(j.error || 'Fichye a pa monte')); }; x.onerror = () => no(new Error('Sèvè a pa reponn')); x.send(f); }; i.click();
}));
const b64 = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(b); });
/** Voye done brit (vwa, moso videyo). Yon sèvè ki gen pwòp sètifika pa l bezwen kòd natif la pou sa. */
async function bin(s, path, blob, head, ms) {
  if (N) { try { return await call('voye', { url: s.url + path, method: 'PUT', headers: head, b64: await b64(blob), pin: s.pin || '', ms }); } catch { throw new Net('Sèvè a pa reponn'); } }
  let r; try { r = await fetch(s.url + path, { method: 'PUT', headers: head, body: blob, credentials: 'omit', signal: AbortSignal.timeout(ms) }); } catch { throw new Net('Sèvè a pa reponn'); } return { s: r.status, b: await r.text() };
}
export async function put(s, path, blob, ms = 60000) { const r = await bin(s, '/api/v1' + path, blob, { authorization: 'Bearer ' + s.key, 'x-lang': LANG, 'content-type': 'application/octet-stream' }, ms); let j; try { j = JSON.parse(r.b); } catch { j = null; } if (r.s < 300 && j) return j; throw Object.assign(new Error(j?.error || 'Sèvè a pa reponn'), { http: r.s }); }
/** Chemen moso live yo pran pou Voye (voye.js). */
export const road = (s) => { const f = (r) => { if (r.s >= 300) throw Object.assign(new Error(String(r.s)), { http: r.s }); return JSON.parse(r.b); }; return { put: async (p, b) => f(await bin(s, '/api/pub/voye/' + p, b, { 'content-type': 'application/octet-stream' }, 20000)), post: async (p, b) => f(await raw({ ...s, key: '' }, 'POST', '/api/pub/voye/' + p, b, 20000)) }; };
/** Ekran an pa dwe dòmi pandan yon live. */
let lamp; export const awake = async (on) => { if (N) return void N.call(0, 'reveye', JSON.stringify({ on })); try { if (on) lamp = await navigator.wakeLock.request('screen'); else lamp?.release(); } catch { /* navigatè a pa gen li */ } };
export const open = (url) => (N ? call('louvri', { url }) : Promise.resolve(window.open(url, '_blank', 'noopener')));
export const allow = (pins) => N && call('pins', { L: pins });
/** Koulè ti ikon ki anwo ekran an: klè sou yon ekran fonse. */
export const dark = (yes) => N?.call(0, 'tèm', JSON.stringify({ fonse: yes ?? getComputedStyle(document.documentElement).colorScheme === 'dark' }));
/** Widget ki sou ekran telefòn nan: li li chif yo poukont li, isit la nou ba li tèks yo sèlman. */
export const widget = (o) => N?.call(0, 'widget', JSON.stringify(o));
/** Android mande moun nan si l vle widget la. False: ekran telefòn sa a pa konn fè sa. */
export const pin = () => call('widget+').then((r) => r.ok);
