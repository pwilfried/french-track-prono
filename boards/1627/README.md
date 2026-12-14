# Manager : l'heure de vérité et revoir le mercato, direction Jeu (maquette validée par Prince le 14 déc. 2026)

Référence visuelle de #1627. **À reproduire avec les composants et jetons de l'app (`Singlet`, jetons `--game-*`), pas à copier** ; données inventées, ne pas les recopier. En cas d'écart avec l'issue, l'issue décide. Même langage que `boards/1480` (Manager au style Jeu).

## Écrans (`jeu/`, captures à 390 px)

| Capture | Source |
|---|---|
| `01-mgrrevelation-sombre.png`, `01-mgrrevelation-clair.png` | `MgrRevelation.dc.html` (clair : `MgrRevelationClair.dc.html`) |
| `02-mgrmercato-sombre.png`, `02-mgrmercato-clair.png` | `MgrMercato.dc.html` (clair : `MgrMercatoClair.dc.html`) |

## Lire les sources

- Chaque écran clair est le même fichier que le sombre avec `theme="clair"` ; les variables (`--page`, `--card`, `--ring`, `--ink`, `--soft`…) correspondent aux jetons `--game-*` (`docs/DESIGN.md`, « Variante claire »). Tartan, damier, dossards, débardeurs, bouton rouge et pastilles or et vertes ne changent pas avec le thème.
- `Singlet.dc.html` = composant `Singlet` de l'app (repris de `boards/1480`).
- Captures faites par un rendu local des sources (polices Barlow Condensed et Inter), pas dans le visualiseur de maquettes. Canvas d'origine : https://claude.ai/artifact/J6vhNBFjfmLJztfXijzEx5 (privé au propriétaire).
