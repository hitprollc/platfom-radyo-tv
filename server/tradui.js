// Tradiksyon entèfas la. Tèks yo ekri an kreyòl nan kòd la; isit la nou li kòd la, epi nou ranplase tèks yo sèlman,
// pa janm done moun yo (yon chante ki rele "Repo" rete "Repo"). Pa gen anyen pou bati davans.
import { parse } from 'acorn';

const ATTR = new Set(['aria-label', 'aria-valuetext', 'placeholder', 'title', 'alt', 't', 'x', 'l', 'addT', 'empty', 'saveT', 'note', 'none', 'what', 'ph', 'unit', 'okT', 'label', 'sub']), NAME = /([\w:@-]+)\s*=\s*"$/;
// Yon mo ki gen 2 sans: 'Limen'/*#eta*/ se yon eta (limen deja), 'Limen' tou kout se yon bouton. Tradiksyon an rele "Limen#eta".
export const isText = (s) => /^\s*A \{/.test(s) || /\p{L}{2}|(^|\s)è(\s|$)/u.test(s.replace(/\{\d+\}/g, ''));
/** Jwenn chak tèks nan yon fichye. Chak rezilta: {key, start, end, wrap(tèks, ekspresyon yo), ex} */
export function scan(src) {
  const ast = parse(src, { ecmaVersion: 'latest', sourceType: 'module' }), out = [];
  const visit = (n, up, key) => {
    if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach((x) => visit(x, up, key)); if (!n.type) return;
    if (n.type === 'TaggedTemplateExpression' && n.tag.name === 'html') { markup(n.quasi); return; }
    if (n.type === 'TemplateLiteral') { plain(n); n.expressions.forEach((x) => visit(x, n)); return; }
    // Non yon dosye (x.folder === 'Klip') se yon done, se pa yon tèks.
    if (n.type === 'Literal') { if (typeof n.value === 'string' && !/^(Import|Export)/.test(up?.type) && !(up?.type === 'Property' && key === 'key') && !(up?.type === 'BinaryExpression' && up.left.property?.name === 'folder') && isText(n.value)) word(n.value, n.start, n.end, [], (t) => q(t), /^\/\*(#\p{L}+)\*\//u.exec(src.slice(n.end, n.end + 16))?.[1]); return; }
    for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') visit(n[k], n, k);
  };
  const q = (t) => "'" + t.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n') + "'", bt = (t) => t.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  /** Nou kite espas ki nan bout yo kote yo ye. */
  const word = (raw, start, end, ex, wrap, kind = '') => { const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(raw); out.push({ key: m[2].replace(/\s+/g, ' ') + kind, start, end, ex, wrap: (t, f) => wrap(m[1] + t + m[3], f) }); };
  const fill = (t, f) => t.split(/(\{\d+\})/).map((p) => { const m = /^\{(\d+)\}$/.exec(p); return m ? f(+m[1]) : bt(p); }).join('');
  const plain = (n) => { let raw = ''; n.quasis.forEach((s, i) => { raw += s.value.cooked; if (i < n.expressions.length) raw += `{${i}}`; }); if (isText(raw)) word(raw, n.start, n.end, n.expressions, (t, f) => '`' + fill(t, (i) => '${' + f(i) + '}') + '`'); };
  function markup(n) {
    // Yon moso se tèks ant de baliz, ak ekspresyon ki ladan l yo.
    let tag = false, quote = null, run = null; const parts = [], close = (at) => { if (run) { run.end = at; parts.push(run); run = null; } }, open = (at) => { if (!run) run = { start: at, bits: [] }; };
    n.quasis.forEach((s, i) => {
      const t = src.slice(s.start, s.end); let b = 0;
      const flush = (e) => { if (e > b) { open(s.start + b); run.bits.push(t.slice(b, e)); } };
      for (let j = 0; j < t.length; j++) { const c = t[j];
        if (!tag) { if (c === '<' && /[a-z/!$]/i.test(t[j + 1] || '$')) { flush(j); close(s.start + j); tag = true; } }
        else if (quote) { if (c === quote) quote = null; }
        else if (c === '"') { quote = c; const m = NAME.exec(t.slice(0, j + 1)), e = t.indexOf('"', j + 1); if (m && ATTR.has(m[1]) && e > 0) { const v = t.slice(j + 1, e); if (isText(v)) word(v, s.start + j + 1, s.start + e, [], (x) => bt(x).replace(/"/g, '&quot;')); } }
        else if (c === '>') { tag = false; b = j + 1; } }
      if (!tag) flush(t.length); if (i < n.expressions.length && !tag) { open(s.end); run.bits.push({ x: n.expressions[i], start: s.end, end: n.quasis[i + 1].start }); }
    });
    close(n.end - 1);
    for (const r of parts) {
      let B = r.bits; const glue = (z, side) => typeof z !== 'string' && (side ? B.at(-2) : B[1]) !== undefined; // ekspresyon nan bout yo pa fè pati fraz la si yo kole oswa si yo se yon lòt blòk
      const block = (z) => typeof z !== 'string' && !/^(Identifier|MemberExpression|CallExpression|TemplateLiteral)$/.test(z.x.type), lone = (z, s) => typeof z !== 'string' && (block(z) || !/^\s|\s$/.test(s || '') || typeof s !== 'string');
      while (B.length && glue(B[0], 0) && lone(B[0], typeof B[1] === 'string' && /^\s/.test(B[1]) ? ' ' : B[1] && 'x')) B = B.slice(1); while (B.length && glue(B.at(-1), 1) && lone(B.at(-1), typeof B.at(-2) === 'string' && /\s$/.test(B.at(-2)) ? ' ' : B.at(-2) && 'x')) B = B.slice(0, -1);
      // Yon gwo blòk nan mitan an separe fraz la an de.
      const groups = [[]]; for (const z of B) if (block(z)) groups.push([]); else groups.at(-1).push(z);
      for (const g of groups) { while (g.length && typeof g[0] !== 'string' && !(typeof g[1] === 'string' && /^\s/.test(g[1]))) g.shift(); while (g.length && typeof g.at(-1) !== 'string' && !(typeof g.at(-2) === 'string' && /\s$/.test(g.at(-2)))) g.pop(); if (!g.some((z) => typeof z === 'string' && isText(z))) continue;
        const ex = []; let raw = ''; for (const z of g) if (typeof z === 'string') raw += z; else { raw += `{${ex.length}}`; ex.push(z.x); }
        const at = pos(r, g[0]), to = pos(r, g.at(-1)) + len(g.at(-1)); word(raw, at, to, ex, (t, f) => fill(t, (i) => '${' + f(i) + '}')); }
    }
    n.expressions.forEach((x) => visit(x, n));
    function len(z) { return typeof z === 'string' ? z.length : z.end - z.start; } function pos(r, z) { let p = r.start; for (const y of r.bits) { if (y === z) return p; p += len(y); } return p; }
  }
  visit(ast, null); return out.sort((a, b) => a.start - b.start || b.end - a.end);
}
/** Bay menm kòd la ak tèks yo nan lòt lang lan. D: {kreyòl: tradiksyon}. Yon mo ki sèvi kòm kle nan lòt fichye ekri "fichye.js/mo": li tradui nan fichye sa a sèlman. "server/mo" se pou mesaj sèvè a sèlman. */
export function translate(src, D, file) {
  const S = []; for (const s of scan(src)) { const k = Object.hasOwn(D, `${file}/${s.key}`) ? `${file}/${s.key}` : s.key; if (Object.hasOwn(D, k) && D[k] !== s.key) S.push({ ...s, to: D[k] }); }
  const out = (a, b, skip) => { let r = '', p = a; for (const s of S) { if (s === skip || s.start < p || s.end > b || s.start < a) continue; if (skip && s.start <= skip.start && s.end >= skip.end) continue; r += src.slice(p, s.start) + s.wrap(s.to, (i) => out(s.ex[i].start, s.ex[i].end, s)); p = s.end; } return r + src.slice(p, b); };
  return out(0, src.length, null);
}
