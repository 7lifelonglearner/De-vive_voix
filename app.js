// app.js — bibliothèque, lecture, préparation de l'audio.
import { importer, depuisTexte, Refus } from './importer.js';
import { enPhrases } from './diction.js';
import * as base from './base.js';

const $ = id => document.getElementById(id), corps = document.body, audio = $('son');
const el = (tag, attrs = {}, ...enfants) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k === 'class' ? e.className = v : v === true ? e.setAttribute(k, '') : v !== false && v != null && e.setAttribute(k, v); e.append(...enfants.filter(x => x != null)); return e; };
const memo = { lire(k, d) { try { return JSON.parse(localStorage.getItem('dvv.' + k)) ?? d; } catch { return d; } }, poser(k, v) { try { localStorage.setItem('dvv.' + k, JSON.stringify(v)); } catch { /* navigation privée */ } } };

const VOIX = [['M5', 'Homme', 'chaude, livre audio'], ['M3', 'Homme', 'nette, autorité'], ['M2', 'Homme', 'grave, documentaire'], ['M1', 'Homme', 'vive, assurée'], ['M4', 'Homme', 'douce, jeune'], ['F5', 'Femme', 'douce, livre audio'], ['F3', 'Femme', 'présentatrice'], ['F1', 'Femme', 'calme, posée'], ['F4', 'Femme', 'nette, expressive'], ['F2', 'Femme', 'vive, jeune']];
const LANGUES = { en: 'Anglais', fr: 'Français', ar: 'Arabe', es: 'Espagnol', pt: 'Portugais', de: 'Allemand', it: 'Italien', nl: 'Néerlandais', ru: 'Russe', tr: 'Turc', pl: 'Polonais' };
const DECOUPE = 1, DEBIT = 1, CAR_S = 14.6, PISTE_MAX = 5400;

let L = null, E = null, U = [], CH = [], D = new Map(), cle = '';      // livre ouvert, son état, ses répliques, ses chapitres, durées prêtes
let ici = 0, joue = false, attend = false, piste = null, vitesse = memo.lire('vitesse', 1), objectif = null, export_ = null, nuit = null, chapVu = -1;
let qualite = memo.lire('qualite', 'auto'), etapesAuto = Math.max(5, memo.lire('etapesAuto', 6)), rapport = memo.lire('rapport', 0);

