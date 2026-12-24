// Yon ti sipèvizè: li limen pwosesis yo, li relanse yo si yo tonbe, li di ki eta yo ye.
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import fs from 'node:fs';
import { log } from './db.js';
import { fire } from './hooks.js';

const procs = new Map();
export class Proc {
  constructor(id, { title, cmd, args, opts = {}, onLine, onExit, channel = null, quiet = false, sub = '' }) {
    Object.assign(this, { id, title, cmd, args, opts, onLine, onExit, channel, quiet, sub, want: false, fails: 0, started: 0, child: null });
    procs.get(id)?.stop(); procs.set(id, this);
  }
  start() { this.want = true; if (!this.child) this._go(); return this; }
  _go() {
    clearTimeout(this.timer); this.started = Date.now();
    const a = typeof this.args === 'function' ? this.args() : this.args;
    const c = this.child = spawn(this.cmd, a, { stdio: ['ignore', 'pipe', 'pipe'], ...this.opts });
    c.on('error', (e) => { log('ERÈ', this.id, e.message, this.channel); });
    for (const s of [c.stdout, c.stderr]) if (s) readline.createInterface({ input: s }).on('line', (l) => { this.lastLine = l; this.onLine?.(l); });
    c.once('close', (code, sig) => {
      if (this.child !== c) return; this.child = null; this.onExit?.(code, sig);
      if (!this.want) return this._stopped?.();
      const up = Date.now() - this.started; this.fails = up > 30000 ? 0 : this.fails + 1;
      const wait = Math.min(30000, 500 * 2 ** Math.min(6, this.fails));
      if (!this.quiet) log('ERÈ', this.id, `${this.title} kanpe (${sig || code}). Li relanse nan ${Math.round(wait / 1000)} s. ${this.lastLine || ''}`, this.channel);
      if (!this.down && !this.quiet) { this.down = true; this.say(false); }
      this.timer = setTimeout(() => this._go(), wait);
    });
    this._started?.(c);
    if (this.down) { clearTimeout(this.upT); this.upT = setTimeout(() => { if (this.child === c) { this.down = false; this.say(true); } }, 10000); this.upT.unref(); }
  }
  /** Avèti lè yon chèn oswa yon sèvis tonbe, epi lè li kanpe 10 s san tonbe ankò. */
  say(on) { if (/^(tv|radyo)-\d+$/.test(this.id)) fire(this.channel, 'channel', { on, why: 'crash', name: this.title }); else fire(this.channel, 'service', { on, service: this.id, name: this.title }); }
  signal(s) { this.child?.kill(s); }
  async stop(forget) {
    this.want = false; clearTimeout(this.timer); if (forget) procs.delete(this.id);
    const c = this.child; if (!c) return;
    await new Promise((res) => { this._stopped = res; c.kill('SIGTERM'); const k = setTimeout(() => c.kill('SIGKILL'), 4000); c.once('close', () => { clearTimeout(k); res(); }); });
    this._stopped = null;
  }
  async restart() { await this.stop(); this.fails = 0; this.start(); }
  get state() { return this.child ? 'ok' : this.want ? 'retry' : 'off'; }
}
export const proc = (id) => procs.get(id);
export const list = () => [...procs.values()];
const last = new Map();
export function usage(p) {
  const pid = p.child?.pid; if (!pid) return { cpu: 0, mem: 0, up: 0 };
  // Mezire tout pitit pwosesis la tou (ankodè yo, pa egzanp).
  let ticks = 0, mem = 0; const seen = new Set();
  const walk = (id) => { if (seen.has(id)) return; seen.add(id); try { const s = fs.readFileSync(`/proc/${id}/stat`, 'utf8'), f = s.slice(s.lastIndexOf(')') + 2).split(' '); ticks += +f[11] + +f[12]; mem += +f[21] * 4096; for (const k of fs.readFileSync(`/proc/${id}/task/${id}/children`, 'utf8').trim().split(' ')) if (k) walk(k); } catch { /* fini */ } };
  walk(pid);
  const t = Date.now(), l = last.get(p.id); last.set(p.id, { t, ticks, pid });
  const cpu = l && l.pid === pid && t > l.t ? Math.max(0, (ticks - l.ticks) / ((t - l.t) / 1000)) : 0;
  return { cpu, mem, up: Math.round((t - p.started) / 1000) };
}
export const stopAll = () => Promise.all([...procs.values()].map((p) => p.stop()));
