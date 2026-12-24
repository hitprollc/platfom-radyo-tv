// Mesaj ak bòt: alèt sou Telegram, WhatsApp, Discord, Slack, imèl ak SMS, epi kòmand pa mesaj sou Telegram ak WhatsApp.
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import qr from 'qrcode-generator';
import { all, get, insert, log, now, run, setting, update } from './db.js';
import { subscribe } from './evenman.js';
import { can, person } from './dwa.js';
import { local } from './channels.js';
import { safeUrl } from './hooks.js';
import { Err, limit, route } from './http.js';
import { DICT, LANGS, langOf } from './lang.js';
import { op } from './v1.js';

const nodemailer = createRequire(import.meta.url)('nodemailer');
export const API = { tg: process.env.TG_API || 'https://api.telegram.org', wa: process.env.WA_API || 'https://graph.facebook.com/v26.0', sms: process.env.SMS_API || 'https://api.twilio.com' };
const need = (x, m, s = 400) => { if (!x) throw new Err(s, m); };
/** Yon tèks nan lang moun k ap resevwa l la. Tout premye tèks T() yo dwe nan server/lang (tests/mesaj.test.js). */
const T = (l, k, ...a) => (DICT[l]?.['server/' + k] ?? DICT[l]?.[k] ?? k.replace(/#\w+$/, '')).replace(/\{(\d)\}/g, (_, n) => a[n] ?? '');
const J = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } }, bot = (r) => r && { ...r, cfg: J(r.cfg, {}), info: J(r.info, {}) }, BOT = (id) => bot(get('SELECT * FROM bots WHERE id=?', +id)), DEST = (id) => get('SELECT * FROM dests WHERE id=?', +id);

// ───────────── Kalite kanal yo ─────────────
/** cfg: chan yo; k: sekrè, li pa janm soti; o: pa obligatwa. */
const KIND = {
  telegram: { cfg: { token: { k: 1 } }, link: 1, max: 4000 },
  whatsapp: { cfg: { phone_id: {}, token: { k: 1 }, app_secret: { k: 1 }, number: {}, template: { o: 1 }, template_lang: { o: 1 } }, link: 1, max: 4000 },
  discord: { cfg: { url: { k: 1 } }, one: 1, max: 1900 }, slack: { cfg: { url: { k: 1 } }, one: 1, max: 3000 },
  email: { cfg: { host: {}, port: {}, user: { o: 1 }, pass: { k: 1, o: 1 }, from: {} }, max: 50000 },
  sms: { cfg: { sid: {}, token: { k: 1 }, from: {} }, max: 600 },
};
const ADDR = { email: /^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/, sms: /^\+\d{8,15}$/ };
export const EVENTS = ['channel', 'live', 'source', 'silence', 'request', 'voice', 'song', 'service', 'disk', 'backup'], URGENT = ['channel', 'service', 'disk', 'backup', 'silence'];

