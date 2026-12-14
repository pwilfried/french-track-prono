# Visite de bienvenue, direction Jeu (maquette validée par Prince le 14 déc. 2026)

Référence visuelle de #1619. **À reproduire avec les composants et jetons de l'app, pas à copier** ; données inventées (noms, chiffres, codes), ne pas les recopier. En cas d'écart avec l'issue, l'issue décide.

## Écrans (`jeu/`, captures à 390 px)

| Capture | Source |
|---|---|
| `01-visite-carte1-sombre.png`, `-clair.png` | `Visite.dc.html` (card=1) |
| `02-visite-carte2-sombre.png`, `-clair.png` | `Visite.dc.html` (card=2) |
| `03-visite-carte3-sombre.png`, `-clair.png` | `Visite.dc.html` (card=3) |
| `04-visite-carte4-sombre.png`, `-clair.png` | `Visite.dc.html` (card=4) |
| `05-visite-carte5-sombre.png`, `-clair.png` | `Visite.dc.html` (card=5) |

Une seule source, `Visite.dc.html`, avec deux réglages : `card` (1 à 5) et `theme` (sombre / clair). Les fichiers `Visite2..5` et `VisiteClair1..5` ne font que l'importer.

## Lire les sources

- Chaque écran clair est le même fichier que le sombre avec `theme="clair"` : les couleurs passent par des variables (`--page`, `--card`, `--ring`, `--ink`, `--soft`…) qui correspondent aux jetons `--game-*` de l'app (`docs/DESIGN.md`, « Variante claire »). Les objets du jeu (tartan, damier, dossards, animaux, cartes joker, bouton rouge, pastilles or et vertes) ne changent pas avec le thème.
- `Animal.dc.html` (dans l'app : composant `Animal`) et `JokerArt.dc.html` (composant `JokerArt`) sont repris de `boards/1451` et `boards/1546`.
- Trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import>` insère un autre fichier.
- Captures faites par un rendu local des sources (polices Barlow Condensed et Inter), pas dans le visualiseur de maquettes. Canvas d'origine : https://claude.ai/artifact/J6vhNBFjfmLJztfXijzEx5 (privé au propriétaire).
