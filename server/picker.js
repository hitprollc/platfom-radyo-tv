// Moun ki chwazi pwochen tit la, ni pou radyo ni pou TV.
// Lòd: fil manyèl → piblisite/jingle ki rive lè yo → demann piblik → orè → playlist estanda → sekou.
import { all, get, run, insert, update, now, tx } from './db.js';
import { channel, local } from './channels.js';

const HORIZON = 6;
const ready = `m.status='ok' AND m.duration>0`;

export function activeProgram(chId, t = now()) {
  const l = local(t), prev = (l.day + 6) % 7;
  for (const s of all('SELECT * FROM schedule WHERE channel_id=? ORDER BY start DESC', chId)) {
    // Yon pwogram ka pase minwi: li fini nan demen.
    const over = s.stop <= s.start;
    if (s.days.includes(l.day) && l.min >= s.start && (over || l.min < s.stop)) return s;
    if (over && s.days.includes(prev) && l.min < s.stop) return s;
  }
  return null;
}

export function upcomingPrograms(chId, n = 4, t = now()) {
  const l = local(t), out = [];
  for (const s of all('SELECT * FROM schedule WHERE channel_id=?', chId)) for (let d = -1; d < 8; d++) {
    if (!s.days.includes((l.day + d + 7) % 7)) continue;
    const start = t - l.sec + (d * 1440 + s.start - l.min) * 60, stop = start + ((s.stop - s.start + 1440) % 1440 || 1440) * 60;
    if (stop > t) out.push({ ...s, from: start, to: stop, on: start <= t });
  }
  return out.sort((a, b) => a.from - b.from).slice(0, n);
}

const items = (pid) => all(`SELECT m.* FROM playlist_items i JOIN media m ON m.id=i.media_id WHERE i.playlist_id=? AND ${ready} ORDER BY i.pos`, pid);

/** Chwazi yon tit nan yon playlist, selon lòd li, san repete twò vit. `avoid`: tit ki deja nan fil la. */
export function pickFrom(pl, cfg, avoid, t, rnd = Math.random) {
  const L = items(pl.id); if (!L.length) return null;
  const st = JSON.parse(pl.state);
  if (pl.ordering === 'seq') {
    const i = L.findIndex((m) => m.id === st.last), m = L[(i + 1) % L.length];
    update('playlists', pl.id, { state: JSON.stringify({ ...st, last: m.id }) }); return m;
  }
  if (pl.ordering === 'shuffle') {
    // Tout tit yo pase yon fwa anvan youn repete.
    let bag = (st.bag || []).filter((id) => L.some((m) => m.id === id));
    if (!bag.length) { bag = L.map((m) => m.id);
      if (cfg.vote_dj && L.length > 3) { // Gou koutè yo: sa yo renmen pase de fwa nan chak tou, sa yo pa renmen pase yon fwa sou twa.
        const s = scores(L); bag = bag.filter((id) => (s.get(id) || 0) > -3 || rnd() < 1 / 3).concat(L.filter((m) => s.get(m.id) >= 3).map((m) => m.id)); if (!bag.length) bag = L.map((m) => m.id);
      }
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } }
    const cand = bag.map((id) => L.find((m) => m.id === id));
    const m = best(cand, cfg, avoid, t); bag.splice(bag.indexOf(m.id), 1);
    update('playlists', pl.id, { state: JSON.stringify({ ...st, bag }) }); return m;
  }
  const mix = [...L].sort(() => rnd() - .5);
  return best(mix, cfg, avoid, t);
}

const scores = (L) => new Map(all('SELECT v.media_id id, SUM(v.v) s FROM votes v JOIN media m ON m.id=v.media_id WHERE m.channel_id=? GROUP BY v.media_id', L[0].channel_id).map((r) => [r.id, r.s]));

function best(cand, cfg, avoid, t) {
  const na = (cfg.noartist || 0) * 60, ns = (cfg.nosong || 0) * 60, ids = new Set(avoid.map((m) => m.id)), arts = new Set(avoid.map((m) => m.artist.toLowerCase()).filter(Boolean));
  const song = (m) => ids.has(m.id) || t - (m.last_play || 0) < ns;
  const art = (m) => m.artist && (arts.has(m.artist.toLowerCase()) || (na && get('SELECT 1 FROM history WHERE channel_id=? AND artist=? COLLATE NOCASE AND started>? LIMIT 1', m.channel_id, m.artist, t - na)));
  return cand.find((m) => !song(m) && !art(m)) || cand.find((m) => !song(m)) || cand.find((m) => !ids.has(m.id)) || [...cand].sort((a, b) => (a.last_play || 0) - (b.last_play || 0))[0];
}

