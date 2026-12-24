// Chwazi lang lan anvan app la chaje.
const L = ['ht', 'fr', 'en', 'es'], q = (() => { try { return localStorage.getItem('lang'); } catch { return null; } })(), n = (navigator.languages || []).map((x) => x.slice(0, 2)).find((x) => L.includes(x)), l = L.includes(q) ? q : n || 'ht';
document.documentElement.lang = l; document.documentElement.dataset.t = (() => { try { return localStorage.getItem('tem') || ''; } catch { return ''; } })();
import(`./l/${l}/app.js`).catch((e) => { document.getElementById('app').textContent = String(e); });
