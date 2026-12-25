import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { DATA } from './config.js';

// Yon kopi sekou ki t ap tann: li pran plas baz la anvan nou louvri l.
const base = path.join(DATA, 'platfom.db'), staged = path.join(DATA, 'remete.db');
if (fs.existsSync(staged)) { for (const x of ['-wal', '-shm']) fs.rmSync(base + x, { force: true }); if (fs.existsSync(base)) fs.renameSync(base, base + '.anvan'); fs.renameSync(staged, base); }

export const db = new DatabaseSync(base);
db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');

const MIGRATIONS = [`
CREATE TABLE settings(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, pass TEXT NOT NULL, role TEXT NOT NULL, channels TEXT NOT NULL DEFAULT '[]', enabled INTEGER NOT NULL DEFAULT 1, created INTEGER, last_login INTEGER);
CREATE TABLE sessions(hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL, ip TEXT, ua TEXT);
CREATE TABLE apikeys(id INTEGER PRIMARY KEY, name TEXT NOT NULL, hash TEXT UNIQUE NOT NULL, prefix TEXT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created INTEGER, last_used INTEGER);
CREATE TABLE channels(id INTEGER PRIMARY KEY, type TEXT NOT NULL, name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL, descr TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1, cfg TEXT NOT NULL DEFAULT '{}', logo TEXT, port INTEGER, created INTEGER);
CREATE TABLE media(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, title TEXT NOT NULL, artist TEXT NOT NULL DEFAULT '', album TEXT NOT NULL DEFAULT '', genre TEXT NOT NULL DEFAULT '', folder TEXT NOT NULL DEFAULT '', file TEXT NOT NULL, size INTEGER DEFAULT 0, duration REAL DEFAULT 0, width INTEGER, height INTEGER, has_audio INTEGER DEFAULT 1, thumb TEXT, gain REAL DEFAULT 0, cue_in REAL DEFAULT 0, cue_out REAL DEFAULT 0, status TEXT NOT NULL DEFAULT 'wait', error TEXT, vod INTEGER NOT NULL DEFAULT 0, vod_file TEXT, src TEXT NOT NULL DEFAULT 'upload', plays INTEGER NOT NULL DEFAULT 0, last_play INTEGER DEFAULT 0, views INTEGER NOT NULL DEFAULT 0, created INTEGER);
CREATE INDEX media_ch ON media(channel_id);
CREATE TABLE playlists(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, name TEXT NOT NULL, descr TEXT NOT NULL DEFAULT '', type TEXT NOT NULL DEFAULT 'std', weight INTEGER NOT NULL DEFAULT 3, every INTEGER NOT NULL DEFAULT 4, ordering TEXT NOT NULL DEFAULT 'shuffle', enabled INTEGER NOT NULL DEFAULT 1, ad INTEGER NOT NULL DEFAULT 0, until TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT '{}', created INTEGER);
CREATE TABLE playlist_items(playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE, media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE, pos INTEGER NOT NULL, PRIMARY KEY(playlist_id, media_id));
CREATE TABLE schedule(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, title TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'playlist', playlist_id INTEGER REFERENCES playlists(id) ON DELETE SET NULL, dj_id INTEGER, days TEXT NOT NULL DEFAULT '0123456', start INTEGER NOT NULL, stop INTEGER NOT NULL, hard INTEGER NOT NULL DEFAULT 0);
CREATE TABLE queue(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE, src TEXT NOT NULL, playlist_id INTEGER, req_id INTEGER, manual INTEGER NOT NULL DEFAULT 0, pos REAL NOT NULL, ctx TEXT NOT NULL DEFAULT '');
CREATE TABLE history(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, media_id INTEGER, title TEXT, artist TEXT, src TEXT, playlist TEXT, started INTEGER, ended INTEGER, n0 INTEGER DEFAULT 0, n1 INTEGER);
CREATE INDEX history_ch ON history(channel_id, started);
CREATE TABLE audience(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, ip TEXT, ua TEXT, device TEXT, client TEXT, country TEXT, ref TEXT, quality TEXT, started INTEGER, ended INTEGER, bytes INTEGER DEFAULT 0);
CREATE INDEX audience_ch ON audience(channel_id, started);
CREATE TABLE samples(channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, t INTEGER NOT NULL, n INTEGER NOT NULL, bytes INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(channel_id, t)) WITHOUT ROWID;
CREATE TABLE requests(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE, who TEXT, ip TEXT, status TEXT NOT NULL DEFAULT 'wait', created INTEGER);
CREATE TABLE djs(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, name TEXT NOT NULL, username TEXT NOT NULL, pass TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, last_live INTEGER, UNIQUE(channel_id, username));
CREATE TABLE outputs(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, name TEXT NOT NULL, codec TEXT NOT NULL DEFAULT 'mp3', width INTEGER, height INTEGER, bitrate INTEGER NOT NULL, abitrate INTEGER NOT NULL DEFAULT 128, enabled INTEGER NOT NULL DEFAULT 1);
CREATE TABLE restreams(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, name TEXT NOT NULL, url TEXT NOT NULL, key TEXT NOT NULL DEFAULT '', mode TEXT NOT NULL DEFAULT 'all', enabled INTEGER NOT NULL DEFAULT 1);
CREATE TABLE episodes(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, title TEXT NOT NULL, descr TEXT NOT NULL DEFAULT '', media_id INTEGER REFERENCES media(id) ON DELETE CASCADE, public INTEGER NOT NULL DEFAULT 1, plays INTEGER NOT NULL DEFAULT 0, created INTEGER);
CREATE TABLE chat(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, name TEXT, text TEXT, ip TEXT, t INTEGER, hidden INTEGER NOT NULL DEFAULT 0, staff INTEGER NOT NULL DEFAULT 0);
CREATE INDEX chat_ch ON chat(channel_id, id);
CREATE TABLE blocks(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, kind TEXT NOT NULL, value TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created INTEGER);
CREATE TABLE webhooks(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, name TEXT NOT NULL, url TEXT NOT NULL, events TEXT NOT NULL DEFAULT 'song,live,source', secret TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1, last TEXT NOT NULL DEFAULT '');
CREATE TABLE logs(id INTEGER PRIMARY KEY, t INTEGER, level TEXT, src TEXT, channel_id INTEGER, msg TEXT);
CREATE INDEX logs_t ON logs(channel_id, id);
`, `
CREATE TABLE captions(id INTEGER PRIMARY KEY, media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE, src TEXT NOT NULL, lang TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'wait', error TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', cues TEXT NOT NULL DEFAULT '[]', pos REAL NOT NULL DEFAULT 0, public INTEGER NOT NULL DEFAULT 0, edited INTEGER NOT NULL DEFAULT 0, created INTEGER, updated INTEGER, UNIQUE(media_id, lang));
`, `
ALTER TABLE users ADD COLUMN totp TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN totp_last INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN totp_codes TEXT NOT NULL DEFAULT '[]';
`, `
CREATE TABLE banners(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, name TEXT NOT NULL, kind TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', image TEXT, pos TEXT NOT NULL DEFAULT 'bc', size INTEGER NOT NULL DEFAULT 60, secs INTEGER NOT NULL DEFAULT 15, every INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1, shown INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 0, last INTEGER, created INTEGER);
CREATE TABLE voices(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, who TEXT NOT NULL DEFAULT '', place TEXT NOT NULL DEFAULT '', file TEXT NOT NULL, duration REAL NOT NULL, ip TEXT, status TEXT NOT NULL DEFAULT 'new', aired INTEGER, created INTEGER);
CREATE TABLE votes(media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE, who TEXT NOT NULL, v INTEGER NOT NULL, t INTEGER NOT NULL, PRIMARY KEY(media_id, who)) WITHOUT ROWID;
`, `
CREATE TABLE clocks(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, name TEXT NOT NULL, hours TEXT NOT NULL DEFAULT '', steps TEXT NOT NULL DEFAULT '[]', enabled INTEGER NOT NULL DEFAULT 1, state TEXT NOT NULL DEFAULT '{}');
ALTER TABLE playlists ADD COLUMN folder TEXT NOT NULL DEFAULT '';
ALTER TABLE djs ADD COLUMN photo TEXT;
ALTER TABLE djs ADD COLUMN bio TEXT NOT NULL DEFAULT '';
ALTER TABLE media ADD COLUMN lyrics TEXT NOT NULL DEFAULT '';
`, `
ALTER TABLE media ADD COLUMN vod_remote TEXT NOT NULL DEFAULT '';
`, `
CREATE TABLE roles(id TEXT PRIMARY KEY, name TEXT NOT NULL, descr TEXT NOT NULL DEFAULT '', perms TEXT NOT NULL DEFAULT '[]', two INTEGER NOT NULL DEFAULT 0, sys INTEGER NOT NULL DEFAULT 0);
INSERT INTO roles VALUES('admin','Administratè','Tout bagay: chèn, itilizatè, kopi sekou, sèvè.','[]',0,1),('manager','Jesyonè','Tout reglaj chèn nan.','["gade","rapo","live","fil","grafik","kominote","medya","playlist","pib","vod","sosyal","dj","blokaj","teknik","api","reglaj"]',0,1),('dj','Animatè','Estidyo, fil la, demann ak chat, san chanje reglaj.','["gade","rapo","live","fil","kominote"]',0,1),('viewer','Li sèlman','Gade tablodbò a, reglaj yo ak rapò yo.','["gade","rapo"]',0,1),('jounalis','Jounalis','Ale an dirèk, bann nouvèl, videyo ak soutit.','["live","grafik","medya","vod","kominote"]',0,0),('teknisyen','Teknisyen','Kenbe siyal la sou antèn: kalite, kle, relè, rezo sosyal.','["gade","rapo","teknik","sosyal"]',0,0),('piblisite','Responsab piblisite','Piblisite, sponsò ak rapò pou kliyan yo.','["pib","medya","rapo"]',0,0),('moderate','Moderatè chat','Chat, demann, mesaj koutè ak blokaj.','["kominote","blokaj"]',0,0),('kontab','Kontab','Rapò ak estatistik sèlman.','["rapo"]',0,0);
CREATE TABLE access(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, role TEXT NOT NULL REFERENCES roles(id), PRIMARY KEY(user_id, channel_id)) WITHOUT ROWID;
INSERT OR IGNORE INTO access SELECT u.id, j.value, u.role FROM users u, json_each(u.channels) j WHERE u.role IN ('manager','dj','viewer') AND j.value IN (SELECT id FROM channels);
UPDATE users SET role='staff' WHERE role<>'admin';
ALTER TABLE users DROP COLUMN channels;
ALTER TABLE users ADD COLUMN until TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN invite TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN invite_exp INTEGER NOT NULL DEFAULT 0;
CREATE TABLE istwa(id INTEGER PRIMARY KEY, t INTEGER NOT NULL, user_id INTEGER, who TEXT NOT NULL, ip TEXT NOT NULL DEFAULT '', via TEXT NOT NULL DEFAULT '', channel_id INTEGER, msg TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '');
CREATE INDEX istwa_u ON istwa(user_id, id);
CREATE INDEX istwa_c ON istwa(channel_id, id);
`, `
ALTER TABLE users ADD COLUMN ui TEXT NOT NULL DEFAULT '';
`, `
ALTER TABLE apikeys ADD COLUMN perms TEXT NOT NULL DEFAULT '';
ALTER TABLE apikeys ADD COLUMN chs TEXT NOT NULL DEFAULT '';
ALTER TABLE apikeys ADD COLUMN until INTEGER NOT NULL DEFAULT 0;
ALTER TABLE apikeys ADD COLUMN ips TEXT NOT NULL DEFAULT '';
ALTER TABLE apikeys ADD COLUMN rate INTEGER NOT NULL DEFAULT 120;
ALTER TABLE apikeys ADD COLUMN danger INTEGER NOT NULL DEFAULT 0;
ALTER TABLE apikeys ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE apikeys ADD COLUMN last_ip TEXT NOT NULL DEFAULT '';
CREATE TABLE apilog(id INTEGER PRIMARY KEY, t INTEGER NOT NULL, key_id INTEGER, key_name TEXT NOT NULL, user_id INTEGER, ip TEXT NOT NULL, method TEXT NOT NULL, path TEXT NOT NULL, status INTEGER NOT NULL, ms INTEGER NOT NULL);
CREATE INDEX apilog_u ON apilog(user_id, id);
CREATE TABLE evt(id INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER NOT NULL, type TEXT NOT NULL, channel_id INTEGER, data TEXT NOT NULL);
CREATE TABLE hookq(id INTEGER PRIMARY KEY, hook_id INTEGER NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE, uid TEXT NOT NULL, event TEXT NOT NULL, body TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 1, next INTEGER NOT NULL);
CREATE INDEX hookq_n ON hookq(next);
`, `
CREATE TABLE bots(id INTEGER PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, cfg TEXT NOT NULL DEFAULT '{}', info TEXT NOT NULL DEFAULT '{}', enabled INTEGER NOT NULL DEFAULT 1, err TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
CREATE TABLE dests(id INTEGER PRIMARY KEY, bot_id INTEGER NOT NULL REFERENCES bots(id) ON DELETE CASCADE, name TEXT NOT NULL, addr TEXT NOT NULL, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  events TEXT NOT NULL DEFAULT '', chs TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT 'ht', cmd INTEGER NOT NULL DEFAULT 0, q_from INTEGER NOT NULL DEFAULT 0, q_to INTEGER NOT NULL DEFAULT 0, mute INTEGER NOT NULL DEFAULT 0, last_in INTEGER NOT NULL DEFAULT 0, last_ok INTEGER, err TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL);
CREATE UNIQUE INDEX dests_u ON dests(bot_id, addr);
CREATE TABLE outq(id INTEGER PRIMARY KEY, dest_id INTEGER NOT NULL REFERENCES dests(id) ON DELETE CASCADE, msg TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, next INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE INDEX outq_n ON outq(next);
`, `
CREATE TABLE rules(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, trig TEXT NOT NULL, acts TEXT NOT NULL, cool INTEGER NOT NULL DEFAULT 5, enabled INTEGER NOT NULL DEFAULT 1, last INTEGER NOT NULL DEFAULT 0, runs INTEGER NOT NULL DEFAULT 0, err TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
CREATE TABLE tmsg(id INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER NOT NULL, user_id INTEGER, who TEXT NOT NULL, text TEXT NOT NULL DEFAULT '', file TEXT NOT NULL DEFAULT '', dur REAL NOT NULL DEFAULT 0, kind TEXT NOT NULL DEFAULT '');
CREATE TABLE voye(id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, k TEXT NOT NULL, slot TEXT NOT NULL, name TEXT NOT NULL, segs TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'on', media_id INTEGER, created INTEGER NOT NULL, last INTEGER NOT NULL);
`];

