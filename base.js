// base.js — tout reste sur l'appareil : livres, position de lecture et audio déjà préparé.
let ouverte;
function db() {
  return ouverte ||= new Promise((ok, non) => {
    const r = indexedDB.open('de-vive-voix', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('livres', { keyPath: 'id' }); d.createObjectStore('etats', { keyPath: 'id' }); d.createObjectStore('sons'); d.createObjectStore('durees'); };
    r.onsuccess = () => { r.result.onclose = () => { ouverte = null; }; ok(r.result); };
    r.onerror = () => { ouverte = null; non(r.error); };
  });
}
async function faire(noms, mode, f) {
  const d = await db();
  return new Promise((ok, non) => { const t = d.transaction(noms, mode); let v; t.oncomplete = () => ok(v?.result ?? v); t.onerror = t.onabort = () => non(t.error); v = f(t); });
}
const plage = (cle, a = 0, b = Infinity) => IDBKeyRange.bound([cle, a], [cle, b]);

export const livres = () => faire(['livres'], 'readonly', t => t.objectStore('livres').getAll());
export const livre = id => faire(['livres'], 'readonly', t => t.objectStore('livres').get(id));
export const poserLivre = l => faire(['livres'], 'readwrite', t => { t.objectStore('livres').put(l); });
export const etats = () => faire(['etats'], 'readonly', t => t.objectStore('etats').getAll());
export const poserEtat = e => faire(['etats'], 'readwrite', t => { t.objectStore('etats').put(e); });
export const poserSon = (cle, i, octets, duree) => faire(['sons', 'durees'], 'readwrite', t => { t.objectStore('sons').put(octets, [cle, i]); t.objectStore('durees').put(duree, [cle, i]); });
export const sons = (cle, a, b) => faire(['sons'], 'readonly', t => t.objectStore('sons').getAll(plage(cle, a, b)));
export async function durees(cle) {
  const d = await db();
  return new Promise((ok, non) => { const t = d.transaction('durees'), s = t.objectStore('durees'), k = s.getAllKeys(plage(cle)), v = s.getAll(plage(cle)); t.oncomplete = () => ok(new Map(k.result.map((x, n) => [x[1], v.result[n]]))); t.onerror = () => non(t.error); });
}
// Efface l'audio d'un livre (toutes voix), ou de tous les livres sauf un
export const viderSons = (id, sauf = false) => faire(['sons', 'durees'], 'readwrite', t => {
  for (const n of ['sons', 'durees']) {
    const s = t.objectStore(n), c = [id + '|'], f = [id + '|\uffff'];
    if (!sauf) s.delete(IDBKeyRange.bound(c, f)); else { s.delete(IDBKeyRange.upperBound(c, true)); s.delete(IDBKeyRange.lowerBound(f, true)); }
  }
});
export async function oter(id) { await viderSons(id); await faire(['livres', 'etats'], 'readwrite', t => { t.objectStore('livres').delete(id); t.objectStore('etats').delete(id); }); }
export async function secondesParLivre() {
  const d = await db();
  return new Promise((ok, non) => { const t = d.transaction('durees'), s = t.objectStore('durees'), k = s.getAllKeys(), v = s.getAll(); t.oncomplete = () => { const m = new Map(); k.result.forEach((x, n) => { const id = x[0].split('|')[0]; m.set(id, (m.get(id) || 0) + v.result[n]); }); ok(m); }; t.onerror = () => non(t.error); });
}
