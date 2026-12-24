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
export const upload = (s, path, prog) => (N ? call('monte', { url: s.url + '/api/v1' + path, key: s.key, pin: s.pin || '' }, prog) : new Promise((ok, no) => {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'audio/*,video/*'; i.oncancel = () => ok(null); i.onchange = () => { const f = i.files[0]; if (!f) return ok(null); const x = new XMLHttpRequest(); x.open('PUT', `${s.url}/api/v1${path}?name=${encodeURIComponent(f.name)}`); x.setRequestHeader('authorization', 'Bearer ' + s.key); x.upload.onprogress = (e) => prog(e.loaded / e.total); x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch { /* pa JSON */ } if (x.status < 300) ok({ name: f.name }); else no(new Error(j.error || 'Fichye a pa monte')); }; x.onerror = () => no(new Error('Sèvè a pa reponn')); x.send(f); }; i.click();
}));
export const open = (url) => (N ? call('louvri', { url }) : Promise.resolve(window.open(url, '_blank', 'noopener')));
export const allow = (pins) => N && call('pins', { L: pins });
/** Koulè ba anwo a swiv tèm app la. */
export const dark = () => N?.call(0, 'tèm', JSON.stringify({ fonse: getComputedStyle(document.documentElement).colorScheme === 'dark' }));
