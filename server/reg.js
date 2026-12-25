// Règ otomatik: "si sa rive, fè sa". Yo viv sou sèvè a, kidonk yo mache menm lè telefòn nan etenn.
// Chak aksyon pase nan API a ak dwa moun ki fè règ la: yon règ pa janm ka fè plis pase li.
import { all, get, insert, log, now, run, update } from './db.js';
import { channel, channels, local } from './channels.js';
import { can, person } from './dwa.js';
import { Err, route } from './http.js';
import { subscribe } from './evenman.js';
import { op } from './v1.js';
import * as aud from './audience.js';
import * as rd from './radio.js';
import * as tv from './tv.js';
import { proc } from './proc.js';
import { say } from './chatekip.js';

const need = (x, m, s = 400) => { if (!x) throw new Err(s, m); }, J = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
/** Evènman ki limen yon règ. */
const EVT = { crash: (e) => e.type === 'channel' && e.data.why === 'crash' && !e.data.on, source: (e) => e.type === 'source', silence: (e) => e.type === 'silence' && !!e.data.on, live_on: (e) => e.type === 'live' && !!e.data.on, live_off: (e) => e.type === 'live' && !e.data.on, request: (e) => e.type === 'request', voice: (e) => e.type === 'voice', disk: (e) => e.type === 'disk' };
/** Aksyon yo: ki adrès API, ki kò. */
const C = (r) => `/channels/${r.channel_id}`;
const ACT = {
  restart: (r) => ['POST', C(r) + '/power', { do: 'restart' }], on: (r) => ['POST', C(r) + '/power', { do: 'on' }], off: (r) => ['POST', C(r) + '/power', { do: 'off' }], skip: (r) => ['POST', C(r) + '/skip', {}],
  play: (r, a) => ['POST', C(r) + '/queue', { media: +a.id }], over: (r, a) => ['POST', C(r) + '/over', { media: +a.id }], playlist: (r, a) => ['PATCH', `${C(r)}/playlists/${+a.id}`, { enabled: !!a.on }],
  banner: (r, a) => ['POST', `${C(r)}/banners/${+a.id}/show`, {}], restream: (r, a) => ['PATCH', `${C(r)}/restreams/${+a.id}`, { enabled: !!a.on }], clip: (r, a) => ['POST', C(r) + '/clips/live', { min: +a.n || 5 }], rec: (r, a) => ['POST', C(r) + '/rec', { on: !!a.on }],
  ticker: (r, a) => ['PATCH', C(r), { cfg: a.text ? { ticker_on: true, ticker: a.text } : { ticker_on: false } }], backup: (r) => ['POST', C(r) + '/switch', { slot: 'pwogram', fade: 500 }], tell: null, wait: null,
};
const TVONLY = ['banner', 'clip', 'rec', 'ticker', 'backup'], RDONLY = ['over'];
function clean(c, b, old = {}) {
  const name = String(b.name ?? old.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80); need(name, 'Mete yon non'); const t = b.trig ?? J(old.trig, null), A = b.acts ?? J(old.acts, null); need(t && typeof t === 'object', 'Chwazi kilè règ la mache');
  let trig; if (Object.hasOwn(EVT, t.t)) trig = { t: t.t };
  else if (t.t === 'viewers') { trig = { t: 'viewers', op: t.op === '<' ? '<' : '>', n: Math.round(+t.n), min: Math.round(+t.min || 0) }; need(trig.n >= 0 && trig.n <= 1e6 && trig.min >= 0 && trig.min <= 600, 'Chif la pa bon'); }
  else if (t.t === 'empty') { trig = { t: 'empty', min: Math.round(+t.min || 2) }; need(trig.min >= 1 && trig.min <= 600, 'Chif la pa bon'); }
  else if (t.t === 'time') { trig = { t: 'time', at: Math.round(+t.at), days: String(t.days ?? '0123456') }; need(trig.at >= 0 && trig.at < 1440, 'Lè a pa bon'); need(/^[0-6]{1,7}$/.test(trig.days), 'Chwazi omwen yon jou'); } else throw new Err(400, 'Chwazi kilè règ la mache');
  need(Array.isArray(A) && A.length && A.length <= 6, 'Mete ant 1 ak 6 aksyon');
  const acts = A.map((a) => {
    need(a && Object.hasOwn(ACT, a.a), 'Aksyon sa a pa egziste'); need(!(c.type === 'rd' && TVONLY.includes(a.a)) && !(c.type === 'tv' && RDONLY.includes(a.a)), 'Aksyon sa a pa mache sou chèn sa a'); const o = { a: a.a };
    if (['play', 'over', 'playlist', 'banner', 'restream'].includes(a.a)) { o.id = +a.id; const T = { play: 'media', over: 'media', playlist: 'playlists', banner: 'banners', restream: 'restreams' }[a.a]; need(get(`SELECT 1 FROM ${T} WHERE id=? AND channel_id=?`, o.id, c.id), 'Chwa a pa egziste ankò'); }
    if (['playlist', 'restream', 'rec'].includes(a.a)) o.on = !!a.on; if (a.a === 'clip') o.n = Math.max(1, Math.min(60, Math.round(+a.n) || 5)); if (a.a === 'wait') o.n = Math.max(1, Math.min(3600, Math.round(+a.n) || 5));
    if (['tell', 'ticker'].includes(a.a)) { o.text = String(a.text || '').replace(/\s+/g, ' ').trim().slice(0, 300); need(o.text || a.a === 'ticker', 'Ekri mesaj la'); } return o;
  });
  const cool = Math.round(+(b.cool ?? old.cool ?? 5)); need(cool >= 0 && cool <= 1440, 'Chif la pa bon'); return { name, trig: JSON.stringify(trig), acts: JSON.stringify(acts), cool, enabled: (b.enabled ?? old.enabled ?? 1) ? 1 : 0 };
}