/** Deside yon sèl tit pou yon moman `t`. */
export function decide(ch, t, avoid, sim) {
  const PL = all('SELECT * FROM playlists WHERE channel_id=? AND enabled=1', ch.id).filter((p) => !p.until || p.until >= local(t).date);
  const mk = (pl, src) => { const m = pickFrom(pl, ch.cfg, avoid, t); return m && { media: m, src, pl: pl.id }; };
  const mark = (pl, o) => { pl.state = JSON.stringify({ ...JSON.parse(pl.state), ...o }); update('playlists', pl.id, { state: pl.state }); };
  const prog = activeProgram(ch.id, t), ck = !prog?.playlist_id && ch.type === 'rd' && clockAt(ch.id, t);
  for (const pl of PL) {
    const s = JSON.parse(pl.state);
    if (pl.type === 'songs' && !ck && sim.since(pl.id) >= pl.every) { const r = mk(pl, 'jingle'); if (r) return r; }
    if (pl.type === 'minutes' && t - (s.at || 0) >= pl.every * 60) { mark(pl, { at: t }); const r = mk(pl, 'jingle'); if (r) return r; }
    if (pl.type === 'hourly') { const l = local(t), h = l.date + ' ' + Math.floor(l.min / 60); if (s.hour !== h && l.min % 60 < 15) { mark(pl, { hour: h }); const r = mk(pl, 'jingle'); if (r) return r; } }
  }
  if (ch.type === 'rd' && ch.cfg.req_on) {
    const q = get(`SELECT r.id rid, m.* FROM requests r JOIN media m ON m.id=r.media_id WHERE r.channel_id=? AND r.status='ok' AND ${ready} AND r.id NOT IN (SELECT req_id FROM queue WHERE req_id IS NOT NULL) ORDER BY r.id LIMIT 1`, ch.id);
    if (q && !avoid.slice(-1).some((m) => m.req)) return { media: q, src: 'request', req: q.rid };
  }
  if (prog?.playlist_id) { const pl = get('SELECT * FROM playlists WHERE id=?', prog.playlist_id); const r = pl && mk(pl, 'schedule'); if (r) return r; }
  if (ck) { const r = turn(ch, ck, t, avoid, PL, mk); if (r) return r; }
  return standard(ch, PL, mk);
}

/** Wou lè a ki aktif nan moman `t`. Yon wou ki gen lè pa li pase devan yon wou pou tout lè. */
export function clockAt(chId, t) { const h = Math.floor(local(t).min / 60), L = all('SELECT * FROM clocks WHERE channel_id=? AND enabled=1 ORDER BY id', chId); return L.find((k) => k.hours && k.hours.split(',').includes(String(h))) || L.find((k) => !k.hours) || null; }
/** Pwochen etap nan wou a. Chak nouvo lè rekòmanse nan premye etap la; yon etap vid sote. */
function turn(ch, k, t, avoid, PL, mk) {
  const S = JSON.parse(k.steps), l = local(t), h = l.date + ' ' + Math.floor(l.min / 60); let s = JSON.parse(k.state); if (s.h !== h) s = { h, i: 0, n: 0 };
  for (let tries = 0; tries <= S.length; tries++) {
    const e = S[s.i % S.length]; if (s.n >= e.n) { s.i = (s.i + 1) % S.length; s.n = 0; continue; }
    const pl = e.pl && PL.find((p) => p.id === e.pl), r = e.pl ? pl && mk(pl, pl.ad ? 'jingle' : 'playlist') : standard(ch, PL, mk);
    if (r) { s.n++; update('clocks', k.id, { state: JSON.stringify(s) }); return r; } s.i = (s.i + 1) % S.length; s.n = 0;
  } return null;
}
function standard(ch, PL, mk) {
  let std = PL.filter((p) => p.type === 'std' && get(`SELECT 1 FROM playlist_items i JOIN media m ON m.id=i.media_id WHERE i.playlist_id=? AND ${ready} LIMIT 1`, p.id));
  while (std.length) {
    let x = Math.random() * std.reduce((a, p) => a + p.weight, 0); const pl = std.find((p) => (x -= p.weight) < 0) || std[0];
    const r = mk(pl, 'playlist'); if (r) return r; std = std.filter((p) => p !== pl);
  }
  for (const pl of PL.filter((p) => p.type === 'fallback')) { const r = mk(pl, 'fallback'); if (r) return r; }
  return null;
}

const ctxAt = (chId, t) => { const p = activeProgram(chId, t); if (p?.playlist_id) return 's' + p.id; const k = channel(chId)?.type === 'rd' && clockAt(chId, t); return k ? 'k' + k.id + '.' + Math.floor(t / 3600) : ''; };

export function listQueue(chId) {
  return all('SELECT m.*, q.id qid, q.src, q.manual, q.playlist_id, q.req_id, q.pos, q.ctx, p.name playlist FROM queue q JOIN media m ON m.id=q.media_id LEFT JOIN playlists p ON p.id=q.playlist_id WHERE q.channel_id=? ORDER BY q.pos', chId);
}

