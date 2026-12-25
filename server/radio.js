// Motè radyo a: yon Liquidsoap pou chak estasyon. Chwa chante yo fèt nan picker.js.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { RUN, MEDIA, API_PORT, ICE_PORT } from './config.js';
import { get, all, run, insert, update, now, secret, log } from './db.js';
import { channel, channels, outputs, local } from './channels.js';
import { Proc, proc } from './proc.js';
import { reloadIcecast, iceAdmin } from './infra.js';
import * as picker from './picker.js';
import * as aud from './audience.js';
import { allowed } from './geo.js';
import { fire } from './hooks.js';
import { addMedia } from './media.js';
import { verify } from './crypt.js';

const S = new Map(); // eta an dirèk chak estasyon
export const state = (id) => S.get(+id) || (S.set(+id, { on: null, pending: null, live: null, up: 0 }), S.get(+id));
const q = (s) => '"' + String(s ?? '').replace(/[\\"]/g, '\\$&').replace(/#\{/g, '# {').replace(/[\r\n]/g, ' ') + '"';
const f = (n) => { const x = Number(n) || 0; return Number.isInteger(x) ? x + '.' : String(x); };

// Pò DJ a ak pò + 1 (ansyen pwotokòl Shoutcast) louvri pou deyò. Pò kontwòl la rete anndan kontenè a.
const ctlPort = (c) => c.port + 500;

function enc(o) {
  if (o.codec === 'aac') return `%ffmpeg(format="adts", %audio(codec="aac", b="${o.bitrate}k", samplerate=44100, channels=2))`;
  if (o.codec === 'opus') return `%ffmpeg(format="ogg", %audio(codec="libopus", b="${o.bitrate}k", samplerate=48000, channels=2))`;
  return `%mp3(bitrate=${o.bitrate}, samplerate=44100, stereo=true, id3v2=false)`;
}

export function script(c) {
  const g = c.cfg, api = `http://127.0.0.1:${API_PORT}/internal/${secret('internal')}/rd/${c.id}`;
  const L = [];
  L.push(`settings.log.stdout := true
settings.log.file := false
settings.log.level := 3
settings.init.allow_root := true
settings.server.telnet := false
settings.harbor.bind_addrs := ["0.0.0.0"]
api = ${q(api)}
def say(path, m) =
  thread.run(fast=false, fun () -> ignore(http.post(headers=[("Content-Type","application/json")], data=json.stringify(m), timeout=5., "#{api}/#{path}")))
end
def next() =
  r = http.get(timeout=8., "#{api}/next")
  u = string.trim(r)
  if r.status_code == 200 and u != "" then request.create(u) else null() end
end
auto = request.dynamic(id="auto", prefetch=1, retry_delay=2., timeout=30., next)`);
  if (g.norm) L.push('auto = amplify(override="liq_amplify", 1., auto)');
  if (g.xfade !== 'etenn' && g.xdur > 0) L.push(`auto = crossfade(duration=${f(g.xdur + 1)}, fade_in=${f(Math.min(1.5, g.xdur / 2))}, fade_out=${f(g.xdur)}, smart=${g.xfade === 'entelijan'}, auto)`);
  L.push('radio = fallback(id="main", track_sensitive=false, [auto, blank(id="silans")])');
  if (g.dj_on) {
    // De pòt pou DJ yo: Icecast sou /live, ak ansyen pwotokòl Shoutcast la, ki pa ka chwazi pwen koneksyon (li toujou ale sou /, pò + 1).
    L.push(`dj = ref("")
door = ref("")
def auth(me, l) =
  if door() != "" and door() != me then false else
  r = http.post(headers=[("Content-Type","application/json")], data=json.stringify({user=l.user, password=l.password, address=l.address}), timeout=5., "#{api}/auth")
  if r.status_code == 200 then dj := string.trim(r); true else false end
  end
end
def harb(me, mount) =
  input.harbor(id=me, mount, port=${c.port}, auth=fun(l) -> auth(me, l), buffer=2., max=10., icy=true, replay_metadata=true,
    on_connect=fun(_) -> begin door := me; say("live", {on=true, dj=dj()}) end, on_disconnect=fun() -> begin door := ""; say("live", {on=false, dj=dj()}) end)
end
ice = harb("live", "live")
shout = harb("shout", "/")
live = fallback(id="dj", track_sensitive=false, [ice, shout])
live_m = source.on_metadata(live, fun(m) -> say("meta", m))
def to_live(a, b) = add(normalize=false, [fade.in(duration=.5, b), fade.out(duration=1., a)]) end
radio = fallback(id="antenn", track_sensitive=false, transitions=[to_live, to_live], [live_m, radio])`);
    if (g.rec) L.push(`output.file(id="rec", fallible=true, %mp3(bitrate=192), reopen_on_metadata=fun(_) -> false, on_close=fun(p) -> say("rec", {file=p}), ${q(path.join(RUN, `rec-${c.id}-`) + '%Y%m%d-%H%M%S.mp3')}, live)`);
  }
  if (g.sil_on) L.push(`radio = blank.detect(id="alet", max_blank=${f(g.sil_sec)}, min_noise=.5, threshold=-50., track_sensitive=false, on_noise=fun() -> say("silans", {on=false}), fun() -> say("silans", {on=true}), radio)`);
  // Jingle ak siyal lè a jwe sou mizik la, ki bese pandan tan sa a.
  L.push(`over = request.queue(id="over")
radio = smooth_add(duration=.4, p=.22, normal=radio, special=source.drop.metadata(amplify(override="liq_amplify", 1., over)))`);
  const k = (db) => f((10 ** (db / 20) - 1).toFixed(4));
  if (g.bass) L.push(`radio = add(normalize=false, [radio, amplify(${k(g.bass)}, filter.iir.butterworth.low(frequency=140., radio))])`);
  if (g.treble) L.push(`radio = add(normalize=false, [radio, amplify(${k(g.treble)}, filter.iir.butterworth.high(frequency=6000., radio))])`);
  const comp = { dous: ['-16.', '1.8', '1.5'], radyo: ['-18.', '3.', '4.'], fo: ['-22.', '5.', '7.'] }[g.comp];
  if (comp) L.push(`radio = compress(threshold=${comp[0]}, ratio=${comp[1]}, gain=${comp[2]}, attack=15., release=250., radio)`);
  L.push('radio = limit(threshold=-1.5, attack=2., release=80., radio)');
  L.push(`radio = insert_metadata(radio)
radio = source.on_metadata(radio, fun(m) -> say("onair", m))
def ctl(r) =
  if r.query["k"] != ${q(secret('internal'))} then () elsif r.query["do"] == "kick" then ${g.dj_on ? 'begin ice.stop(); shout.stop() end' : '()'} elsif r.query["do"] == "over" then ignore(over.push(request.create(r.query["u"]))) else source.skip(auto) end
  http.response(data="ok")
end
harbor.http.register.simple(port=${ctlPort(c)}, method="POST", "/ctl", ctl)`);
  for (const o of outputs(c.id).filter((o) => o.enabled)) L.push(`output.icecast(${enc(o)}, host="127.0.0.1", port=${ICE_PORT}, user="source", password=${q(secret('ice_source'))}, mount=${q('/' + c.slug + '/' + o.name)}, name=${q(c.name)}, description=${q(c.descr)}, encoding="UTF-8", send_icy_metadata=true, format=${q({ mp3: 'audio/mpeg', aac: 'audio/aac', opus: 'audio/ogg' }[o.codec])}, radio)`);
  return L.join('\n') + '\n';
}

const pid = (id) => 'radyo-' + id;
export function startRadio(id) {
  const c = channel(id); if (!c) return; reloadIcecast();
  const file = path.join(RUN, `radyo-${id}.liq`); fs.writeFileSync(file, script(c), { mode: 0o600 });
  let p = proc(pid(id));
  if (!p) p = new Proc(pid(id), { title: 'AutoDJ ' + c.name, sub: 'Liquidsoap', cmd: 'liquidsoap', args: [file], channel: c.id, opts: { env: { ...process.env, TZ: 'UTC' } },
    onLine: (l) => { if (/:[12]\]|rror/.test(l) && !/Underrun|end.of/i.test(l)) log('AVÈTI', 'autodj', l.replace(/^\S+ \S+ /, ''), id); },
    onExit: () => { const s = state(id); if (s.on) picker.endHistory(id, aud.countOf(id)); s.on = s.pending = null; s.live = null; s.silent = 0; } });
  if (c.enabled) p.start(); return p;
}
export const stopRadio = (id, forget) => proc(pid(id))?.stop(forget);
export async function restartRadio(id) { await stopRadio(id); return startRadio(id); }
export const ctl = (id, cmd, u) => fetch(`http://127.0.0.1:${ctlPort(channel(id))}/ctl?do=${cmd}&k=${secret('internal')}${u ? '&u=' + encodeURIComponent(u) : ''}`, { method: 'POST', signal: AbortSignal.timeout(4000) });
export const skip = (id) => ctl(id, 'skip');
export const kickDj = (id) => ctl(id, 'kick');
export const startAll = () => { for (const c of channels('rd')) startRadio(c.id); };

export const covers = (m) => m?.thumb ? `/api/pub/thumb/${m.id}` : '/static/kouveti.svg';

/** Apèl ki soti nan Liquidsoap. */
export async function internal(id, what, body) {
  const c = channel(id), s = state(id); if (!c) return [404];
  if (Array.isArray(body)) body = Object.fromEntries(body); // Liquidsoap voye metadone yo kòm lis pè
  if (what === 'next') {
    const end = s.on?.duration ? s.on.started + s.on.duration : now(), it = picker.take(id, end);
    if (!it) return [200, ''];
    const tq = crypto.randomBytes(6).toString('hex'); s.pending = { ...it, tq, at: end }; s.tq = { ...(s.tq || {}), [tq]: s.pending };
    const k = Object.keys(s.tq); if (k.length > 6) delete s.tq[k[0]];
    const meta = { title: it.title, artist: it.artist, album: it.album, tq };
    if (c.cfg.norm) meta.liq_amplify = `${Math.max(-12, Math.min(12, c.cfg.lufs - (it.gain || c.cfg.lufs))).toFixed(2)} dB`;
    if (c.cfg.autocue && it.cue_out > it.cue_in) { meta.liq_cue_in = it.cue_in.toFixed(2); meta.liq_cue_out = it.cue_out.toFixed(2); }
    if (it.duration < 20) meta.liq_cross_duration = '0.5'; // jingle yo pa dwe manje
    return [200, `annotate:${Object.entries(meta).map(([k, v]) => k + '=' + q(v)).join(',')}:${path.join(MEDIA, it.file)}`];
  }
  if (what === 'onair') {
    const it = body.tq && s.tq?.[body.tq];
    if (s.live && !it) return [200];
    if (it) {
      if (s.on?.tq === it.tq) return [200];
      if (s.pending === it) s.pending = null; delete s.tq[it.tq];
      s.on = { ...it, started: now() }; if (!s.live) { picker.startHistory(id, it, aud.countOf(id)); fire(id, 'song', { station: c.slug, title: it.title, artist: it.artist, source: it.src }); }
      if (it.src !== 'manual') picker.fill(id, now() + it.duration);
    }
    return [200];
  }
  if (what === 'meta') {
    if (!s.live) return [200];
    let t = body.title || body.song || '', a = body.artist || ''; if (!a && t.includes(' - ')) [a, t] = [t.slice(0, t.indexOf(' - ')), t.slice(t.indexOf(' - ') + 3)];
    if (t && t !== s.live.title) { Object.assign(s.live, { title: t, artist: a, at: now() }); picker.startHistory(id, { title: t, artist: a, src: 'live', playlist: s.live.name }, aud.countOf(id)); fire(id, 'song', { station: c.slug, title: t, artist: a, source: 'live' }); }
    return [200];
  }
  if (what === 'auth') {
    let { user, password } = body; if ((user === 'source' || !user) && password?.includes(':')) [user, password] = [password.slice(0, password.indexOf(':')), password.slice(password.indexOf(':') + 1)];
    if (user === '_estidyo' && password === secret('studio')) return [200, '_estidyo'];
    const d = get('SELECT * FROM djs WHERE channel_id=? AND username=? COLLATE NOCASE AND enabled=1', id, String(user || ''));
    if (!d || !await verify(String(password || ''), d.pass)) { log('AVÈTI', 'dj', `Koneksyon refize pou "${String(user).slice(0, 40)}"`, id); return [403]; }
    if (c.cfg.djsched) {
      const l = local(), ok = all(`SELECT * FROM schedule WHERE channel_id=? AND kind='live' AND dj_id=?`, id, d.id).some((e) => e.days.includes(l.day) && l.min >= e.start - 5 && (e.stop <= e.start || l.min < e.stop));
      if (!ok) { log('AVÈTI', 'dj', `${d.name} eseye konekte andeyò orè li`, id); return [403]; }
    }
    return [200, d.username];
  }
  if (what === 'live') {
    if (body.on) {
      const d = get('SELECT * FROM djs WHERE channel_id=? AND username=? COLLATE NOCASE', id, body.dj || ''); if (d) update('djs', d.id, { last_live: now() });
      const name = d?.name || s.studioBy || 'Estidyo'; s.live = { name, dj: (d || get('SELECT id FROM djs WHERE channel_id=? AND name=? COLLATE NOCASE', id, name))?.id, title: 'An dirèk', artist: name, started: now(), at: now() };
      picker.startHistory(id, { title: 'An dirèk', artist: name, src: 'live', playlist: name }, aud.countOf(id)); log('ENFO', 'dj', `${name} pran antèn nan`, id); fire(id, 'live', { station: c.slug, on: true, dj: name });
    } else if (s.live) {
      log('ENFO', 'dj', `${s.live.name} kite antèn nan`, id); fire(id, 'live', { station: c.slug, on: false, dj: s.live.name });
      s.lastLive = s.live; s.live = null; if (s.on) { picker.startHistory(id, s.on, aud.countOf(id)); }
    }
    return [200];
  }
  if (what === 'silans') {
    if (!body.on) { if (s.silent) { log('ENFO', 'silans', `Son an tounen apre ${now() - s.silent} s`, id); fire(id, 'silence', { station: c.slug, on: false }); } s.silent = 0; return [200]; }
    s.silent = now() - c.cfg.sil_sec; log('ERÈ', 'silans', s.live ? `${s.live.name} sou antèn, men pa gen son` : s.on ? `Pa gen son nan ${s.on.title}` : 'Pa gen anyen k ap jwe', id); fire(id, 'silence', { station: c.slug, on: true, title: s.live?.title || s.on?.title || '' });
    if (c.cfg.sil_skip && !s.live && s.on) skip(id).catch(() => {}); return [200];
  }
  if (what === 'rec') {
    const p = String(body.file || ''); if (path.dirname(p) !== RUN || !fs.existsSync(p)) return [200];
    if (fs.statSync(p).size < 100000) { fs.rmSync(p); return [200]; }
    const l = local(), who = s.live?.name || s.lastLive?.name || 'Estidyo';
    addMedia(c, p, { title: `${who}, ${l.date} ${String(Math.floor(l.min / 60)).padStart(2, '0')}:${String(l.min % 60).padStart(2, '0')}`, artist: who, folder: 'Anrejistreman', src: 'live' }); return [200];
  }
  return [404];
}

/** Radyo prive: kle a soti nan modpas la, kidonk chanje modpas la fèmen tout ansyen lyen yo. */
export const privKey = (c) => crypto.createHmac('sha256', secret('prive')).update(c.id + ':' + c.cfg.priv_pass).digest('base64url').slice(0, 22);
export const mayHear = (c, t) => { if (!c.cfg.priv_on) return true; const a = Buffer.from(privKey(c)), b = Buffer.from(String(t || '')); return a.length === b.length && crypto.timingSafeEqual(a, b); };

/** Icecast mande nou pèmisyon pou chak moun ki vle koute. */
const byClient = new Map();
export function iceEvent(kind, b) {
  if (kind === 'add') {
    const [p, qs] = String(b.mount || '').split('?'), [, slug, name] = p.split('/'), c = channels('rd').find((x) => x.slug === slug); if (!c) return false; if (new URLSearchParams(qs).get('k') === secret('internal')) return true; // videyo radyo a, li pa yon koutè
    const ip = new URLSearchParams(qs).get('ip') || b.ip, o = outputs(c.id).find((x) => x.name === name);
    if (!mayHear(c, new URLSearchParams(qs).get('t'))) return false;
    if (!allowed(c, ip) || aud.isBanned(c.id, ip) || aud.countOf(c.id) >= c.cfg.maxview) return false;
    const ses = aud.open(c, { ip, ua: b.agent, ref: b.referer, quality: name }); ses.kbps = o?.bitrate || 128; ses.ice = b.client; ses.mount = p; byClient.set(b.client, ses.sid); return true;
  }
  const sid = byClient.get(b.client); if (sid) { aud.close(sid); byClient.delete(b.client); } return true;
}
export const kickListener = (ses) => iceAdmin(`killclient?mount=${encodeURIComponent(ses.mount)}&id=${encodeURIComponent(ses.ice)}`);