// ───────────── Fè règ la ─────────────
const going = new Set();
export async function fireRule(r, why = '') {
  if (going.has(r.id)) return { ok: false, err: 'Règ la ap mache deja' }; going.add(r.id); let err = '';
  try {
    const c = channel(r.channel_id), row = get('SELECT * FROM users WHERE id=?', r.user_id), u = row && person(row, { id: 0, name: r.name, perms: '', chs: '', rate: 0, danger: 0 }); if (!c || !u) throw new Error('Moun ki te fè règ sa a pa gen aksè ankò'); u.key.via = 'Règ: ' + r.name;
    const cx = { user: u, ip: '', req: { method: 'POST', headers: { 'x-lang': 'ht' }, socket: {} } }; update('rules', r.id, { last: now(), runs: r.runs + 1 }); log('ENFO', 'règ', `${r.name}: ${why || 'teste'}`, c.id);
    for (const a of J(r.acts, [])) {
      if (a.a === 'wait') { await new Promise((ok) => setTimeout(ok, a.n * 1000)); if (!get('SELECT 1 FROM rules WHERE id=?', r.id)) return { ok: false, err: '' }; continue; }
      if (a.a === 'tell') { say({ who: r.name, text: a.text.replaceAll('{chèn}', c.name).replaceAll('{moun}', String(aud.countOf(c.id))), kind: 'reg' }); if (u.admin && get('SELECT 1 FROM dests WHERE enabled=1')) await op(cx, { method: 'POST', path: '/messaging/send', body: { text: `${c.name}: ${a.text}` } }); continue; }
      const [method, path, body] = ACT[a.a](r, a), x = await op(cx, { method, path, body }); if (x.status > 299) err ||= x.error;
    }
  } catch (e) { err = e.message; } finally { going.delete(r.id); }
  update('rules', r.id, { err: err.slice(0, 200) }); if (err) log('AVÈTI', 'règ', `${r.name}: ${err}`, r.channel_id); return { ok: !err, err };
}
const ready = (r) => now() - r.last >= r.cool * 60;
const run1 = (r, why) => { if (ready(r)) fireRule(r, why).catch((e) => console.error(e)); };
subscribe((e) => { if (e.data.why === 'on' || e.data.why === 'off') return; for (const r of all('SELECT * FROM rules WHERE enabled=1')) { const t = J(r.trig, {}); if (EVT[t.t]?.(e) && (e.channel === r.channel_id || (!e.channel && t.t === 'disk'))) run1(r, e.type); } });
/** Kondisyon ki dwe rete vre pandan yon tan: konbyen moun, chèn vid. */
const since = new Map(), mins = new Map();
export function tick(t = now(), count = aud.countOf, empty = (c) => { const s = c.type === 'tv' ? tv.state(c.id) : rd.state(c.id); return c.enabled && proc((c.type === 'tv' ? 'tv-' : 'radyo-') + c.id)?.state === 'ok' && !s.live && !s.on; }) {
  const l = local(t), M = `${l.date}:${l.min}`;
  for (const r of all('SELECT * FROM rules WHERE enabled=1')) {
    const x = J(r.trig, {}), c = channel(r.channel_id); if (!c) continue;
    if (x.t === 'time') { if (l.min === x.at && x.days.includes(l.day) && mins.get(r.id) !== M) { mins.set(r.id, M); fireRule(r, 'lè a').catch((e) => console.error(e)); } continue; }
    if (x.t !== 'viewers' && x.t !== 'empty') continue; const n = count(c.id), yes = x.t === 'empty' ? empty(c) : c.enabled && (x.op === '<' ? n < x.n : n > x.n);
    // Yon fwa li fin fèt, li tann kondisyon an vin fo anvan l rekòmanse.
    if (!yes) { since.delete(r.id); continue; } const s = since.get(r.id); if (s === undefined) since.set(r.id, t); if (s === 'fèt') continue; if (t - (s ?? t) >= x.min * 60) { since.set(r.id, 'fèt'); run1(r, x.t === 'viewers' ? `${n} moun` : 'chèn nan vid'); }
  }
}
setInterval(() => { try { tick(); } catch (e) { console.error(e); } }, 5000).unref();

