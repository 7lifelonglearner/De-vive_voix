// importer.js — ouvre un fichier et en tire un livre : { titre, auteur, langue, couverture, chapitres: [{ titre, blocs: [{ t, g? }] }] }
// g: 1 = titre de section (dit avec une pause plus longue)
import { unzipSync, strFromU8 } from './vendor/fflate.js';
import { devinerLangue } from './diction.js';

export class Refus extends Error {}
const net = s => (s || '').replace(/\u00ad/g, '').replace(/[\s\u00a0]+/g, ' ').trim();
const sansExt = n => net(n.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' '));

export async function importer(fichier, avance = () => {}) {
  const ext = (fichier.name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
  const tampon = await fichier.arrayBuffer(), tete = new Uint8Array(tampon, 0, Math.min(5, tampon.byteLength));
  const pdf = tete[0] === 0x25 && tete[1] === 0x50 && tete[2] === 0x44, zip = tete[0] === 0x50 && tete[1] === 0x4b;
  let l;
  if (pdf) l = await lirePdf(tampon, avance);
  else if (zip) {
    let z; try { z = unzipSync(new Uint8Array(tampon), { filter: f => !/\.(ttf|otf|woff2?|mp3|mp4|m4a)$/i.test(f.name) }); } catch { throw new Refus('Ce fichier est abîmé : impossible de l’ouvrir.'); }
    if (z['META-INF/container.xml']) l = lireEpub(z);
    else if (z['word/document.xml']) l = lireDocx(z);
    else throw new Refus('Cette archive ne contient ni livre EPUB ni document Word.');
  } else if (ext === 'doc' || (tete[0] === 0xd0 && tete[1] === 0xcf)) throw new Refus('Ancien format Word (.doc) : enregistre-le en .docx ou en PDF, puis rouvre-le ici.');
  else if (['mobi', 'azw', 'azw3', 'kfx'].includes(ext)) throw new Refus('Format Kindle non pris en charge : convertis-le en EPUB avec Calibre, puis rouvre-le ici.');
  else {
    let s = new TextDecoder('utf-8').decode(tampon);
    if ((s.match(/\ufffd/g) || []).length > 3) s = new TextDecoder('windows-1252').decode(tampon);
    if (/\u0000/.test(s.slice(0, 2000))) throw new Refus('Ce type de fichier ne contient pas de texte lisible.');
    l = /^html?$|^xhtml$/.test(ext) || /^\s*<(!doctype html|html)/i.test(s) ? lireHtml(s) : lireTexte(s);
  }
  return finir(l, sansExt(fichier.name));
}
export function depuisTexte(texte, titre) { return finir(lireTexte(texte), titre || net(texte).slice(0, 48) + (texte.length > 48 ? '…' : '')); }

function finir(l, nom) {
  l.chapitres = l.chapitres.map(c => ({ titre: net(c.titre), blocs: c.blocs.map(b => ({ ...b, t: net(b.t) })).filter(b => /[\p{L}\p{N}]/u.test(b.t)) })).filter(c => c.blocs.length);
  if (!l.chapitres.length) throw new Refus('Aucun texte trouvé dans ce fichier.');
  l.titre = net(l.titre) || nom; l.auteur = net(l.auteur);
  const n = l.chapitres.length, milieu = l.chapitres[Math.floor(n / 2)].blocs.map(b => b.t).join(' '), tout = milieu.length > 400 ? milieu : l.chapitres.map(c => c.blocs.map(b => b.t).join(' ')).join(' ').slice(0, 8000);
  l.langue = devinerLangue(tout, 'en');
  l.chapitres.forEach((c, i) => { if (!c.titre) c.titre = n === 1 ? l.titre : (i ? 'Partie ' + (i + 1) : 'Début'); });
  return l;
}

/* ================= PDF ================= */
let pdfjs;
async function lirePdf(tampon, avance) {
  pdfjs ||= await import('./vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;
  let doc;
  try { doc = await pdfjs.getDocument({ data: tampon, cMapUrl: new URL('./vendor/cmaps/', import.meta.url).href, cMapPacked: true, isEvalSupported: false }).promise; }
  catch (e) { throw new Refus(e?.name === 'PasswordException' ? 'Ce PDF est protégé par un mot de passe.' : 'Ce PDF est abîmé : impossible de l’ouvrir.'); }
  const pages = [];
  for (let k = 1; k <= doc.numPages; k++) {
    const pg = await doc.getPage(k), vue = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
    pages.push({ lignes: enLignes(tc.items, vue), h: vue.height, l: vue.width });
    pg.cleanup(); if (k % 4 === 0 || k === doc.numPages) { avance(k, doc.numPages); await new Promise(r => setTimeout(r)); }
  }
  const signes = pages.reduce((s, p) => s + p.lignes.reduce((a, x) => a + x.t.length, 0), 0);
  if (signes < 25 * pages.length) throw new Refus('Ce PDF est un scan : ses pages sont des images, sans texte à lire. La reconnaissance de texte n’est pas encore dans l’appli.');
  oterRepetitions(pages);
  const corps = tailleCourante(pages);
  const meta = await doc.getMetadata().catch(() => null), titre = meta?.info?.Title, sommaire = await plan(doc).catch(() => []);
  const chapitres = decouper(enBlocs(pages, corps), sommaire, pages.length);
  let couverture = null;
  try {
    const pg = await doc.getPage(1), v0 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: 360 / v0.width }), c = document.createElement('canvas');
    c.width = 360; c.height = Math.min(560, Math.round(v.height)); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: x, canvas: c, viewport: v }).promise; couverture = c.toDataURL('image/jpeg', .72);
  } catch { /* pas grave */ }
  const nb = pages.length; doc.loadingTask?.destroy?.();
  return { titre: titre && !/^(untitled|microsoft word|sans titre|document\d*)|\.(docx?|tex|dvi|indd|html?|pptx?|xlsx?|qxd|pdf)$/i.test(titre) ? titre.replace(/^Microsoft Word - /i, '') : '', auteur: meta?.info?.Author || '', couverture, chapitres, pages: nb };
}