/** Kenbe fil la plen, ak lè chak tit ta dwe jwe. `free`: lè tit k ap jwe a fini. */
export function fill(chId, free = now()) {
  const ch = channel(chId); if (!ch) return [];
  let Q = listQueue(chId), t = free;
  // Tit otomatik ki te chwazi pou yon lòt pwogram pa valab ankò.
  const bad = Q.find((q) => { const c = ctxAt(chId, t); t += q.duration; return !q.manual && ['schedule', 'playlist', 'fallback'].includes(q.src) && q.ctx !== c; });
  if (bad) { run('DELETE FROM queue WHERE channel_id=? AND manual=0 AND pos>=?', chId, bad.pos); Q = listQueue(chId); }
  t = free + Q.reduce((a, q) => a + q.duration, 0);
  let pos = Q.at(-1)?.pos ?? 0;
  while (Q.length < HORIZON) {
    const recent = all('SELECT playlist, src FROM history WHERE channel_id=? ORDER BY id DESC LIMIT 100', chId);
    const since = (pid) => { let n = 0; for (const q of [...Q].reverse()) { if (q.playlist_id === pid) return n; if (q.src !== 'jingle') n++; } const name = get('SELECT name FROM playlists WHERE id=?', pid)?.name; for (const h of recent) { if (h.playlist === name) return n; if (h.src !== 'jingle') n++; } return n; };
    const r = decide(ch, t, Q.map((q) => ({ ...q, req: q.req_id })), { since });
    if (!r) break;
    insert('queue', { channel_id: chId, media_id: r.media.id, src: r.src, playlist_id: r.pl ?? null, req_id: r.req ?? null, pos: ++pos, ctx: ctxAt(chId, t) });
    t += r.media.duration; Q = listQueue(chId);
  }
  return Q;
}

/** Retire premye tit la nan fil la epi bay motè a li. */
export function take(chId, free = now()) {
  const q = fill(chId, free)[0]; if (!q) return null;
  tx(() => { run('DELETE FROM queue WHERE id=?', q.qid); if (q.req_id) run(`UPDATE requests SET status='done' WHERE id=?`, q.req_id); });
  return q;
}

/** Lè orè oswa playlist chanje, sa ki te planifye otomatikman pa bon ankò. */
export function replan(chId) { run('DELETE FROM queue WHERE channel_id=? AND manual=0', chId); }

export function addNext(chId, mediaId, last = false) {
  const m = get(`SELECT m.* FROM media m WHERE m.id=? AND m.channel_id=? AND ${ready}`, mediaId, chId); if (!m) return false;
  const r = get('SELECT MIN(pos) a, MAX(CASE WHEN manual=1 THEN pos END) b, MAX(pos) c FROM queue WHERE channel_id=?', chId);
  // Tit ou mete alamen pase youn dèyè lòt, devan sa ki otomatik.
  const next = r.b == null ? (r.a ?? 1) - 1 : r.b + .0001;
  insert('queue', { channel_id: chId, media_id: m.id, src: 'manual', manual: 1, pos: last ? (r.c ?? 0) + 1 : next });
  return true;
}

/** Mete yon vwa jis apre yon tit nan fil la. De vwazen li yo bloke nan plas yo. after=0: jis apre sa k ap jwe a. */
export function addAfter(chId, mediaId, after) {
  const Q = listQueue(chId), i = after ? Q.findIndex((q) => q.qid === after) : -1; if (after && i < 0) return false;
  const a = Q[i]?.pos ?? (Q[0]?.pos ?? 1) - 2, b = Q[i + 1]?.pos ?? a + 2; for (const q of [Q[i], Q[i + 1]]) if (q) run('UPDATE queue SET manual=1 WHERE id=?', q.qid);
  insert('queue', { channel_id: chId, media_id: mediaId, src: 'manual', manual: 1, pos: (a + b) / 2 }); return true;
}

export function startHistory(chId, m, n) {
  const t = now(); endHistory(chId, n, t);
  if (m.id) run('UPDATE media SET plays=plays+1, last_play=? WHERE id=?', t, m.id);
  return insert('history', { channel_id: chId, media_id: m.id ?? null, title: m.title, artist: m.artist || '', src: m.src, playlist: m.playlist || '', started: t, n0: n });
}
export function endHistory(chId, n, t = now()) { run('UPDATE history SET ended=?, n1=? WHERE channel_id=? AND ended IS NULL', t, n, chId); }
// Sa ki te sou antèn lè sèvè a etenn: li pa te jwe pi lontan pase dire li.
run(`UPDATE history SET ended=MIN(?, started+COALESCE((SELECT duration FROM media WHERE id=media_id),0)), n1=n0 WHERE ended IS NULL`, now());
