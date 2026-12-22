// diction.js — transforme un texte écrit en texte à prononcer.
// Le moteur vocal lit mal les chiffres, unités, sigles et abréviations : on les écrit en toutes lettres.

/* ---------- Nombres français ---------- */
const U = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
const D = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];

function moinsDeCent(n) {
  if (n < 20) return U[n];
  const d = Math.floor(n / 10), u = n % 10;
  if (d === 7 || d === 9) return D[d] + (d === 7 && u === 1 ? ' et ' : '-') + U[10 + u];
  if (u === 0) return D[d] + (d === 8 ? 's' : '');
  return D[d] + (u === 1 && d !== 8 ? ' et un' : '-' + U[u]);
}
function moinsDeMille(n) {
  const c = Math.floor(n / 100), r = n % 100;
  if (!c) return moinsDeCent(r);
  const tete = c === 1 ? 'cent' : U[c] + ' cent' + (r ? '' : 's');
  return r ? tete + ' ' + moinsDeCent(r) : tete;
}
export function enLettres(n) {
  if (!Number.isSafeInteger(n)) return String(n).split('').map(c => /\d/.test(c) ? U[+c] : '').join(' ');
  if (n < 0) return 'moins ' + enLettres(-n);
  if (n < 1000) return moinsDeMille(n);
  const morceaux = [];
  for (const [v, s] of [[1e12, 'billion'], [1e9, 'milliard'], [1e6, 'million']]) {
    const q = Math.floor(n / v);
    if (q) { morceaux.push(enLettres(q) + ' ' + s + (q > 1 ? 's' : '')); n %= v; }
  }
  const m = Math.floor(n / 1000);
  if (m) { morceaux.push(m === 1 ? 'mille' : moinsDeMille(m).replace(/(cent|vingt)s$/, '$1') + ' mille'); n %= 1000; }
  if (n) morceaux.push(moinsDeMille(n));
  return morceaux.join(' ');
}
export function ordinal(n, fem = false) {
  if (n === 1) return fem ? 'première' : 'premier';
  let m = enLettres(n).replace(/s$/, x => (n % 100 === 80 || n % 100 === 0) ? '' : x);
  if (/cinq$/.test(m)) return m + 'uième';
  if (/neuf$/.test(m)) return m.replace(/f$/, 'vième');
  return m.replace(/e$/, '') + 'ième';
}
const ROM = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
export function romain(s) {
  if (!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(s) || !s) return 0;
  let t = 0;
  for (let i = 0; i < s.length; i++) t += ROM[s[i]] < (ROM[s[i + 1]] || 0) ? -ROM[s[i]] : ROM[s[i]];
  return t;
}
function nombre(ecrit) {
  const s = ecrit.replace(/[\s\u00a0\u202f]/g, '');
  const m = s.match(/^(\d+)(?:[.,](\d+))?$/);
  if (!m) return ecrit;
  // un zéro en tête se dit (07, 007) ; au-delà de 15 chiffres on épelle
  let r = m[1].length > 1 && m[1][0] === '0' ? m[1].split('').map(c => U[+c]).join(' ') : enLettres(+m[1]);
  if (m[2]) {
    const zeros = m[2].match(/^0*/)[0].length, reste = m[2].slice(zeros);
    r += ' virgule ' + 'zéro '.repeat(zeros) + (reste ? (reste.length > 3 ? reste.split('').map(c => U[+c]).join(' ') : enLettres(+reste)) : '');
  }
  return r.trim();
}

