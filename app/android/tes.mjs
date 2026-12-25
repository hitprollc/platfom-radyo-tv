// Tès app la sou yon telefòn Android similye, ak yon platfòm ki vrèman enstale sou menm machin nan.
//   node app/android/tes.mjs KÒD_ENSTALASYON   (adb konekte, platfòm nan sou pò 80 ak 8443)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const [, , SETUP] = process.argv, B = 'http://localhost', PKG = 'app.platfom.admin', OUT = 'app/android/out/ekran'; fs.mkdirSync(OUT, { recursive: true });
const sh = (c, ...a) => execFileSync(c, a, { encoding: 'utf8', maxBuffer: 1 << 26 }), adb = (...a) => sh('adb', ...a), S = (c) => adb('shell', c), nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
const J = async (m, u, b, h = {}) => { const r = await fetch(B + u, { method: m, headers: { 'x-req': '1', ...(b && !Buffer.isBuffer(b) && { 'content-type': 'application/json' }), ...h }, body: Buffer.isBuffer(b) ? b : b && JSON.stringify(b) }); const t = await r.text(); if (!r.ok) throw new Error(`${m} ${u}: ${r.status} ${t.slice(0, 200)}`); return Object.assign(JSON.parse(t), { ck: r.headers.get('set-cookie') }); };
let n = 0; const shot = (k) => fs.writeFileSync(`${OUT}/${String(++n).padStart(2, '0')}-${k}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }));
const dec = (s) => s.replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(d)).replace(/&amp;/g, '&');
/** Sa ki sou ekran an: chak eleman ak tèks li epi mitan li. */
const ui = () => { let x = ''; for (let i = 0; i < 4 && !x.includes('<node'); i++) try { S('uiautomator dump /sdcard/u.xml'); x = S('cat /sdcard/u.xml'); } catch { /* ekran an ap chanje */ } return [...x.matchAll(/<node [^>]+>/g)].map(([s]) => { const g = (k) => dec(new RegExp(` ${k}="([^"]*)"`).exec(s)?.[1] || ''), [a, b, c, d] = (g('bounds').match(/\d+/g) || []).map(Number); return { t: g('text') || g('content-desc') || g('hint'), c: g('class'), x: (a + c) >> 1, y: (b + d) >> 1 }; }); };
const see = async (re, ms = 30000) => { const end = Date.now() + ms; let L; do { L = ui(); const e = L.find((z) => (typeof re === 'function' ? re(z) : re.test(z.t))); if (e) return e; await nap(700); } while (Date.now() < end); shot('PA-JWENN'); throw new Error(`pa jwenn ${re}: ${L.map((z) => z.t).filter(Boolean).join(' | ').slice(0, 900)}`); };
const tap = async (re, ms) => { const e = await see(re, ms); S(`input tap ${e.x} ${e.y}`); await nap(900); }, ok = (x) => console.log('✓', x);
const shade = async (re, ms = 40000) => { S('cmd statusbar expand-notifications'); try { return await see(re, ms); } finally { shot('notifikasyon'); } }, hide = () => S('cmd statusbar collapse');

/** Yon chan ka disparèt yon ti moman sou yon telefòn similye ki chaje: ekran an vid, oswa Android mande tann yon aplikasyon ki lant. */
const field = async (box) => { for (let i = 0; i < 20; i++) { const f = box(); if (f) return f; const L = ui(), w = L.find((z) => /^(Wait|Attendre)$/.test(z.t)); console.log('… chan an poko la:', L.map((z) => z.t).filter(Boolean).join(' | ').slice(0, 200) || 'ekran vid'); if (w) S(`input tap ${w.x} ${w.y}`); await nap(1500); } shot('PA-JWENN'); throw new Error('chan pou ekri a pa parèt'); };