const CH = (cx) => { const c = channel(cx.p.ch); need(c, 'Chèn sa a pa egziste', 404); return c; }, R = (cx) => { const r = get('SELECT * FROM rules WHERE id=? AND channel_id=?', +cx.p.id, CH(cx).id); need(r, 'Règ la pa egziste ankò', 404); return r; };
const view = (r) => ({ id: r.id, ch: r.channel_id, name: r.name, trig: J(r.trig, {}), acts: J(r.acts, []), cool: r.cool, enabled: !!r.enabled, last: r.last, runs: r.runs, err: r.err, who: get('SELECT name FROM users WHERE id=?', r.user_id)?.name || '' }), W = ['live', 'fil', 'playlist', 'teknik', 'grafik', 'sosyal'];
route('GET /api/rules', { see: W, tr: ['err'] }, (cx) => { const A = new Set(channels().filter((c) => can(cx.user, c.id, ['gade', ...W])).map((c) => c.id)); return all('SELECT * FROM rules ORDER BY id DESC').filter((r) => A.has(r.channel_id)).map(view); });
route('POST /api/ch/:ch/rules', { can: W, n: 'kreye yon règ' }, (cx) => { const c = CH(cx); need(all('SELECT 1 FROM rules WHERE channel_id=?', c.id).length < 100, 'Gen twòp règ sou chèn sa a'); return { id: insert('rules', { channel_id: c.id, user_id: cx.user.id, ...clean(c, cx.body), created: now() }) }; });
// Moun ki modifye yon règ vin mèt li: se dwa pa l ki konte apre sa.
route('PATCH /api/ch/:ch/rules/:id', { can: W, n: 'modifye yon règ' }, (cx) => { const r = R(cx), only = Object.keys(cx.body).every((k) => k === 'enabled'); since.delete(r.id); update('rules', r.id, { ...clean(CH(cx), cx.body, r), ...(!only && { user_id: cx.user.id }), err: '' }); });
route('DELETE /api/ch/:ch/rules/:id', { can: W, n: 'efase yon règ' }, (cx) => { run('DELETE FROM rules WHERE id=?', R(cx).id); });
route('POST /api/ch/:ch/rules/:id/run', { can: W, n: 'teste yon règ' }, async (cx) => { const r = R(cx); need(r.user_id === cx.user.id || cx.user.admin, 'Se moun ki fè règ la oswa yon administratè ki ka teste l', 403); const x = await fireRule(r); need(x.ok, x.err || 'Règ la echwe'); });
