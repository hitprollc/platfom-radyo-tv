// Lang yo: chak tèks gen tradiksyon, kòd tradui a toujou bon, epi done moun yo pa janm tradui.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { parse } from 'acorn';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lang-'));
const { DICT, accept, choose, fields, mod, ours, tr } = await import('../server/lang.js'), { scan, translate } = await import('../server/tradui.js');
const WEB = new URL('../web/', import.meta.url), files = fs.readdirSync(WEB).filter((f) => f.endsWith('.js')), L = ['fr', 'en', 'es'];
const APP = new URL('../app/www/', import.meta.url), every = [...files.map((f) => [f, new URL(f, WEB)]), ...fs.readdirSync(APP).filter((f) => f.endsWith('.js')).map((f) => ['app-' + f, new URL(f, APP)])];
const PH = (s) => (s.match(/\{\d+\}/g) || []).sort().join(), same = new Set(JSON.parse(fs.readFileSync(new URL('lang-menm.json', import.meta.url), 'utf8')));
/** Sa ki sanble yon tèks: yon majiskil oswa yon aksan, epi se pa yon desen, yon estil oswa yon metòd HTTP. */
const looks = (k) => /^\p{Lu}|[èòà]/u.test(k) && !/^[A-Z][\d ]|^[A-Z]{2,6}$|[;]|^M\{|=\{/.test(k) && /\p{Ll}/u.test(k);

test('chak tèks nan panel la ak sit yo ak app la tradui nan 3 lang yo', () => {
  const miss = []; for (const [f, u] of every) for (const { key: k } of scan(fs.readFileSync(u, 'utf8'))) if (looks(k) && !same.has(k)) for (const l of L) if (!Object.hasOwn(DICT[l], k) && !Object.hasOwn(DICT[l], `${f}/${k}`)) miss.push(`${l} ${f}: ${k}`);
  assert.deepEqual(miss, [], 'Mete tradiksyon yo nan server/lang/*.json (oswa nan tests/lang-menm.json si mo a pa chanje)');
});
test('3 lang yo gen menm tèks, ak menm valè ladan yo', () => {
  for (const l of L) { assert.deepEqual(Object.keys(DICT[l]).sort(), Object.keys(DICT.fr).sort()); for (const [k, v] of Object.entries(DICT[l])) { assert.ok(v.trim(), `${l}: ${k}`); assert.equal(PH(v), PH(k), `${l}: ${k}`); } }
});
test('kòd tradui a rete bon JavaScript, epi vandò yo soti yon sèl kote', () => {
  for (const l of L) for (const f of files) { const s = mod(l, f); parse(s, { ecmaVersion: 'latest', sourceType: 'module' }); assert.ok(!s.includes("'./vendor/")); }
  assert.equal(mod('fr', '../server/db.js'), null); assert.equal(mod('de', 'lib.js'), null); assert.equal(mod('fr', 'lib.js.map'), null);
});
test('se tèks yo sèlman ki tradui, pa kle, pa done', () => {
  const D = { Repo: 'Repos', '{0} moun': '{0} personnes', 'x.js/limen': "l'allumé", limen: 'NON', 'server/ale': 'NON' };
  assert.equal(translate("const a = { 'Repo': 'Repo' }, b = x.folder === 'Repo', c = 'ale';", D, 'x.js'), "const a = { 'Repo': 'Repos' }, b = x.folder === 'Repo', c = 'ale';");
  assert.equal(translate('html`<b class="Repo" title="Repo">${n} moun</b>`', D, 'x.js'), 'html`<b class="Repo" title="Repos">${n} personnes</b>`');
  assert.equal(translate("f('limen')", D, 'x.js'), "f('l\\'allumé')");
});
test('mesaj sèvè a tradui, menm lè gen yon valè ladan l', () => {
  assert.equal(tr('en', 'Pa jwenn'), 'Not found'); assert.equal(tr('ht', 'Pa jwenn'), 'Pa jwenn'); assert.equal(tr('fr', 'yon bagay nou pa konnen'), 'yon bagay nou pa konnen');
  assert.match(tr('es', '3 moun gen wòl sa a. Ba yo yon lòt wòl anvan.'), /^3 personas/); assert.equal(tr('en', 'ajoute playlist Dimanch maten'), 'added playlist Dimanch maten'); assert.equal(tr('en', 'Marie: relanse Icecast'), 'Marie: restarted Icecast');
  assert.deepEqual(fields('en', { L: [{ msg: 'Pa jwenn', name: 'Pa jwenn' }] }, ['msg']), { L: [{ msg: 'Not found', name: 'Pa jwenn' }] });
  assert.deepEqual(ours({ now: { title: 'Kanpe', artist: 'Ankodè sekou' }, name: 'An dirèk' }, (s) => tr('en', s)), { now: { title: 'Kanpe', artist: tr('en', 'Ankodè sekou') }, name: 'An dirèk' });
});
test('ki lang ki pase anvan', () => {
  assert.equal(accept('de-DE,es-MX;q=0.8,fr;q=0.9'), 'fr'); assert.equal(accept('de'), ''); assert.equal(accept(undefined), '');
  assert.equal(choose({ q: 'en', cookie: 'fr' }, 'es', 'fr'), 'en'); assert.equal(choose({ q: 'xx', cookie: 'fr' }, 'es', ''), 'fr'); assert.equal(choose({ q: null, cookie: '__proto__' }, 'es', 'fr'), 'es');
  assert.equal(choose({}, 'oto', 'en-US'), 'en'); assert.equal(choose({}, 'oto', 'de'), 'ht'); assert.equal(choose({}, undefined, 'fr'), 'ht');
});