/* =============== Petits outils =============== */
const duree = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`; };
const enClair = s => { const m = Math.round(s / 60); return m < 1 ? 'moins d’une minute' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
let tAvis; function avis(t, ms = 4200) { $('avis').textContent = t; $('avis').hidden = false; clearTimeout(tAvis); tAvis = setTimeout(() => $('avis').hidden = true, ms); }
function feuille(titre, ...contenu) { $('fTitre').textContent = titre; $('fCorps').replaceChildren(...contenu); if (!$('feuille').open) $('feuille').showModal(); $('feuille').scrollTop = 0; }
const fermer = () => $('feuille').open && $('feuille').close();
$('fFermer').onclick = fermer; $('feuille').onclick = e => { if (e.target === $('feuille')) fermer(); };
$('feuille').addEventListener('close', () => { apercu.pause(); surFermeture?.(); surFermeture = null; });
let surFermeture = null;

/* =============== Moteur vocal =============== */
const M = { pret: false, installe: memo.lire('installe', false), fait: 0, total: 207182569, fil: null, panne: '', surPret: [] };
function moteur() {
  if (M.fil) return M.fil;
  M.fil = new Worker(new URL('./moteur.js', import.meta.url), { type: 'module' });
  M.fil.onmessage = ({ data: m }) => {
    if (m.t === 'telechargement') { M.fait = m.fait; M.total = m.total; M.panne = ''; majInstallation(); }
    else if (m.t === 'attente') { M.panne = 'Connexion coupée, je réessaie…'; majInstallation(); }
    else if (m.t === 'pret') { M.pret = true; M.installe = true; M.panne = ''; memo.poser('installe', true); majInstallation(); M.surPret.splice(0).forEach(f => f()); majEtat(); }
    else if (m.t === 'panne') { M.panne = /memory|alloc|RangeError/i.test(m.message) ? 'Cet appareil manque de mémoire pour les voix. Ferme les autres applis et réessaie.' : 'Le téléchargement s’est arrêté. Ce qui est déjà reçu est gardé.'; M.detail = m.message; if (attend) pause(); majInstallation(); avis(M.panne); }
    else if (m.t === 'son') recevoir(m);
    else if (m.t === 'rate') { console.warn('réplique ratée', m); if (m.cle === cle) { echecs.set(m.i, (echecs.get(m.i) || 0) + 1); if (echecs.get(m.i) > 1) { D.set(m.i, 0); if (ici === m.i && attend) { ici++; reprendre(); } } planifier(true); } }
    else if (m.t === 'libre') { planifier(); }
  };
  M.fil.onerror = e => { M.panne = 'Le moteur vocal n’a pas démarré sur ce navigateur.'; M.detail = e.message; majInstallation(); avis(M.panne); if (attend) pause(); };
  return M.fil;
}
const echecs = new Map();
function installer(suite) {
  if (M.pret) return suite?.();
  if (suite) M.surPret.push(suite);
  moteur().postMessage({ t: 'charger' }); majInstallation();
}
let jaugeI = null;
function majInstallation() {
  const pc = Math.min(100, M.fait / M.total * 100), t = M.panne || (M.pret ? 'Les voix sont prêtes.' : M.fait >= M.total ? 'Je prépare les voix…' : `${(M.fait / 1e6).toFixed(0)} sur ${(M.total / 1e6).toFixed(0)} Mo`);
  if (jaugeI?.isConnected) { jaugeI.querySelector('i').style.width = pc + '%'; jaugeI.nextSibling.textContent = t; const b = $('fCorps').querySelector('.fort'); if (b) b.hidden = !M.panne; }
  majEtat(); if (!$('biblio').hidden) majPied();
}
function demanderInstallation(suite) {
  if (M.installe || M.pret) return installer(suite);
  const lancer = () => { bouton.hidden = true; jaugeI.hidden = false; info.hidden = false; installer(() => { fermer(); suite?.(); }); };
  jaugeI = el('div', { class: 'jauge', hidden: true }, el('i')); const info = el('p', { class: 'fin', hidden: true, role: 'status' }), bouton = el('button', { class: 'fort', onclick: lancer }, 'Télécharger 207 Mo');
  feuille('Installer les voix', el('p', {}, 'Les dix voix se téléchargent une seule fois, puis tout se passe sur ton appareil : aucune limite d’heures, et ça marche sans internet.'), jaugeI, info, el('div', { class: 'pied2' }, bouton), el('p', { class: 'fin' }, 'Fais-le de préférence en Wi-Fi. Si la connexion coupe, le téléchargement reprend où il s’est arrêté.'));
  if (M.fil && !M.pret) lancer();
}

/* =============== Bibliothèque =============== */
const TEINTES = ['#7d1f38', '#a5482b', '#1f4a55', '#4c2a5e', '#2f3d2e', '#8a5a14', '#26344f'];
const teinte = s => TEINTES[[...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % TEINTES.length];
async function afficherBiblio() {
  $('lecture').hidden = true; $('biblio').hidden = false; document.title = 'De vive voix'; document.documentElement.lang = 'fr';
  let ls = [], es = [];
  try { [ls, es] = await Promise.all([base.livres(), base.etats()]); } catch { avis('Le stockage de ce navigateur est bloqué : tes livres ne seront pas gardés (navigation privée ?).', 8000); }
  const em = new Map(es.map(e => [e.id, e])); ls.sort((a, b) => (em.get(b.id)?.vu || b.ajout) - (em.get(a.id)?.vu || a.ajout));
  $('etagere').replaceChildren(...ls.map(l => {
    const e = em.get(l.id) || {}, p = Math.min(1, (e.lu || 0) / l.signes), reste = (l.signes * (1 - p)) / CAR_S / vitesse;
    const couv = el('div', { class: 'couv', style: `--c:${teinte(l.titre)}`, 'aria-hidden': 'true' });
    if (l.couverture) couv.append(el('img', { src: l.couverture, alt: '' })); else couv.append(el('span', { lang: l.langue }, l.titre));
    return el('article', { class: 'livre' }, el('button', { class: 'ouvre', 'aria-label': 'Lire ' + l.titre, onclick: () => ouvrir(l.id) }), couv,
      el('div', {}, el('h2', {}, l.titre), l.auteur ? el('p', {}, l.auteur) : null, (() => { const d = el('div', { class: 'av' }, el('i')); d.firstChild.style.width = p * 100 + '%'; return d; })(), el('p', {}, p > .995 ? 'Terminé' : p ? `${Math.round(p * 100)} %, reste ${enClair(reste)}` : enClair(reste) + ' d’écoute')),
      el('button', { class: 'rond plus', 'aria-label': 'Options de ' + l.titre, onclick: () => optionsLivre(l) }, points()));
  }));
  majPied(ls.length);
}
const points = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.innerHTML = '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.5"/>'; return s; };
const fleche = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.innerHTML = '<path d="M8 5l11 7-11 7z"/>'; return s; };
const iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), posee = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function majPied(n) {
  if (n != null) majPied.n = n;
  const p = $('pied'), r = [];
  if (iPhone && !posee) r.push(el('p', {}, 'Sur iPhone, ajoute l’appli à l’écran d’accueil (Partager, puis « Sur l’écran d’accueil ») : sans ça, Safari peut effacer tes livres après une semaine sans visite.'));
  if (!M.installe && !M.pret) r.push(el('p', {}, M.fil ? `Installation des voix : ${(M.fait / M.total * 100).toFixed(0)} %. ` : 'Les voix ne sont pas encore installées sur cet appareil. ', M.fil ? null : el('button', { onclick: () => demanderInstallation() }, 'Les installer (207 Mo)')));
  if (!majPied.n) r.push(el('p', {}, 'Pas de livre sous la main ? ', el('button', { onclick: essai }, 'Essaie avec un court texte en anglais')));
  p.replaceChildren(...r);
}
const essai = () => ranger(depuisTexte(`# The Keystone

The old bridge had crossed the river for more than two hundred years, and yet nobody in the village really knew who had built it.

People told each other that a mason from the north had laid the first stone one winter morning, and that he had left without asking to be paid. Some said he was hiding. Others said he was simply in a hurry.

“Look at the keystone,” my grandfather used to say. “If it holds, everything else holds.”

