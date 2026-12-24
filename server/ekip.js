// Ekip la: itilizatè, wòl, envitasyon ak istorik.
import crypto from 'node:crypto';
import { all, get, insert, now, run, tx, update } from './db.js';
import { channel, channels } from './channels.js';
import { route, Err, limit, login, send } from './http.js';
import { hash, sha } from './crypt.js';
import { KEYS, PERMS, expired, record } from './dwa.js';
import { audit, bool, checkPass, need, rx, str } from './api.js';
import { off } from './deetap.js';
import { LANGS, langOf, tr } from './lang.js';
import { pageLang } from './mak.js';

const changed = () => process.emit('platfom:dwa'), WEEK = 7 * 86400;

// ───────────── Wòl ─────────────
const roles = () => all('SELECT r.*, (SELECT COUNT(DISTINCT user_id) FROM access a WHERE a.role=r.id) n FROM roles r ORDER BY r.sys DESC, r.rowid').map((r) => ({ ...r, perms: r.id === 'admin' ? KEYS : JSON.parse(r.perms), n: r.id === 'admin' ? get(`SELECT COUNT(*) n FROM users WHERE role='admin'`).n : r.n }));
const LG = Object.keys(LANGS);
const roleIn = (b, old) => {
  // Yon wòl pare parèt tradui: si non an pa chanje, nou pa ekri tradiksyon an sou li.
  if (old && LG.some((l) => b.name === tr(l, old.name))) delete b.name; if (old && LG.some((l) => b.descr === tr(l, old.descr))) delete b.descr;
  const o = {}; if (b.two !== undefined) o.two = bool(b.two); if (old?.sys) return o;
  if (b.name !== undefined || !old) { o.name = str(40, 1)(b.name); need(!get('SELECT 1 FROM roles WHERE lower(name)=lower(?) AND id<>?', o.name, old?.id || ''), 'Gen yon wòl ki gen non sa a deja', 409); }
  if (b.descr !== undefined) o.descr = str(200)(b.descr);
  if (b.perms !== undefined || !old) { const p = KEYS.filter((k) => [].concat(b.perms || []).includes(k)); need(p.length, 'Chwazi omwen yon dwa'); o.perms = JSON.stringify(p); } return o;
};
const ROLE = (cx) => { const r = get('SELECT * FROM roles WHERE id=?', cx.p.id); need(r, 'Wòl la pa egziste ankò', 404); return r; };
route('GET /api/roles', { admin: 1, tr: (o, t) => ({ perms: o.perms.map(([k, ...r]) => [k, ...r.map(t)]), roles: o.roles.map((r) => ({ ...r, name: t(r.name), descr: t(r.descr) })) }) }, () => ({ perms: PERMS, roles: roles() }));
route('POST /api/roles', { danger: 1, admin: 1 }, (cx) => { const o = roleIn(cx.body), id = 'r' + crypto.randomBytes(5).toString('hex'); insert('roles', { id, ...o }); audit(cx, `kreye wòl ${o.name}`); return { id }; });
route('PATCH /api/roles/:id', { danger: 1, admin: 1 }, (cx) => {
  const r = ROLE(cx), o = roleIn(cx.body, r); if (!Object.keys(o).length) { cx.noted = 1; return; } run(`UPDATE roles SET ${Object.keys(o).map((k) => k + '=?').join(',')} WHERE id=?`, ...Object.values(o), r.id);
  const a = JSON.parse(r.perms), b = o.perms ? JSON.parse(o.perms) : a, L = (x) => x.map((k) => PERMS.find((p) => p[0] === k)[1]).join(', '), plus = b.filter((k) => !a.includes(k)), minus = a.filter((k) => !b.includes(k));
  audit(cx, `modifye wòl ${r.name}`, null, [plus.length && ['dwa_plis', '', L(plus)], minus.length && ['dwa_mwens', L(minus), ''], o.two !== undefined && o.two !== r.two && ['two', r.two, o.two], o.name && o.name !== r.name && ['name', r.name, o.name]].filter(Boolean)); changed();
});
route('DELETE /api/roles/:id', { danger: 1, admin: 1 }, (cx) => { const r = ROLE(cx); need(!r.sys, 'Wòl sa a fè pati platfòm nan'); const n = get('SELECT COUNT(DISTINCT user_id) n FROM access WHERE role=?', r.id).n; need(!n, `${n} moun gen wòl sa a. Ba yo yon lòt wòl anvan.`, 409); run('DELETE FROM roles WHERE id=?', r.id); audit(cx, `efase wòl ${r.name}`); });

