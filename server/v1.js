// API jesyon an: /api/v1. Adrès sa yo pa janm chanje, menm lè andedan sistèm nan chanje: lis ki anba a mare chak adrès ak wout ki fè travay la.
import path from 'node:path';
import fs from 'node:fs';
import { ROOT, VERSION } from './config.js';
import { all, get, now, run, setting } from './db.js';
import { bySlug } from './channels.js';
import { PERMS, can } from './dwa.js';
import { langOf, tr } from './lang.js';
import { icon } from './mak.js';
import { Err, ext, fail, find, gate, limit, list, perform, route } from './http.js';

const C = '/channels/:ch';
/** Chak liy: metòd, adrès, sa li fè, egzanp kò a, wout andedan an (lè li pa menm non an). "@" = yon fichye monte, "→" = yon fichye desann. */
const CAT = [
  ['Kòmanse', [
    ['GET', '/', 'Vèsyon an, non platfòm nan ak dwa kle a', , '/api/v1-enfo'],
    ['GET', '/openapi.json', 'Lis tout fonksyon yo pou Postman ak lòt zouti (OpenAPI)', , '/api/v1-openapi'],
    ['POST', '/batch', 'Fè jiska 100 aksyon nan yon sèl demann', { stop_on_error: false, ops: [{ method: 'POST', path: '/channels/tanbou-tv/power', body: { do: 'restart' } }, { method: 'GET', path: '/system' }] }, '/api/v1-lo'],
    ['GET', '/events', 'Evènman an dirèk (SSE). Koneksyon an rete louvri', , '/api/evenman'],
    ['GET', '/events/history', 'Dènye evènman yo. after=ID pou sa ki vini apre', , '/api/evenman/lis'],
  ]],
  ['Chèn', [
    ['GET', '/channels', 'Lis chèn yo ak eta yo'],
    ['POST', '/channels', 'Kreye yon chèn TV (tv) oswa radyo (rd)', { type: 'tv', name: 'Tanbou TV', descr: '' }],
    ['GET', C, 'Tout reglaj yon chèn'],
    ['PATCH', C, 'Chanje non, adrès oswa reglaj yon chèn', { name: 'Tanbou TV', cfg: { ticker_on: true, ticker: 'Nouvèl la' } }],
    ['DELETE', C, 'Efase yon chèn nèt. Ekri non li pou konfime', { confirm: 'Tanbou TV' }],
    ['POST', C + '/power', 'Limen (on), kanpe (off) oswa relanse (restart)', { do: 'restart' }],
    ['GET', C + '/live', 'Sa k ap pase kounye a: tit, moun, siyal, fil la'],
    ['GET', C + '/chart', 'Kantite moun sou yon peryòd. r=1, 24, 7 oswa 30'],
    ['GET', C + '/logs', 'Jounal chèn nan'],
    ['POST', C + '/newkey', 'Chanje kle difizyon an: main oswa back', { slot: 'main' }],
    ['PUT', C + '/logo', 'Mete logo a', '@'],
    ['GET', C + '/look', 'Aparans sit la', , '/api/ch/:ch/mak'],
    ['PUT', C + '/look', 'Pibliye yon aparans sit', { look: { own: true, ac: '#1976d2' } }, '/api/ch/:ch/mak'],
  ]],
  ['Antèn', [
    ['POST', C + '/skip', 'Sote tit la'],
    ['POST', C + '/queue', 'Mete yon tit nan fil la. last: nan fen an', { media: 12, last: false }],
    ['POST', C + '/queue/order', 'Chanje lòd fil la', { ids: [3, 1, 2] }],
    ['POST', C + '/queue/clear', 'Vide fil la'],
    ['DELETE', C + '/queue/:id', 'Retire yon tit nan fil la'],
    ['POST', C + '/livetitle', 'Chanje tit live la', { title: 'Match la an dirèk' }],
    ['POST', C + '/kickdj', 'Dekonekte DJ ki sou antèn nan'],
    ['POST', C + '/over', 'Jwe yon son sou chante a (radyo)', { media: 12 }],
    ['PUT', C + '/track', 'Mete yon vwa ant 2 chante (radyo)', '@'],
    ['GET', C + '/banners', 'Lis banyè yo (TV)'],
    ['POST', C + '/banners', 'Kreye yon banyè', { name: 'Nouvèl', kind: 'flash', label: 'DÈNYE NOUVÈL', body: 'Tèks la', pos: 'bl', size: 30, secs: 10, every: 0 }],
    ['PATCH', C + '/banners/:id', 'Modifye yon banyè', { body: 'Lòt tèks' }],
    ['DELETE', C + '/banners/:id', 'Efase yon banyè'],
    ['PUT', C + '/banners/:id/image', 'Mete imaj yon banyè', '@'],
    ['POST', C + '/banners/:id/show', 'Montre yon banyè sou ekran an'],
    ['POST', C + '/banners/hide', 'Retire banyè ki sou ekran an'],
    ['POST', C + '/invite', 'Kreye yon lyen envite pou estidyo a'],
    ['DELETE', C + '/invite', 'Fèmen tout lyen envite yo'],
  ]],
  ['Rejis', [
    ['GET', C + '/switcher', 'Eta rejis la: sous, kouch, volim, destinasyon (TV)', , '/api/ch/:ch/rejis'],
    ['POST', C + '/switch', 'Mete yon sous sou antèn: main, back, studio, kam1, pwogram, oswa vid pou otomatik', { slot: 'pwogram', fade: 1000 }, '/api/ch/:ch/rejis/sous'],
    ['POST', C + '/mix', 'Volim yo: 0 = etenn, 1 = nòmal, 2 = doub', { file: 1, live: 1, master: 1 }, '/api/ch/:ch/rejis/son'],
    ['POST', C + '/rec', 'Kòmanse oswa kanpe anrejistreman pwogram nan', { on: true }],
    ['POST', C + '/cameras', 'Fè yon kòd QR pou yon telefòn vin yon kamera', { url: 'https://live.egzanp.com' }, '/api/ch/:ch/kamera'],
    ['DELETE', C + '/cameras', 'Fèmen tout kòd kamera yo', , '/api/ch/:ch/kamera'],
    ['POST', C + '/phone', 'Louvri yon live ak yon telefòn. Repons lan gen kle sesyon an', { name: 'Telefòn mwen', air: true }, '/api/ch/:ch/voye'],
    ['GET', C + '/phone', 'Dènye live ki fèt ak telefòn', , '/api/ch/:ch/voye'],
    ['DELETE', C + '/phone/:slot', 'Dekonekte yon kamera', , '/api/ch/:ch/voye/:slot'],
    ['PUT', C + '/talk', 'Pale sou mizik la (radyo)', '@', '/api/ch/:ch/pale'],
    ['GET', C + '/jingles', 'Son kout ou ka jwe sou mizik la (radyo)'],
  ]],
  ['Règ ak ijans', [
    ['GET', '/rules', 'Tout règ otomatik yo'],
    ['POST', C + '/rules', 'Kreye yon règ', { name: 'Sekou', trig: { t: 'crash' }, acts: [{ a: 'tell', text: 'Chèn nan tonbe' }], cool: 5 }],
    ['PATCH', C + '/rules/:id', 'Modifye yon règ', { enabled: false }],
    ['DELETE', C + '/rules/:id', 'Efase yon règ'],
    ['POST', C + '/rules/:id/run', 'Teste yon règ kounye a'],
    ['GET', '/emergency', 'Mesaj ijans ki sou antèn nan', , '/api/ijans'],
    ['POST', '/emergency', 'Mete yon mesaj ijans sou plizyè chèn', { text: 'Siklòn ap apwoche. Rete lakay ou.', chs: [1, 2], min: 0, every: 60 }, '/api/ijans'],
    ['DELETE', '/emergency', 'Retire mesaj ijans la', , '/api/ijans'],
    ['PUT', '/emergency/voice', 'Mete vwa ki pral pase sou radyo yo', '@', '/api/ijans/vwa'],
  ]],
  ['Medya', [
    ['GET', C + '/media', 'Lis fichye yo'],
    ['PUT', C + '/upload', 'Monte yon fichye. name=non.mp4, playlist=ID, folder=dosye', '@'],
    ['POST', C + '/fetch', 'Rale yon fichye depi yon lyen', { url: 'https://egzanp.com/video.mp4', playlist: 1 }],
    ['PATCH', C + '/media/:id', 'Modifye yon fichye', { title: 'Nouvo tit', artist: '', folder: '', playlists: [1] }],
    ['DELETE', C + '/media/:id', 'Efase yon fichye'],
    ['GET', C + '/media/:id/file', 'Telechaje yon fichye', '→'],
    ['GET', C + '/media/:id/cut', 'Lyen videyo a ak ti imaj yo, pou chwazi kote pou koupe', , '/api/ch/:ch/media/:id/koupe'],
    ['GET', C + '/media/:id/wave', 'Fòm son yon tit: 80 ba, 0 a 100', , '/api/ch/:ch/media/:id/fom'],
    ['GET', C + '/media/:id/lyrics', 'Pawòl yon chante', , '/api/ch/:ch/media/:id/pawol'],
    ['PUT', C + '/media/:id/lyrics', 'Chanje pawòl yon chante', { text: '[00:12.0]Premye liy lan' }, '/api/ch/:ch/media/:id/pawol'],
    ['GET', C + '/folders', 'Lis dosye yo'],
  ]],
  ['Playlist ak orè', [
    ['GET', C + '/playlists', 'Lis playlist yo'],
    ['POST', C + '/playlists', 'Kreye yon playlist', { name: 'Maten', type: 'std', ordering: 'shuffle', weight: 3, enabled: true }],
    ['PATCH', C + '/playlists/:id', 'Modifye yon playlist', { enabled: false }],
    ['DELETE', C + '/playlists/:id', 'Efase yon playlist'],
    ['GET', C + '/playlists/:id/items', 'Tit ki nan yon playlist'],
    ['PUT', C + '/playlists/:id/items', 'Ranplase tit ki nan yon playlist', { ids: [12, 13, 14] }],
    ['GET', C + '/schedule', 'Orè a'],
    ['POST', C + '/schedule', 'Mete yon pwogram. days: 0 = lendi. start ak stop an minit', { title: 'Jounal', kind: 'playlist', playlist_id: 1, days: '01234', start: 360, stop: 420, hard: true }],
    ['PATCH', C + '/schedule/:id', 'Modifye yon pwogram', { start: 390 }],
    ['DELETE', C + '/schedule/:id', 'Efase yon pwogram'],
    ['GET', C + '/clocks', 'Wou lè yo (radyo)'],
    ['POST', C + '/clocks', 'Kreye yon wou lè', { name: 'Maten', hours: [6, 7, 8], steps: [{ pl: 1, n: 3 }], enabled: true }],
    ['PATCH', C + '/clocks/:id', 'Modifye yon wou lè', { enabled: false }],
    ['DELETE', C + '/clocks/:id', 'Efase yon wou lè'],
  ]],
  ['Videyo ak podkas', [
    ['GET', C + '/episodes', 'Lis epizòd podkas yo'],
    ['POST', C + '/episodes', 'Kreye yon epizòd', { title: 'Epizòd 1', descr: '', media_id: 12, public: true }],
    ['PATCH', C + '/episodes/:id', 'Modifye yon epizòd', { public: false }],
    ['DELETE', C + '/episodes/:id', 'Efase yon epizòd'],
    ['GET', C + '/clips', 'Klip yo ak sa ki ka koupe'],
    ['POST', C + '/clips', 'Koupe yon klip nan yon videyo', { media: 12, a: 30, b: 90, title: 'Bèl moman', shape: 'wide', logo: true, text: '', fade: true }],
    ['POST', C + '/clips/live', 'Koupe dènye minit live la', { min: 5 }],
    ['GET', C + '/captions', 'Soutit yo'],
    ['POST', C + '/captions', 'Mande soutit otomatik', { media: 12, lang: 'ht', en: false }],
    ['POST', C + '/captions/import', 'Mete yon fichye soutit SRT oswa VTT', { media: 12, lang: 'ht', text: '1\n00:00:01,000 --> 00:00:03,000\nBonjou' }],
    ['GET', C + '/captions/:id', 'Tèks yon soutit'],
    ['PATCH', C + '/captions/:id', 'Korije oswa pibliye yon soutit', { public: true }],
    ['DELETE', C + '/captions/:id', 'Efase yon soutit'],
    ['GET', C + '/captions/:id/file', 'Telechaje yon soutit', '→'],
  ]],
  ['Difizyon', [
    ['GET', C + '/outputs', 'Kalite yo'],
    ['POST', C + '/outputs', 'Ajoute yon kalite', { name: '720p', codec: 'h264', width: 1280, height: 720, bitrate: 2800, abitrate: 128, enabled: true }],
    ['PATCH', C + '/outputs/:id', 'Modifye yon kalite', { enabled: false }],
    ['DELETE', C + '/outputs/:id', 'Efase yon kalite'],
    ['GET', C + '/restreams', 'Rezo sosyal yo'],
    ['POST', C + '/restreams', 'Ajoute yon destinasyon', { name: 'YouTube', url: 'rtmp://a.rtmp.youtube.com/live2', key: 'KLE-A', mode: 'all', enabled: true }],
    ['PATCH', C + '/restreams/:id', 'Modifye yon destinasyon', { enabled: false }],
    ['DELETE', C + '/restreams/:id', 'Efase yon destinasyon'],
    ['GET', C + '/djs', 'Kont DJ yo'],
    ['POST', C + '/djs', 'Kreye yon kont DJ', { name: 'DJ Sonson', username: 'sonson', pass: 'yon-modpas', enabled: true }],
    ['PATCH', C + '/djs/:id', 'Modifye yon kont DJ', { enabled: false }],
    ['DELETE', C + '/djs/:id', 'Efase yon kont DJ'],
    ['PUT', C + '/djs/:id/photo', 'Mete foto yon DJ', '@'],
    ['GET', C + '/webhooks', 'Webhook yo'],
    ['POST', C + '/webhooks', 'Kreye yon webhook', { name: 'Sit mwen', url: 'https://egzanp.com/hook', events: 'live,channel', secret: '', enabled: true }],
    ['PATCH', C + '/webhooks/:id', 'Modifye yon webhook', { enabled: false }],
    ['DELETE', C + '/webhooks/:id', 'Efase yon webhook'],
    ['POST', C + '/webhooks/:id/test', 'Teste yon webhook'],
  ]],
  ['Piblik la', [
    ['GET', C + '/audience', 'Moun ki konekte kounye a'],
    ['DELETE', C + '/audience/:id', 'Dekonekte yon moun'],
    ['GET', C + '/report', 'Rapò. days=7'],
    ['GET', C + '/report.csv', 'Rapò 30 jou an CSV', '→'],
    ['GET', C + '/history', 'Sa ki te jwe deja'],
    ['GET', C + '/requests', 'Demann chante yo'],
    ['PATCH', C + '/requests/:id', 'Aksepte (ok) oswa refize (no) yon demann', { status: 'ok' }],
    ['GET', C + '/chat', 'Mesaj chat yo'],
    ['POST', C + '/chat', 'Ekri nan chat la', { text: 'Byenveni!' }],
    ['PATCH', C + '/chat/:id', 'Kache oswa montre yon mesaj', { hidden: true }],
    ['GET', C + '/voices', 'Mesaj vwa koutè yo'],
    ['GET', C + '/voices/:id/audio', 'Koute yon mesaj vwa', '→', '/api/ch/:ch/voices/:id/son'],
    ['PATCH', C + '/voices/:id', 'Refize (no) oswa remete (new) yon mesaj vwa', { status: 'no' }],
    ['POST', C + '/voices/:id/air', 'Voye yon mesaj vwa sou antèn'],
    ['DELETE', C + '/voices/:id', 'Efase yon mesaj vwa'],
    ['GET', C + '/votes', 'Vòt koutè yo'],
    ['GET', C + '/blocks', 'Peyi, IP ak mo ki bloke'],
    ['POST', C + '/blocks', 'Bloke yon IP (ip), yon peyi (country) oswa yon non nan chat (chat)', { kind: 'ip', value: '203.0.113.7', note: '' }],
    ['PATCH', C + '/blocks/:id', 'Modifye yon blokaj', { note: '' }],
    ['DELETE', C + '/blocks/:id', 'Retire yon blokaj'],
  ]],
  ['Ekip', [
    ['GET', '/team/chat', 'Chat ekip la. after=ID pou sa ki vini apre'],
    ['POST', '/team/chat', 'Ekri nan chat ekip la', { text: 'Nou sou antèn nan 5 minit' }],
    ['PUT', '/team/chat/voice', 'Voye yon mesaj vwa nan chat ekip la', '@'],
    ['DELETE', '/team/chat/:id', 'Efase yon mesaj'],
    ['POST', '/command', 'Konprann yon kòmand ekri. Li pa fè l', { text: 'relanse Tanbou TV' }, '/api/komand'],
    ['PUT', '/command/voice', 'Konprann yon kòmand vwa. l=ht, fr, en oswa es', '@', '/api/komand/vwa'],
    ['GET', '/users', 'Lis kont yo'],
    ['POST', '/users', 'Kreye yon kont. San modpas, repons lan gen yon lyen envitasyon', { name: 'Marie', email: 'marie@egzanp.com', admin: false, access: [{ ch: 1, role: 'dj' }] }],
    ['PATCH', '/users/:id', 'Modifye oswa bloke yon kont', { enabled: false }],
    ['DELETE', '/users/:id', 'Efase yon kont'],
    ['POST', '/users/:id/invite', 'Fè yon nouvo lyen envitasyon'],
    ['GET', '/users/:id/sessions', 'Aparèy ki konekte sou yon kont'],
    ['POST', '/users/:id/logout', 'Dekonekte yon kont toupatou', , '/api/users/:id/out'],
    ['GET', '/roles', 'Wòl yo ak dwa yo'],
    ['POST', '/roles', 'Kreye yon wòl', { name: 'Jounalis', descr: '', perms: ['live', 'grafik'] }],
    ['PATCH', '/roles/:id', 'Modifye yon wòl', { perms: ['live'] }],
    ['DELETE', '/roles/:id', 'Efase yon wòl'],
    ['GET', '/audit', 'Ki moun ki fè kisa. q=mo, user=ID, ch=ID', , '/api/istwa'],
    ['GET', '/audit.csv', 'Istorik la an CSV', '→', '/api/istwa.csv'],
  ]],
  ['Mesaj', [
    ['GET', '/messaging', 'Kanal mesaj yo ak moun ki resevwa alèt yo', , '/api/mesaj'],
    ['POST', '/messaging/send', 'Voye yon mesaj bay tout moun, oswa yon sèl. to: nimewo moun nan', { text: 'Nou relanse chèn nan', to: null }, '/api/mesaj/voye'],
    ['POST', '/messaging/bots', 'Ajoute yon kanal: telegram, whatsapp, discord, slack, email oswa sms', { kind: 'telegram', name: 'Bòt mwen', cfg: { token: '123456:ABC' } }, '/api/mesaj/bots'],
    ['PATCH', '/messaging/bots/:id', 'Modifye yon kanal', { enabled: false }, '/api/mesaj/bots/:id'],
    ['DELETE', '/messaging/bots/:id', 'Efase yon kanal', , '/api/mesaj/bots/:id'],
    ['POST', '/messaging/dests', 'Ajoute yon adrès ki resevwa alèt yo', { bot: 1, name: 'Biwo', addr: 'biwo@egzanp.com', events: ['channel', 'disk'], chs: [], lang: 'ht' }, '/api/mesaj/dests'],
    ['PATCH', '/messaging/dests/:id', 'Chanje sa yon moun resevwa', { events: ['channel', 'backup'] }, '/api/mesaj/dests/:id'],
    ['DELETE', '/messaging/dests/:id', 'Retire yon moun', , '/api/mesaj/dests/:id'],
    ['POST', '/messaging/dests/:id/test', 'Voye yon mesaj tès', , '/api/mesaj/dests/:id/test'],
  ]],
  ['Sèvè a', [
    ['GET', '/system', 'Pwosesè, memwa, disk, rezo ak sèvis yo'],
    ['POST', '/system/restart', 'Relanse yon sèvis', { id: 'nginx' }],
    ['GET', '/logs', 'Jounal sistèm nan'],
    ['GET', '/settings', 'Reglaj platfòm nan'],
    ['PATCH', '/settings', 'Chanje reglaj platfòm nan', { name: 'Tanbou', tz: 'America/Port-au-Prince', host: 'live.egzanp.com' }],
    ['GET', '/look', 'Aparans platfòm nan', , '/api/mak'],
    ['PUT', '/look', 'Pibliye yon aparans platfòm', { name: 'Tanbou', look: { tv: { ac: '#e8590c' } } }, '/api/mak'],
    ['GET', '/backups', 'Kopi sekou yo'],
    ['POST', '/backups', 'Fè yon kopi sekou kounye a'],
    ['GET', '/backups/:id/file', 'Telechaje yon kopi sekou', '→'],
    ['DELETE', '/backups/:id', 'Efase yon kopi sekou'],
    ['POST', '/backups/:id/restore', 'Remete yon kopi sekou. Sèvè a relanse'],
    ['GET', '/offsite', 'Kopi deyò a (S3) ak dènye fwa li fèt', , '/api/deyo'],
    ['PATCH', '/offsite', 'Chanje kopi deyò a', { on: true, media: true }, '/api/deyo'],
    ['POST', '/offsite/push', 'Voye yon kopi deyò kounye a', , '/api/deyo/voye'],
    ['POST', '/offsite/pull', 'Rale medya ki manke sou sèvè a', , '/api/deyo/rale'],
    ['GET', '/offsite/backups', 'Kopi ki sou S3 a', , '/api/deyo/kopi'],
    ['POST', '/offsite/restore/:id', 'Remete yon kopi ki soti deyò', , '/api/deyo/remete/:id'],
    ['POST', '/captions/models/:id', 'Enstale yon modèl soutit', , '/api/soutit/model/:id'],
    ['DELETE', '/captions/models/:id', 'Efase yon modèl soutit', , '/api/soutit/model/:id'],
  ]],
];
/** Wout ki pa nan API a: paj piblik yo, kont moun nan menm, ak ti detay panel la sèlman bezwen. */
export const SKIP = [/^\w+ \/api\/pub\//, /^\w+ \/api\/me\b/, /^\w+ \/api\/(apikeys|setup|login|logout|invite)\b/, /^GET \/api\/ch\/:ch\/(banners\/:id\/image|captions\/:id\/video)$/, /mak\/(tounen|imaj)/, /^DELETE \/api\/deyo$/, /^GET \/api\/deyo\/vod$/, /^GET \/api\/kle/, /\/api\/mesaj\/lyen/, /\/api\/app\/kod/];

const inner = (p) => (p === C ? '/api/ch/:ch' : p.startsWith(C + '/') ? '/api/ch/:ch' + p.slice(C.length) : '/api' + p);
const reOf = (p) => new RegExp('^/api/v1' + (p === '/' ? '/?' : p.replace(/\./g, '\\.').replace(/:(\w+)/g, '(?<$1>[^/]+)')) + '$');
export const V1 = CAT.flatMap(([g, L]) => L.map(([m, p, x, b, to]) => ({ g, m, p, x, body: b === '@' || b === '→' ? undefined : b, up: b === '@', down: b === '→', to: m + ' ' + (to || inner(p)), re: reOf(p) })));
let table; const byDef = () => table ||= new Map(list().map((r) => [r.m + ' ' + r.p, r]));
/** Yon chèn ka site ak nimewo li oswa ak adrès kout li. */
const chan = (v) => (/^\d+$/.test(v) ? v : String(bySlug(v)?.id || 0));
ext.v1 = (m, p) => {
  let wrong = false;
  for (const e of V1) { const k = e.re.exec(p); if (!k) continue; if (e.m !== m) { wrong = true; continue; } const a = { ...k.groups }; for (const n in a) a[n] = decodeURIComponent(a[n]); if (a.ch) a.ch = chan(a.ch); return { r: byDef().get(e.to), p: a, text, e }; }
  if (wrong) throw new Err(405, 'Adrès sa a pa aksepte metòd sa a'); return null;
};

// ───────────── Kòmanse ─────────────
route('GET /api/v1-enfo', { me: 1 }, (cx) => { const u = cx.user, k = u.key && get('SELECT until, rate, danger FROM apikeys WHERE id=?', u.key.id); return { name: setting('brand') || 'Tanbou', icon: icon('b'), version: VERSION, time: now(), user: { id: u.id, name: u.name, admin: u.admin }, key: k ? { name: u.key.name, until: k.until || null, rate: k.rate, danger: !!k.danger } : null, channels: all('SELECT id, slug, name, type FROM channels ORDER BY id').filter((c) => can(u, c.id)).map((c) => ({ ...c, perms: u.admin ? ['*'] : [...u.access.get(c.id)] })) }; });

/** Yon repons ki rete nan memwa, pou chak aksyon nan yon lo. */
const mem = () => ({ headersSent: false, h: {}, setHeader() {}, getHeader() {}, removeHeader() {}, writeHead(s) { this.headersSent = true; this.s = s; return this; }, end(b) { this.b = b; this.writableEnded = true; }, once() {}, on() {} });
/** Fè yon sèl aksyon nan non yon moun. Bòt mesaj yo sèvi avè l tou. cx: { user, ip, req } */
export async function op(cx, o) {
  try {
    const m = String(o?.method || 'GET').toUpperCase(), url = new URL('http://x/api/v1' + (String(o?.path || '').startsWith('/') ? '' : '/') + String(o?.path || '')), hit = ext.v1(m, url.pathname);
    if (!hit) throw new Err(404, 'Pa jwenn'); if (hit.e.up || hit.e.down || ['/batch', '/events'].includes(hit.e.p)) throw new Err(400, 'Aksyon sa a pa ka antre nan yon lo');
    const res = mem(), req = { method: m, headers: cx.req.headers, socket: cx.req.socket }, sub = { req, res, url, q: url.searchParams, p: hit.p, ip: cx.ip, user: cx.user, body: o.body && typeof o.body === 'object' ? o.body : {} };
    gate(cx.user, sub.p.ch, hit.r.opts); return { status: 200, data: (await perform(hit.r, sub)) ?? { ok: true } };
  } catch (e) { if (!e.status) console.error(e); return { status: e.status || 500, ...fail(e, cx.req) }; }
}
route('POST /api/v1-lo', { me: 1, n: 0 }, async (cx) => {
  const ops = cx.body.ops; if (!Array.isArray(ops) || !ops.length || ops.length > 100) throw new Err(400, 'Mete ant 1 ak 100 aksyon'); const out = []; let bad = 0;
  for (const o of ops) {
    const r = await op(cx, o); if (r.status >= 400) bad++;
    out.push(r); if (bad && cx.body.stop_on_error) break;
  }
  return { ok: !bad, done: out.length - bad, failed: bad, skipped: ops.length - out.length, results: out };
});

// ───────────── Dokimantasyon ─────────────
const need = (o) => (o.pub ? '' : o.me ? '' : o.admin ? 'sistem' : [].concat(o.can || (o.see === true ? '' : ['gade', ...o.see])).join(' '));
export const docs = () => CAT.map(([g]) => ({ g, L: V1.filter((e) => e.g === g).map((e) => { const o = byDef().get(e.to).opts; return { m: e.m, p: e.p, x: e.x, body: e.body, up: e.up, down: e.down, danger: !!o.danger, need: need(o) }; }) }));
route('GET /api/kle-dok', { nokey: 1, can: ['api'], tr: (o, t) => ({ perms: o.perms.map(([k, ...r]) => [k, ...r.map(t)]), L: o.L.map((g) => ({ g: t(g.g), L: g.L.map((e) => ({ ...e, x: t(e.x) })) })) }) }, (cx) => ({ perms: PERMS.filter(([k]) => can(cx.user, null, [k])).map(([k, l, x]) => [k, l, x]), L: docs() }));
/** Menm lis la nan fòma OpenAPI, pou Postman ak lòt zouti. */
export function openapi(base, t = (x) => x) {
  const P = {}; for (const e of V1) { const o = byDef().get(e.to).opts, ids = [...e.p.matchAll(/:(\w+)/g)].map((m) => m[1]); (P[e.p.replace(/:(\w+)/g, '{$1}')] ||= {})[e.m.toLowerCase()] = { tags: [t(e.g)], summary: t(e.x), 'x-danger': !!o.danger, parameters: ids.map((n) => ({ name: n, in: 'path', required: true, schema: { type: 'string' } })), ...((e.body || e.up) && { requestBody: { content: e.up ? { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } : { 'application/json': { example: e.body } } } }), responses: { 200: { description: 'OK' }, default: { description: 'Error', content: { 'application/json': { schema: { type: 'object', properties: { error: { type: 'string' }, code: { type: 'string' } } } } } } } }; }
  return { openapi: '3.0.3', info: { title: 'API', version: '1' }, servers: [{ url: base + '/api/v1' }], security: [{ kle: [] }], components: { securitySchemes: { kle: { type: 'http', scheme: 'bearer' } } }, paths: P };
}

route('GET /api/v1-openapi', { me: 1 }, (cx) => { const l = langOf(cx.req); return openapi(`${cx.req.headers['x-forwarded-proto'] || 'http'}://${cx.req.headers.host}`, (x) => tr(l, x)); });

// ───────────── Tablo pou tèminal la ─────────────
const TIME = /^(t|at|started|created|last_used|until|next)$/;
const cell = (v, k) => (v === null || v === undefined || v === '' ? '-' : v === true ? '+' : v === false ? '-' : TIME.test(k) && v > 1e9 ? new Intl.DateTimeFormat('sv-SE', { timeZone: setting('tz') || 'UTC', dateStyle: 'short', timeStyle: 'medium' }).format(v * 1000) : typeof v === 'object' ? JSON.stringify(v).slice(0, 400) : String(v).replace(/[\x00-\x1f\x7f-\x9f]+/g, ' '));
/** pick: ki pati nan repons lan. cols: ki kolòn. wide: pa koupe tèks long yo. */
export function text(o, q) {
  if (q.get('pick')) o = Object(o)[q.get('pick')]; if (o === null || o === undefined) return 'OK\n'; const W = q.get('cols')?.split(','), L = Array.isArray(o) ? o : null, max = q.get('wide') ? 2000 : 60; if (typeof o !== 'object') return o + '\n';
  if (!L) { const E = Object.entries(o).filter(([k]) => !W || W.includes(k)), w = Math.max(0, ...E.map(([k]) => k.length)); return E.map(([k, v]) => k.padEnd(w + 2) + cell(v, k)).join('\n') + '\n'; }
  if (!L.length) return '-\n'; if (typeof L[0] !== 'object') return L.join('\n') + '\n';
  const K = W || Object.keys(L[0]).filter((k) => L.some((r) => r[k] !== null && typeof r[k] !== 'object' && r[k] !== '')).slice(0, 8), T = [K, ...L.map((r) => K.map((k) => [...cell(r[k], k)].slice(0, max).join('')))], w = K.map((_, i) => Math.max(...T.map((r) => [...r[i]].length)));
  return T.map((r, n) => r.map((c, i) => (n ? c : c.toUpperCase()) + ' '.repeat(w[i] - [...c].length)).join('  ').trimEnd()).join('\n') + '\n';
}

// ───────────── Jounal API a, 30 jou ─────────────
route('GET /api/kle-jounal', { nokey: 1, can: ['api'] }, (cx) => all('SELECT id, t, key_name, ip, method, path, status, ms FROM apilog WHERE ' + (cx.user.admin ? '?>0' : 'user_id=?') + (cx.q.get('bad') ? ' AND status>=400' : '') + ' ORDER BY id DESC LIMIT 300', cx.user.id));
setInterval(() => { run('DELETE FROM apilog WHERE t<?', now() - 30 * 86400); run('DELETE FROM apilog WHERE id<(SELECT MAX(id)-200000 FROM apilog)'); }, 3600e3).unref();

const cli = fs.readFileSync(path.join(ROOT, 'server', 'platfom.sh'), 'utf8');
route('GET /zouti/platfom', { pub: 1 }, (cx) => { limit('zouti' + cx.ip, 60, 60); cx.res.setHeader('content-disposition', 'attachment; filename="platfom"'); cx.res.writeHead(200, { 'content-type': 'text/x-shellscript; charset=utf-8' }); cx.res.end(cli); return cx.res; });
