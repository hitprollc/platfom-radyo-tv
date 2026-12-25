// Tout sa piblik la ka wè san kont: sit yo, player yo, HLS, chat, demann, podkas.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { all, get, run, insert, now, setting } from './db.js';
import { bySlug, channel, channels, outputs, TZ } from './channels.js';
import { route, Err, limit, accel, send, userOf, can } from './http.js';
import * as lang from './lang.js';
import { fire } from './hooks.js';
import * as aud from './audience.js';
import * as tv from './tv.js';
import * as rd from './radio.js';
import * as picker from './picker.js';
import { publicCaps, publicVtt } from './soutit.js';
import * as lwen from './vodlwen.js';
import { tally } from './vwa.js';
import * as retou from './retou.js';
import { allowed } from './geo.js';
import { bar, brand, chLook, icon, pageLang } from './mak.js';

/** Apèsi nan panel la: yon moun nan ekip la, li pa konte kòm odyans. */
const staff = (cx, c) => { if (!cx.q.has('p') || !c) return false; const u = userOf(cx.req); return !!u && can(u, c.id); };
const CHS = (cx, type, open) => { const c = bySlug(cx.p.slug); if (!c || (type && c.type !== type) || (!c.cfg.pubopen && !staff(cx, c))) throw new Err(404, 'Chèn sa a pa egziste'); if (!open && locked(cx, c)) throw new Err(403, 'Radyo sa a prive'); return c; };
const locked = (cx, c) => c.type === 'rd' && !rd.mayHear(c, cx.q.get('t')) && !staff(cx, c), tk = (c, s = '?') => (c.type === 'rd' && c.cfg.priv_on ? s + 't=' + rd.privKey(c) : '');
const shut = (c) => ({ slug: c.slug, name: c.name, descr: c.descr, type: c.type, logo: c.logo ? `/api/pub/logo/${c.id}` : null, locked: true, viewers: 0, now: null });
const guard = (c, ip) => { if (!allowed(c, ip)) throw new Err(451, 'Chèn sa a pa disponib nan zòn ou'); if (aud.isBanned(c.id, ip)) throw new Err(403, 'Koneksyon ou fèmen pou yon ti moman'); };
const base = (cx) => `${cx.req.headers['x-forwarded-proto'] || 'http'}://${cx.req.headers['x-forwarded-host'] || cx.req.headers.host}`;
const xml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
const cors = (res) => res.setHeader('access-control-allow-origin', '*');