// ───────────── Itilizatè ─────────────
const accOf = (id) => all('SELECT channel_id ch, role FROM access WHERE user_id=? ORDER BY channel_id', id);
const U = (cx) => { const u = get('SELECT * FROM users WHERE id=?', +cx.p.id); need(u, 'Kont lan pa egziste', 404); return u; };
/** Fòk toujou rete yon lòt administratè ki ka konekte san limit tan. */
const lastAdmin = (id) => need(get(`SELECT COUNT(*) n FROM users WHERE role='admin' AND enabled=1 AND pass<>'' AND until='' AND id<>?`, id).n > 0, 'Fòk rete omwen yon administratè ki aktif, san dat limit', 409);
async function userIn(b, old) {
  const o = {}; if (b.email !== undefined || !old) { o.email = rx(/^\S+@\S+\.\S+$/, 'Imèl la pa bon')(b.email).toLowerCase(); need(!get('SELECT 1 FROM users WHERE email=? AND id<>?', o.email, old?.id || 0), 'Imèl sa a deja gen yon kont', 409); }
  if (b.name !== undefined || !old) o.name = str(80, 1)(b.name); if (b.admin !== undefined || !old) o.role = b.admin ? 'admin' : 'staff'; if (b.enabled !== undefined) o.enabled = bool(b.enabled);
  if (b.until !== undefined) { o.until = rx(/^(\d{4}-\d\d-\d\d)?$/, 'Dat la pa bon')(b.until); }
  if (b.pass) { checkPass(b.pass); o.pass = await hash(b.pass); } else if (!old) o.pass = ''; return o;
}
function accIn(b) {
  if (b.access === undefined) return null; const m = new Map();
  for (const a of [].concat(b.access)) { need(a && channel(a.ch), 'Chèn sa a pa egziste'); need(a.role !== 'admin' && get('SELECT 1 FROM roles WHERE id=?', String(a.role)), 'Wòl la pa egziste ankò'); m.set(+a.ch, String(a.role)); } return m;
}
const setAcc = (id, m) => { run('DELETE FROM access WHERE user_id=?', id); for (const [ch, role] of m) insert('access', { user_id: id, channel_id: ch, role }); };
const say = (m) => [...m].map(([ch, r]) => `${channel(ch)?.name}: ${get('SELECT name FROM roles WHERE id=?', r)?.name}`).join(', ');
/** Yon lyen ki bon pou 7 jou, yon sèl fwa. Nou sere anprent li sèlman, nou pa ka montre l de fwa. */
function link(id) { const t = crypto.randomBytes(24).toString('base64url'); update('users', id, { invite: sha(t), invite_exp: now() + WEEK }); return { path: '/panel#envite/' + t, days: 7 }; }

