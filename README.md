# De vive voix

Lecteur à voix haute personnel : PDF, EPUB, Word, texte ou page web, lus par une voix naturelle, sans limite d’heures.

- **Tout se passe sur l’appareil.** La voix est calculée dans le navigateur ; aucun livre ne part sur un serveur.
- **Hors ligne** une fois les voix installées (207 Mo, une seule fois).
- **Écran verrouillé** : l’audio préparé est joué comme un simple fichier.

## Mettre en ligne

Site statique, sans étape de construction. Dans GitHub : *Settings → Pages → Deploy from a branch → main / (root)*.

## Fichiers

| Fichier | Rôle |
|---|---|
| `app.js` | bibliothèque, lecture, préparation de l’audio |
| `moteur.js` | synthèse vocale, dans un fil séparé |
| `diction.js` | nombres, unités, sigles et abréviations en toutes lettres (français, anglais) |
| `importer.js` | extraction du texte et des chapitres |
| `base.js` | stockage sur l’appareil |
| `sw.js` | hors ligne et calcul sur plusieurs cœurs |
| `modele/` | voix Supertonic 3, découpées en morceaux de 8 Mo |

Après une modification, augmente le numéro `coque-…` en haut de `sw.js`.

## Licences

Voix : Supertonic 3, © 2026 Supertone Inc., licence OpenRAIL-M (`modele/LICENCE_SUPERTONIC.txt`), conversion ONNX compacte par open-world-group.
Bibliothèques : ONNX Runtime Web (MIT), PDF.js (Apache 2.0), fflate (MIT), lamejs (LGPL). Polices : Literata et Hanken Grotesk (OFL).