route('GET /hls/:slug/live.m3u8', { pub: 1 }, (cx) => {
  const c = CHS(cx, 'tv'); guard(c, cx.ip); cors(cx.res); const preview = staff(cx, c); if (!preview && aud.countOf(c.id) >= c.cfg.maxview) throw new Err(503, 'Chèn nan plen. Eseye ankò talè.');
  let m; try { m = fs.readFileSync(path.join(tv.dir(c), 'master.m3u8'), 'utf8'); } catch { throw new Err(404, 'Siyal la poko pare'); }
  const sid = [...crypto.getRandomValues(new Uint8Array(9))].map((b) => b.toString(36).padStart(2, '0')).join('');
  send(cx.res, 200, m.replace(/^(?!#)(\S+)$/gm, preview ? '$1?p=1' : `$1?s=${sid}`), 'application/vnd.apple.mpegurl'); return cx.res;
});
route('GET /hls/:slug/:v/index.m3u8', { pub: 1 }, (cx) => {
  const c = CHS(cx, 'tv'), v = cx.p.v.replace(/[^a-z0-9]/gi, ''), sid = (cx.q.get('s') || cx.ip + v).slice(0, 60), o = outputs(c.id).find((x) => x.name === v), kb = o ? o.bitrate + o.abitrate : 0;
  if (staff(cx, c)) { cors(cx.res); try { send(cx.res, 200, fs.readFileSync(path.join(tv.dir(c), v, 'index.m3u8')), 'application/vnd.apple.mpegurl'); } catch { throw new Err(404, 'Siyal la poko pare'); } return cx.res; }
  watch(cx, c, sid, v, kb); cors(cx.res); let t; try { t = fs.readFileSync(path.join(tv.dir(c), v, 'index.m3u8')); } catch { throw new Err(404, 'Siyal la poko pare'); }
  send(cx.res, 200, t, 'application/vnd.apple.mpegurl'); return cx.res;
});

function watch(cx, c, sid, v, kb) { let s = aud.session(sid); if (!s || s.ch !== c.id) { guard(c, cx.ip); s = aud.open(c, { ip: cx.ip, ua: cx.req.headers['user-agent'], ref: cx.req.headers.referer, quality: v, sid }); s.hls = true; } aud.touch(s, v, kb); }
route('GET /hls/:slug/retou.m3u8', { pub: 1 }, (cx) => {
  const c = CHS(cx, 'tv'); cors(cx.res); const t = c.cfg.retou && retou.playlist(c.id); if (!t) throw new Err(404, 'Pa gen ase siyal pou retounen dèyè');
  if (!staff(cx, c)) { const o = tv.state(c.id).cfg?.outs[0]; watch(cx, c, (cx.q.get('s') || cx.ip + 'retou').slice(0, 60), 'retou', o ? o.kb + o.ab : 0); } send(cx.res, 200, t, 'application/vnd.apple.mpegurl'); return cx.res;
});

const djPic = (id) => { const d = id && get('SELECT id, photo FROM djs WHERE id=?', id); return d?.photo ? `/api/pub/dj/${d.id}?v=${path.basename(d.photo).slice(3, 11)}` : null; };
const nowOf = (c) => { const s = c.type === 'tv' ? tv.state(c.id) : rd.state(c.id), l = s.live, o = s.on; return l ? { live: true, title: l.title, artist: c.type === 'rd' ? l.name : '', started: l.started, thumb: djPic(l.dj) } : o ? { id: o.id, title: o.title, artist: o.artist, started: o.started, duration: o.duration, thumb: rd.covers(o) } : null; };
const card = (c) => ({ slug: c.slug, name: c.name, descr: c.descr, type: c.type, logo: c.logo ? `/api/pub/logo/${c.id}` : null, viewers: aud.countOf(c.id), now: nowOf(c), up: c.enabled });
const votes = (c, ip) => { const o = c.type === 'rd' && c.cfg.vote_on && rd.state(c.id); return { vote: o && !o.live && o.on && !['jingle', 'vwa'].includes(o.on.src) && o.on.folder !== 'Vwa' && o.on.folder !== 'Mesaj koutè' ? tally(o.on.id, ip) : null }; };
const lyr = (c) => { const s = c.type === 'rd' && c.cfg.pawol_on && rd.state(c.id); return !!(s && s.on && !s.live && get(`SELECT 1 FROM media WHERE id=? AND lyrics<>''`, s.on.id)); };
route('GET /api/pub/site/:type', { pub: 1, tr: lang.ours }, (cx) => ({ brand: brand(), channels: channels(cx.p.type).filter((c) => c.cfg.pubopen && c.enabled).map((c) => (c.type === 'rd' && c.cfg.priv_on ? shut(c) : card(c))) }));
route('GET /api/pub/ch/:slug', { pub: 1, tr: lang.ours }, (cx) => {
  const c = CHS(cx, null, true), tvc = c.type === 'tv'; cors(cx.res); if (locked(cx, c)) return { ...shut(c), brand: brand(), look: chLook(c), t: now() };
  return { ...card(c), brand: brand(), look: chLook(c), t: now(), blocked: !allowed(c, cx.ip), autoplay: c.cfg.autoplay, retou: tvc && c.cfg.retou ? retou.span(c.id) : 0, chat: tvc && c.cfg.chat_on, req: !tvc && c.cfg.req_on, vwa: !tvc && c.cfg.vwa_on ? c.cfg.vwa_max : 0, ...votes(c, cx.ip),
    src: tvc ? `/hls/${c.slug}/live.m3u8` : outputs(c.id).filter((o) => o.enabled).map((o) => ({ name: `${o.codec.toUpperCase()}, ${o.bitrate} kbps`, url: `/listen/${c.slug}/${o.name}${tk(c)}` })),
    djs: tvc || !c.cfg.djs_on ? [] : all('SELECT id, name, bio, photo FROM djs WHERE channel_id=? AND enabled=1 ORDER BY name', c.id).filter((d) => d.photo || d.bio).map((d) => ({ name: d.name, bio: d.bio, photo: djPic(d.id), next: picker.upcomingPrograms(c.id, 60).find((p) => p.dj_id === d.id)?.from })),
    programs: picker.upcomingPrograms(c.id, 6).map((p) => ({ title: p.title, from: p.from, to: p.to, on: p.on })),
    history: tvc ? [] : all(`SELECT h.title, h.artist, h.started, h.media_id, m.thumb FROM history h LEFT JOIN media m ON m.id=h.media_id WHERE h.channel_id=? AND h.ended IS NOT NULL AND h.src<>'jingle' AND COALESCE(m.src,'')<>'vwa' ORDER BY h.id DESC LIMIT 6`, c.id).map((h) => ({ title: h.title, artist: h.artist, t: h.started, thumb: rd.covers(h.thumb && { id: h.media_id, thumb: 1 }) })),
    vods: tvc && c.cfg.vodopen ? all(`SELECT id,title,duration,created,views,thumb FROM media WHERE channel_id=? AND vod=1 AND vod_file IS NOT NULL ORDER BY created DESC LIMIT 24`, c.id).map((m) => ({ ...m, thumb: rd.covers(m), url: `/vod/${m.id}.mp4`, caps: publicCaps(m.id) })) : [],
    podcasts: tvc ? [] : all(`SELECT e.id,e.title,e.descr,e.created,m.duration,m.id mid,m.thumb FROM episodes e JOIN media m ON m.id=e.media_id WHERE e.channel_id=? AND e.public=1 AND m.status='ok' ORDER BY e.id DESC LIMIT 30`, c.id).map((e) => ({ id: e.id, title: e.title, descr: e.descr, t: e.created, duration: e.duration, thumb: rd.covers(e.thumb && { id: e.mid, thumb: 1 }), url: `/podkas/${e.id}/son${tk(c)}` })), pawol: lyr(c) };
});
route('GET /api/pub/now/:slug', { pub: 1, tr: lang.ours }, (cx) => { const c = CHS(cx, null, true); cors(cx.res); if (locked(cx, c)) return { ...shut(c), t: now() }; return { ...card(c), t: now(), pawol: lyr(c), ...votes(c, cx.ip), ...(c.type === 'tv' && { retou: c.cfg.retou ? retou.span(c.id) : 0 }) }; });
route('GET /api/pub/thumb/:id', { pub: 1 }, (cx) => { const m = get('SELECT thumb FROM media WHERE id=?', +cx.p.id); if (!m?.thumb) throw new Err(404, 'Pa jwenn'); accel(cx.res, m.thumb, 'image/jpeg'); return cx.res; });
route('GET /api/pub/logo/:id', { pub: 1 }, (cx) => { const c = channel(cx.p.id); if (!c?.logo) throw new Err(404, 'Pa jwenn'); accel(cx.res, c.logo, 'image/png'); return cx.res; });
route('GET /vod/:id.mp4', { pub: 1 }, (cx) => { const m = get('SELECT * FROM media WHERE id=? AND vod=1 AND vod_file IS NOT NULL', +cx.p.id), c = m && channel(m.channel_id); if (!c || !c.cfg.vodopen || !c.cfg.pubopen) throw new Err(404, 'Pa jwenn'); guard(c, cx.ip); if (!cx.req.headers.range || /bytes=0-/.test(cx.req.headers.range)) run('UPDATE media SET views=views+1 WHERE id=?', m.id); if (!lwen.jump(cx.res, m)) accel(cx.res, m.vod_file, 'video/mp4'); return cx.res; });
route('GET /vod/:id/:lang.vtt', { pub: 1 }, (cx) => { const m = get('SELECT channel_id FROM media WHERE id=? AND vod=1', +cx.p.id), c = m && channel(m.channel_id), t = c?.cfg.vodopen && c.cfg.pubopen && publicVtt(+cx.p.id, cx.p.lang); if (!t) throw new Err(404, 'Pa jwenn'); guard(c, cx.ip); send(cx.res, 200, t, 'text/vtt; charset=utf-8'); return cx.res; });

// Chat
const recent = new Map();
route('GET /api/pub/ch/:slug/chat', { pub: 1 }, (cx) => { const c = CHS(cx, 'tv'); if (!c.cfg.chat_on) return []; const a = +cx.q.get('after') || 0; return all('SELECT id,name,text,t,staff,hidden FROM (SELECT * FROM chat WHERE channel_id=? AND hidden=0 AND id>? ORDER BY id DESC LIMIT 60) ORDER BY id', c.id, a); });
route('POST /api/pub/ch/:slug/chat', { pub: 1 }, (cx) => {
  const c = CHS(cx, 'tv'); if (!c.cfg.chat_on) throw new Err(403, 'Chat la fèmen'); guard(c, cx.ip); limit('chat' + cx.ip, 20, 60);
  const name = String(cx.body.name || '').trim().slice(0, 30), text = String(cx.body.text || '').trim().slice(0, 300); if (!name || !text) throw new Err(400, 'Ekri non ou ak yon mesaj');
  if (get(`SELECT 1 FROM blocks WHERE channel_id=? AND kind='chat' AND value=?`, c.id, cx.ip)) throw new Err(403, 'Ou pa ka ekri nan chat sa a');
  const k = c.id + cx.ip, w = c.cfg.chat_wait * 1000 - (Date.now() - (recent.get(k) || 0)); if (w > 0) throw new Err(429, `Tann ${Math.ceil(w / 1000)} s anvan pwochen mesaj la`);
  if (c.cfg.chat_links && /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|ht|xyz|info|ru|me)\b)/i.test(text)) throw new Err(400, 'Lyen pa pèmèt nan chat la');
  const bad = c.cfg.chat_words.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean); if (bad.some((b) => (name + ' ' + text).toLowerCase().includes(b))) throw new Err(400, 'Mesaj sa a gen yon mo ki entèdi');
  recent.set(k, Date.now()); if (recent.size > 5000) recent.clear(); return { id: insert('chat', { channel_id: c.id, name, text, ip: cx.ip, t: now() }) };
});