route('GET /api/users', { admin: 1 }, () => all(`SELECT id,email,name,role,enabled,until,created,last_login,totp<>'' two,pass<>'' ready,invite<>'' AND invite_exp>${now()} invited,(SELECT COUNT(*) FROM sessions s WHERE s.user_id=users.id AND s.expires>${now()}) sess FROM users ORDER BY id`).map((u) => ({ ...u, admin: u.role === 'admin', role: undefined, over: expired(u), access: accOf(u.id) })));
route('POST /api/users', { danger: 1, admin: 1 }, async (cx) => {
  const o = await userIn(cx.body), a = accIn(cx.body) || new Map(); need(o.role === 'admin' || a.size, 'Chwazi omwen yon chèn ak yon wòl');
  const id = tx(() => { const i = insert('users', { ...o, created: now() }); if (o.role !== 'admin') setAcc(i, a); return i; }); audit(cx, `kreye kont ${o.email}`, null, [['aksè', '', o.role === 'admin' ? 'Administratè' : say(a)]]); return { id, ...(!o.pass && { link: link(id) }) };
});
route('PATCH /api/users/:id', { danger: 1, admin: 1 }, async (cx) => {
  const u = U(cx), o = await userIn(cx.body, u), a = accIn(cx.body), admin = (o.role || u.role) === 'admin'; if (u.role === 'admin' && (!admin || o.enabled === 0 || o.until)) lastAdmin(u.id);
  const was = new Map(accOf(u.id).map((x) => [x.ch, x.role])), sees = (r, m) => (r === 'admin' ? 'Administratè' : say(m)); need(admin || (a || was).size, 'Chwazi omwen yon chèn ak yon wòl');
  tx(() => { update('users', u.id, o); if (admin) setAcc(u.id, new Map()); else if (a) setAcc(u.id, a); if (o.pass || o.enabled === 0) run('DELETE FROM sessions WHERE user_id=?', u.id); if (o.pass || o.enabled === 0) update('users', u.id, { invite: '' }); }); if (cx.body.two === false && u.totp) off(u.id);
  const x = sees(u.role, was), y = sees(admin ? 'admin' : 'staff', a || was); audit(cx, `modifye kont ${u.email}`, null, [...['name', 'email', 'enabled', 'until'].filter((k) => k in o && o[k] !== u[k]).map((k) => [k, u[k], o[k]]), ...(x !== y ? [['aksè', x, y]] : []), ...(o.pass ? [['pass']] : [])]); changed();
});
route('DELETE /api/users/:id', { danger: 1, admin: 1 }, (cx) => { const u = U(cx); if (u.role === 'admin') lastAdmin(u.id); run('DELETE FROM users WHERE id=?', u.id); audit(cx, `efase kont ${u.email}`); changed(); });
route('POST /api/users/:id/invite', { danger: 1, admin: 1 }, (cx) => { const u = U(cx); need(u.enabled && !expired(u), 'Kont sa a bloke oswa aksè li fini', 409); audit(cx, `kreye yon lyen envitasyon pou ${u.email}`); return link(u.id); });
route('GET /api/users/:id/sessions', { admin: 1 }, (cx) => all('SELECT substr(hash,1,12) id, ip, ua, expires-2592000 t FROM sessions WHERE user_id=? AND expires>? ORDER BY expires DESC', U(cx).id, now()));
route('POST /api/users/:id/out', { admin: 1 }, (cx) => { const u = U(cx), n = run('DELETE FROM sessions WHERE user_id=?', u.id).changes; audit(cx, `dekonekte ${u.email} (${n} aparèy)`); changed(); return { n }; });