I was seven years old, and I looked. It was only a stone, a little darker than the others. It took me twenty years and an engineering degree to understand what he meant: the whole weight of the bridge was leaning on it, and that weight was exactly what kept it in place.`, 'The Keystone')).then(id => ouvrir(id));

async function optionsLivre(l) {
  const s = (await base.secondesParLivre().catch(() => new Map())).get(l.id) || 0;
  const nom = el('input', { type: 'text', id: 'nomLivre', value: l.titre });
  feuille('Ce livre', el('label', { class: 'ch', for: 'nomLivre' }, 'Titre'), nom, el('div', { class: 'pied2' }, el('button', { class: 'calme', onclick: async () => { l.titre = nom.value.trim() || l.titre; await base.poserLivre(l); fermer(); afficherBiblio(); } }, 'Renommer')),
    el('div', { class: 'liste', style: 'margin-top:18px' },
      s > 1 ? el('button', { onclick: async () => { await base.viderSons(l.id); fermer(); avis('Audio effacé. Le livre et ta position sont gardés.'); } }, el('b', {}, 'Effacer l’audio préparé'), el('small', {}, `${enClair(s)}, ${Math.max(1, Math.round(s * 8 / 1000))} Mo`)) : null,
      el('button', { class: 'danger', onclick: e => { const b = e.currentTarget; if (b.dataset.sur) { base.oter(l.id).then(() => { fermer(); afficherBiblio(); }); } else { b.dataset.sur = 1; b.firstChild.textContent = 'Touche encore pour supprimer définitivement'; } } }, el('b', {}, 'Supprimer le livre'))));
}

// Couverture réduite et gardée en texte : Safari refuse parfois d'enregistrer des images brutes
async function vignette(b) {
  if (!(b instanceof Blob)) return b || null;
  const u = URL.createObjectURL(b);
  try { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'), k = Math.min(1, 360 / i.naturalWidth); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .78); }
  catch { return null; } finally { URL.revokeObjectURL(u); }
}
async function ranger(l) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const signes = l.chapitres.reduce((s, c) => s + c.blocs.reduce((a, b) => a + b.t.length, 0), 0);
  await base.poserLivre({ id, titre: l.titre, auteur: l.auteur, langue: l.langue, couverture: await vignette(l.couverture), chapitres: l.chapitres, signes, ajout: Date.now() });
  navigator.storage?.persist?.().catch(() => {});
  return id;
}
async function prendre(fichiers) {
  let dernier = null, n = 0;
  for (const f of fichiers) {
    avis(`J’ouvre « ${f.name} »…`, 1e6);
    try { dernier = await ranger(await importer(f, (a, b) => avis(`J’ouvre « ${f.name} » : page ${a} sur ${b}`, 1e6))); n++; }
    catch (e) { console.error(e); avis(e instanceof Refus ? e.message : e?.name === 'QuotaExceededError' ? 'Plus de place sur cet appareil : efface l’audio d’un ancien livre.' : 'Je n’ai pas réussi à lire ce fichier.', 9000); await new Promise(r => setTimeout(r, fichiers.length > 1 ? 2500 : 0)); }
  }
  if (n) { $('avis').hidden = true; n === 1 ? ouvrir(dernier) : afficherBiblio(); }
}
$('ouvrir').onclick = () => $('fichier').click();
$('fichier').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) prendre(f); };
$('coller').onclick = () => {
  const t = el('textarea', { id: 'texteColle', placeholder: 'Colle ton texte ici' });
  feuille('Coller un texte', el('label', { class: 'ch', for: 'texteColle' }, 'Texte à lire'), t, el('div', { class: 'pied2' }, el('button', { class: 'fort', onclick: async () => { if (!t.value.trim()) return t.focus(); try { const id = await ranger(depuisTexte(t.value)); fermer(); ouvrir(id); } catch (e) { avis(e.message); } } }, 'Écouter')));
  t.focus();
};
let survol = 0;
addEventListener('dragenter', e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); survol++; $('depot').hidden = false; } });
addEventListener('dragleave', () => { if (--survol <= 0) { survol = 0; $('depot').hidden = true; } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); survol = 0; $('depot').hidden = true; const f = [...e.dataTransfer.files]; if (f.length) prendre(f); });

/* =============== Livre ouvert =============== */
async function ouvrir(id) {
  const l = await base.livre(id); if (!l) return aller('');
  if (location.hash !== '#' + id) { history.pushState(null, '', '#' + id); }
  couper();
  L = l; E = (await base.etats()).find(e => e.id === id) || { id, u: 0, lu: 0, voix: memo.lire('voix', {})[l.langue] || 'M5' };
  U = []; CH = [];
  l.chapitres.forEach((c, k) => {
    const a = U.length;
    c.blocs.forEach((b, j) => { const ph = enPhrases(b.t); ph.forEach((t, n) => U.push({ t, c: k, b: j, g: b.g, s: n < ph.length - 1 ? .2 : b.g ? .75 : .48 })); });
    if (U.length > a) { U[U.length - 1].s = 1.3; CH.push({ titre: c.titre, a, z: U.length, k }); U.slice(a).forEach(u => u.c = CH.length - 1); }
  });
  let s = 0; for (const u of U) { u.av = s; s += u.t.length; } U.total = s || 1;
  ici = Math.min(E.u || 0, U.length - 1); chapVu = -1; objectif = null; export_ = null;
  await changerCle();
  $('biblio').hidden = true; $('lecture').hidden = false; $('ouLivre').textContent = l.titre; document.title = l.titre; $('nVoix').textContent = E.voix; $('nVite').textContent = libVitesse();
  montrerChapitre(); marquer(true); majTout();
  if (M.installe) installer();
}
async function changerCle() { cle = `${L.id}|${E.voix}|${L.langue}|${DECOUPE}`; echecs.clear(); D = await base.durees(cle).catch(() => new Map()); }
const est = i => D.get(i) ?? (U[i].t.length / CAR_S / DEBIT + U[i].s);
function montrerChapitre() {
  const c = CH[U[ici].c]; if (chapVu === U[ici].c) return; chapVu = U[ici].c;
  $('ouChap').textContent = c.titre; $('page').lang = L.langue; $('page').dir = L.langue === 'ar' ? 'rtl' : 'ltr';
  const f = document.createDocumentFragment(); let bloc = -1, p;
  if (!U[c.a].g && CH.length > 1) f.append(el('h3', { 'aria-hidden': 'true' }, c.titre));
  for (let i = c.a; i < c.z; i++) { const u = U[i]; if (u.b !== bloc) { bloc = u.b; p = el(u.g ? 'h3' : 'p'); f.append(p); } else p.append(' '); const s = el('s', {}, u.t); s.dataset.i = i; p.append(s); }
  if (chapVu < CH.length - 1) f.append(el('button', { class: 'calme suite', onclick: () => allerA(CH[chapVu + 1].a) }, 'Chapitre suivant : ' + CH[chapVu + 1].titre));
  $('page').replaceChildren(f); $('curseur').max = c.z - c.a - 1; dessiner();
}
let sIci = null, manuel = 0;
function marquer(force) {
  montrerChapitre();
  const s = $('page').querySelector(`s[data-i="${ici}"]`); if (sIci && sIci !== s) sIci.classList.remove('ici'); sIci = s; s?.classList.add('ici');
  if (s && (force || performance.now() - manuel > 6000)) { const r = s.getBoundingClientRect(), y = scrollY + r.top - innerHeight * .34; if (force || r.top < 90 || r.bottom > innerHeight - 200 || Math.abs(r.top - innerHeight * .34) > innerHeight * .2) scrollTo({ top: Math.max(0, y), behavior: force || matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth' }); }
  $('curseur').value = ici - CH[chapVu].a; $('curseur').setAttribute('aria-valuetext', `Phrase ${ici - CH[chapVu].a + 1} sur ${CH[chapVu].z - CH[chapVu].a}`);
  majRevenir();
}
const majRevenir = () => { const r = sIci?.getBoundingClientRect(); $('revenir').hidden = !joue || !r || (r.bottom > 60 && r.top < innerHeight - 170); };
for (const ev of ['wheel', 'touchmove']) addEventListener(ev, () => { manuel = performance.now(); requestAnimationFrame(majRevenir); }, { passive: true });
$('revenir').onclick = () => { manuel = 0; marquer(true); };
$('page').onclick = e => { const s = e.target.closest('s'); if (s && !getSelection().toString()) allerA(+s.dataset.i, true); };
$('retour').onclick = () => aller('');
function aller(h) { if (h) return ouvrir(h); couper(); L = null; if (location.hash) history.pushState(null, '', location.pathname + location.search); afficherBiblio(); }
addEventListener('popstate', () => { const h = location.hash.slice(1); if (h) ouvrir(h); else { couper(); L = null; afficherBiblio(); } });

let tSauve; function sauver() { if (!L) return; E.u = ici; E.lu = fini ? L.signes : Math.round(U[ici].av / U.total * L.signes); E.vu = Date.now(); clearTimeout(tSauve); tSauve = setTimeout(() => base.poserEtat({ ...E }).catch(() => {}), 400); }
let fini = false;
addEventListener('pagehide', () => { if (L) { E.u = ici; base.poserEtat({ ...E }).catch(() => {}); } });

/* =============== Lecture =============== */
// Les répliques prêtes qui se suivent sont collées en une seule piste (jusqu'à 90 min) :
// écran verrouillé, le téléphone n'a plus rien à calculer, il joue un simple fichier audio.
const SILENCE = (() => { const n = 8000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, s) => [...s].forEach((c, i) => b[o + i] = c.charCodeAt(0)); w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44); return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); })();
let jeton = 0;
function prets(u) { let n = 0, s = 0; while (u + n < U.length && D.has(u + n) && s < PISTE_MAX) { s += D.get(u + n); n++; } return { n, s }; }
let prevenu = false;
function patienter() {
  if (piste && rapport && rapport < 1.15 * vitesse && !prevenu) { prevenu = true; avis('Ton appareil prépare la voix moins vite que tu écoutes. Touche « Emporter » pour préparer le chapitre à l’avance.', 9000); }
  attend = true; piste = null; if (audio.src !== SILENCE) { audio.loop = true; audio.src = SILENCE; } audio.play().catch(() => {}); majTout(); }
async function reprendre() {
  if (!joue || !L) return;
  if (ici >= U.length) { ici = U.length - 1; fini = true; pause(); sauver(); avis('Fin du livre.'); return; }
  const j = ++jeton, { n, s } = prets(ici), assez = ici + n >= U.length || s > (rapport > 1.5 * vitesse ? 1 : rapport > 1.1 * vitesse ? 12 : 30);
  if (!n || (attend && !assez)) { patienter(); planifier(); return; }
  const morceaux = await base.sons(cle, ici, ici + n - 1).catch(() => []);
  if (j !== jeton || !joue) return;
  if (morceaux.length !== n) { D = await base.durees(cle); if (j === jeton) { patienter(); planifier(true); } return; }
  const t = [0]; for (let i = 0; i < n; i++) t.push(t[i] + D.get(ici + i));
  const ancien = piste?.url; piste = { a: ici, n, t, url: URL.createObjectURL(new Blob(morceaux, { type: 'audio/mpeg' })) };
  attend = false; audio.loop = false; audio.src = piste.url; allure(); if (ancien) setTimeout(() => URL.revokeObjectURL(ancien), 2000);
  try { await audio.play(); } catch (e) { if (e.name === 'NotAllowedError') { pause(); avis('Touche le bouton lecture pour reprendre.'); } }
  seance(); marquer(); majTout(); planifier();
}
const allure = () => { audio.preservesPitch = audio.webkitPreservesPitch = true; audio.defaultPlaybackRate = vitesse; audio.playbackRate = vitesse; };
function lire() {
  if (!L) return; fini = false;
  if (!M.pret && !prets(ici).n) {
    if (!M.installe) return demanderInstallation(lire);
    joue = true; patienter(); installer(() => { planifier(); reprendre(); }); return;
  }
  joue = true;
  if (piste && ici >= piste.a && ici < piste.a + piste.n && audio.src === piste.url) { allure(); audio.play().catch(() => {}); majTout(); planifier(); }
  else { if (!piste) { audio.loop = true; audio.src = SILENCE; audio.play().catch(() => {}); } reprendre(); }
}
function pause() { joue = false; attend = false; jeton++; if (audio.src === SILENCE) audio.loop = false; audio.pause(); majTout(); sauver(); if (!objectif) M.fil?.postMessage({ t: 'stop' }); dernierLot = ''; }
function couper() { if (joue) pause(); audio.removeAttribute('src'); audio.load(); if (piste) URL.revokeObjectURL(piste.url); piste = null; objectif = null; M.fil?.postMessage({ t: 'stop' }); dernierLot = ''; nuit = null; $('nNuit').textContent = 'Non'; veille(false); }
function allerA(i, lance) {
  i = Math.max(0, Math.min(U.length - 1, i)); ici = i; manuel = 0; fini = false;
  if (piste && i >= piste.a && i < piste.a + piste.n) audio.currentTime = piste.t[i - piste.a] + .02;
  else { piste = null; jeton++; if (joue) { attend = false; reprendre(); } }
  marquer(true); majTout(); sauver(); if (lance && !joue) lire(); else if (joue) planifier();
}
audio.ontimeupdate = () => {
  if (!piste || audio.src !== piste.url) return;
  const t = audio.currentTime; let k = 0, z = piste.n - 1; while (k < z) { const m = (k + z + 1) >> 1; if (piste.t[m] <= t + .01) k = m; else z = m - 1; }
  if (piste.a + k !== ici) { const cAv = U[ici].c; ici = piste.a + k; if (nuit?.chap && U[ici].c !== cAv) { nuit = null; $('nNuit').textContent = 'Non'; pause(); } marquer(); sauver(); seance(); planifier(); }
  if (nuit?.fin) { const r = nuit.fin - Date.now(); if (r <= 0) { nuit = null; audio.volume = 1; $('nNuit').textContent = 'Non'; pause(); } else { if (r < 8000) audio.volume = Math.max(.05, r / 8000); $('nNuit').textContent = Math.ceil(r / 60000) + ' min'; } }
  majTemps();
};
audio.onended = () => { if (!piste || !joue) return; const s = piste.a + piste.n; if (nuit?.chap && U[s]?.c !== U[ici].c) { nuit = null; $('nNuit').textContent = 'Non'; ici = Math.min(s, U.length - 1); pause(); marquer(); return; } ici = s; piste.fini = true; attend = false; reprendre(); };
audio.onpause = () => { if (joue && piste && audio.src === piste.url && !audio.ended && !audio.seeking && audio.readyState > 2) { joue = false; majTout(); sauver(); } };
audio.onplay = () => { if (!joue && piste && audio.src === piste.url) { joue = true; majTout(); planifier(); } };
$('jouer').onclick = () => joue ? pause() : lire();
$('avant').onclick = () => { const dans = piste && ici >= piste.a ? audio.currentTime - piste.t[ici - piste.a] : 0; allerA(dans > 2.5 ? ici : ici - 1); };
$('apres').onclick = () => allerA(ici + 1);
$('curseur').oninput = e => allerA(CH[chapVu].a + +e.target.value);
addEventListener('keydown', e => { if (!L || $('feuille').open || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); joue ? pause() : lire(); } else if (e.key === 'ArrowLeft') $('avant').click(); else if (e.key === 'ArrowRight') $('apres').click(); });

function seance() {
  const s = navigator.mediaSession; if (!s || !L) return;
  const t = CH[U[ici].c].titre; if (seance.t !== t + L.id) { seance.t = t + L.id; const src = L.couverture || new URL('icones/icone-512.png', location.href).href; try { s.metadata = new MediaMetadata({ title: t, artist: L.titre, album: L.auteur || 'De vive voix', artwork: [{ src, sizes: '512x512' }] }); } catch { /* vignette refusée */ } }
}
if (navigator.mediaSession) for (const [a, f] of [['play', () => lire()], ['pause', () => pause()], ['previoustrack', () => $('avant').click()], ['nexttrack', () => $('apres').click()], ['seekbackward', () => reculer(-15)], ['seekforward', () => reculer(15)]]) try { navigator.mediaSession.setActionHandler(a, f); } catch { /* non géré */ }
function reculer(s) { if (piste) { const t = audio.currentTime + s; if (t < 0) allerA(piste.a - 1); else audio.currentTime = Math.min(t, piste.t[piste.n] - .1); } }

/* =============== Préparation de l'audio =============== */
let dernierLot = '';
const etapes = () => qualite === 'auto' ? etapesAuto : qualite;
function planifier(force) {
  if (!L || !(M.pret || M.installe) || (!joue && !objectif)) return;
  const lot = [], met = i => { const u = U[i]; lot.push({ cle, i, texte: u.t, langue: L.langue, voix: E.voix, etapes: etapes(), debit: DEBIT, silence: u.s }); };
  let s = 0, i = ici; const avance = 900 * vitesse;
  if (joue) for (; i < U.length && s < avance; i++) { s += est(i); if (!D.has(i)) met(i); }
  if (objectif) for (let k = Math.max(objectif.a, 0); k < objectif.z; k++) if (!D.has(k) && !(joue && k >= ici && k < i)) met(k);
  const sig = lot.length ? cle + lot[0].i + ':' + lot.length + ':' + lot[lot.length - 1].i + etapes() : '';
  if (!lot.length) { if (objectif) { const o = objectif; objectif = null; veille(false); if (export_) sortir(export_); else avis(`${o.nom} : prêt. Tu peux verrouiller l’écran.`, 6000); majTout(); } return; }
  // Rien à renvoyer tant que le moteur avance dans la même file
  if (!force && sig && dernierLot && lot.length < 40 && dernierLot.startsWith(cle) && file.has(lot[0].i) && file.has(lot[lot.length - 1].i) && file.tete === lot[0].i) return;
  dernierLot = sig; file = new Set(lot.map(x => x.i)); file.tete = lot[0].i; moteur().postMessage({ t: 'file', lot });
}
let file = new Set(), pleine = false;
async function recevoir(m) {
  const r = m.duree / Math.max(.01, m.calcul); rapport = rapport ? rapport * .85 + r * .15 : r; memo.poser('rapport', +rapport.toFixed(2));
  if (qualite === 'auto') { recevoir.n = (recevoir.n || 0) + 1; if (recevoir.n % 4 === 0) { const b = Math.max(1, vitesse); if (rapport < 1.35 * b && etapesAuto > 5) etapesAuto--; else if (rapport > 3.2 * b && etapesAuto < 8) etapesAuto++; memo.poser('etapesAuto', etapesAuto); } }
  try { await base.poserSon(m.cle, m.i, m.octets, m.duree); }
  catch (e) {
    if (!pleine) { pleine = true; await base.viderSons(m.cle.split('|')[0], true).catch(() => {}); avis('Stockage plein : j’ai effacé l’audio des autres livres.', 6000); try { await base.poserSon(m.cle, m.i, m.octets, m.duree); pleine = false; } catch { objectif = null; M.fil.postMessage({ t: 'stop' }); avis('Plus de place sur cet appareil. Efface l’audio d’un livre depuis la bibliothèque.', 9000); return; } }
    else return;
  }
  if (m.cle !== cle) return;
  D.set(m.i, m.duree); file.delete(m.i); if (file.tete === m.i) file.tete = m.i + 1;
  if (attend && joue) reprendre();
  dessiner(); majTemps();
  if (!file.size) planifier();
}
let verrou = null;
async function veille(on) { try { if (on && !verrou) verrou = await navigator.wakeLock?.request('screen'); else if (!on) { await verrou?.release(); verrou = null; } } catch { verrou = null; } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && objectif) { verrou = null; veille(true); planifier(true); } });

function preparer(a, z, nom) { fermer(); demanderInstallation(() => { objectif = { a, z, nom }; veille(true); dernierLot = ''; planifier(true); majTout(); }); }
$('bPrep').onclick = () => {
  const c = CH[U[ici].c], som = (a, z) => { let t = 0, p = 0; for (let i = a; i < z; i++) { const d = est(i); t += d; if (D.has(i)) p += d; } return { t, p }; };
  let z = ici, s = 0; while (z < U.length && s < 3600) s += est(z++);
  const ligne = (nom, a, b, clic) => { const { t, p } = som(a, b); return el('button', { onclick: () => clic(a, b, nom) }, el('b', {}, nom), el('small', {}, p >= t - .5 ? 'prêt, ' + enClair(t) : enClair(t) + (p > 60 ? `, ${Math.round(p / t * 100)} % prêt` : ''))); };
  const mp = (a, b, nom) => { export_ = { a, z: b, nom }; const { t, p } = som(a, b); if (p >= t - .5) { fermer(); sortir(export_); } else preparer(a, b, nom); };
  const pr = (a, b, nom) => { export_ = null; preparer(a, b, nom); };
  const vit = rapport ? ` Ici, une heure d’écoute se prépare en ${enClair(3600 / rapport)} environ.` : '';
  feuille('Emporter', el('p', {}, 'Prépare la voix à l’avance pour écouter écran verrouillé ou sans internet.' + vit),
    el('div', { class: 'liste' }, el('h3', {}, 'Garder dans l’appli'), ligne('L’heure qui suit', ici, z, pr), ligne('Ce chapitre', c.a, c.z, pr), CH.length > 1 ? ligne('Tout le livre', 0, U.length, pr) : null,
      el('h3', {}, 'Enregistrer en MP3'), ligne('Ce chapitre en MP3', c.a, c.z, mp), CH.length > 1 ? ligne('Tout le livre en MP3', 0, U.length, mp) : null,
      objectif ? el('button', { class: 'danger', onclick: () => { objectif = null; export_ = null; veille(false); M.fil?.postMessage({ t: 'stop' }); dernierLot = ''; if (joue) planifier(true); fermer(); majTout(); } }, el('b', {}, 'Arrêter la préparation en cours')) : null),
    el('p', { class: 'fin' }, 'Pendant la préparation, garde l’appli ouverte à l’écran.'));
};
function id3(titre, album, artiste) {
  const c = (id, s) => { const u = new TextEncoder().encode(s), b = new Uint8Array(11 + u.length); b.set([...id].map(x => x.charCodeAt(0))); new DataView(b.buffer).setUint32(4, u.length + 1); b[10] = 3; b.set(u, 11); return b; };
  // ID3v2.4 : les tailles s'écrivent sur 7 bits par octet
  const synchro = (b, o, n) => { b[o] = n >> 21 & 127; b[o + 1] = n >> 14 & 127; b[o + 2] = n >> 7 & 127; b[o + 3] = n & 127; };
  const f = [c('TIT2', titre), c('TALB', album), c('TPE1', artiste || 'De vive voix')]; f.forEach(b => synchro(b, 4, b.length - 10));
  const n = f.reduce((s, b) => s + b.length, 0), t = new Uint8Array(10); t.set([0x49, 0x44, 0x33, 4, 0, 0]); synchro(t, 6, n); return [t, ...f];
}
async function sortir(x) {
  export_ = null;
  const c = CH[U[x.a].c], entier = x.a === 0 && x.z === U.length, titre = entier ? L.titre : c.titre, m = await base.sons(cle, x.a, x.z - 1);
  const b = new Blob([...id3(titre, L.titre, L.auteur), ...m], { type: 'audio/mpeg' }), nom = (entier ? L.titre : `${L.titre} - ${String(U[x.a].c + 1).padStart(2, '0')} ${c.titre}`).replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 110) + '.mp3';
  const f = new File([b], nom, { type: 'audio/mpeg' }), dl = () => { const u = URL.createObjectURL(b), a = el('a', { href: u, download: nom }); corps.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
  const partage = iPhone && navigator.canShare?.({ files: [f] });
  feuille('MP3 prêt', el('p', {}, `${nom}, ${Math.max(1, Math.round(b.size / 1e6))} Mo`), el('div', { class: 'pied2' }, el('button', { class: 'fort', onclick: async () => { if (partage) { try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== 'AbortError') dl(); } } else dl(); fermer(); } }, partage ? 'Enregistrer ou partager' : 'Enregistrer')));
}

/* =============== Réglages =============== */
const apercu = new Audio(); let apU = null, apQui = null;
async function ecouter(v, lg, b) {
  if (joue) pause();
  if (apQui === v && !apercu.paused) { apercu.pause(); return; }
  apQui = v; const r = await fetch(`extraits/${lg === 'fr' ? 'fr' : 'en'}_${v}.mp3`); if (!r.ok) return avis('Extrait indisponible hors ligne.');
  if (apU) URL.revokeObjectURL(apU); apU = URL.createObjectURL(await r.blob()); apercu.src = apU; apercu.play().catch(() => {});
}
$('bVoix').onclick = () => {
  const lg = L.langue;
  const groupes = ['Homme', 'Femme'].flatMap(g => [el('h3', {}, g === 'Homme' ? 'Voix d’hommes' : 'Voix de femmes'), ...VOIX.filter(v => v[1] === g).map(([v, , d]) => {
    const r = el('div', { class: 'voix' }, el('button', { class: 'ec', 'aria-label': 'Écouter un extrait de ' + v, onclick: () => ecouter(v, lg) }, fleche()), el('button', { onclick: () => choisirVoix(v) }, el('span', {}, el('b', {}, v), el('small', {}, d))), el('em', {}, v === E.voix ? 'choisie' : ''));
    if (v === E.voix) r.dataset.on = 1; return r;
  })]);
  feuille('Voix', el('p', {}, 'Touche la flèche pour écouter, le nom pour choisir.'), el('div', { class: 'liste' }, ...groupes));
};
async function choisirVoix(v) {
  fermer(); if (v === E.voix) return; const jouait = joue; if (joue) pause(); objectif = null; veille(false);
  E.voix = v; const m = memo.lire('voix', {}); m[L.langue] = v; memo.poser('voix', m); $('nVoix').textContent = v; piste = null; jeton++; await changerCle(); sauver(); majTout(); if (jouait) lire();
}
const libVitesse = () => String(vitesse).replace('.', ',') + '×';
$('bVite').onclick = () => {
  const curs = el('input', { type: 'range', class: 'long', min: .7, max: 2.5, step: .05, value: vitesse, 'aria-label': 'Vitesse' }), t = el('p', { style: 'font:600 44px/1 var(--serif);margin:0' }, libVitesse());
  const puces = el('div', { class: 'puces' }), met = v => { vitesse = Math.round(v * 100) / 100; memo.poser('vitesse', vitesse); allure(); curs.value = vitesse; t.textContent = $('nVite').textContent = libVitesse(); [...puces.children].forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === vitesse)); majTemps(); };
  puces.append(...[.8, 1, 1.15, 1.25, 1.5, 1.75, 2].map(v => el('button', { 'data-v': v, onclick: () => met(v) }, String(v).replace('.', ',')))); curs.oninput = () => met(+curs.value);
  feuille('Vitesse', t, curs, puces); met(vitesse); surFermeture = () => { if (joue) planifier(true); };
};
$('bNuit').onclick = () => {
  const p = (nom, f) => el('button', { onclick: () => { nuit = f(); audio.volume = 1; $('nNuit').textContent = !nuit ? 'Non' : nuit.chap ? 'Chap.' : Math.round((nuit.fin - Date.now()) / 60000) + ' min'; fermer(); } }, nom), m = n => () => ({ fin: Date.now() + n * 60000 });
  feuille('Mettre en veille', el('p', {}, 'La lecture s’arrête toute seule.'), el('div', { class: 'puces' }, p('Non', () => null), p('10 min', m(10)), p('15 min', m(15)), p('30 min', m(30)), p('45 min', m(45)), p('1 h', m(60)), p('Fin du chapitre', () => ({ chap: true }))));
};
$('ou').onclick = () => {
  const l = el('div', { class: 'liste' }, ...CH.map((c, k) => { let t = 0; for (let i = c.a; i < c.z; i++) t += est(i); return el('button', { 'aria-current': String(k === U[ici].c), onclick: () => { fermer(); allerA(c.a); } }, el('b', {}, c.titre), el('small', {}, enClair(t / vitesse))); }));
  feuille('Chapitres', l); l.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'center' });
};
let taille = memo.lire('taille', 20), theme = memo.lire('theme', '');
const habiller = () => { document.documentElement.style.setProperty('--taille', taille + 'px'); theme ? document.documentElement.dataset.theme = theme : delete document.documentElement.dataset.theme; dessiner(); };
$('reglages').onclick = () => {
  const choix = (vals, lu, met) => { const d = el('div', { class: 'puces' }); d.append(...vals.map(([v, n]) => el('button', { 'aria-pressed': String(lu() === v), onclick: e => { met(v); [...d.children].forEach(b => b.setAttribute('aria-pressed', b === e.currentTarget)); } }, n))); return d; };
  const lg = el('select', { id: 'langue' }, ...Object.entries(LANGUES).map(([k, n]) => el('option', { value: k, selected: k === L.langue }, n)));
  lg.onchange = async () => { const j = joue; if (j) pause(); L.langue = lg.value; await base.poserLivre(L); piste = null; await changerCle(); $('page').lang = L.langue; majTout(); if (j) lire(); };
  feuille('Réglages', el('label', { class: 'ch' }, 'Taille du texte'), choix([[17, 'Petit'], [20, 'Moyen'], [24, 'Grand'], [30, 'Très grand']], () => taille, v => { taille = v; memo.poser('taille', v); habiller(); marquer(true); }),
    el('label', { class: 'ch' }, 'Couleurs'), choix([['', 'Comme l’appareil'], ['light', 'Jour'], ['dark', 'Nuit']], () => theme, v => { theme = v; memo.poser('theme', v); habiller(); }),
    el('label', { class: 'ch', for: 'langue' }, 'Langue de ce livre'), lg, el('p', { class: 'fin', style: 'margin:6px 0 18px' }, 'Reconnue toute seule. Change-la si la voix prononce mal.'),
    el('label', { class: 'ch' }, 'Qualité de la voix'), choix([['auto', 'Automatique'], [4, 'Rapide'], [6, 'Bonne'], [8, 'Soignée']], () => qualite, v => { qualite = v; memo.poser('qualite', v); if (joue) planifier(true); }), el('p', { class: 'fin', style: 'margin:0' }, 'Automatique s’adapte à la vitesse de ton appareil. S’applique à la suite du livre.'));
};

/* =============== Affichage du lecteur =============== */
function majTout() { corps.classList.toggle('joue', joue); corps.classList.toggle('enlecture', joue && !attend); corps.classList.toggle('attend', joue && attend); $('jouer').setAttribute('aria-label', joue ? 'Pause' : 'Lire'); if (navigator.mediaSession) navigator.mediaSession.playbackState = joue ? 'playing' : 'paused'; majEtat(); dessiner(); majTemps(); majRevenir(); }
function majEtat() {
  if (!L) return; let t = '';
  if (attend && !M.pret) t = M.panne || (M.fait && M.fait < M.total ? `Voix : ${(M.fait / M.total * 100).toFixed(0)} %` : 'Je réveille la voix…');
  else if (attend) { const { s } = prets(ici); t = s ? 'Je prends un peu d’avance…' : 'Je prépare la voix…'; }
  else if (objectif) { let n = 0; for (let i = objectif.a; i < objectif.z; i++) if (D.has(i)) n++; t = `Préparation : ${Math.floor(n / (objectif.z - objectif.a) * 100)} %`; }
  if ($('etat').textContent !== t) $('etat').textContent = t; $('nPrep').textContent = objectif ? t.replace(/\D+/g, '') + ' %' : 'MP3';
}
function majTemps() {
  if (!L || chapVu < 0) return; const c = CH[chapVu]; let a = 0, r = 0; for (let i = c.a; i < c.z; i++) i < ici ? a += est(i) : r += est(i);
  if (piste && ici >= piste.a && ici < piste.a + piste.n) { const d = Math.max(0, Math.min(D.get(ici) || 0, audio.currentTime - piste.t[ici - piste.a])); a += d; r -= d; }
  $('passe').textContent = duree(a / vitesse); $('reste').textContent = '-' + duree(r / vitesse); majEtat();
}
// Le ruban : une barre par phrase. Pleine = déjà lue ; foncée = prête, même hors ligne ; pâle = pas encore préparée.
let dessin = 0;
function dessiner() { if (dessin) return; dessin = requestAnimationFrame(() => {
  dessin = 0; const cv = $('ruban'); if (!L || chapVu < 0 || !cv.clientWidth) return;
  const r = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight, x = cv.getContext('2d'), cs = getComputedStyle(document.documentElement), sonde = getComputedStyle($('jouer'));
  cv.width = w * r; cv.height = h * r; x.scale(r, r);
  const vif = sonde.backgroundColor, enc = getComputedStyle(corps).color, pale = getComputedStyle($('ruban').parentNode.parentNode).borderTopColor;
  const c = CH[chapVu], n = c.z - c.a, max = Math.floor(w / 4), g = Math.max(1, n / max), nb = Math.min(n, max), pas = w / nb, lb = Math.max(1.6, Math.min(pas - 1.4, 14)); let plus = 0; const v = [];
  for (let k = 0; k < nb; k++) { const a = c.a + Math.floor(k * g), z = Math.max(a + 1, c.a + Math.floor((k + 1) * g)); let s = 0, p = 0; for (let i = a; i < z && i < c.z; i++) { s = Math.max(s, U[i].t.length); if (D.has(i)) p++; } v.push([a, z, s, p >= Math.min(z, c.z) - a]); plus = Math.max(plus, s); }
  v.forEach(([a, z, s, p], k) => { const hb = 6 + Math.sqrt(s / plus) * (h - 10), la = ici >= a && ici < z; x.fillStyle = a <= ici ? vif : p ? enc : pale; x.globalAlpha = a <= ici ? (la ? 1 : .55) : p ? .5 : 1; x.beginPath(); x.roundRect(k * pas + (pas - lb) / 2, (h - hb) / 2, lb, hb, Math.min(lb / 2, 4)); x.fill(); });
}); }
new ResizeObserver(dessiner).observe($('ruban')); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', dessiner);

/* =============== Démarrage =============== */
habiller();
(async () => {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      // Le service worker active le calcul sur plusieurs cœurs : il faut une page rechargée une fois sous son contrôle
      if (!self.crossOriginIsolated && !sessionStorage.getItem('dvv.recharge')) { const go = () => { sessionStorage.setItem('dvv.recharge', '1'); location.reload(); }; if (navigator.serviceWorker.controller) go(); else if (reg.active) go(); else navigator.serviceWorker.addEventListener('controllerchange', go, { once: true }); }
    } catch (e) { console.warn('hors ligne indisponible', e); }
  }
})();
const h0 = location.hash.slice(1); if (h0) ouvrir(h0); else afficherBiblio();
export const __essai = { get ici() { return ici; }, get D() { return D; }, get U() { return U; }, get CH() { return CH; }, get piste() { return piste; }, get joue() { return joue; }, get attend() { return attend; }, get rapport() { return rapport; }, M, audio, prendre, allerA };
self.__dvv = __essai;
