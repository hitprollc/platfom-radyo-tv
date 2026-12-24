// Evènman yo: tout sa k ap rive nan sistèm nan, an dirèk pou app ak lòt pwogram (SSE), ak 7 jou istorik.
import { all, get, insert, now, run } from './db.js';

const L = new Set();
export const subscribe = (fn) => { L.add(fn); return () => L.delete(fn); };
export const count = () => L.size;
export const view = (e) => ({ id: e.id, t: e.t, type: e.type, channel: e.channel_id, data: typeof e.data === 'string' ? JSON.parse(e.data) : e.data });
export function emit(ch, type, data = {}) {
  let id; try { id = insert('evt', { t: now(), type, channel_id: ch || null, data: JSON.stringify(data) }); } catch { return; } // baz la ka fèk fèmen
  const e = view({ id, t: now(), type, channel_id: ch || null, data }); for (const f of [...L]) f(e);
}
export const since = (id, n = 200) => all('SELECT * FROM (SELECT * FROM evt WHERE id>? ORDER BY id DESC LIMIT ?) ORDER BY id', id, n).map(view);
export const lastId = () => get('SELECT MAX(id) n FROM evt').n || 0;
setInterval(() => run('DELETE FROM evt WHERE t<?', now() - 7 * 86400), 3600e3).unref();