// ───────────── Lyen envitasyon ─────────────
const invited = (cx) => { limit('env' + cx.ip, 30, 600); const u = get(`SELECT * FROM users WHERE invite=? AND invite<>'' AND invite_exp>?`, sha(String(cx.body.token || '')), now()); need(u && u.enabled && !expired(u), 'Envitasyon sa a pa bon ankò. Mande administratè a yon lòt lyen.', 404); return u; };
route('POST /api/invite/check', { pub: 1, tr: (o, t) => ({ ...o, roles: o.roles.map((r) => r.replace(/^[^,]+/, t)) }) }, (cx) => { const u = invited(cx); return { name: u.name, email: u.email, first: !u.pass, roles: u.role === 'admin' ? ['Administratè'] : all('SELECT r.name role, c.name ch FROM access a JOIN roles r ON r.id=a.role JOIN channels c ON c.id=a.channel_id WHERE a.user_id=?', u.id).map((x) => `${x.role}, ${x.ch}`) }; });
route('POST /api/invite/accept', { pub: 1 }, async (cx) => {
  const u = invited(cx); checkPass(cx.body.pass); const pass = await hash(String(cx.body.pass));
  need(run(`UPDATE users SET pass=?, invite='', invite_exp=0 WHERE id=? AND invite=?`, pass, u.id, u.invite).changes, 'Envitasyon sa a deja sèvi', 409); run('DELETE FROM sessions WHERE user_id=?', u.id); changed();
  record({ user: u, ip: cx.ip }, u.pass ? 'mete yon nouvo modpas ak yon lyen' : 'aksepte envitasyon an'); if (u.totp) return { login: true }; login(cx.req, cx.res, u);
});

// ───────────── Istorik ─────────────
function find(q, n, l) {
  const W = ['1'], A = []; if (+q.get('user')) { W.push('i.user_id=?'); A.push(+q.get('user')); } if (+q.get('ch')) { W.push('i.channel_id=?'); A.push(+q.get('ch')); } if (+q.get('before')) { W.push('i.id<?'); A.push(+q.get('before')); }
  const s = (q.get('q') || '').trim().slice(0, 80); if (s && l === 'ht') { W.push(`(i.msg LIKE ? ESCAPE '\\' OR i.detail LIKE ? ESCAPE '\\')`); const l = `%${s.replace(/[\\%_]/g, '\\$&')}%`; A.push(l, l); }
  const R = all(`SELECT i.*, c.name ch FROM istwa i LEFT JOIN channels c ON c.id=i.channel_id WHERE ${W.join(' AND ')} ORDER BY i.id DESC LIMIT ${s && l !== 'ht' ? 20000 : n}`, ...A).map((r) => ({ ...r, msg: tr(l, r.msg), detail: (r.detail ? parse(r.detail) : []).map(([k, ...v]) => (/^dwa_/.test(k) ? [k, ...v.map((x) => rights(l, x))] : [k === 'aksè' ? tr(l, k) : k, ...v])) }));
  // Fraz yo ekri an kreyòl nan baz la: nan yon lòt lang, nou chèche nan sa moun nan wè a.
  const w = s.toLowerCase(); return s && l !== 'ht' ? R.filter((r) => (r.msg + JSON.stringify(r.detail)).toLowerCase().includes(w)).slice(0, n) : R;
}
const rights = (l, s) => String(s ?? '').split(', ').map((x) => tr(l, x)).join(', '), parse = (s) => { try { return JSON.parse(s); } catch { return []; } };
route('GET /api/istwa', { admin: 1 }, (cx) => ({ rows: find(cx.q, 100, langOf(cx.req)), users: all('SELECT id,name FROM users ORDER BY name'), chs: channels().map((c) => ({ id: c.id, name: c.name })) }));
route('GET /api/istwa.csv', { admin: 1 }, (cx) => {
  const q = (v) => { v = String(v ?? ''); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; }; cx.res.setHeader('content-disposition', 'attachment; filename="istorik.csv"');
  send(cx.res, 200, '\ufeff' + [tr(pageLang(cx, 'panel'), 'Lè,Moun,IP,Chèn,Aksyon,Detay'), ...find(cx.q, 20000, pageLang(cx, 'panel')).map((r) => [new Date(r.t * 1000).toISOString(), r.who + (r.via ? ' (API)' : ''), r.ip, r.ch, r.msg, r.detail.map(([k, a, b]) => (a === undefined ? k : `${k}: ${a} > ${b}`)).join('; ')].map(q).join(','))].join('\r\n'), 'text/csv; charset=utf-8'); return cx.res;
});