class Fail extends Error { constructor(m, o = {}) { super(m); Object.assign(this, o); } }
async function http(url, body, headers = {}, ms = 15000, form) {
  let r; try { r = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.any([AbortSignal.timeout(ms)].concat(form?.signal || [])), headers: { 'content-type': form?.enc ? 'application/x-www-form-urlencoded' : 'application/json', ...headers }, body: form?.enc ? new URLSearchParams(body) : JSON.stringify(body) }); } catch (e) { throw new Fail(e.name === 'AbortError' ? 'kanpe' : 'Sèvis la pa reponn', { again: true }); }
  const t = await r.text(), j = J(t, {}); if (r.ok) return j; const m = j.description || j.error?.message || j.message || (typeof j.error === 'string' ? j.error : '') || t.slice(0, 120);
  throw new Fail(`${r.status} ${m}`.trim(), { http: r.status, again: r.status === 429 || r.status >= 500, wait: +(j.parameters?.retry_after || r.headers.get('retry-after')) || 0, code: j.error?.code });
}
const tg = (b, m, body, ms, form) => http(`${API.tg}/bot${b.cfg.token}/${m}`, body, {}, ms, form);
const mail = (b) => nodemailer.createTransport({ host: b.cfg.host, port: +b.cfg.port, secure: +b.cfg.port === 465, requireTLS: +b.cfg.port !== 465 && !!b.cfg.user && process.env.SMTP_PLAIN !== '1', auth: b.cfg.user ? { user: b.cfg.user, pass: b.cfg.pass } : undefined, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000 });
const hesc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const day = (d) => now() - d.last_in < 24 * 3600 - 60;
/** Voye yon mesaj. m: { t: tèks, b: [[id, tèks]] bouton yo, s: sijè } */
const SEND = {
  telegram: (b, d, m) => tg(b, 'sendMessage', { chat_id: d.addr, text: m.t, link_preview_options: { is_disabled: true }, ...(m.b?.length && { reply_markup: { inline_keyboard: m.b.reduce((R, [i, t], n) => { if (n % 2) R.at(-1).push({ text: t, callback_data: i }); else R.push([{ text: t, callback_data: i }]); return R; }, []) } }) }),
  whatsapp: (b, d, m) => {
    const say = (x) => http(`${API.wa}/${encodeURIComponent(b.cfg.phone_id)}/messages`, { messaging_product: 'whatsapp', recipient_type: 'individual', to: d.addr, ...x }, { authorization: 'Bearer ' + b.cfg.token });
    if (day(d)) return m.b?.length ? say({ type: 'interactive', interactive: { type: 'button', body: { text: m.t.slice(0, 1024) }, action: { buttons: m.b.slice(0, 3).map(([id, t]) => ({ type: 'reply', reply: { id, title: [...t].slice(0, 20).join('') } })) } } }) : say({ type: 'text', text: { body: m.t } });
    // Apre 24 èdtan, Meta aksepte yon modèl ki apwouve sèlman.
    if (!b.cfg.template) throw new Fail('Moun nan pa ekri bòt la depi 24 èdtan, epi pa gen modèl');
    return say({ type: 'template', template: { name: b.cfg.template, language: { code: b.cfg.template_lang || 'fr' }, components: [{ type: 'body', parameters: [{ type: 'text', text: m.t.replace(/\s*\n\s*/g, ' | ').replace(/\s{2,}/g, ' ').slice(0, 900) }] }] } });
  },
  discord: async (b, d, m) => { await safeUrl(b.cfg.url); return http(b.cfg.url, { content: m.t, allowed_mentions: { parse: [] } }); },
  slack: async (b, d, m) => { await safeUrl(b.cfg.url); return http(b.cfg.url, { text: m.t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') }); },
  sms: (b, d, m) => http(`${API.sms}/2010-04-01/Accounts/${encodeURIComponent(b.cfg.sid)}/Messages.json`, { To: d.addr, From: b.cfg.from, Body: m.t }, { authorization: 'Basic ' + Buffer.from(`${b.cfg.sid}:${b.cfg.token}`).toString('base64') }, 15000, { enc: 1 }),
  email: async (b, d, m) => {
    const n = setting('brand') || 'Tanbou', M = mail(b);
    try { await M.sendMail({ from: { name: n, address: b.cfg.from }, to: d.addr, subject: `${n}: ${m.s || m.t.split('\n')[0]}`.slice(0, 150), text: m.t, html: `<div style="font:16px/1.5 Arial,sans-serif;color:#1c2430;max-width:560px"><p style="font-weight:bold;margin:0 0 12px">${hesc(n)}</p><p style="white-space:pre-line;margin:0;padding:14px 16px;border:1px solid #d9dee5;border-radius:6px">${hesc(m.t)}</p></div>` }); }
    catch (e) { throw new Fail(e.code === 'EAUTH' ? 'Non itilizatè oswa modpas imèl la pa bon' : (e.response || e.message).slice(0, 160), { again: !e.responseCode || (e.responseCode >= 400 && e.responseCode < 500) && e.code !== 'EAUTH' }); } finally { M.close(); }
  },
};
async function deliver(b, d, m) {
  try { await SEND[b.kind](b, d, { ...m, t: m.t.slice(0, KIND[b.kind].max) }); update('dests', d.id, { last_ok: now(), err: '' }); if (b.err && b.kind !== 'telegram') update('bots', b.id, { err: '' }); return true; }
  catch (e) { update('dests', d.id, { err: e.message.slice(0, 200) }); if (b.kind === 'telegram' && e.http === 403) { update('dests', d.id, { enabled: 0 }); log('AVÈTI', 'mesaj', `${d.name} bloke bòt la`); } throw e; }
}

// ───────────── Fil la: yon mesaj alafwa pa moun, epi li eseye ankò ─────────────
const WAIT = [15, 60, 300, 1800, 7200], push = (d, m) => { insert('outq', { dest_id: d.id, msg: JSON.stringify(m), next: now(), created: now() }); kick(); };
let going = false, again = false, kt; const kick = () => { clearTimeout(kt); kt = setTimeout(() => flush().catch((e) => console.error(e)), 30); };
export async function flush(t = now()) {
  if (going) { again = true; return; } going = true;
  try { do { again = false; const Q = all('SELECT * FROM outq WHERE id IN (SELECT MIN(id) FROM outq GROUP BY dest_id) AND next<=? LIMIT 25', t); await Promise.all(Q.map(async (q) => {
    const d = DEST(q.dest_id), b = d && BOT(d.bot_id), end = () => run('DELETE FROM outq WHERE id=?', q.id); if (!d?.enabled || !b?.enabled) return end();
    try { await deliver(b, d, J(q.msg, {})); end(); } catch (e) { if (!e.again || q.tries >= WAIT.length) { end(); log('ERÈ', 'mesaj', `${b.name}, ${d.name}: ${e.message}`); } else run('UPDATE outq SET tries=tries+1, next=? WHERE id=?', now() + Math.max(e.wait || 0, WAIT[q.tries]), q.id); }
  })); if (Q.length && (get('SELECT 1 x FROM outq WHERE next<=?', t))) { again = true; await new Promise((ok) => setTimeout(ok, 1100)); } } while (again); } finally { going = false; }
}
setInterval(() => flush().catch((e) => console.error(e)), 5000).unref();

// ───────────── Alèt yo ─────────────
const nm = (id) => (id ? get('SELECT name FROM channels WHERE id=?', id)?.name : '') || '';
/** Tèks yon evènman ak bouton ki koresponn avè l. */
export function words(l, e) {
  const n = nm(e.channel), d = e.data, c = e.channel, on = !!d.on, tit = [d.title, d.artist].filter(Boolean).join(' - ');
  switch (e.type) {
    case 'channel': return d.why === 'crash' ? (on ? { t: '🟢 ' + T(l, '{0} mache ankò.', n) } : { t: '🔴 ' + T(l, '{0} tonbe. Sèvè a ap relanse l.', n), b: [['re:' + c, T(l, 'Relanse')], ['jou:' + c, T(l, 'Jounal')]] }) : { t: (on ? '🟢 ' : '⚪ ') + T(l, on ? '{0} limen.' : '{0} kanpe.', n), ...(!on && { b: [['on:' + c, T(l, 'Limen#bouton')]] }) };
    case 'live': return { t: on ? '🎙 ' + (d.dj ? T(l, '{0}: live la kòmanse ak {1}.', n, d.dj) : T(l, '{0}: live la kòmanse.', n)) : '⚪ ' + T(l, '{0}: live la fini.', n) };
    case 'source': return { t: '🟠 ' + T(l, '{0}: yon sous tonbe. Sekou a pran plas la.', n), b: [['jou:' + c, T(l, 'Jounal')]] };
    case 'silence': return on ? { t: '🔴 ' + T(l, '{0}: pa gen son sou antèn.', n), b: [['sote:' + c, T(l, 'Sote tit la')], ['re:' + c, T(l, 'Relanse')]] } : { t: '🟢 ' + T(l, '{0}: son an tounen.', n) };
    case 'request': return { t: '🎵 ' + T(l, '{0}: yon moun mande {1}.', n, d.title) + (d.who ? ` (${d.who})` : '') };
    case 'voice': return { t: '🎤 ' + T(l, '{0}: nouvo mesaj vwa, {1}.', n, d.who || '-') };
    case 'song': return { t: '🎵 ' + T(l, '{0}: kounye a, {1}.', n, tit) };
    case 'service': return { t: on ? '🟢 ' + T(l, 'Sèvis {0} mache ankò.', d.name) : '🔴 ' + T(l, 'Sèvis {0} tonbe. Sèvè a ap relanse l.', d.name) };
    case 'disk': return { t: '🟠 ' + T(l, 'Disk sèvè a plen {0}%.', d.used), b: [['seve', T(l, 'Sèvè')]] };
    case 'backup': return { t: '🔴 ' + T(l, 'Kopi sekou a echwe: {0}', d.error || ''), b: [['kopi', T(l, 'Eseye ankò')]] };
    default: return null;
  }
}
const inQuiet = (d, m = local().min) => d.q_from !== d.q_to && (d.q_from < d.q_to ? m >= d.q_from && m < d.q_to : m >= d.q_from || m < d.q_to);
/** Yon moun ki konekte ak yon kont resevwa sa kont lan ka wè sèlman. */
const who = (d) => (d.user_id ? person(get('SELECT * FROM users WHERE id=?', d.user_id), { id: 0, name: d.name, perms: '', chs: d.chs, rate: 0, danger: 0 }) : null);
const seen = new Map(), mine = new Map();
export function alert(e) {
  const k = JSON.stringify([e.type, e.channel, e.data]), t = Date.now(); if (e.type !== 'song' && t - (seen.get(k) || 0) < 60000) return; seen.set(k, t); if (seen.size > 500) seen.delete(seen.keys().next().value);
  for (const d of all('SELECT d.* FROM dests d JOIN bots b ON b.id=d.bot_id WHERE d.enabled=1 AND b.enabled=1')) {
    if (!d.events.split(',').includes(e.type) || (d.chs && e.channel && !J(d.chs, []).includes(e.channel))) continue; if (!URGENT.includes(e.type) && (d.mute > now() || inQuiet(d))) continue;
    if (e.data.why === 'on' || e.data.why === 'off') { if (Date.now() - (mine.get(`${d.id}:${e.channel}`) || 0) < 10000) continue; } // moun ki bay kòmand lan gen repons li deja
    if (d.user_id) { const u = who(d); if (!u || !(e.channel ? can(u, e.channel) : can(u, null, ['teknik']))) continue; }
    const m = words(d.lang, e); if (m) push(d, { ...m, b: d.cmd ? m.b : undefined });
  }
}
subscribe(alert);

// ───────────── Kòmand pa mesaj ─────────────
const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const CMD = { ed: 'ed help start aide ayuda menu', estati: 'estati status statut estado chen channels', re: 'relanse re restart relancer reiniciar', on: 'limen on start-channel demarrer iniciar', off: 'kanpe off stop arreter parar', sote: 'sote skip passer saltar', jou: 'jounal jou logs log journal registro', kounye: 'kounye now maintenant ahora', seve: 'seve server serveur servidor', kopi: 'kopi backup sauvegarde copia', bann: 'bann ticker bandeau', silans: 'silans mute silence silencio' };
const WORD = Object.fromEntries(Object.entries(CMD).flatMap(([k, v]) => v.split(' ').map((w) => [w, k])));
const wait = new Map();
/** Retounen repons lan, { t, b }. Chak aksyon pase nan menm dwa ak API a, epi li ekri nan istorik la. */
export async function command(d, b, input) {
  const l = d.lang, u = who(d); if (!d.cmd || !u) return { t: T(l, 'Ou pa gen dwa bay kòmand isit la.') };
  if (u.must2) return { t: T(l, 'Wòl ou mande koneksyon an 2 etap. Limen l nan panel la anvan.') }; u.key.via = `${NAME[b.kind]}: ${d.name}`;
  const cx = { user: u, ip: '', req: { method: 'POST', headers: { 'x-lang': l }, socket: {} } }, call = (method, path, body) => op(cx, { method, path, body }), bad = (r) => ({ t: '⚠️ ' + r.error });
  let s = String(input || '').trim(), yes = false; const w = wait.get(d.id); wait.delete(d.id); if (w && w.t > Date.now() && ['wi', 'yes', 'oui', 'si'].includes(norm(s))) { s = w.s; yes = true; }
  let m = /^(\w+):(\d+)(:wi)?$/.exec(s), c, rest = ''; if (m) { yes ||= !!m[3]; c = m[1]; rest = m[2]; } else { m = /^\/?([^\s@]+)(?:@\S+)?\s*([\s\S]*)$/.exec(s); c = WORD[norm(m?.[1] || '')]; rest = m?.[2] || ''; }
  const L = (await call('GET', '/channels')).data || [], st = (x) => T(l, { live: 'An dirèk', auto: 'Sou antèn', empty: 'Pa gen pwogram', down: 'Ap relanse', off: 'Kanpe#eta' }[x.status] || x.status), ic = (x) => ({ live: '🔴', auto: '🟢', empty: '🟠', down: '🟠' }[x.status] || '⚪');
  if (!c || !(c in CMD)) return { t: T(l, 'Mwen pa konprann. Ekri "èd" pou wè kòmand yo.') };
  if (c === 'ed') return { t: [T(l, 'Kòmand yo:'), 'estati', 'relanse tanbou-tv', 'limen tanbou-tv', 'kanpe tanbou-tv', 'sote tanbou-fm', 'kounye tanbou-fm', 'jounal tanbou-tv', 'bann tanbou-tv ' + T(l, 'Tèks la'), 'seve', 'kopi', 'silans 2', '', T(l, 'Chèn ou yo: {0}', L.map((x) => x.slug).join(', ') || '-')].join('\n'), b: [['estati', T(l, 'Estati')], ['seve', T(l, 'Sèvè')]] };
  if (c === 'estati') return { t: L.map((x) => `${ic(x)} ${x.name}: ${st(x)}, ${T(l, '{0} moun', x.viewers || 0)}${x.title ? '\n    ' + x.title : ''}`).join('\n') || T(l, 'Ou pa gen aksè sou okenn chèn.'), b: L.slice(0, 6).filter((x) => can(u, x.id, ['teknik'])).map((x) => ['re:' + x.id, `${T(l, 'Relanse')} ${x.name}`]) };
  if (c === 'seve') { const r = await call('GET', '/system'); if (r.status > 299) return bad(r); const S = r.data, G = (x) => (x / 1e9).toFixed(x > 1e11 ? 0 : 1) + ' GB', down = S.services.filter((x) => x.state !== 'ok').map((x) => x.title); return { t: [`${T(l, 'Pwosesè')}: ${S.cpu.length ? Math.round(S.cpu.reduce((a, x) => a + x, 0) / S.cpu.length) : 0}%`, `${T(l, 'Memwa')}: ${G(S.mem.used)} / ${G(S.mem.total)}`, `${T(l, 'Disk')}: ${G(S.disk.used)} / ${G(S.disk.total)}`, down.length ? '🔴 ' + down.join(', ') : '🟢 ' + T(l, 'Tout sèvis yo mache')].join('\n') }; }
  if (c === 'kopi') { const r = await call('POST', '/backups'); return r.status > 299 ? bad(r) : { t: '🟢 ' + T(l, 'Kopi sekou a fèt.') }; }
  if (c === 'silans') { const h = Math.max(0, Math.min(72, parseFloat(rest.replace(',', '.')) || 0)); update('dests', d.id, { mute: h ? now() + Math.round(h * 3600) : 0 }); return { t: h ? T(l, 'Alèt ki pa ijan yo kanpe pou {0} èdtan.', h) : T(l, 'Alèt yo tounen.') }; }
  // Rès kòmand yo bezwen yon chèn.
  const key = norm(rest), hit = L.find((x) => [String(x.id), norm(x.slug), norm(x.name)].includes(key)) || (c === 'bann' && [...L].sort((a, z) => z.name.length - a.name.length).find((x) => [norm(x.slug), norm(x.name)].some((k) => key.startsWith(k + ' ')))) || (!key && L.length === 1 && L[0]);
  if (!hit) return { t: T(l, key ? 'Mwen pa jwenn chèn sa a. Chwazi youn:' : 'Ki chèn?'), b: c === 'bann' ? [] : L.slice(0, 8).map((x) => [`${c}:${x.id}`, x.name]) };
  if (c === 'off' && !yes) { wait.set(d.id, { s: `off:${hit.id}`, t: Date.now() + 60000 }); return { t: T(l, 'Kanpe {0} tout bon? Reponn "wi".', hit.name), b: [[`off:${hit.id}:wi`, T(l, 'Wi, kanpe l')], ['estati', T(l, 'Non#repons')]] }; }
  if (['re', 'on', 'off'].includes(c)) { mine.set(`${d.id}:${hit.id}`, Date.now()); const r = await call('POST', `/channels/${hit.id}/power`, { do: c === 're' ? 'restart' : c }); return r.status > 299 ? bad(r) : { t: '🟢 ' + T(l, { re: '{0} relanse.', on: '{0} limen.', off: '{0} kanpe.' }[c], hit.name) }; }
  if (c === 'sote') { const r = await call('POST', `/channels/${hit.id}/skip`); return r.status > 299 ? bad(r) : { t: '🟢 ' + T(l, '{0}: tit la sote.', hit.name) }; }
  if (c === 'kounye') { const r = await call('GET', `/channels/${hit.id}/live`); if (r.status > 299) return bad(r); const f = (x) => [x.title, x.artist].filter(Boolean).join(' - '), x = r.data; return { t: [`${ic(x)} ${hit.name}: ${st(x)}, ${T(l, '{0} moun', x.viewers || 0)}`, x.now && '▶ ' + f(x.now), ...(x.next || []).slice(0, 3).map((n) => '    ' + f(n))].filter(Boolean).join('\n'), b: can(u, hit.id, ['fil']) ? [['sote:' + hit.id, T(l, 'Sote tit la')]] : [] }; }
  if (c === 'jou') { const r = await call('GET', `/channels/${hit.id}/logs`); return r.status > 299 ? bad(r) : { t: `${hit.name}\n` + (r.data.slice(0, 8).map((x) => `${clock(x.t)} ${x.msg}`.slice(0, 300)).join('\n') || '-') }; }
  if (c === 'bann') { const k = [norm(hit.slug), norm(hit.name)].find((z) => key.startsWith(z + ' ')), x = k ? rest.trim().slice(k.length).trim() : ''; if (hit.type !== 'tv') return { t: T(l, 'Bann nouvèl la se pou chèn TV sèlman.') }; const r = await call('PATCH', '/channels/' + hit.id, { cfg: x ? { ticker_on: true, ticker: x.slice(0, 500) } : { ticker_on: false } }); return r.status > 299 ? bad(r) : { t: '🟢 ' + T(l, x ? '{0}: bann nouvèl la chanje.' : '{0}: bann nouvèl la etenn.', hit.name) }; }
  return { t: T(l, 'Mwen pa konprann. Ekri "èd" pou wè kòmand yo.') };
}
const clock = (t) => new Intl.DateTimeFormat('fr', { timeZone: setting('tz') || 'UTC', hour: '2-digit', minute: '2-digit' }).format(t * 1000), NAME = { telegram: 'Telegram', whatsapp: 'WhatsApp', discord: 'Discord', slack: 'Slack', email: 'Imèl', sms: 'SMS' };

// ───────────── Konekte yon moun: yon kòd ki bon pou 15 minit ─────────────
const codes = new Map();
/** Yon mesaj ki antre. Yon moun nou pa konnen jwenn repons sèlman si li bay yon bon kòd. */
export async function incoming(b, { addr, text, name, group, at }) {
  if (at && now() - at > 600) return; let d = get('SELECT * FROM dests WHERE bot_id=? AND addr=?', b.id, addr); const say = async (m) => { try { await deliver(b, d, m); } catch (e) { log('AVÈTI', 'mesaj', `${b.name}, ${d.name}: ${e.message}`); } };
  const k = /\b([A-Z0-9]{10})\b/.exec(String(text || '').toUpperCase())?.[1], g = k && codes.get(k);
  if (g && g.bot === b.id && g.t > Date.now()) {
    codes.delete(k); const o = { name: String(name || addr).slice(0, 80), user_id: g.user, enabled: 1, last_in: now(), err: '', cmd: group ? 0 : 1 };
    if (d) update('dests', d.id, o); else insert('dests', { bot_id: b.id, addr, events: 'channel,live,silence,service,disk,backup', lang: g.lang, created: now(), ...o });
    d = get('SELECT * FROM dests WHERE bot_id=? AND addr=?', b.id, addr); log('ENFO', 'mesaj', `${d.name} konekte sou ${b.name}`); return say({ t: '🟢 ' + T(d.lang, 'Ou konekte ak {0}. W ap resevwa alèt yo isit la.', setting('brand') || 'Tanbou') + (group ? '' : '\n' + T(d.lang, 'Ekri "èd" pou wè kòmand yo.')), b: group ? [] : [['estati', T(d.lang, 'Estati')], ['ed', T(d.lang, 'Kòmand yo')]] });
  }
  if (!d || !d.enabled || group) return; update('dests', d.id, { last_in: now() }); d.last_in = now(); try { limit('bot' + d.id, 30, 60); } catch { return; } await say(await command(d, b, text));
}

// ───────────── Telegram: bòt la mande mesaj yo, kidonk li mache san domèn ─────────────
const polls = new Map();
async function poll(id, sig) {
  let off = 0, back = 1, b = BOT(id); try { await tg(b, 'deleteWebhook', {}); } catch { /* n ap wè l nan bouk la */ }
  while (!sig.aborted) {
    try {
      const r = await tg(b, 'getUpdates', { timeout: 25, offset: off, allowed_updates: ['message', 'callback_query'] }, 40000, { signal: sig }); back = 1; if (b.err) { update('bots', id, { err: '' }); b.err = ''; }
      for (const x of r.result || []) {
        off = x.update_id + 1; const q = x.callback_query, m = q?.message || x.message; if (!m?.chat) continue; if (q) tg(b, 'answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
        if (!q && typeof m.text !== 'string') continue; const f = q?.from || m.from || {}; incoming(b, { addr: String(m.chat.id), text: q ? q.data : m.text, name: m.chat.title || [f.first_name, f.last_name].filter(Boolean).join(' ') || f.username, group: m.chat.type !== 'private', at: q ? 0 : m.date }).catch((e) => console.error(e));
      }
    } catch (e) {
      if (sig.aborted) return; const m = e.http === 401 || e.http === 404 ? 'Kle bòt la pa bon' : e.http === 409 ? 'Yon lòt pwogram ap sèvi ak bòt sa a deja' : e.message; if (b.err !== m) { b.err = m; update('bots', id, { err: m }); log('AVÈTI', 'mesaj', `${b.name}: ${m}`); }
      back = Math.min(300, back * 2); await new Promise((ok) => { const t = setTimeout(ok, 1000 * Math.max(back, e.wait || 0)); t.unref(); sig.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
    }
  }
}
export function sync() {
  const L = new Map(all(`SELECT * FROM bots WHERE kind='telegram' AND enabled=1`).map((b) => [b.id, b.cfg])); for (const [id, p] of polls) if (L.get(id) !== p.cfg) { p.c.abort(); polls.delete(id); }
  for (const [id, cfg] of L) if (!polls.has(id)) { const c = new AbortController(); polls.set(id, { cfg, c }); poll(id, c.signal).catch((e) => console.error(e)); }
}
if (process.env.BOTS !== 'off') setTimeout(sync, 1500).unref();

// ───────────── WhatsApp: Meta voye mesaj yo sou yon adrès HTTPS ─────────────
const ids = new Set(), WA = (cx) => { limit('wa' + cx.ip, 600, 60); const b = BOT(cx.p.id); need(b?.kind === 'whatsapp' && b.enabled, 'Pa jwenn', 404); return b; };
const same = (a, b) => { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && crypto.timingSafeEqual(a, b); };
route('GET /api/pub/whatsapp/:id', { pub: 1 }, (cx) => { const b = WA(cx); need(cx.q.get('hub.mode') === 'subscribe' && same(cx.q.get('hub.verify_token') || '', b.info.verify), 'Kòd la pa bon', 403); update('bots', b.id, { info: JSON.stringify({ ...b.info, ok: now() }) }); return String(cx.q.get('hub.challenge') || '').slice(0, 200); });
route('POST /api/pub/whatsapp/:id', { pub: 1, raw: 1 }, async (cx) => {
  const b = WA(cx); let n = 0; const P = []; for await (const x of cx.req) { n += x.length; need(n < 1e6, 'Fichye a twò gwo', 413); P.push(x); } const raw = Buffer.concat(P);
  need(same(cx.req.headers['x-hub-signature-256'] || '', 'sha256=' + crypto.createHmac('sha256', b.cfg.app_secret).update(raw).digest('hex')), 'Siyati a pa bon', 403);
  for (const e of J(raw.toString(), {}).entry || []) for (const c of e.changes || []) { const v = c.value || {}; if (v.metadata?.phone_number_id !== b.cfg.phone_id) continue;
    for (const s of v.statuses || []) if (s.status === 'failed') { const d = get('SELECT * FROM dests WHERE bot_id=? AND addr=?', b.id, String(s.recipient_id)); if (d) update('dests', d.id, { err: String(s.errors?.[0]?.title || 'Mesaj la pa rive').slice(0, 200) }); }
    for (const m of v.messages || []) { if (!m.id || ids.has(m.id)) continue; ids.add(m.id); if (ids.size > 2000) ids.delete(ids.values().next().value); const t = m.interactive?.button_reply?.id || m.button?.payload || m.text?.body; if (t) incoming(b, { addr: String(m.from), text: t, name: v.contacts?.find((x) => x.wa_id === m.from)?.profile?.name, at: +m.timestamp }).catch((x) => console.error(x)); } }
  return { ok: true };
});

// ───────────── Panel la ─────────────
const view = (b) => ({ id: b.id, kind: b.kind, name: b.name, enabled: !!b.enabled, err: b.err, info: b.info, cfg: Object.fromEntries(Object.entries(KIND[b.kind].cfg).map(([k, f]) => [k, b.cfg[k] ? (f.k ? '••••' : b.cfg[k]) : ''])) });
const dview = (d) => ({ id: d.id, bot: d.bot_id, name: d.name, addr: d.addr, user: d.user_id ? get('SELECT name FROM users WHERE id=?', d.user_id)?.name : null, events: d.events.split(',').filter(Boolean), chs: J(d.chs, []), lang: d.lang, cmd: !!d.cmd, q_from: d.q_from, q_to: d.q_to, mute: d.mute > now() ? d.mute : 0, last_ok: d.last_ok, err: d.err, enabled: !!d.enabled });
route('GET /api/mesaj', { admin: 1, tr: ['err'] }, () => ({ events: EVENTS, bots: all('SELECT * FROM bots ORDER BY id').map((b) => view(bot(b))), dests: all('SELECT * FROM dests ORDER BY id').map(dview) }));
const cfgIn = (kind, c = {}, old = {}) => {
  const o = {}; for (const [k, f] of Object.entries(KIND[kind].cfg)) { const v = c[k] === undefined || (f.k && /^•+$/.test(c[k])) ? old[k] || '' : String(c[k]).trim(); need(v || f.o, 'Ranpli tout chan ki obligatwa yo'); need(v.length <= 600 && !/[\r\n]/.test(v), 'Yon chan pa bon'); o[k] = v; }
  if (kind === 'telegram') need(/^\d+:[\w-]{20,}$/.test(o.token), 'Kle bòt la pa bon. Kopye l depi BotFather.'); if (kind === 'discord') need(/^https:\/\/(\w+\.)?discord(app)?\.com\/api\/webhooks\//.test(o.url) || process.env.ALLOW_PRIVATE_HOOKS === '1', 'Adrès webhook Discord la pa bon'); if (kind === 'slack') need(/^https:\/\/hooks\.slack\.com\//.test(o.url) || process.env.ALLOW_PRIVATE_HOOKS === '1', 'Adrès webhook Slack la pa bon');
  if (kind === 'whatsapp') { o.number = o.number.replace(/\D/g, ''); need(/^\d{8,15}$/.test(o.number) && /^\d+$/.test(o.phone_id), 'Nimewo a pa bon'); need(!o.template || /^[a-z0-9_]+$/.test(o.template), 'Non modèl la pa bon'); } if (kind === 'email') { need(+o.port > 0 && +o.port < 65536, 'Pò a pa bon'); need(ADDR.email.test(o.from), 'Adrès imèl la pa bon'); } return o;
};
/** Verifye kle a ak sèvis la anvan nou sove l. */
async function check(kind, cfg) {
  try {
    if (kind === 'telegram') { const r = (await tg({ cfg }, 'getMe', {})).result; return { username: r.username }; }
    if (kind === 'whatsapp') { const r = await fetch(`${API.wa}/${cfg.phone_id}?fields=verified_name`, { headers: { authorization: 'Bearer ' + cfg.token }, signal: AbortSignal.timeout(15000) }).catch(() => { throw new Fail('Sèvis la pa reponn'); }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Fail(j.error?.message || String(r.status)); return { title: j.verified_name, verify: crypto.randomBytes(12).toString('hex') }; }
    if (kind === 'email') { const M = mail({ cfg }); try { await M.verify(); } catch (e) { throw new Fail(e.code === 'EAUTH' ? 'Non itilizatè oswa modpas imèl la pa bon' : e.message.slice(0, 160)); } finally { M.close(); } } return {};
  } catch (e) { throw new Err(400, /^40[14] /.test(e.message) && kind === 'telegram' ? 'Kle bòt la pa bon. Kopye l depi BotFather.' : e.message); }
}
const nameIn = (v) => { v = String(v || '').replace(/\s+/g, ' ').trim(); need(v && v.length <= 80, 'Mete yon non'); return v; };
route('POST /api/mesaj/bots', { admin: 1, danger: 1, n: 'ajoute yon kanal mesaj' }, async (cx) => {
  const { kind } = cx.body; need(Object.hasOwn(KIND, kind), 'Chwa a pa bon'); need(get('SELECT COUNT(*) n FROM bots').n < 30, 'Gen twòp kanal'); const cfg = cfgIn(kind, cx.body.cfg), name = nameIn(cx.body.name || NAME[kind]), info = await check(kind, cfg), id = insert('bots', { kind, name, cfg: JSON.stringify(cfg), info: JSON.stringify(info), created: now() });
  if (KIND[kind].one) insert('dests', { bot_id: id, name, addr: 'kanal', events: 'channel,live,silence,service,disk,backup', lang: langOf(cx.req), created: now() }); cx.what = name; sync(); return { id };
});
route('PATCH /api/mesaj/bots/:id', { admin: 1, danger: 1, n: 'modifye yon kanal mesaj' }, async (cx) => { const b = BOT(cx.p.id), o = {}; need(b, 'Pa jwenn', 404); if (cx.body.name !== undefined) o.name = nameIn(cx.body.name); if (cx.body.enabled !== undefined) o.enabled = cx.body.enabled ? 1 : 0; if (cx.body.cfg) { const c = cfgIn(b.kind, cx.body.cfg, b.cfg); if (JSON.stringify(c) !== JSON.stringify(b.cfg)) { o.info = JSON.stringify({ ...b.info, ...await check(b.kind, c), ...(b.info.verify && { verify: b.info.verify }) }); o.cfg = JSON.stringify(c); o.err = ''; } } if (Object.keys(o).length) update('bots', b.id, o); cx.what = b.name; sync(); });
route('DELETE /api/mesaj/bots/:id', { admin: 1, danger: 1, n: 'efase yon kanal mesaj' }, (cx) => { const b = BOT(cx.p.id); need(b, 'Pa jwenn', 404); run('DELETE FROM bots WHERE id=?', b.id); cx.what = b.name; sync(); });
/** Yon kle API pa ka kreye kòd sa a: kòd la bay tout dwa moun nan. */
route('POST /api/mesaj/lyen/:id', { nokey: 1, admin: 1, n: 'fè yon kòd pou konekte yon moun sou mesaj yo' }, (cx) => {
  const b = BOT(cx.p.id); need(b && KIND[b.kind].link, 'Pa jwenn', 404); const uid = +cx.body.user || cx.user.id; need(get('SELECT 1 x FROM users WHERE id=? AND enabled=1', uid), 'Kont sa a pa egziste'); for (const [k, v] of codes) if (v.t < Date.now()) codes.delete(k);
  const code = Array.from(crypto.randomBytes(10), (x) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x & 31]).join(''); codes.set(code, { bot: b.id, user: uid, lang: langOf(cx.req), t: Date.now() + 15 * 60e3 });
  const url = b.kind === 'telegram' ? `https://t.me/${b.info.username}?start=${code}` : `https://wa.me/${b.cfg.number}?text=${code}`, q = qr(0, 'M'); q.addData(url); q.make();
  return { code, url, qr: 'data:image/svg+xml;base64,' + Buffer.from(q.createSvgTag({ cellSize: 4, margin: 16, scalable: true })).toString('base64'), ...(b.kind === 'telegram' && { group: `https://t.me/${b.info.username}?startgroup=${code}` }) };
});
const destIn = (b, x, old) => {
  const o = {}; if (x.name !== undefined || !old) o.name = nameIn(x.name); if (!old) { o.addr = String(x.addr || '').trim(); if (b.kind === 'sms') o.addr = o.addr.replace(/[\s().-]/g, ''); need(ADDR[b.kind]?.test(o.addr), b.kind === 'sms' ? 'Nimewo a dwe kòmanse ak +, egzanp +50937000000' : 'Adrès imèl la pa bon'); }
  if (x.events !== undefined) { const E = [].concat(x.events || []); need(E.every((e) => EVENTS.includes(e)), 'Evènman sa a pa egziste'); o.events = E.join(','); } if (x.chs !== undefined) { const C = [].concat(x.chs || []).map(Number); need(C.every((c) => get('SELECT 1 x FROM channels WHERE id=?', c)), 'Chèn sa a pa egziste'); o.chs = C.length ? JSON.stringify(C) : ''; }
  if (x.lang !== undefined) { need(Object.hasOwn(LANGS, x.lang), 'Chwa a pa bon'); o.lang = x.lang; } for (const k of ['q_from', 'q_to']) if (x[k] !== undefined) { need(Number.isInteger(x[k]) && x[k] >= 0 && x[k] < 1440, 'Lè a pa bon'); o[k] = x[k]; } if (x.enabled !== undefined) { o.enabled = x.enabled ? 1 : 0; o.err = ''; }
  if (x.cmd !== undefined && old) { need(!x.cmd || (old.user_id && KIND[b.kind].link && !(b.kind === 'telegram' && old.addr.startsWith('-'))), 'Kòmand yo mache nan yon konvèsasyon prive sèlman'); o.cmd = x.cmd ? 1 : 0; } return o;
};
const D = (cx) => { const d = DEST(cx.p.id); need(d, 'Pa jwenn', 404); return d; };
route('POST /api/mesaj/dests', { admin: 1, danger: 1, n: 'ajoute yon moun nan alèt yo:' }, (cx) => { const b = BOT(cx.body.bot); need(b && ADDR[b.kind], 'Kanal sa a pa pran yon adrès konsa'); const o = destIn(b, cx.body); need(!get('SELECT 1 x FROM dests WHERE bot_id=? AND addr=?', b.id, o.addr), 'Adrès sa a la deja', 409); cx.what = o.name; return { id: insert('dests', { events: 'channel,service,disk,backup', ...o, bot_id: b.id, created: now() }) }; });
route('PATCH /api/mesaj/dests/:id', { admin: 1, n: 'modifye alèt' }, (cx) => { const d = D(cx), o = destIn(BOT(d.bot_id), cx.body, d); if (Object.keys(o).length) update('dests', d.id, o); cx.what = d.name; });
route('DELETE /api/mesaj/dests/:id', { admin: 1, n: 'retire nan alèt yo:' }, (cx) => { const d = D(cx); run('DELETE FROM dests WHERE id=?', d.id); cx.what = d.name; });
route('POST /api/mesaj/dests/:id/test', { admin: 1, n: 'voye yon mesaj tès bay' }, async (cx) => { const d = D(cx); limit('mt' + d.id, 6, 60); cx.what = d.name; try { await deliver(BOT(d.bot_id), d, { t: '🟢 ' + T(d.lang, 'Tès: mesaj yo rive byen.'), b: d.cmd ? [['estati', T(d.lang, 'Estati')]] : [] }); } catch (e) { throw new Err(502, e.message); } });
route('POST /api/mesaj/voye', { admin: 1, n: 'voye yon mesaj bay ekip la' }, (cx) => { const t = String(cx.body.text || '').trim(); need(t && t.length <= 2000, 'Ekri yon mesaj, 2 000 karaktè pi plis'); limit('mv' + cx.user.id, 20, 60); const L = cx.body.to ? [DEST(cx.body.to)].filter(Boolean) : all('SELECT d.* FROM dests d JOIN bots b ON b.id=d.bot_id WHERE d.enabled=1 AND b.enabled=1'); need(L.length, 'Pa gen moun ki pou resevwa l'); for (const d of L) push(d, { t: `${cx.user.name}: ${t}` }); return { sent: L.length }; });