function enLignes(items, vue) {
  const lignes = []; let L = null;
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    const [a, b, , d, x, y] = it.transform;
    if (Math.abs(b) > Math.abs(a) * .3) continue;                                    // texte incliné : filigrane, marge
    const h = Math.abs(d) || it.height || 10;
    if (!it.str) { if (it.hasEOL) L = null; continue; }
    const memeLigne = L && Math.abs(y - L.y) < Math.max(L.h, h) * .55 && x >= L.x1 - h * 1.2 && x - L.x1 < h * 14;
    if (memeLigne) {
      const trou = x - L.x1;
      const petit = h < L.h * .78 && it.str.trim().length <= 3;
      if (petit && /^\d{1,3}$/.test(it.str.trim()) && y > L.y + L.h * .2 && /[\p{L}.,;:!?»”")]$/u.test(L.t)) { L.x1 = x + it.width; continue; }    // appel de note en exposant
      if (trou > h * .16 && !/\s$/.test(L.t) && !/^\s/.test(it.str)) L.t += ' ';
      L.t += it.str; L.x1 = x + it.width; if (h > L.h && it.str.trim()) { L.h = h; L.y = y; }
    } else if (it.str.trim()) { L = { t: it.str, x0: x, x1: x + it.width, y, h, f: it.fontName, haut: vue.height - y }; lignes.push(L); }
    if (it.hasEOL) { /* la ligne suivante repartira d'elle-même */ }
  }
  for (const l of lignes) l.t = accents(l.t).replace(/\s+/g, ' ').trim();
  return lignes.filter(l => l.t);
}

// PDF produits par LaTeX : l'accent est écrit à part, devant la lettre (« ´e » pour « é »)
const COMB = { '´': '\u0301', '`': '\u0300', 'ˆ': '\u0302', '¨': '\u0308', '˜': '\u0303', '¸': '\u0327' };
const accents = t => /[´`ˆ¨˜¸]/.test(t) ? t.replace(/([´`ˆ¨˜])\s?([A-Za-zı])/g, (m, a, l) => { const r = ((l === 'ı' ? 'i' : l) + COMB[a]).normalize('NFC'); return r.length === 1 ? r : m; }).replace(/¸\s?([cC])/g, (m, c) => c === 'c' ? 'ç' : 'Ç') : t;