/* ---------- Unités, symboles, sigles ---------- */
const UNITES = {
  'km/h': 'kilomètres heure', 'm/s²': 'mètres par seconde carrée', 'm/s2': 'mètres par seconde carrée', 'm/s': 'mètres par seconde',
  'kN/m²': 'kilonewtons par mètre carré', 'kN/m2': 'kilonewtons par mètre carré', 'kN/m³': 'kilonewtons par mètre cube', 'kN/m3': 'kilonewtons par mètre cube', 'kN/ml': 'kilonewtons par mètre linéaire', 'kN/m': 'kilonewtons par mètre',
  'N/mm²': 'newtons par millimètre carré', 'N/mm2': 'newtons par millimètre carré', 'N/m²': 'newtons par mètre carré', 'N/m': 'newtons par mètre',
  'kg/m³': 'kilos par mètre cube', 'kg/m3': 'kilos par mètre cube', 't/m³': 'tonnes par mètre cube', 'g/cm³': 'grammes par centimètre cube', 'g/L': 'grammes par litre',
  'kN.m': 'kilonewtons mètres', 'kN·m': 'kilonewtons mètres', 'kNm': 'kilonewtons mètres', 'N.m': 'newtons mètres', 'N·m': 'newtons mètres',
  'mm²': 'millimètres carrés', 'cm²': 'centimètres carrés', 'dm²': 'décimètres carrés', 'm²': 'mètres carrés', 'km²': 'kilomètres carrés', 'mm³': 'millimètres cubes', 'cm³': 'centimètres cubes', 'dm³': 'décimètres cubes', 'm³': 'mètres cubes', 'cm⁴': 'centimètres puissance quatre',
  'mm2': 'millimètres carrés', 'cm2': 'centimètres carrés', 'm2': 'mètres carrés', 'km2': 'kilomètres carrés', 'cm3': 'centimètres cubes', 'm3': 'mètres cubes',
  'GPa': 'gigapascals', 'MPa': 'mégapascals', 'kPa': 'kilopascals', 'hPa': 'hectopascals', 'Pa': 'pascals', 'daN': 'décanewtons', 'MN': 'méganewtons', 'kN': 'kilonewtons', 'N': 'newtons',
  'km': 'kilomètres', 'hm': 'hectomètres', 'dm': 'décimètres', 'cm': 'centimètres', 'mm': 'millimètres', 'µm': 'micromètres', 'μm': 'micromètres', 'nm': 'nanomètres', 'm': 'mètres', 'ml': 'millilitres', 'mL': 'millilitres', 'cl': 'centilitres', 'L': 'litres', 'l': 'litres',
  'kg': 'kilos', 'mg': 'milligrammes', 'g': 'grammes', 't': 'tonnes', 'ha': 'hectares', 'kWh': 'kilowattheures', 'kW': 'kilowatts', 'MW': 'mégawatts', 'W': 'watts', 'kV': 'kilovolts', 'V': 'volts', 'mA': 'milliampères', 'A': 'ampères', 'kHz': 'kilohertz', 'MHz': 'mégahertz', 'GHz': 'gigahertz', 'Hz': 'hertz', 'kJ': 'kilojoules', 'J': 'joules', 'kcal': 'kilocalories',
  'Go': 'gigaoctets', 'Mo': 'mégaoctets', 'ko': 'kilooctets', 'To': 'téraoctets', 'min': 'minutes', 'ms': 'millisecondes', 's': 'secondes', 'h': 'heures', '°C': 'degrés Celsius', '°F': 'degrés Fahrenheit', '°': 'degrés',
  '%': 'pour cent', '‰': 'pour mille', '€': 'euros', '$': 'dollars', '£': 'livres', 'FCFA': 'francs cé effe a', 'F CFA': 'francs cé effe a', 'CFA': 'francs cé effe a', 'XOF': 'francs cé effe a', 'k€': 'mille euros', 'M€': 'millions d’euros',
};
const echap = s => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const UNITE_RE = Object.keys(UNITES).sort((a, b) => b.length - a.length).map(echap).join('|');
const COMPOSEES = new RegExp('(?<![A-Za-zÀ-ÿ])(?:' + Object.keys(UNITES).filter(u => u.length > 2 && u.includes('/')).sort((a, b) => b.length - a.length).map(echap).join('|') + ')(?![A-Za-zÀ-ÿ0-9²³])', 'g');
const feminin = /^(tonnes|secondes|minutes|heures|livres|kilocalories|millisecondes)/;
const singulier = s => s.split(' ').map((m, i) => (i && /^(par|puissance|heure|cé|effe|a|d’euros|carrée|linéaire|cube|carré|Celsius|Fahrenheit)$/.test(m)) || /^(hertz)$/.test(m) ? m : m.replace(/s$/, '')).join(' ');

const GREC = { α: 'alpha', β: 'bêta', γ: 'gamma', δ: 'delta', Δ: 'delta', ε: 'epsilon', ζ: 'zêta', η: 'êta', θ: 'thêta', λ: 'lambda', μ: 'mu', µ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ρ: 'rhô', σ: 'sigma', Σ: 'somme', τ: 'tau', φ: 'phi', ϕ: 'phi', Φ: 'phi', χ: 'khi', ψ: 'psi', ω: 'oméga', Ω: 'oméga' };
const SYMB = [
  [/\s*≤\s*/g, ' inférieur ou égal à '], [/\s*≥\s*/g, ' supérieur ou égal à '], [/\s*≠\s*/g, ' différent de '], [/\s*[≈≃≅]\s*/g, ' environ égal à '], [/\s*±\s*/g, ' plus ou moins '],
  [/\s*[×✕]\s*/g, ' fois '], [/\s*÷\s*/g, ' divisé par '], [/\s*=\s*/g, ' égale '], [/\s*∞\s*/g, ' l’infini '], [/\s*√\s*/g, ' racine de '], [/\s*∫\s*/g, ' intégrale de '], [/\s*∑\s*/g, ' somme de '], [/\s*∈\s*/g, ' appartient à '],
  [/\s*[→⇒⟹]\s*/g, ', donc '], [/\s*⇔\s*/g, ' équivaut à '], [/ \+ /g, ' plus '], [/ < /g, ' inférieur à '], [/ > /g, ' supérieur à '], [/ & /g, ' et '], [/ - (?=\d)/g, ' moins '],
];
const LETTRE = { A: 'a', B: 'bé', C: 'cé', D: 'dé', E: 'e', F: 'effe', G: 'gé', H: 'ache', I: 'i', J: 'ji', K: 'ka', L: 'elle', M: 'emme', N: 'enne', O: 'o', P: 'pé', Q: 'ku', R: 'erre', S: 'esse', T: 'té', U: 'u', V: 'vé', W: 'double vé', X: 'ixe', Y: 'i grec', Z: 'zède' };
const DITS = new Set(['ONU', 'CAN', 'SAR', 'ZAC', 'ZUP', 'SIG', 'GAB', 'RIB', 'RAM', 'ROM', 'FIFA', 'NON', 'OUI', 'LES', 'DES', 'UNE', 'SUR', 'PAR', 'EST', 'PAS', 'QUE', 'QUI', 'NE', 'LE', 'LA', 'DE', 'DU', 'UN', 'ET', 'EN', 'AU', 'IL', 'ON', 'CE', 'SE', 'SA', 'OU', 'OÙ', 'AUX', 'SES', 'MES', 'TON', 'SON', 'MON', 'NOS', 'VOS', 'IBN', 'BEN']);
const PETITS = new Set(['LE', 'LA', 'LES', 'DE', 'DU', 'DES', 'UN', 'UNE', 'ET', 'EN', 'AU', 'AUX', 'L', 'D']);
const epeler = s => s.split('').map(c => LETTRE[c] || c).join(' ');

