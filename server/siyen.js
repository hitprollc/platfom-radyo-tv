// Lyen siyen: yon balis <video>, <audio> oswa <img> pa ka voye kle API a, kidonk nou ba li yon lyen ki fini poukont li.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { RUN } from './config.js';
import { now, secret } from './db.js';
import { Err, accel, route, send } from './http.js';

const mac = (s) => crypto.createHmac('sha256', secret('lyen')).update(s).digest('base64url').slice(0, 27);
/** o: { m: fichye nan MEDIA } oswa { r: fichye nan RUN }, ak t: kalite a. Lyen an rete menm pandan yon ti tan pou aparèy la ka kenbe l. */
export function put(o, sec = 3600) { const e = Math.ceil(now() / sec + 1) * sec, b = Buffer.from(JSON.stringify([o.m || '', o.r || '', o.t, e])).toString('base64url'); return `/api/pub/f/${b}.${mac(b)}`; }
export function open(tok) {
  const [b, s = ''] = String(tok).split('.'), g = mac(b); if (s.length !== g.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(g))) return null;
  const [m, r, t, e] = JSON.parse(Buffer.from(b, 'base64url')); return e < now() ? null : { m, r, t };
}
route('GET /api/pub/f/:tok', { pub: 1 }, (cx) => {
  const o = open(cx.p.tok); if (!o) throw new Err(404, 'Lyen sa a fini'); if (o.m) { accel(cx.res, o.m, o.t); return cx.res; }
  let b; try { b = fs.readFileSync(path.join(RUN, path.basename(o.r))); } catch { throw new Err(404, 'Pa jwenn'); } send(cx.res, 200, b, o.t); return cx.res;
});