const ver = db.prepare('PRAGMA user_version').get().user_version;
for (let i = ver; i < MIGRATIONS.length; i++) {
  db.exec('BEGIN');
  try { db.exec(MIGRATIONS[i]); db.exec(`PRAGMA user_version=${i + 1}`); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
}

const cache = new Map();
const st = (sql) => { let s = cache.get(sql); if (!s) cache.set(sql, s = db.prepare(sql)); return s; };
export const all = (sql, ...a) => st(sql).all(...a);
export const get = (sql, ...a) => st(sql).get(...a);
export const run = (sql, ...a) => st(sql).run(...a);
export const now = () => Math.floor(Date.now() / 1000);

const ID = /^[a-z_]+$/;
export function insert(table, o) {
  const k = Object.keys(o); if (![table, ...k].every((x) => ID.test(x.replace(/\d/g, '')))) throw new Error('kolòn');
  return Number(run(`INSERT INTO ${table}(${k.join(',')}) VALUES(${k.map(() => '?').join(',')})`, ...Object.values(o)).lastInsertRowid);
}
export function update(table, id, o) {
  const k = Object.keys(o); if (!k.length) return;
  if (![table, ...k].every((x) => ID.test(x.replace(/\d/g, '')))) throw new Error('kolòn');
  run(`UPDATE ${table} SET ${k.map((x) => x + '=?').join(',')} WHERE id=?`, ...Object.values(o), id);
}
export function tx(fn) { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }

export function setting(k, v) {
  if (v !== undefined) { run('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, JSON.stringify(v)); return v; }
  const r = get('SELECT v FROM settings WHERE k=?', k); return r ? JSON.parse(r.v) : undefined;
}
export function secret(k) { return setting(k) ?? setting(k, crypto.randomBytes(24).toString('hex')); }

export function log(level, src, msg, channel_id = null) {
  msg = String(msg).slice(0, 600);
  try { run('INSERT INTO logs(t,level,src,channel_id,msg) VALUES(?,?,?,?,?)', now(), level, src, channel_id, msg); } catch { /* chèn nan ka fèk efase */ }
  if (process.env.LOG !== 'off') console.log(new Date().toISOString(), level, src, channel_id ?? '-', msg);
}
