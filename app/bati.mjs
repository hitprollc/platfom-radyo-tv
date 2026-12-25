// Prepare fichye app la pou Android: chak lang gen pwòp modil li. node app/bati.mjs DOSYE
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const out = process.argv[2]; if (!out) { console.error('node app/bati.mjs DOSYE'); process.exit(1); }
// Sèvè a bezwen yon dosye done pou l chaje: yon dosye pwovizwa sifi.
const tmp = process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'app-')); process.env.RUN_DIR = path.join(tmp, 'run');
const { CSP, file } = await import('../server/app.js'), WWW = new URL('./www/', import.meta.url).pathname;
const put = (f, b) => { const p = path.join(out, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, b); };
const MOD = ['app.js', 'nat.js', 'eskane.js', 'voye.js', ...fs.readdirSync(WWW).filter((f) => /^ek-\w+\.js$/.test(f))];
for (const f of [...fs.readdirSync(WWW).filter((x) => /\.\w+$/.test(x) && !MOD.includes(x)), 'vendor/jsqr.js', 'vendor/preact.js', 'vendor/hls.js', 'ikon-192.png', 'ikon-512.png']) put(f, f === 'index.html' ? file(f).toString().replace('<meta charset="utf-8" />', `$&\n<meta http-equiv="content-security-policy" content="${CSP.replace(/; frame-ancestors[^;]*/, '')}" />`) : file(f));
for (const l of ['ht', 'fr', 'en', 'es']) for (const f of MOD) put(`l/${l}/${f}`, file(f, l));
fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0);
