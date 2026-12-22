// moteur.js — fabrique la voix, dans un fil séparé pour ne jamais figer l'écran.
// Reçoit des répliques, renvoie du MP3 prêt à jouer avec sa durée exacte.
import * as ort from './vendor/ort.wasm.min.mjs';
import { Mp3Encoder } from './vendor/lamejs.js';
import { pourLaVoix } from './diction.js';

const TAUX = 44100, CACHE = 'voix-supertonic-3-q8-1', BASE = new URL('./modele/', import.meta.url).href;
let sessions = null, signes = null, styles = null, manifeste = null, chargement = null;
let file = [], enCours = false, actuel = null;

ort.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - (navigator.hardwareConcurrency > 2 ? 1 : 0))) : 1;
ort.env.logLevel = 'error';

/* ---------- Téléchargement par morceaux : une coupure ne fait rien perdre ---------- */
async function morceau(cache, p, avance) {
  const url = BASE + p.n;
  let r = cache && await cache.match(url);
  if (r) { const b = await r.arrayBuffer(); if (b.byteLength === p.t) { avance(p.t); return b; } await cache.delete(url); }
  for (let essai = 0; ; essai++) {
    try {
      r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) throw new Error('réponse ' + r.status);
      const lecteur = r.body.getReader(), b = new Uint8Array(p.t); let n = 0;
      for (;;) { const { done, value } = await lecteur.read(); if (done) break; if (n + value.length > p.t) throw new Error('taille inattendue'); b.set(value, n); n += value.length; avance(value.length); }
      if (n !== p.t) { avance(-n); throw new Error('morceau incomplet'); }
      if (crypto.subtle) {
        const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
        if (h !== p.h) { avance(-n); throw new Error('morceau abîmé'); }
      }
      if (cache) try { await cache.put(url, new Response(b, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(p.t) } })); } catch { /* stockage plein : on continue en mémoire */ }
      return b.buffer;
    } catch (e) {
      if (essai >= 5) throw e;
      postMessage({ t: 'attente', essai: essai + 1 });
      await new Promise(f => setTimeout(f, 1000 * 2 ** essai));
    }
  }
}

function charger() {
  return chargement ||= (async () => {
    const cache = self.caches ? await caches.open(CACHE).catch(() => null) : null;
    manifeste = await (await fetch(BASE + 'manifeste.json')).json();
    let fait = 0, dernier = 0;
    const avance = n => { fait += n; if (fait - dernier > 4e5 || fait >= manifeste.total || n < 0) { dernier = fait; postMessage({ t: 'telechargement', fait, total: manifeste.total }); } };
    const s = await (await fetch(BASE + 'signes.json')).json();
    signes = new Map(s.c.map((c, i) => [c, s.i[i]]));
    styles = await (await fetch(BASE + 'voix.bin')).arrayBuffer();
    const out = {};
    for (const f of manifeste.fichiers) {
      let tout = new Uint8Array(f.taille), o = 0;
      for (const p of f.parts) { tout.set(new Uint8Array(await morceau(cache, p, avance)), o); o += p.t; }
      out[f.nom] = await ort.InferenceSession.create(tout, { executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: false });
      tout = null;
    }
    sessions = out;
    postMessage({ t: 'pret', fils: ort.env.wasm.numThreads });
  })().catch(e => { chargement = null; postMessage({ t: 'panne', message: e.message || String(e) }); throw e; });
}

/* ---------- Synthèse ---------- */
function identifiants(texte, langue) {
  const r = [];
  for (const ch of `<${langue}>${texte}</${langue}>`) { const i = signes.get(ch.codePointAt(0)); if (i !== undefined) r.push(i); }
  return r;
}
const i64 = (a, d) => new ort.Tensor('int64', a instanceof BigInt64Array ? a : BigInt64Array.from(a, BigInt), d);
const f32 = (a, d) => new ort.Tensor('float32', a, d);

