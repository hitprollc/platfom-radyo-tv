import fs from 'node:fs';
import path from 'node:path';
import { Reader } from 'mmdb-lib';
import { ROOT } from './config.js';
import { all } from './db.js';

let rd; try { rd = new Reader(fs.readFileSync(path.join(ROOT, 'node_modules/@ip-location-db/geo-whois-asn-country-mmdb/geo-whois-asn-country.mmdb'))); } catch { /* san baz peyi a, tout peyi rete vid */ }
export function country(ip) { try { return rd?.get(ip)?.country_code || ''; } catch { return ''; } }

export function agent(ua = '') {
  const u = ua.toLowerCase(), has = (...a) => a.some((x) => u.includes(x));
  const device = has('smart-tv', 'smarttv', 'tizen', 'webos', 'appletv', 'roku', 'aft', 'bravia', 'googletv') ? 'Smart TV' : has('alexa', 'sonos', 'google home', 'crkey') ? 'Bafl entelijan' : has('ipad', 'tablet') ? 'Tablèt' : has('mobile', 'iphone', 'android') ? 'Telefòn' : 'Òdinatè';
  const client = has('vlc') ? 'VLC' : has('edg/') ? 'Edge' : has('firefox') ? 'Firefox' : has('opr/', 'opera') ? 'Opera' : has('chrome', 'crios') ? 'Chrome' : has('safari') ? 'Safari' : 'Lòt aplikasyon';
  return { device, client };
}

function inCidr(ip, c) {
  const [n, b] = c.split('/'); if (b === undefined) return ip === n;
  const v = (x) => { const p = x.split('.').map(Number); return p.length === 4 && p.every((y) => y >= 0 && y < 256) ? p.reduce((a, y) => a * 256 + y, 0) : null; };
  const x = v(ip), y = v(n); if (x === null || y === null) return false; const d = 2 ** (32 - +b); return Math.floor(x / d) === Math.floor(y / d);
}
/** Vre si moun sa a gen dwa gade oswa koute. */
export function allowed(ch, ip) {
  const B = all('SELECT kind,value FROM blocks WHERE channel_id=?', ch.id);
  if (B.some((b) => b.kind === 'ip' && inCidr(ip, b.value))) return false;
  if (ch.cfg.geo === 'none') return true;
  const c = country(ip), hit = B.some((b) => b.kind === 'country' && b.value === c);
  if (!c) return true; // adrès lokal oswa enkoni
  return ch.cfg.geo === 'allow' ? hit : !hit;
}
