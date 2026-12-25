// Koule evènman an dirèk la, ak siveyans sèvè a (disk ki prèske plen).
import fs from 'node:fs';
import { DATA } from './config.js';
import { can } from './dwa.js';
import { fire } from './hooks.js';
import { Err, route, userOf } from './http.js';
import { lastId, since, subscribe } from './evenman.js';

/** Evènman yon chèn: moun ki gen aksè sou li. Evènman sèvè a: moun ki gen dwa teknik la. */
const sees = (u, e) => (e.type === 'team' ? can(u, null) : e.channel ? can(u, e.channel) : can(u, null, ['teknik']));
const pick = (q) => { const T = (q.get('types') || '').split(',').filter(Boolean), C = +q.get('ch') || 0; return (e) => (!T.length || T.includes(e.type)) && (!C || e.channel === C); };
route('GET /api/evenman/lis', { me: 1 }, (cx) => { const f = pick(cx.q); return since(+cx.q.get('after') || 0, 1000).filter((e) => f(e) && sees(cx.user, e)).slice(-200); });
const open = new Map();
route('GET /api/evenman', { me: 1 }, (cx) => {
  const w = cx.user.key ? 'k' + cx.user.key.id : 'u' + cx.user.id, n = open.get(w) || 0; if (n >= 10) throw new Err(429, 'Gen 10 koneksyon louvri deja'); open.set(w, n + 1);
  const { res, req } = cx, f = pick(cx.q); let u = cx.user, from = req.headers['last-event-id'] || cx.q.get('after'), at = from && +from >= 0 ? +from : lastId();
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' }); res.write('retry: 3000\n: ok\n\n');
  const put = (e) => { if (e.id <= at) return; at = e.id; if (f(e) && sees(u, e)) res.write(`id: ${e.id}\nevent: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`); };
  for (const e of since(at, 1000)) put(e); const stop = subscribe(put);
  // Yon kle ki efase oswa ki fini pèdi koule a touswit.
  const k = setInterval(() => { u = userOf(req); if (!u || res.writableLength > 1e6) return res.destroy(); res.write(': la\n\n'); }, 15000);
  res.once('close', () => { clearInterval(k); stop(); const x = open.get(w) - 1; if (x > 0) open.set(w, x); else open.delete(w); }); return res;
});

let full = false;
export function disk(p) { if (!full && p >= 90) { full = true; fire(null, 'disk', { used: p }); } else if (full && p < 85) full = false; }
setInterval(() => { try { const s = fs.statfsSync(DATA); disk(Math.round((1 - s.bavail / s.blocks) * 100)); } catch { /* disk la pa reponn */ } }, 60000).unref();
