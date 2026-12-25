// Chwazi lang ak tèm nan anvan app la chaje. Kreyòl ak fonse, jiskaske moun nan chanje yo.
const L = ['ht', 'fr', 'en', 'es'], q = (() => { try { return localStorage.getItem('lang'); } catch { return null; } })(), l = L.includes(q) ? q : 'ht';
document.documentElement.lang = l; document.documentElement.dataset.t = (() => { try { return localStorage.getItem('tem') ?? 'fonse'; } catch { return 'fonse'; } })();
import(`./l/${l}/app.js`).catch((e) => { document.getElementById('app').textContent = String(e); });