const ABREV = [
  [/\bMM\.(?=\s)/g, 'messieurs'], [/\bM\.(?=\s+[A-ZÀ-Ý])/g, 'monsieur'], [/\bMmes\b\.?/g, 'mesdames'], [/\bMme\b\.?/g, 'madame'], [/\bMlle\b\.?/g, 'mademoiselle'],
  [/\bDr\b\.?(?=\s+[A-ZÀ-Ý])/g, 'docteur'], [/\bPr\b\.?(?=\s+[A-ZÀ-Ý])/g, 'professeur'], [/\bMe(?=\s+[A-ZÀ-Ý][a-zà-ÿ])/g, 'maître'], [/\bSt(?=[ -][A-ZÀ-Ý])/g, 'saint'], [/\bSte(?=[ -][A-ZÀ-Ý])/g, 'sainte'],
  [/\bp\.\s?ex\.?/gi, 'par exemple'], [/\bc\.?-?\s?à\.?-?\s?d\.?(?=[\s,])/gi, 'c’est-à-dire'], [/\betc\.?/g, 'et cétéra'], [/\bcf\.?(?=\s)/gi, 'voir'], [/\benv\.(?=\s)/gi, 'environ'],
  [/\bfig\.\s?(?=\d)/gi, 'figure '], [/\bpp?\.\s?(?=\d)/g, 'page '], [/\bchap\.\s?(?=[\dIVX])/gi, 'chapitre '], [/\btab\.\s?(?=\d)/gi, 'tableau '], [/\béq\.\s?(?=\d)/gi, 'équation '], [/\bvol\.\s?(?=\d)/gi, 'volume '], [/\bart\.\s?(?=\d)/gi, 'article '], [/\béd\.(?=\s)/gi, 'édition'],
  [/\bn[°º]s?\s?(?=\d)/gi, 'numéro '], [/§\s?(?=\d)/g, 'paragraphe '], [/\bav\.\s?J\.?-?\s?C\.?/g, 'avant Jésus-Christ'], [/\bapr?\.\s?J\.?-?\s?C\.?/g, 'après Jésus-Christ'], [/\bJ\.-C\./g, 'Jésus-Christ'], [/\bcoeff?\.(?=\s)/gi, 'coefficient'], [/\bvs\.?(?=\s)/g, 'contre'], [/\bNB\s?:/g, 'nota béné :'],
];
const EXPOSANT = { '⁰': 0, '¹': 1, '²': 2, '³': 3, '⁴': 4, '⁵': 5, '⁶': 6, '⁷': 7, '⁸': 8, '⁹': 9 };
const NB = '\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?';

