// sw.js — ouvre l'appli sans internet, et active le calcul sur plusieurs cœurs (en-têtes d'isolation).
const V = 'coque-1';
const COQUE = ['./', 'style.css', 'app.js', 'importer.js', 'diction.js', 'base.js', 'moteur.js', 'manifest.webmanifest', 'modele/manifeste.json', 'modele/signes.json', 'modele/voix.bin',
  'vendor/ort.wasm.min.mjs', 'vendor/ort-wasm-simd-threaded.mjs', 'vendor/ort-wasm-simd-threaded.wasm', 'vendor/lamejs.js', 'vendor/fflate.js', 'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs',
  'polices/literata-latin-opsz-normal.woff2', 'polices/literata-latin-opsz-italic.woff2', 'polices/literata-latin-ext-opsz-normal.woff2', 'polices/hanken-grotesk-latin-wght-normal.woff2', 'icones/icone-192.png', 'icones/icone-512.png', 'icones/icone-180.png',
  ...['M1', 'M2', 'M3', 'M4', 'M5', 'F1', 'F2', 'F3', 'F4', 'F5'].flatMap(v => [`extraits/en_${v}.mp3`, `extraits/fr_${v}.mp3`])];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(V).then(c => c.addAll(COQUE.map(u => new Request(u, { cache: 'reload' }))))); });
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('coque-') && k !== V) await caches.delete(k); await self.clients.claim(); })()));
const isoler = r => { if (!r || r.type === 'opaque' || r.status === 0) return r; const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); };
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /\/modele\/.*\.\d\d\.bin$/.test(u.pathname)) return;     // les gros morceaux de voix ont leur propre réserve
  e.respondWith((async () => {
    const c = await caches.open(V), lourd = /\/(vendor|polices|icones|extraits|modele)\//.test(u.pathname), garde = await c.match(e.request, { ignoreSearch: true });
    if (lourd && garde) return isoler(garde);
    try { const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return isoler(r); }
    catch (x) { const s = garde || (e.request.mode === 'navigate' && await c.match('./')); if (s) return isoler(s); throw x; }
  })());
});