async function synthese(texte, langue, voix, etapes, debit) {
  let t = texte.normalize('NFKD');
  if (!/[.!?;:,'")\]]$/.test(t)) t += '.';
  const ids = identifiants(t, langue), n = ids.length, k = Math.max(0, manifeste.voix.indexOf(voix));
  const style = f32(new Float32Array(styles, k * 101 * 128 * 4, 101 * 128), [1, 101, 128]);
  const masque = i64(new BigInt64Array(n).fill(1n), [1, n]);
  const enc = await sessions.texte.run({ input_ids: i64(ids, [1, n]), attention_mask: masque, style });
  const duree = Math.max(.25, enc.durations.data[0] / debit), L = Math.max(1, Math.ceil(duree * TAUX / 3072));
  let x = new Float32Array(144 * L);
  for (let i = 0; i < x.length; i += 2) { const r = Math.sqrt(-2 * Math.log(1 - Math.random())), a = 2 * Math.PI * Math.random(); x[i] = r * Math.cos(a); if (i + 1 < x.length) x[i + 1] = r * Math.sin(a); }
  const ml = i64(new BigInt64Array(L).fill(1n), [1, L]), total = f32(new Float32Array([etapes]), [1]);
  let lat = f32(x, [1, 144, L]);
  for (let e = 0; e < etapes; e++) {
    const o = await sessions.parole.run({ noisy_latents: lat, encoder_outputs: enc.last_hidden_state, latent_mask: ml, attention_mask: masque, timestep: f32(new Float32Array([e]), [1]), num_inference_steps: total, style });
    lat = o.denoised_latents;
  }
  const onde = (await sessions.onde.run({ latents: lat })).waveform.data;
  return onde.subarray(0, Math.min(onde.length, Math.floor(duree * TAUX)));
}

/* ---------- Finition : bords nets, volume de livre audio, MP3 ---------- */
function finition(o, silence) {
  const seuil = .004; let a = 0, b = o.length - 1;
  while (a < b && Math.abs(o[a]) < seuil) a++;
  while (b > a && Math.abs(o[b]) < seuil) b--;
  a = Math.max(0, a - 1300); b = Math.min(o.length - 1, b + 2600);
  const n = b - a + 1, vide = Math.round(silence * TAUX), pcm = new Int16Array(n + vide);
  let e = 0; for (let i = a; i <= b; i++) e += o[i] * o[i];
  const g = Math.min(3, .115 / Math.max(.01, Math.sqrt(e / n)));   // environ -19 dB, stable d'une réplique à l'autre
  for (let i = 0; i < n; i++) {
    let v = o[a + i] * g; const m = Math.abs(v);
    if (m > .7) v = Math.sign(v) * (.7 + .28 * Math.tanh((m - .7) / .28));   // arrondit les crêtes sans saturer
    const f = Math.min(1, i / 220, (n - 1 - i) / 660);
    pcm[i] = v * f * 32767;
  }
  return pcm;
}
export const TRAME = 1152;
function mp3(pcm) {
  const enc = new Mp3Encoder(1, TAUX, 64), blocs = [];
  for (let i = 0; i < pcm.length; i += TRAME) { const b = enc.encodeBuffer(pcm.subarray(i, i + TRAME)); if (b.length) blocs.push(new Uint8Array(b)); }
  const f = enc.flush(); if (f.length) blocs.push(new Uint8Array(f));
  const r = new Uint8Array(blocs.reduce((s, b) => s + b.length, 0)); let o = 0; for (const b of blocs) { r.set(b, o); o += b.length; }
  // durée exacte = nombre de trames
  let trames = 0, p = 0;
  while (p + 4 < r.length) { if (r[p] !== 0xff || (r[p + 1] & 0xe0) !== 0xe0) { p++; continue; } trames++; p += Math.floor(144 * 64000 / TAUX) + ((r[p + 2] >> 1) & 1); }
  return { octets: r, duree: trames * TRAME / TAUX };
}

/* ---------- File d'attente ---------- */
async function tourner() {
  if (enCours) return; enCours = true;
  while (file.length) {
    const d = actuel = file.shift();
    try {
      const debut = performance.now(), dit = pourLaVoix(d.texte, d.langue);
      let son;
      if (!/[\p{L}\p{N}]/u.test(dit)) son = mp3(new Int16Array(Math.round(.2 * TAUX)));
      else son = mp3(finition(await synthese(dit, d.langue, d.voix, d.etapes, d.debit || 1.05), d.silence));
      postMessage({ t: 'son', cle: d.cle, i: d.i, octets: son.octets, duree: son.duree, calcul: (performance.now() - debut) / 1000 }, [son.octets.buffer]);
    } catch (e) { postMessage({ t: 'rate', cle: d.cle, i: d.i, message: e.message || String(e) }); }
  }
  enCours = false; actuel = null;
  postMessage({ t: 'libre' });
}

onmessage = async ({ data: m }) => {
  if (m.t === 'charger') { try { await charger(); } catch { /* déjà signalé */ } }
  if (m.t === 'file') { file = m.lot.filter(d => !(actuel && d.i === actuel.i && d.cle === actuel.cle)); try { await charger(); tourner(); } catch { /* déjà signalé */ } }
  if (m.t === 'stop') file = [];
};