function francais(t) {
  // Titre tout en capitales : on le remet en minuscules, sinon il serait épelé
  const lettres = t.replace(/[^A-Za-zÀ-ÿ]/g, '');
  if (lettres.length > 12 && lettres.replace(/[^A-ZÀ-Þ]/g, '').length / lettres.length > .7) t = t.toLowerCase().replace(/\b[ivxl]{2,}\b/g, m => romain(m.toUpperCase()) ? m.toUpperCase() : m);
  else if (lettres && lettres === lettres.toUpperCase() && t.split(/[\s']+/).some(m => PETITS.has(m))) t = t.toLowerCase();
  t = t.replace(/https?:\/\/(?:www\.)?([^\s/]+)\S*/g, 'lien vers $1').replace(/\S+@\S+\.\w+/g, m => m.replace('@', ' arobase ').replace(/\./g, ' point '));
  for (const [r, s] of ABREV) t = t.replace(r, s);
  // Siècles, rois, ordinaux
  t = t.replace(/\b([IVX]+|[IVX]+L[IVX]*|L[IVX]+)(?:e|è|ème|ᵉ)(?=\s|[-,.;:)]|$)/g, (m, r) => romain(r) ? ordinal(romain(r)) : m)
    .replace(/\bI(?:er|ᵉʳ)\b/g, 'premier').replace(/\bI(?:re|ère)\b/g, 'première')
    .replace(/\b(\d+)\s?(?:er|ᵉʳ)\b/g, (m, n) => +n === 1 ? 'premier' : m).replace(/\b1\s?(?:re|ère)\b/g, 'première')
    .replace(/\b(\d+)(?:e|è|ème|ième|ᵉ|nde?|nd)(?=\s|[-,.;:)]|$)/g, (m, n) => ordinal(+n))
    .replace(/((?:Louis|Henri|Charles|François|Napoléon|Jean|Paul|Pie|Philippe|Léopold|Guillaume|Mohammed|Hassan|Tome|tome|Chapitre|chapitre|Partie|partie|Livre|livre|Acte|acte|Titre|titre|Volume|volume|Annexe|annexe|Section|section|Scène|scène|niveau|classe|type|phase|guerre mondiale)\s+)([IVXLC]+)\b/g, (m, a, r) => { const n = romain(r); return n ? a + (n === 1 && /^[A-Z]/.test(a) && !/^(Tome|Chap|Part|Liv|Act|Tit|Vol|Ann|Sec|Sc)/.test(a) ? 'premier' : enLettres(n)) : m; });
  // Dates, heures, durées
  t = t.replace(/\b1(?=\s(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre))/g, 'premier')
    .replace(/\b(\d{1,2})\s?[hH]\s?(\d{2})\b/g, (m, h, mn) => +h < 25 && +mn < 60 ? enLettres(+h).replace(/un$/, 'une') + ' heure' + (+h > 1 ? 's' : '') + (+mn ? ' ' + enLettres(+mn).replace(/un$/, 'une') : '') : m)
    .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (m, j, mo, a) => { const M = ['', 'janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][+mo]; return M ? (+j === 1 ? 'premier' : enLettres(+j)) + ' ' + M + ' ' + enLettres(+a) : m; })
    .replace(/(\d)\s?[-–]\s?(\d+)(?=\s?(?:%|ans|jours|heures|mois|pages|m\b|cm\b|km\b|kg\b))/g, '$1 à $2');
  // Puissances
  t = t.replace(/(\d)\s?[x*]\s?(?=\d)/g, '$1 fois ').replace(/([A-Za-z\d)])\^\(?(-?)(\d+)\)?/g, (m, a, s, n) => a + (n === '2' && !s ? ' au carré' : n === '3' && !s ? ' au cube' : ' puissance ' + (s ? 'moins ' : '') + enLettres(+n)));
  t = t.replace(/(?<![\d.,])1(?=\s(?:heure|minute|seconde|page|fois|année|semaine|journée|tonne|personne|livre|partie|couche|charge|force|poutre|dalle)\b)/g, 'une');
  // Nombres suivis d'une unité
  t = t.replace(new RegExp(`(${NB})[ \\u00a0\\u202f]?(${UNITE_RE})(?![A-Za-zÀ-ÿ0-9²³⁴])`, 'g'), (m, n, u) => {
    const v = parseFloat(n.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')), nom = UNITES[u];
    let d = nombre(n); if (feminin.test(nom)) d = d.replace(/\bun$/, 'une');
    if (v < 2) return d + ' ' + singulier(nom);
    return d + (/(million|milliard)s?$/.test(d) ? ' de ' : ' ') + nom;
  });
  t = t.replace(COMPOSEES, u => UNITES[u]);
  t = t.replace(/([A-Za-z\d)])([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (m, a, e) => { const n = +[...e].map(c => EXPOSANT[c]).join(''); return a + (n === 2 ? ' au carré' : n === 3 ? ' au cube' : ' puissance ' + enLettres(n)); });
  for (const [r, s] of SYMB) t = t.replace(r, s);
  t = t.replace(/[α-ωΑ-Ωµϕ]/g, c => GREC[c] ? ' ' + GREC[c] + ' ' : c);
  // Fractions simples puis nombres restants
  t = t.replace(/\b1\/2\b/g, 'un demi').replace(/\b1\/3\b/g, 'un tiers').replace(/\b1\/4\b/g, 'un quart').replace(/\b3\/4\b/g, 'trois quarts').replace(/(\d)\s?\/\s?(\d)/g, '$1 sur $2').replace(/\b([A-Za-z])\s?\/\s?([A-Za-z])\b/g, '$1 sur $2');
  t = t.replace(/(\d)\.(?=\d+\.)/g, '$1 point ').replace(new RegExp(NB, 'g'), m => /^\d+\.\d+$/.test(m) ? m.split('.').map(nombre).join(' point ') : nombre(m));
  t = t.replace(/([a-zà-ÿ])([A-Z])(?=\b)/g, '$1 $2');
  // Sigles : épelés s'ils sont courts ou imprononçables
  t = t.replace(/\b[A-Z]{2,6}\b/g, s => DITS.has(s) ? s.toLowerCase() : (s.length <= 3 || !/[AEIOUY]/.test(s) || /[BCDFGHJKLMNPQRSTVWXZ]{4}/.test(s)) ? epeler(s) : s.charAt(0) + s.slice(1).toLowerCase());
  return t;
}

/* ---------- Anglais ---------- */
const EU = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'], ED = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
export function inWords(n) {
  if (!Number.isSafeInteger(n)) return String(n);
  if (n < 20) return EU[n];
  if (n < 100) return ED[Math.floor(n / 10)] + (n % 10 ? '-' + EU[n % 10] : '');
  if (n < 1000) return EU[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' and ' + inWords(n % 100) : '');
  for (const [v, s] of [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1000, 'thousand']]) if (n >= v) { const r = n % v; return inWords(Math.floor(n / v)) + ' ' + s + (r ? (r < 100 ? ' and ' : ' ') + inWords(r) : ''); }
}
const anneeEn = n => n % 1000 < 10 && n < 2010 ? inWords(n) : inWords(Math.floor(n / 100)) + ' ' + (n % 100 === 0 ? 'hundred' : n % 100 < 10 ? 'oh ' + EU[n % 100] : inWords(n % 100));
const ordEn = n => { const m = inWords(n), k = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' }; return m.replace(/[a-z]+$/, x => k[x] || (x.endsWith('y') ? x.slice(0, -1) + 'ieth' : x + 'th')); };
const nombreEn = s => { const [a, b] = s.replace(/,/g, '').split('.'); return (a.length > 1 && a[0] === '0' ? [...a].map(c => EU[+c]).join(' ') : a.length > 15 ? [...a].map(c => EU[+c]).join(' ') : inWords(+(a || 0))) + (b ? ' point ' + [...b].map(c => EU[+c]).join(' ') : ''); };
const UE = {
  'km/h': 'kilometers per hour', mph: 'miles per hour', 'm/s²': 'meters per second squared', 'm/s2': 'meters per second squared', 'm/s': 'meters per second', 'ft/s': 'feet per second',
  'kN/m²': 'kilonewtons per square meter', 'kN/m2': 'kilonewtons per square meter', 'kN/m³': 'kilonewtons per cubic meter', 'kN/m3': 'kilonewtons per cubic meter', 'kN/m': 'kilonewtons per meter', 'N/mm²': 'newtons per square millimeter', 'N/mm2': 'newtons per square millimeter', 'N/m²': 'newtons per square meter', 'N/m': 'newtons per meter', 'kg/m³': 'kilograms per cubic meter', 'kg/m3': 'kilograms per cubic meter', 'g/cm³': 'grams per cubic centimeter',
  'kN.m': 'kilonewton meters', 'kN·m': 'kilonewton meters', 'kNm': 'kilonewton meters', 'N·m': 'newton meters', 'N.m': 'newton meters',
  'mm²': 'square millimeters', 'cm²': 'square centimeters', 'm²': 'square meters', 'km²': 'square kilometers', 'mm³': 'cubic millimeters', 'cm³': 'cubic centimeters', 'm³': 'cubic meters', 'mm2': 'square millimeters', 'cm2': 'square centimeters', 'm2': 'square meters', 'km2': 'square kilometers', 'cm3': 'cubic centimeters', 'm3': 'cubic meters', 'cm⁴': 'centimeters to the fourth', 'sq ft': 'square feet', 'ft²': 'square feet',
  GPa: 'gigapascals', MPa: 'megapascals', kPa: 'kilopascals', Pa: 'pascals', psi: 'p s i', ksi: 'k s i', MN: 'meganewtons', kN: 'kilonewtons', N: 'newtons', km: 'kilometers', cm: 'centimeters', mm: 'millimeters', µm: 'micrometers', μm: 'micrometers', nm: 'nanometers', m: 'meters', ft: 'feet', yd: 'yards', mL: 'milliliters', ml: 'milliliters', L: 'liters',
  kg: 'kilograms', mg: 'milligrams', g: 'grams', lbs: 'pounds', lb: 'pounds', oz: 'ounces', kWh: 'kilowatt hours', kW: 'kilowatts', MW: 'megawatts', W: 'watts', kV: 'kilovolts', V: 'volts', mA: 'milliamps', A: 'amps', GHz: 'gigahertz', MHz: 'megahertz', kHz: 'kilohertz', Hz: 'hertz', kJ: 'kilojoules', J: 'joules', kcal: 'kilocalories', TB: 'terabytes', GB: 'gigabytes', MB: 'megabytes', KB: 'kilobytes', kB: 'kilobytes', ms: 'milliseconds', hrs: 'hours', hr: 'hours', min: 'minutes', '°C': 'degrees Celsius', '°F': 'degrees Fahrenheit', '°': 'degrees', '%': 'percent',
};
const UE_RE = Object.keys(UE).sort((a, b) => b.length - a.length).map(echap).join('|');
const UE_SEULES = new RegExp('(?<![A-Za-z])(?:' + Object.keys(UE).filter(u => u.length > 2 && u.includes('/')).sort((a, b) => b.length - a.length).map(echap).join('|') + ')(?![A-Za-z0-9²³])', 'g');
const unEn = s => s === 'feet' ? 'foot' : s.replace(/\bfeet\b/, 'foot').replace(/^(square |cubic |degrees? )?(\w+?)s\b/, (m, a, b) => /^(hertz)/.test(m) ? m : (a || '').replace('degrees', 'degree') + b);
const NE = '\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?';
const AB_EN = [
  [/\bMr\.?(?=\s)/g, 'Mister'], [/\bMrs\.?(?=\s)/g, 'Missus'], [/\bMs\.(?=\s)/g, 'Miz'], [/\bDr\.?(?=\s+[A-Z])/g, 'Doctor'], [/\bProf\.(?=\s)/g, 'Professor'], [/\bSt\.(?=\s+[A-Z])/g, 'Saint'], [/\bJr\.?(?=[\s,.]|$)/g, 'Junior'], [/\bSr\.(?=[\s,]|$)/g, 'Senior'], [/\bGen\.(?=\s+[A-Z])/g, 'General'], [/\bCapt\.(?=\s)/g, 'Captain'], [/\bLt\.(?=\s)/g, 'Lieutenant'],
  [/\be\.\s?g\.,?/gi, 'for example,'], [/\bi\.\s?e\.,?/gi, 'that is,'], [/\betc\.?/g, 'et cetera'], [/\bvs?\.(?=\s)/g, 'versus'], [/\bvs(?=\s)/g, 'versus'], [/\bcf\.(?=\s)/gi, 'compare'], [/\bet al\.?/g, 'and others'], [/\bapprox\.(?=\s)/gi, 'approximately'], [/\bca\.\s?(?=\d)/g, 'around '], [/\bPh\.\s?D\.?/g, 'P H D'],
  [/\bfigs?\.\s?(?=\d)/gi, 'figure '], [/\bpp\.\s?(?=\d)/g, 'pages '], [/\bp\.\s?(?=\d)/g, 'page '], [/\bch\.\s?(?=\d)/gi, 'chapter '], [/\bvol\.\s?(?=[\dIVX])/gi, 'volume '], [/\beqs?\.\s?\(?(?=\d)/gi, 'equation '], [/\bsec\.\s?(?=\d)/gi, 'section '], [/\bno\.\s?(?=\d)/gi, 'number '], [/\bNos\.\s?(?=\d)/g, 'numbers '], [/#\s?(?=\d)/g, 'number '], [/§\s?(?=\d)/g, 'section '], [/\bInc\./g, 'Incorporated'], [/\bLtd\./g, 'Limited'], [/\bCo\.(?=[\s,])/g, 'Company'], [/\bJan\.\s?(?=\d)/g, 'January '], [/\bFeb\.\s?(?=\d)/g, 'February '], [/\bAug\.\s?(?=\d)/g, 'August '], [/\bSept?\.\s?(?=\d)/g, 'September '], [/\bOct\.\s?(?=\d)/g, 'October '], [/\bNov\.\s?(?=\d)/g, 'November '], [/\bDec\.\s?(?=\d)/g, 'December '],
];
const SY_EN = [[/\s*≤\s*/g, ' less than or equal to '], [/\s*≥\s*/g, ' greater than or equal to '], [/\s*≠\s*/g, ' not equal to '], [/\s*[≈≃≅]\s*/g, ' approximately equal to '], [/\s*±\s*/g, ' plus or minus '], [/\s*[×✕]\s*/g, ' times '], [/\s*÷\s*/g, ' divided by '], [/\s*=\s*/g, ' equals '], [/\s*∞\s*/g, ' infinity '], [/\s*√\s*/g, ' square root of '], [/\s*∈\s*/g, ' in '], [/\s*[→⇒⟹]\s*/g, ', so '], [/ \+ /g, ' plus '], [/ < /g, ' less than '], [/ > /g, ' greater than '], [/ & /g, ' and '], [/(?<=[A-Za-z])&(?=[A-Za-z])/g, ' and '], [/ - (?=\d)/g, ' minus ']];
const GR_EN = { α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', Δ: 'delta', ε: 'epsilon', ζ: 'zeta', η: 'eta', θ: 'theta', λ: 'lambda', μ: 'mu', µ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ρ: 'rho', σ: 'sigma', Σ: 'sum', τ: 'tau', φ: 'phi', ϕ: 'phi', Φ: 'phi', χ: 'chi', ψ: 'psi', ω: 'omega', Ω: 'omega' };
const MOIS_EN = 'January|February|March|April|May|June|July|August|September|October|November|December', P_EN = new Set(['THE', 'OF', 'A', 'AND', 'IN', 'TO', 'ON', 'FOR', 'WITH', 'BY', 'AT', 'IS', 'MY', 'AN', 'FROM']);
function anglais(t) {
  const l = t.replace(/[^A-Za-z]/g, '');
  if (l && l.replace(/[^A-Z]/g, '').length / l.length > .7 && (l.length > 12 || t.split(/\s+/).some(m => P_EN.has(m)))) t = t.replace(/[A-Z][A-Z']+/g, m => /^[IVXL]{2,}$/.test(m) && romain(m) ? m : m[0] + m.slice(1).toLowerCase());
  t = t.replace(/https?:\/\/(?:www\.)?([^\s/]+)\S*/g, 'link to $1').replace(/\S+@\S+\.\w+/g, m => m.replace('@', ' at ').replace(/\./g, ' dot '));
  for (const [r, s] of AB_EN) t = t.replace(r, s);
  t = t.replace(/\b(Louis|Henry|Charles|George|Edward|William|James|Richard|Elizabeth|Philip|Napoleon|John|Paul|Pius|Benedict|Alexander|Nicholas|Peter|Catherine|Frederick|Hassan|Mohammed)\s+([IVX]+)\b/g, (m, a, r) => romain(r) ? a + ' the ' + ordEn(romain(r)) : m)
    .replace(/\b(War|Chapter|Part|Book|Act|Scene|Section|Volume|Appendix|Type|Phase|Class|Level|Article|Title|Step|Figure|Table|Bowl|Rocky|Grade)\s+([IVXLC]+)\b(?!\s*')/gi, (m, a, r) => romain(r) ? a + ' ' + inWords(romain(r)) : m).replace(/\b(\d+)(?:st|nd|rd|th)\b/g, (m, n) => ordEn(+n));
  // Dates, années, heures
  t = t.replace(new RegExp(`\\b(${MOIS_EN})\\s+(\\d{1,2})(?=[,\\s.;)]|$)(?!\\s*[:%])`, 'g'), (m, a, j) => +j && +j < 32 ? a + ' ' + ordEn(+j) : m)
    .replace(/\b(\d{1,2}):(\d{2})\s?([ap])\.?\s?m\b\.?/gi, (m, h, n, x) => inWords(+h) + (+n ? ' ' + (+n < 10 ? 'oh ' : '') + inWords(+n) : '') + ' ' + x.toUpperCase() + ' M').replace(/\b(\d{1,2})\s?([ap])\.?m\b\.?/gi, (m, h, x) => inWords(+h) + ' ' + x.toUpperCase() + ' M').replace(/\b(\d{1,2}):(\d{2})\b(?!:)/g, (m, h, n) => +h < 25 && +n < 60 ? inWords(+h) + ' ' + (+n ? (+n < 10 ? 'oh ' : '') + inWords(+n) : "o'clock") : m)
    .replace(/\b(1[1-9]|20)(\d)0s\b/g, (m, a, d) => a === '20' && d === '0' ? 'two thousands' : inWords(+a) + ' ' + (d === '0' ? 'hundreds' : d === '1' ? 'tens' : ED[+d].replace(/y$/, 'ies'))).replace(/['’](\d)0s\b/g, (m, d) => +d > 1 ? ED[+d].replace(/y$/, 'ies') : m)
    .replace(/(\d)\s?[-–]\s?(?=\d)/g, '$1 to ')
    .replace(new RegExp(`(?<![\\d.,$€£+])\\b(1[1-9]\\d\\d|20\\d\\d)\\b(?![\\d.,]*\\d)(?!\\s?(?:${UE_RE}|people|men|women|pages|words|dollars|feet|times|years|workers|soldiers)(?![A-Za-z]))`, 'g'), (m, a) => anneeEn(+a));
  // Argent
  t = t.replace(/([$€£])\s?(\d[\d,]*(?:\.\d+)?)(?:\s?(million|billion|trillion|thousand|[MBK])\b)?/g, (m, d, n, k) => { const nom = { $: 'dollar', '€': 'euro', '£': 'pound' }[d], g = { M: 'million', B: 'billion', K: 'thousand' }[k] || k, c = !g && n.match(/^([\d,]+)\.(\d\d)$/); if (c) return nombreEn(c[1]) + ' ' + nom + (c[1] === '1' ? '' : 's') + (+c[2] ? ' and ' + inWords(+c[2]) + (d === '£' ? ' pence' : ' cents') : ''); return nombreEn(n) + (g ? ' ' + g : '') + ' ' + nom + (n === '1' && !g ? '' : 's'); });
  t = t.replace(/(\d)\s?[x*]\s?(?=\d)/g, '$1 times ').replace(/([A-Za-z\d)])\^\(?(-?)(\d+)\)?/g, (m, a, s, n) => a + (n === '2' && !s ? ' squared' : n === '3' && !s ? ' cubed' : ' to the ' + (s ? 'minus ' : '') + inWords(+n)));
  t = t.replace(new RegExp(`(${NE})[ \\u00a0\\u202f-]?(${UE_RE})(?![A-Za-z0-9²³⁴])`, 'g'), (m, n, u) => nombreEn(n) + ' ' + (n === '1' ? unEn(UE[u]) : UE[u])).replace(UE_SEULES, u => UE[u]);
  t = t.replace(/([A-Za-z\d)])([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (m, a, e) => { const n = +[...e].map(c => EXPOSANT[c]).join(''); return a + (n === 2 ? ' squared' : n === 3 ? ' cubed' : ' to the ' + inWords(n)); });
  for (const [r, s] of SY_EN) t = t.replace(r, s);
  t = t.replace(/[α-ωΑ-Ωµϕ]/g, c => GR_EN[c] ? ' ' + GR_EN[c] + ' ' : c);
  t = t.replace(/\b1\/2\b/g, 'one half').replace(/\b1\/3\b/g, 'one third').replace(/\b2\/3\b/g, 'two thirds').replace(/\b1\/4\b/g, 'one quarter').replace(/\b3\/4\b/g, 'three quarters').replace(/(\d)\s?\/\s?(?=\d)/g, '$1 over ').replace(/\b([A-Za-z])\s?\/\s?([A-Za-z])\b/g, '$1 over $2');
  t = t.replace(/(\d)\.(?=\d+\.)/g, '$1 point ').replace(new RegExp(NE, 'g'), nombreEn);
  return t.replace(/\b(AI|AIs|UN|US|UK|EU|TV|PC|CEO|CPU|GPU|API|URL|PDF|HTML|CSS|FBI|CIA|DNA|RNA|VM|JIT|IT|ID|IQ|UI|UX|OS)\b/g, s => [...s.replace(/s$/, '')].join(' ') + (/s$/.test(s) ? "'s" : ''));
}

/* ---------- Entrée commune ---------- */
export function pourLaVoix(texte, langue = 'fr') {
  let t = texte.normalize('NFC').replace(/[\u00ad\u200b-\u200f\ufeff]/g, '').replace(/[«»“”„]/g, '"').replace(/[’‘ʼ]/g, "'").replace(/…/g, '...').replace(/[•▪◦●■◆►▶✓✔★☆∗†‡]/g, ' ');
  t = t.replace(/\[\d+(?:[,\s–-]+\d+)*\]/g, '');          // renvois bibliographiques [12]
  t = t.replace(/\.{4,}|(?:\.\s){3,}/g, ', ').replace(/_{2,}|-{3,}|\*{2,}/g, ' ');
  if (langue === 'fr') t = francais(t); else if (langue === 'en') t = anglais(t);
  t = t.replace(/[’]/g, "'").replace(/\s*[—–]\s*/g, ', ').replace(/^\s*[-,]\s*/, '').replace(/\s+([,.!?;:])/g, '$1').replace(/([,;:])(?:\s*[,;:])+/g, '$1').replace(/\s+/g, ' ').trim();
  return t;
}

/* ---------- Reconnaissance de la langue ---------- */
const MOTS = {
  fr: 'le la les des une est dans que qui pour pas sur avec plus par ce cette sont nous vous mais ou où être aux du au il elle ne se',
  en: 'the and of to in is that it for was with as his her they be at by this have from or not are but which you had',
  es: 'el los las una es en que por con para del se no su al como más pero sus le ya este sí porque esta',
  pt: 'os as uma é em que para com não do da dos das no na por mais como mas foi ao ele se seu sua ou',
  de: 'der die das und ist nicht ein eine zu den mit von auf für sich dem des im als auch es an werden aus er',
  it: 'il lo gli una è di che per con non del della sono nel alla più come ma da le si anche dei',
  nl: 'de het een en van is dat op te in niet zijn voor met die aan er maar om ook als bij',
};
const SACS = Object.fromEntries(Object.entries(MOTS).map(([k, v]) => [k, new Set(v.split(' '))]));
export function devinerLangue(texte, defaut = 'fr') {
  const e = texte.slice(0, 6000);
  const ar = (e.match(/[\u0600-\u06ff]/g) || []).length, cy = (e.match(/[\u0400-\u04ff]/g) || []).length, total = (e.match(/\p{L}/gu) || []).length || 1;
  if (ar / total > .4) return 'ar';
  if (cy / total > .4) return 'ru';
  const mots = e.toLowerCase().match(/\p{L}+/gu) || [];
  let mieux = defaut, score = 0;
  for (const k in SACS) { let s = 0; for (const m of mots) if (SACS[k].has(m)) s++; if (s > score * 1.12 || (s === score && k === defaut)) { mieux = k; score = s; } }
  return score / (mots.length || 1) < .06 ? defaut : mieux;
}

/* ---------- Découpage en répliques (une phrase, ou plusieurs très courtes) ---------- */
const ABR_FIN = /(?:^|[\s(«"'’])(?:M|MM|Mme|Mlle|Dr|Pr|St|Ste|cf|fig|p|pp|ex|chap|tab|éq|vol|art|éd|env|av|apr|ap|coef|coeff|vs|Mr|Mrs|Ms|Prof|Jr|Sr|Inc|Ltd|No|al|i\.e|e\.g|[A-ZÀ-Ý])\.$/;
export function enPhrases(p, max = 260) {
  p = p.replace(/\s+/g, ' ').trim();
  if (!p) return [];
  const brut = []; let debut = 0;
  const re = /[.!?…؟]+["»”')\]]*(?:\s*»)?(?=\s|$)/g; let m;
  while ((m = re.exec(p))) {
    const fin = m.index + m[0].length, morceau = p.slice(debut, fin), suite = p.slice(fin).trimStart();
    if (m[0][0] === '.' && m[0].length === 1 && ABR_FIN.test(morceau)) continue;
    if (suite && /^[a-zà-ÿ,;:]/.test(suite)) continue;                    // « ... » suivi d'une minuscule : la phrase continue
    if (/^\s*\(?\d{1,3}(?:\.\d+)*[.)]$/.test(morceau)) continue;           // « 3. » en tête de liste
    brut.push(morceau.trim()); debut = fin;
  }
  if (p.slice(debut).trim()) brut.push(p.slice(debut).trim());
  // Phrases trop longues : on coupe à la ponctuation la plus proche du milieu
  const court = [];
  const couper = s => {
    if (s.length <= max) { court.push(s); return; }
    const mil = s.length / 2; let ici = -1, note = 1e9;
    for (const [r, poids] of [[/[;:]\s/g, 0], [/,\s/g, 25], [/\s[–—-]\s/g, 25], [/\s(?=(?:et|ou|mais|car|donc|que|qui|dont|pour|and|but|which|that)\s)/g, 60], [/\s/g, 140]]) {
      let k; while ((k = r.exec(s))) { const n = Math.abs(k.index - mil) + poids; if (n < note && k.index > 20 && k.index < s.length - 20) { note = n; ici = k.index + (r.source.startsWith('\\s') ? 0 : 1); } }
    }
    if (ici < 0) { court.push(s); return; }
    couper(s.slice(0, ici).trim()); couper(s.slice(ici).trim());
  };
  brut.forEach(couper);
  // Répliques minuscules : regroupées, la voix est plus naturelle
  const r = [];
  for (const s of court) {
    const d = r[r.length - 1];
    if (d && (d.length < 28 || s.length < 18) && d.length + s.length < 170) r[r.length - 1] = d + ' ' + s; else r.push(s);
  }
  return r;
}