/** Ekri nan yon chan pa ti moso: yon telefòn similye ki lant pèdi lèt, kidonk nou verifye epi nou rekòmanse si sa nesesè. */
const write = async (i, text) => { const box = () => ui().filter((z) => z.c.endsWith('EditText'))[i]; for (let n = 0; n < 4; n++) { const f = await field(box); S(`input tap ${f.x} ${f.y}`); await nap(1500); S('input keyevent 123'); if (n) S('input keyevent ' + Array(80).fill(67).join(' ')); for (const part of text.match(/.{1,5}/g)) { S(`input text '${part}'`); await nap(350); } await nap(1200); if (box()?.t.length === text.length) return; } throw new Error(`chan ${i}: ${box()?.t}`); };

// ── Yon platfòm ak yon radyo ki gen mizik, epi yon TV ──
const ck = (await J('POST', '/api/setup', { code: SETUP, name: 'Admin', email: 'admin@example.com', pass: 'yonlongmodpas', brand: 'Tanbou' })).ck.split(';')[0], C = { cookie: ck };
const key = (await J('POST', '/api/apikeys', { name: 'tès', perms: ['sistem'], danger: true }, C)).key, K = { authorization: 'Bearer ' + key }, api = (m, u, b) => J(m, '/api/v1' + u, b, K);
let L = await api('GET', '/channels'); if (!L.some((c) => c.type === 'rd')) await api('POST', '/channels', { type: 'rd', name: 'Rasin FM' }); if (!L.some((c) => c.type === 'tv')) await api('POST', '/channels', { type: 'tv', name: 'Kilti TV' }); L = await api('GET', '/channels'); const rd = L.find((c) => c.type === 'rd'), tv = L.find((c) => c.type === 'tv');
sh('ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=330:d=90', '-metadata', 'title=Lanme Ble', '-b:a', '96k', '/tmp/a.mp3'); sh('ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=25:d=40', '-f', 'lavfi', '-i', 'sine=440:d=40', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-shortest', '/tmp/v.mp4');
for (const [c, f] of [[rd, 'a.mp3'], [tv, 'v.mp4']]) { const p = (await api('GET', `/channels/${c.id}/playlists`))[0]; await J('PUT', `/api/v1/channels/${c.id}/upload?name=${f}${p ? '&playlist=' + p.id : ''}`, fs.readFileSync('/tmp/' + f), K); await api('POST', `/channels/${c.id}/power`, { do: 'on' }).catch(() => {}); }
for (let i = 0; i < 60; i++) { L = await api('GET', '/channels'); if (L.every((c) => c.status === 'auto')) break; await nap(2000); } console.log(L.map((c) => `${c.name}: ${c.status}`).join(', '));

// ── App la: enstale, louvri, konekte ak IP epi verifye anprent lan ──
adb('install', '-r', '-g', 'app/android/out/admin.apk'); S(`cmd locale set-app-locales ${PKG} --locales fr-FR || true`); S('logcat -c'); S(`am start -W -n ${PKG}/.Paj`); await nap(4000); ok('app la louvri');
const fr = await see(/Connecter mon serveur|Konekte sèvè mwen|Connect my server/, 60000); shot('akèy'); S(`input tap ${fr.x} ${fr.y}`); await see(/^(Connecter|Se connecter|Konekte|Connect|Sign in|Log in)$/);
const F = ui().filter((z) => z.c.endsWith('EditText')); if (F.length !== 2) throw new Error('2 chan: ' + JSON.stringify(F)); await write(0, '10.0.2.2:8443'); await write(1, key); S('input keyevent 66');
await see(/Vérifier le serveur|Verifye sèvè a|Check the server/, 30000); const want = sh('sudo', 'openssl', 'x509', '-in', 'data/tls/cert.pem', '-noout', '-fingerprint', '-sha256').split('=')[1].replace(/[:\s]/g, ''); if (!ui().map((z) => z.t.replace(/\s/g, '')).join('').includes(want)) throw new Error('anprent lan pa menm'); shot('anprent'); ok('anprent sètifika a se vrè a');
await tap(/C.est la même|Se menm nan|It matches/); try { await see(/Rasin FM|Kilti TV/, 60000); } catch { S('am force-stop ' + PKG); S(`am start -W -n ${PKG}/.Paj`); await see(/Rasin FM|Kilti TV/, 120000); } // yon telefòn similye ki lant pa toujou reponn sou premye kou a await nap(5000); shot('chèn'); ok('konekte ak IP, HTTPS, san domèn');

let r1, r2; const bad = [], open = async () => { S('am force-stop ' + PKG); S(`am start -W -n ${PKG}/.Paj`); await nap(4000); }, part = async (name, f) => { try { await f(); } catch (e) { bad.push(name); console.log('✗', name + ':', e.message); hide(); await open(); } };

// ── Koute ak gade: sèvè a menm konte moun yo ──
await part('koute ak gade', async () => {
  const listen = async (c) => { for (let i = 0; i < 20; i++) { if ((await api('GET', `/channels/${c.id}/live`)).viewers > 0) return true; await nap(1000); } return false; };
  // Akèy la jwe TV a poukont li; radyo a bezwen yon peze.
  const D = (re) => (z) => re.test(z.t.trim());
  await see(new RegExp(tv.name)); r2 = await listen(tv); shot('tv'); console.log(r2 ? '✓' : '✗', 'TV a jwe nan app la');
  await tap(D(/^(Radio|Radyo)$/)); await see(new RegExp(rd.name)); await tap(D(/^(Écouter|Koute|Listen)$/)); r1 = await listen(rd); shot('radyo'); console.log(r1 ? '✓' : '✗', 'radyo a jwe nan app la');
  await tap(D(/^(Outils|Zouti|Tools)$/)); shot('zouti'); await tap(D(/^(Serveur|Sèvè|Server)($|\s*\d)/)); await see(/Processeur|Pwosesè|Processor/); shot('sèvè');
});

// ── Alèt touswit: motè radyo a tonbe pandan app la fèmen ──
await part('alèt touswit', async () => {
  await open(); await tap(/^\s*(Alertes|Alèt|Alerts)/); await tap(/Réglages des alertes|Reglaj alèt yo|Alert settings/); await tap(/Tout de suite|Touswit|Right away/); await nap(2500); shot('reglaj'); S('input keyevent 3'); await nap(4000);
  if (!S(`dumpsys activity services ${PKG}`).includes('isForeground=true')) throw new Error('siveyans lan pa mache'); ok('siveyans lan ap mache');
  sh('sudo', 'docker', 'compose', 'exec', '-T', 'app', 'node', '-e', "for(const d of require('fs').readdirSync('/proc'))if(/^\\d+$/.test(d))try{if(require('fs').readFileSync('/proc/'+d+'/comm','utf8').startsWith('liquidsoap'))process.kill(+d,9)}catch{}");
  await shade(/La chaîne est tombée|Chèn nan tonbe|Channel went down|fonctionne à nouveau|mache ankò|back on air/); hide(); ok('alèt la rive lè chèn nan tonbe');
});

// ── Live ak kamera telefòn nan: moso yo pase nan kòd natif la, ak sètifika sèvè a ──
await part('live ak telefòn nan', async () => {
  await open(); await tap(/^\s*(Direct|Dirèk|Go live)\s*$/); await nap(3000); shot('direk'); await tap(/Commencer le direct|Kòmanse live la|Start the live/);
  let on; for (let i = 0; i < 40 && on !== 'live'; i++) { on = (await api('GET', '/channels')).find((c) => c.status === 'live')?.status; await nap(1000); } shot('an-dirèk'); if (on !== 'live') throw new Error('sèvè a pa resevwa live la'); await nap(5000); await tap(/Terminer le direct|Fini live la|End the live/); await tap(/Oui, terminer|Wi, fini l|Yes, end it/); await see(/entièrement enregistré|sove nèt|fully saved/, 60000); shot('live-fini'); ok('live a pase, epi li sove');
});

// ── Widget la sou ekran telefòn nan ──
await part('widget', async () => {
  await open(); await tap(/^\s*(Alertes|Alèt|Alerts)/); await tap(/Réglages des alertes|Reglaj alèt yo|Alert settings/); let b; for (let i = 0; i < 6 && !b; i++) { b = ui().find((z) => /Ajouter à l.écran d.accueil|Mete l sou ekran an|^\s*Add to home screen/.test(z.t)); if (!b || b.y > 2150) { b = null; S('input swipe 500 1700 500 900 300'); await nap(900); } } if (!b) throw new Error('bouton an pa la');
  S(`input tap ${b.x} ${b.y}`); await nap(2500); shot('widget-kesyon'); await tap((z) => z.c.endsWith('Button') && /add to home|automatically|ajouter/i.test(z.t)); await nap(1500); S('input keyevent 3'); await nap(9000); shot('widget');
  const d = S('dumpsys appwidget'); if (!new RegExp(PKG + '/.*Widget').test(d.slice(d.indexOf('Widgets:')))) throw new Error('widget la pa sou ekran an'); await see(new RegExp(rd.name), 20000); ok('widget la montre chif yo');
});

// ── Bouton Relanse a: yon moun kanpe chèn nan, epi w relanse l depi notifikasyon an ──
await part('bouton Relanse a', async () => {
  await api('POST', `/channels/${rd.id}/power`, { do: 'off' }); await shade(/La chaîne est arrêtée|Chèn nan kanpe|Channel is off|Channel stopped/); let b = ui().find((z) => /^(Relancer|Relanse|Restart)$/i.test(z.t)); 
  // Bouton an kache lè notifikasyon an pliye: louvri gwoup la, epi notifikasyon an li menm.
  for (let i = 0; i < 3 && !b; i++) { const V = ui(), e = V.find((z) => /La chaîne est arrêtée|Chèn nan kanpe|Channel is off/.test(z.t)), x = e && V.filter((z) => /^(Expand|Développer)$/.test(z.t)).sort((p, q) => Math.abs(p.y - e.y) - Math.abs(q.y - e.y))[0]; if (x) S(`input tap ${x.x} ${x.y}`); await nap(2000); b = ui().find((z) => /^(Relancer|Relanse|Restart)$/i.test(z.t)); } shot('relanse'); if (!b) throw new Error('bouton Relanse a pa parèt: ' + ui().map((z) => z.t).filter(Boolean).join(' | '));
  S(`input tap ${b.x} ${b.y}`); let on = false; for (let i = 0; i < 25 && !on; i++) { on = (await api('GET', '/channels')).find((c) => c.id === rd.id).status !== 'off'; await nap(1000); } hide(); if (!on) throw new Error('bouton Relanse a pa mache'); ok('bouton Relanse a relanse chèn nan');
});

// ── Sèvè a etenn nèt ──
await part('sèvè a etenn', async () => {
  sh('sudo', 'docker', 'compose', 'stop', 'web'); await shade(/Le serveur ne répond pas|Sèvè a pa reponn|not responding/, 180000); hide(); sh('sudo', 'docker', 'compose', 'start', 'web'); ok('alèt la rive lè sèvè a pa reponn');
});

// ── Kle a pa janm klè sou disk telefòn nan ──
await part('kle a chifre', async () => {
  adb('root'); await nap(3000); const raw = S(`cat /data/data/${PKG}/shared_prefs/*.xml; grep -rl ${key} /data/data/${PKG} || true`); if (raw.includes(key) || /\/data\/data\/.*\n/.test(raw.split('</map>').at(-1))) throw new Error('kle a klè sou disk la: ' + raw.slice(-300)); ok('kle a chifre sou telefòn nan');
  const crash = S(`logcat -d -b crash | grep ${PKG} | head -20 || true`); if (crash.trim()) throw new Error(crash); ok('pa gen okenn fèmen sanzatann');
});
if (!r1 || !r2) bad.push('siyal'); if (bad.length) { console.log('Pa pase:', bad.join(', ')); process.exit(1); }
