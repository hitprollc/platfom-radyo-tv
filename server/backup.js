import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { BACKUPS, DATA } from './config.js';
import { db, setting, log } from './db.js';
import { local } from './channels.js';
import { fire } from './hooks.js';

export const NAME = /^kopi-[\d-]+\.db$/;
export function make() {
  const l = local(), f = `kopi-${l.date}-${String(Math.floor(l.min / 60)).padStart(2, '0')}${String(l.min % 60).padStart(2, '0')}${String(l.sec).padStart(2, '0')}.db`, p = path.join(BACKUPS, f);
  db.prepare('VACUUM INTO ?').run(p); fs.chmodSync(p, 0o600); const keep = setting('bk_keep') || 14; for (const x of list().slice(keep)) fs.rmSync(path.join(BACKUPS, x.file)); log('ENFO', 'kopi', 'Kopi sekou fèt: ' + f); return f;
}
export const list = () => fs.readdirSync(BACKUPS).filter((f) => NAME.test(f)).map((f) => { const s = fs.statSync(path.join(BACKUPS, f)); return { id: f, file: f, size: s.size, t: Math.round(s.mtimeMs / 1000) }; }).sort((a, b) => b.t - a.t);
/** Mete yon kopi pare. Li pran plas baz la nan pwochen demaraj la. */
export function stage(file) {
  if (!NAME.test(file)) throw new Error('Kopi a pa bon'); const p = path.join(BACKUPS, file), t = new DatabaseSync(p, { readOnly: true });
  try { if (t.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' || !t.prepare(`SELECT 1 FROM sqlite_master WHERE name='channels'`).get()) throw new Error('Kopi a gen erè'); } finally { t.close(); }
  fs.copyFileSync(p, path.join(DATA, 'remete.db'));
}
let auto = null; export const afterAuto = (fn) => { auto = fn; };
let last = ''; setInterval(() => { if (setting('bk_auto') === false) return; const l = local(), k = l.date; if (l.min >= 180 && l.min < 185 && last !== k && (setting('bk_every') !== 'semen' || l.day === 0)) { last = k; try { make(); auto?.(); } catch (e) { log('ERÈ', 'kopi', e.message); fire(null, 'backup', { on: false, error: e.message }); } } }, 60000).unref();