// En-têtes, pieds de page et numéros : mêmes mots, même hauteur, d'une page à l'autre
function oterRepetitions(pages) {
  const cle = t => t.toLowerCase().replace(/\d+|\b[ivxl]+\b/g, '#').replace(/\s+/g, ' ').trim(), vus = new Map();
  const bords = p => { const s = [...p.lignes].sort((a, b) => a.haut - b.haut); return new Set([...s.slice(0, 3), ...s.slice(-3)].filter(l => l.haut < p.h * .14 || l.haut > p.h * .86)); };
  const B = pages.map(bords);
  B.forEach(b => { for (const k of new Set([...b].map(l => cle(l.t)))) vus.set(k, (vus.get(k) || 0) + 1); });
  const seuil = Math.max(3, Math.min(12, pages.length * .12));
  pages.forEach((p, i) => {
    p.lignes = p.lignes.filter(l => !(B[i].has(l) && (/^[-–—\s]*(?:page\s*)?(?:\d{1,4}|[ivxl]{1,7})(?:\s*(?:\/|sur|of)\s*\d{1,4})?[-–—\s]*$/i.test(l.t) || (vus.get(cle(l.t)) >= seuil && cle(l.t).length > 1))));
  });
}
function tailleCourante(pages) {
  const m = new Map(); for (const p of pages) for (const l of p.lignes) { const k = Math.round(l.h * 2) / 2; m.set(k, (m.get(k) || 0) + l.t.length); }
  return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] || 10;
}
const FIN = /[.!?:;…]["»”’')\]]*$/;
function enBlocs(pages, corps) {
  const mots = new Set(); for (const p of pages) for (const l of p.lignes) for (const m of l.t.toLowerCase().match(/[\p{L}\d]+(?:[-‐][\p{L}\d]+)*/gu) || []) mots.add(m);
  const blocs = []; let cour = null;
  const poser = () => { if (cour) { blocs.push(cour); cour = null; } };
  pages.forEach((p, i) => {
    let av = null; const larg = quantile(p.lignes.map(l => l.x1), .9), gauche = quantile(p.lignes.map(l => l.x0), .2), ecarts = [];
    for (let k = 1; k < p.lignes.length; k++) { const e = p.lignes[k].haut - p.lignes[k - 1].haut; if (e > 0 && e < corps * 3) ecarts.push(e); }
    const pas = quantile(ecarts, .5) || corps * 1.3;
    for (const l of p.lignes) {
      const titre = (l.h > corps * 1.16 && l.t.length < 140) || (/^(chapitre|chapter|partie|part|annexe|appendix|livre|book)\s+([\divxlc]+|un|deux|trois|one|two|three)\b/i.test(l.t) && l.t.length < 90);
      let neuf;
      if (!cour) neuf = true;
      else if (!!cour.g !== titre || (titre && Math.abs(cour.h - l.h) > .6)) neuf = true;
      else if (!av) neuf = titre || (FIN.test(cour.t) && (l.x0 > gauche + corps * .7 || /^["«“—–-]/.test(l.t)));                        // haut de page
      else {
        const e = l.haut - av.haut, colonne = e < 0;
        neuf = titre ? e > l.h * 1.75 || e < 0 : colonne ? FIN.test(cour.t) && /^[\p{Lu}«"“—–\d]/u.test(l.t) : e > pas * 1.45 || (/^[•●▪◦■–—*-]\s/.test(l.t)) || (/^\(?(?:\d{1,2}|[a-z])[.)]\s/.test(l.t) && FIN.test(cour.t)) || (l.x0 > av.x0 + corps * .8 && FIN.test(cour.t)) || (av.x1 < larg - corps * 5 && FIN.test(cour.t));
      }
      if (neuf) { poser(); cour = { t: l.t, h: l.h, p: i + 1 }; if (titre) cour.g = 1; }
      else if (/\p{L}[-‐]$/u.test(cour.t) && /^\p{L}/u.test(l.t)) {                                      // césure, sauf vrai mot composé (« peut-être »)
        const a = cour.t.match(/[\p{L}\d]+(?=[-‐]$)/u)[0].toLowerCase(), b = l.t.match(/^\p{L}+/u)[0].toLowerCase();
        const colle = mots.has(a + b) || (/^\p{Ll}/u.test(l.t) && !mots.has(a + '-' + b));
        cour.t = colle ? cour.t.slice(0, -1) + l.t : cour.t + l.t;
      }
      else cour.t += ' ' + l.t;
      av = l;
    }
  });
  poser(); return blocs;
}
function quantile(a, q) { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; }
async function plan(doc) {
  const o = await doc.getOutline(); if (!o?.length) return [];
  let niveau = o; if (o.length === 1 && o[0].items?.length > 2) niveau = o[0].items;
  const r = [];
  for (const it of niveau) {
    let d = it.dest; if (typeof d === 'string') d = await doc.getDestination(d); if (!Array.isArray(d)) continue;
    const pg = typeof d[0] === 'number' ? d[0] + 1 : (await doc.getPageIndex(d[0]).catch(() => -2)) + 1;
    if (pg > 0) r.push({ titre: net(it.title), p: pg });
  }
  return r.length > 1 ? r : [];
}
const simple = s => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
function decouper(blocs, sommaire, nb) {
  const propre = l => l.map(({ t, g }) => g ? { t, g } : { t });
  if (sommaire.length) {
    const debuts = sommaire.map(s => { const c = simple(s.titre).slice(0, 26); let i = blocs.findIndex(b => b.p === s.p && b.g && c && (simple(b.t).includes(c) || (simple(b.t).length > 5 && c.includes(simple(b.t))))); if (i < 0) i = blocs.findIndex(b => b.p >= s.p); return { titre: s.titre, i }; }).filter(d => d.i >= 0).sort((a, b) => a.i - b.i);
    const ch = []; if (debuts[0]?.i > 0) ch.push({ titre: 'Avant-propos', blocs: propre(blocs.slice(0, debuts[0].i)) });
    debuts.forEach((d, k) => { const f = debuts[k + 1]?.i ?? blocs.length; if (f > d.i) ch.push({ titre: d.titre, blocs: propre(blocs.slice(d.i, f)) }); });
    if (ch.length > 1) return ch;
  }
  // Sans sommaire : les plus grands titres qui reviennent servent de chapitres
  const tailles = [...new Set(blocs.filter(b => b.g).map(b => Math.round(b.h)))].sort((a, b) => b - a);
  for (const t of tailles) {
    const idx = blocs.map((b, i) => b.g && Math.round(b.h) >= t ? i : -1).filter((i, k, a) => i >= 0 && a[a.indexOf(i) - 1] !== i - 1);
    if (idx.length >= 3 && idx.length <= Math.max(14, nb * .8)) {
      const ch = []; if (idx[0] > 0) ch.push({ titre: 'Début', blocs: propre(blocs.slice(0, idx[0])) });
      idx.forEach((a, k) => { const z = idx[k + 1] ?? blocs.length; ch.push({ titre: blocs.slice(a, z).filter((b, j, l) => b.g && l.slice(0, j).every(x => x.g)).map(b => b.t).join(' ').slice(0, 90), blocs: propre(blocs.slice(a, z)) }); });
      if (ch.some(c => c.blocs.length > 2)) return ch;
    }
  }
  if (nb <= 14) return [{ titre: '', blocs: propre(blocs) }];
  const ch = []; for (let a = 1; a <= nb; a += 10) { const z = Math.min(nb, a + 9); ch.push({ titre: `Pages ${a} à ${z}`, blocs: propre(blocs.filter(b => b.p >= a && b.p <= z)) }); }
  return ch;
}

/* ================= EPUB ================= */
const xml = (z, n) => { const s = z[n] && strFromU8(z[n]); if (!s) return null; const d = new DOMParser().parseFromString(s, 'application/xml'); return d.getElementsByTagName('parsererror').length ? new DOMParser().parseFromString(s, 'text/html') : d; };
const parNom = (d, n) => d ? [...d.getElementsByTagNameNS('*', n)] : [];
const chemin = (base, rel) => { const p = (base.includes('/') ? base.slice(0, base.lastIndexOf('/') + 1) : '') + decodeURIComponent(rel.split('#')[0]); const r = []; for (const s of p.split('/')) s === '..' ? r.pop() : s !== '.' && r.push(s); return r.join('/'); };
function lireEpub(z) {
  if (z['META-INF/encryption.xml'] && z['META-INF/rights.xml']) throw new Refus('Ce livre est protégé (DRM) : l’appli ne peut pas lire son texte.');
  const opfN = parNom(xml(z, 'META-INF/container.xml'), 'rootfile')[0]?.getAttribute('full-path'), opf = opfN && xml(z, opfN);
  if (!opf) throw new Refus('Cet EPUB est incomplet : son sommaire interne est introuvable.');
  const m = new Map(parNom(opf, 'item').map(i => [i.getAttribute('id'), { h: chemin(opfN, i.getAttribute('href') || ''), p: i.getAttribute('properties') || '', t: i.getAttribute('media-type') || '' }]));
  const spine = parNom(opf, 'itemref').filter(i => i.getAttribute('linear') !== 'no').map(i => m.get(i.getAttribute('idref'))).filter(Boolean);
  const titres = new Map(), ajout = (h, t) => { t = net(t); if (h && t && !titres.has(h)) titres.set(h, t); };
  const nav = [...m.values()].find(i => /\bnav\b/.test(i.p)), ncx = [...m.values()].find(i => /ncx/.test(i.t));
  if (nav) { const d = xml(z, nav.h), n = parNom(d, 'nav').find(x => /toc/.test(x.getAttribute('epub:type') || x.getAttribute('type') || 'toc')); parNom(n, 'a').forEach(a => ajout(chemin(nav.h, a.getAttribute('href') || ''), a.textContent)); }
  if (!titres.size && ncx) parNom(xml(z, ncx.h), 'navPoint').forEach(n => ajout(chemin(ncx.h, parNom(n, 'content')[0]?.getAttribute('src') || ''), parNom(n, 'text')[0]?.textContent));
  const chapitres = [];
  for (const it of spine) {
    if (it === nav || !z[it.h]) continue;
    const d = new DOMParser().parseFromString(strFromU8(z[it.h]).replace(/<(title|script|style|a|i|b|em|span|p|div)\b([^>]*)\/>/gi, '<$1$2></$1>'), 'text/html'), blocs = blocsHtml(d.body);
    if (!blocs.length) continue;
    const t = titres.get(it.h), dern = chapitres[chapitres.length - 1];
    if (!t && titres.size && dern) dern.blocs.push(...blocs);                                                  // suite du chapitre précédent
    else chapitres.push({ titre: t || blocs.find(b => b.g)?.t || '', blocs });
  }
  let couverture = null;
  const idc = parNom(opf, 'meta').find(x => x.getAttribute('name') === 'cover')?.getAttribute('content'), img = [...m.values()].find(i => /cover-image/.test(i.p)) || m.get(idc) || [...m.values()].find(i => /^image\/(jpe?g|png)/.test(i.t) && /cover|couv/i.test(i.h));
  if (img && z[img.h] && /^image\/(jpe?g|png|webp|gif)/.test(img.t)) couverture = new Blob([z[img.h]], { type: img.t });
  return { titre: parNom(opf, 'title')[0]?.textContent, auteur: parNom(opf, 'creator').map(x => net(x.textContent)).join(', '), couverture, chapitres };
}

/* ================= HTML ================= */
const BLOC = /^(P|LI|BLOCKQUOTE|DD|DT|FIGCAPTION|CAPTION|TD|TH|PRE|H[1-6])$/, SAUT = /^(SCRIPT|STYLE|NAV|SVG|MATH|NOSCRIPT|TEMPLATE|HEAD|FORM|BUTTON|SELECT|IFRAME|AUDIO|VIDEO|RT|RP)$/i;
function blocsHtml(racine) {
  const out = []; let tampon = '';
  const vider = g => { const t = net(tampon); tampon = ''; if (t) out.push(g ? { t, g: 1 } : { t }); };
  const aller = (n, g) => {
    if (n.nodeType === 3) { tampon += n.nodeValue; return; }
    if (n.nodeType !== 1 || SAUT.test(n.tagName) || n.hidden || n.getAttribute('aria-hidden') === 'true') return;
    if (/noteref|pagebreak/.test(n.getAttribute('epub:type') || '') || (n.tagName === 'SUP' && /^\s*\[?\d{1,3}\]?\s*$/.test(n.textContent))) return;
    if (n.tagName === 'BR') { tampon += ' '; return; }
    const titre = /^H[1-6]$/.test(n.tagName), bloc = BLOC.test(n.tagName) || /^(DIV|SECTION|ARTICLE|MAIN|HEADER|FOOTER|ASIDE|UL|OL|DL|TABLE|TR|TBODY|THEAD|FIGURE|HR|BODY)$/.test(n.tagName);
    if (bloc) vider(g);
    for (const e of n.childNodes) aller(e, g || titre);
    if (n.tagName === 'IMG') tampon += '';
    if (bloc) vider(g || titre);
  };
  if (racine) aller(racine, false); vider(false);
  return out;
}
function lireHtml(s) {
  const d = new DOMParser().parseFromString(s, 'text/html'); d.querySelectorAll('header,footer,aside').forEach(e => { if (!e.closest('article,main')) e.remove(); });
  const blocs = blocsHtml(d.querySelector('article') || d.querySelector('main') || d.body);
  return { titre: d.title, auteur: d.querySelector('meta[name=author]')?.content || '', chapitres: parTitres(blocs) };
}

/* ================= Word ================= */
function lireDocx(z) {
  const d = xml(z, 'word/document.xml'), W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', noms = {};
  for (const s of parNom(xml(z, 'word/styles.xml'), 'style')) noms[s.getAttributeNS(W, 'styleId')] = parNom(s, 'name')[0]?.getAttributeNS(W, 'val') || '';
  const blocs = [];
  for (const p of parNom(d, 'p')) {
    if (p.closest?.('txbxContent') || parNom(p, 'pPr').some(x => parNom(x, 'del').length)) continue;
    let t = '';
    for (const n of p.getElementsByTagNameNS('*', '*')) { if (n.localName === 't' && n.namespaceURI === W) t += n.textContent; else if (n.localName === 'tab' && n.parentNode.localName === 'r' || n.localName === 'br') t += ' '; else if (n.localName === 'noBreakHyphen') t += '-'; }
    if (!net(t)) continue;
    const st = parNom(p, 'pStyle')[0]?.getAttributeNS(W, 'val') || '', nom = noms[st] || st;
    if (/^(toc|tm|table des)/i.test(nom)) continue;
    const niv = /^(title|titre)$/i.test(nom) ? 1 : +(nom.match(/^(?:heading|titre)\s*(\d)/i) || [])[1] || 0;
    blocs.push(niv ? { t, g: 1, niv } : { t });
  }
  const c = xml(z, 'docProps/core.xml');
  return { titre: parNom(c, 'title')[0]?.textContent, auteur: parNom(c, 'creator')[0]?.textContent, chapitres: parTitres(blocs) };
}
function parTitres(blocs) {
  const niveaux = [...new Set(blocs.filter(b => b.g && b.niv).map(b => b.niv))].sort(); let test = b => b.g;
  for (const n of niveaux) if (blocs.filter(b => b.niv && b.niv <= n).length >= 2) { test = b => b.niv && b.niv <= n; break; }
  if (blocs.filter(test).length < 2) return [{ titre: '', blocs }];
  const ch = [];
  for (const b of blocs) { const d = ch[ch.length - 1], x = b.g ? { t: b.t, g: 1 } : { t: b.t }; if (!d || (test(b) && d.blocs.some(y => !y.g))) ch.push({ titre: test(b) ? b.t.slice(0, 90) : 'Début', blocs: [x] }); else { if (test(b)) d.titre = b.t.slice(0, 90); d.blocs.push(x); } }
  return ch;
}

/* ================= Texte brut, Markdown ================= */
function lireTexte(s) {
  s = s.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const lignes = s.split('\n'), pleines = lignes.filter(l => l.trim()), larges = pleines.filter(l => l.length > 50 && l.length < 95).length;
  const replie = larges > pleines.length * .5 && /\n\s*\n/.test(s);                 // texte coupé à largeur fixe (type Gutenberg)
  const brut = (replie || /\n\s*\n/.test(s) ? s.split(/\n\s*\n+/) : lignes).flatMap(p => replie || p.split('\n').length < 2 ? [p] : p.split('\n'));
  const blocs = [];
  for (let p of brut) {
    p = p.trim(); if (!p || /^([-*_=]\s*){3,}$/.test(p)) continue;
    const md = p.match(/^(#{1,6})\s+(.*)$/s), chap = /^(chapitre|chapter|partie|part|livre|book|prologue|épilogue|epilogue|introduction|conclusion|préface|preface)\b[^.!?]{0,70}$/i.test(p);
    p = (md ? md[2] : p).replace(/!\[[^\]]*]\([^)]*\)/g, '').replace(/\[([^\]]+)]\([^)]*\)/g, '$1').replace(/(\*\*|__|`)/g, '').replace(/^>\s?/gm, '').replace(/^[-*+]\s+/, '');
    blocs.push(md ? { t: p, g: 1, niv: md[1].length } : chap ? { t: p, g: 1, niv: 1 } : { t: p });
  }
  const t = blocs[0]?.g ? blocs[0].t : '';
  return { titre: blocs.filter(b => b.niv === 1).length === 1 ? t : '', auteur: '', chapitres: parTitres(blocs) };
}