// Demann chante
route('GET /api/pub/ch/:slug/songs', { pub: 1 }, (cx) => { const c = CHS(cx, 'rd'); if (!c.cfg.req_on) return []; const q = `%${(cx.q.get('q') || '').replace(/[%_]/g, '')}%`; return all(`SELECT DISTINCT m.id,m.title,m.artist,m.thumb FROM media m JOIN playlist_items i ON i.media_id=m.id JOIN playlists p ON p.id=i.playlist_id WHERE m.channel_id=? AND m.status='ok' AND m.src<>'vwa' AND p.enabled=1 AND p.ad=0 AND p.type IN ('std','sched') AND (m.title LIKE ? OR m.artist LIKE ?) ORDER BY m.title LIMIT 8`, c.id, q, q).map((m) => ({ ...m, thumb: rd.covers(m) })); });
route('POST /api/pub/ch/:slug/request', { pub: 1 }, (cx) => {
  const c = CHS(cx, 'rd'), g = c.cfg; if (!g.req_on) throw new Err(403, 'Demann yo fèmen'); guard(c, cx.ip);
  const m = get(`SELECT DISTINCT m.id, m.last_play FROM media m JOIN playlist_items i ON i.media_id=m.id JOIN playlists p ON p.id=i.playlist_id WHERE m.id=? AND m.channel_id=? AND m.status='ok' AND m.src<>'vwa' AND p.enabled=1 AND p.ad=0 AND p.type IN ('std','sched')`, +cx.body.id, c.id); if (!m) throw new Err(404, 'Chante sa a pa disponib');
  const l = get('SELECT created FROM requests WHERE channel_id=? AND ip=? ORDER BY id DESC LIMIT 1', c.id, cx.ip), w = l ? g.req_wait * 60 - (now() - l.created) : 0; if (w > 0) throw new Err(429, `Ou ka fè yon lòt demann nan ${Math.ceil(w / 60)} minit`);
  if (now() - (m.last_play || 0) < g.req_song * 60) throw new Err(409, 'Chante sa a fèk jwe. Chwazi yon lòt.'); if (get(`SELECT 1 FROM requests WHERE channel_id=? AND media_id=? AND status IN ('wait','ok')`, c.id, m.id)) throw new Err(409, 'Yon moun deja mande chante sa a');
  insert('requests', { channel_id: c.id, media_id: m.id, who: String(cx.body.who || '').trim().slice(0, 40) || 'Anonim', ip: cx.ip, status: g.req_ok ? 'wait' : 'ok', created: now() }); fire(c.id, 'request', { station: c.slug, title: m.title, who: String(cx.body.who || '').trim().slice(0, 40) }); if (!g.req_ok) picker.replan(c.id); return { wait: g.req_ok };
});

