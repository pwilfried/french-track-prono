# Créer une ligue, Ligue créée, Rejoindre, direction Jeu (maquette validée par Prince le 14 déc. 2026)

Référence visuelle de #1617. **À reproduire avec les composants et jetons de l'app, pas à copier** ; données inventées (noms, chiffres, codes), ne pas les recopier. En cas d'écart avec l'issue, l'issue décide.

## Écrans (`jeu/`, captures à 390 px)

| Capture | Source |
|---|---|
| `01-creerligue-sombre.png`, `01-creerligue-clair.png` | `CreerLigue.dc.html` (clair : `CreerLigueClair.dc.html`) |
| `02-liguecreee-sombre.png`, `02-liguecreee-clair.png` | `LigueCreee.dc.html` (clair : `LigueCreeeClair.dc.html`) |
| `03-rejoindre-sombre.png`, `03-rejoindre-clair.png` | `Rejoindre.dc.html` (clair : `RejoindreClair.dc.html`) |

Le sélecteur de compétitions de `CreerLigue` sert aussi à #1618. La liste est raccourcie (« Voir les 9 autres compétitions ») pour la maquette : garder la liste complète de l'app avec ses filtres.

## Lire les sources

- Chaque écran clair est le même fichier que le sombre avec `theme="clair"` : les couleurs passent par des variables (`--page`, `--card`, `--ring`, `--ink`, `--soft`…) qui correspondent aux jetons `--game-*` de l'app (`docs/DESIGN.md`, « Variante claire »). Les objets du jeu (tartan, damier, dossards, animaux, cartes joker, bouton rouge, pastilles or et vertes) ne changent pas avec le thème.
- `Animal.dc.html` (dans l'app : composant `Animal`) et `JokerArt.dc.html` (composant `JokerArt`) sont repris de `boards/1451` et `boards/1546`.
- Trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import>` insère un autre fichier.
- Captures faites par un rendu local des sources (polices Barlow Condensed et Inter), pas dans le visualiseur de maquettes. Canvas d'origine : https://claude.ai/artifact/J6vhNBFjfmLJztfXijzEx5 (privé au propriétaire).
