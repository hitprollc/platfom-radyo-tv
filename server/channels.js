// Chèn TV ak estasyon radyo: li, kreye, ak reglaj pa defo yo.
import crypto from 'node:crypto';
import { all, get, insert, update, now, setting } from './db.js';
import { DJ_PORTS, SRT_PORTS } from './config.js';

const key = () => crypto.randomBytes(12).toString('hex');
export const DEFAULTS = {
  tv: () => ({
    fps: 30, latency: 'nomal', keymain: key(), keyback: key(), keystudio: key(), srt: false, rec: true, failwait: 3,
    maxview: 1000, diskgb: 100, bwtb: 20, logo_on: false, logo_pos: 'tr', logo_size: 12, ticker_on: false, ticker: '', name_on: false, name: '', clock_on: false,
    pubopen: true, autoplay: true, vodopen: true, cc_auto: true, cc_lang: 'ht', cc_public: false, retou: 2, embed_sites: '', chat_on: true, chat_links: true, chat_wait: 5, chat_words: '', geo: 'none', norm: true,
  }),
  rd: () => ({
    xfade: 'entelijan', xdur: 4, autocue: true, noartist: 45, nosong: 120, norm: true, lufs: -14, comp: 'radyo', bass: 0, treble: 0,
    maxview: 1000, diskgb: 50, bwtb: 5, dj_on: true, rec: true, djsched: false, req_on: true, req_wait: 15, req_song: 60, req_ok: true, vwa_on: true, vwa_max: 45, vote_on: true, vote_dj: true,
    sig_on: false, sig_bip: true, sig_live: false, over_pl: 0, over_every: 15, intro_id: 0, sil_on: true, sil_sec: 20, sil_skip: true, priv_on: false, priv_pass: '', pawol_on: true, djs_on: true,
    pubopen: true, autoplay: false, embed_sites: '', geo: 'none',
  }),
};

const parse = (c) => c && { ...c, enabled: !!c.enabled, cfg: { ...DEFAULTS[c.type](), ...JSON.parse(c.cfg) } };
export const channel = (id) => parse(get('SELECT * FROM channels WHERE id=?', +id));
export const bySlug = (s) => parse(get('SELECT * FROM channels WHERE slug=?', String(s)));
export const channels = (type) => (type ? all('SELECT * FROM channels WHERE type=? ORDER BY id', type) : all('SELECT * FROM channels ORDER BY id')).map(parse);
/** Kle pwovizwa: telefòn ki sèvi kòm kamera. kle → { id: chèn, slot, name } */
export const camKeys = new Map();
export const byKey = (k) => { const m = camKeys.get(k); if (m) { const ch = channel(m.id); return ch && { ch, slot: m.slot, cam: true, name: m.name }; } for (const c of channels('tv')) for (const s of ['main', 'back', 'studio']) if (c.cfg['key' + s] === k) return { ch: c, slot: s }; };
export const outputs = (id) => all('SELECT * FROM outputs WHERE channel_id=? ORDER BY bitrate DESC', id);

export function slugify(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'chen'; }

function freePort(type) {
  const [a, b] = type === 'tv' ? SRT_PORTS : DJ_PORTS, used = new Set(all('SELECT port FROM channels WHERE type=?', type).map((r) => r.port));
  // Yon radyo pran de pò: youn pou Icecast, ak pò + 1 pou ansyen pwotokòl Shoutcast la.
  for (let p = a; p <= b; p += type === 'tv' ? 1 : 2) if (!used.has(p)) return p;
  throw Object.assign(new Error('Pa gen pò lib ankò. Louvri plis pò nan konfigirasyon sèvè a.'), { status: 409 });
}

export function createChannel({ type, name, descr = '' }, t = (x) => x) {
  let slug = slugify(name), n = 1; while (get('SELECT 1 FROM channels WHERE slug=?', slug)) slug = slugify(name) + '-' + ++n;
  const cfg = DEFAULTS[type]();
  const id = insert('channels', { type, name, slug, descr, enabled: 1, cfg: JSON.stringify(cfg), port: freePort(type), created: now() });
  const O = type === 'tv'
    ? [['1080p', 1920, 1080, 5000, 192, 0], ['720p', 1280, 720, 2800, 128, 1], ['480p', 854, 480, 1200, 128, 1], ['360p', 640, 360, 700, 96, 0]]
      .map(([name, width, height, bitrate, abitrate, enabled]) => ({ name, codec: 'h264', width, height, bitrate, abitrate, enabled }))
    : [['radyo.mp3', 'mp3', 192, 1], ['mobil.aac', 'aac', 64, 1]].map(([name, codec, bitrate, enabled]) => ({ name, codec, bitrate, abitrate: 0, enabled }));
  for (const o of O) insert('outputs', { channel_id: id, ...o });
  insert('playlists', { channel_id: id, name: t('Woulman jeneral'), descr: t('Jwe tout tan lè pa gen lòt pwogram'), type: 'std', created: now() });
  insert('playlists', { channel_id: id, name: t('Sekou'), descr: t('Jwe sèlman si pa gen anyen ankò'), type: 'fallback', created: now() });
  return channel(id);
}
export function saveCfg(id, patch) { const c = channel(id); update('channels', id, { cfg: JSON.stringify({ ...c.cfg, ...patch }) }); return channel(id); }

// Lè a nan zòn lè platfòm nan. Jou 0 = Lendi.
export const TZ = () => setting('tz') || 'America/Port-au-Prince';
const fmts = new Map();
export function local(t = now()) {
  const z = TZ(); let f = fmts.get(z);
  if (!f) fmts.set(z, f = new Intl.DateTimeFormat('en-GB', { timeZone: z, weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' }));
  const p = Object.fromEntries(f.formatToParts(new Date(t * 1000)).map((x) => [x.type, x.value]));
  return { day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday), min: +p.hour * 60 + +p.minute, sec: +p.second, date: `${p.year}-${p.month}-${p.day}` };
}