// Podkas
route('GET /podkas/:id/son', { pub: 1 }, (cx) => { const e = get('SELECT e.id, m.file, m.channel_id FROM episodes e JOIN media m ON m.id=e.media_id WHERE e.id=? AND e.public=1', +cx.p.id); if (!e) throw new Err(404, 'Pa jwenn'); if (locked(cx, channel(e.channel_id))) throw new Err(403, 'Radyo sa a prive'); if (!cx.req.headers.range || /bytes=0-/.test(cx.req.headers.range)) run('UPDATE episodes SET plays=plays+1 WHERE id=?', e.id); accel(cx.res, e.file, { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.opus': 'audio/ogg' }[path.extname(e.file)] || 'application/octet-stream'); return cx.res; });
route('GET /podkas/:slug.xml', { pub: 1 }, (cx) => { const c = CHS(cx, 'rd'), b = base(cx), E = all('SELECT e.*, m.size, m.duration, m.file FROM episodes e JOIN media m ON m.id=e.media_id WHERE e.channel_id=? AND e.public=1 ORDER BY e.id DESC', c.id); send(cx.res, 200, `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><title>${xml(c.name)}</title><link>${b}/radyo/${c.slug}</link><description>${xml(c.descr || c.name)}</description><language>ht</language>${c.logo ? `<itunes:image href="${b}/api/pub/logo/${c.id}"/>` : ''}${E.map((e) => `<item><title>${xml(e.title)}</title><description>${xml(e.descr)}</description><pubDate>${new Date(e.created * 1000).toUTCString()}</pubDate><guid isPermaLink="false">${c.slug}-${e.id}</guid><enclosure url="${b}/podkas/${e.id}/son" length="${e.size}" type="audio/mpeg"/><itunes:duration>${Math.round(e.duration)}</itunes:duration></item>`).join('')}</channel></rss>`, 'application/rss+xml; charset=utf-8'); return cx.res; });
// Lis pou VLC ak lòt player
route('GET /lis/:slug.m3u', { pub: 1 }, (cx) => { const c = CHS(cx), b = base(cx), n = c.name.replace(/[\r\n]/g, ' '); send(cx.res, 200, '#EXTM3U\n' + (c.type === 'tv' ? `#EXTINF:-1,${n}\n${b}/hls/${c.slug}/live.m3u8\n` : outputs(c.id).filter((o) => o.enabled).map((o) => `#EXTINF:-1,${n} (${o.bitrate} kbps)\n${b}/listen/${c.slug}/${o.name}${tk(c)}\n`).join('')), 'audio/x-mpegurl; charset=utf-8'); return cx.res; });
route('GET /lis/:slug.pls', { pub: 1 }, (cx) => { const c = CHS(cx, 'rd'), b = base(cx), O = outputs(c.id).filter((o) => o.enabled); send(cx.res, 200, `[playlist]\nNumberOfEntries=${O.length}\n` + O.map((o, i) => `File${i + 1}=${b}/listen/${c.slug}/${o.name}${tk(c)}\nTitle${i + 1}=${c.name.replace(/[\r\n]/g, ' ')}\nLength${i + 1}=-1\n`).join(''), 'audio/x-scpls; charset=utf-8'); return cx.res; });
route('GET /epg/:slug.xml', { pub: 1 }, (cx) => { const c = CHS(cx), f = (t) => new Date(t * 1000).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000'; send(cx.res, 200, `<?xml version="1.0" encoding="UTF-8"?>\n<tv><channel id="${c.slug}"><display-name>${xml(c.name)}</display-name></channel>${picker.upcomingPrograms(c.id, 60).map((p) => `<programme start="${f(p.from)}" stop="${f(p.to)}" channel="${c.slug}"><title>${xml(p.title)}</title></programme>`).join('')}</tv>`, 'application/xml; charset=utf-8'); return cx.res; });

// Paj HTML yo
const CSP = "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; worker-src 'self' blob:; connect-src 'self' ws: wss:; font-src 'self'; object-src 'none'; base-uri 'none'";
// Kòd paj yo nan yon lòt lang. Adrès la chanje ak chak vèsyon, kidonk navigatè a ka kenbe l.
route('GET /l/:v/:lang/:f', { pub: 1 }, (cx) => { const s = lang.mod(cx.p.lang, cx.p.f); if (!s) throw new Err(404, 'Pa jwenn'); cx.res.setHeader('cache-control', cx.p.v === lang.ver() ? 'public, max-age=31536000, immutable' : 'no-cache'); send(cx.res, 200, s, 'application/javascript; charset=utf-8'); return cx.res; });
const page = (file, title) => (cx, frame = cx.q.has('apesi') ? "'self'" : "'none'") => { const w = file === 'panel.html' ? 'panel' : cx.url.pathname.startsWith('/radyo') ? 'radyo' : 'tv'; cx.res.setHeader('content-security-policy', `${CSP.replace("media-src 'self' blob:", "media-src 'self' blob:" + lwen.origin())}; frame-ancestors ${frame}`); cx.res.setHeader('cache-control', 'no-cache'); const l = pageLang(cx, w); let H = fs.readFileSync(path.join(ROOT, 'web', file), 'utf8'); if (l !== 'ht') H = H.replace('<html lang="ht">', `<html lang="${l}">`).replace(/\/static\/((?:panel|site|envite|kamera)\.js)/, (_, f) => `/l/${lang.ver()}/${l}/${f}`).replace(/(<noscript>)(.*?)(?=<)/, (_, a, b) => a + lang.tr(l, b)).replace('.json"', `.json?l=${l}"`); send(cx.res, 200, H.replaceAll('%BRAND%', xml(title || brand().name)).replace('%APP%', w).replace('%BAR%', bar(w)).replace('%ICON%', icon('c') || '/static/icon.svg').replace('%TOUCH%', icon('a') || '/static/ikon-192.png'), 'text/html; charset=utf-8'); return cx.res; };
const panel = page('panel.html'), site = page('site.html'), envite = page('envite.html'), kamera = page('kamera.html');
route('GET /kamera/:tok', { pub: 1 }, (cx) => kamera(cx));
route('GET /envite/:tok', { pub: 1 }, (cx) => envite(cx));
// Fichye sa yo kite moun enstale panel la, sit TV a oswa sit radyo a kòm yon aplikasyon sou telefòn yo.
const APPS = { panel: ['/panel', 'Panel'], tv: ['/tv', 'TV'], radyo: ['/radyo', 'Radyo'] };
route('GET /aplikasyon/:w.json', { pub: 1 }, (cx) => {
  const w = cx.p.w, a = Object.hasOwn(APPS, w) && APPS[w]; if (!a) throw new Err(404, 'Pa jwenn'); const b = brand(), t = { tv: b.look.tv?.title, radyo: b.look.rd?.title }[w], l = lang.DICT[cx.q.get('l')] ? cx.q.get('l') : 'ht', n = t || `${b.name} ${lang.tr(l, a[1])}`, c = bar(w);
  const ic = icon('b') ? [[icon('a'), 192, 'any'], [icon('b'), 512, 'any'], [icon('d') || icon('b'), 512, 'maskable']] : [192, 512].flatMap((s) => ['any', 'maskable'].map((p) => [`/static/ikon-${s}.png`, s, p]));
  send(cx.res, 200, JSON.stringify({ id: a[0], name: n, short_name: n, lang: l, start_url: a[0], scope: '/', display: 'standalone', background_color: c, theme_color: c, icons: ic.map(([src, s, purpose]) => ({ src, sizes: `${s}x${s}`, type: 'image/png', purpose })) }), 'application/manifest+json; charset=utf-8'); return cx.res;
});
route('GET /', { pub: 1 }, (cx) => { cx.res.writeHead(302, { location: '/panel' }); cx.res.end(); return cx.res; });
route('GET /panel', { pub: 1 }, panel);
for (const p of ['/tv', '/radyo', '/tv/:slug', '/radyo/:slug']) route('GET ' + p, { pub: 1 }, (cx) => site(cx));
route('GET /embed/:slug', { pub: 1 }, (cx) => { const c = CHS(cx, null, true), S = c.cfg.embed_sites.split(/[\s,]+/).filter((s) => /^[a-z0-9.*-]+$/i.test(s)); return site(cx, S.length ? "'self' " + S.flatMap((s) => [`https://${s}`, `http://${s}`]).join(' ') : '*'); });
route('GET /favicon.ico', { pub: 1 }, (cx) => { const i = icon('c'); if (i) { cx.res.writeHead(302, { location: i }); cx.res.end(); return cx.res; } send(cx.res, 200, fs.readFileSync(path.join(ROOT, 'web/icon.svg')), 'image/svg+xml'); return cx.res; });
