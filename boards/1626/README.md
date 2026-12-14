# Manager : la journée et mes points, direction Jeu (maquette validée par Prince le 14 déc. 2026)

Référence visuelle de #1626. **À reproduire avec les composants et jetons de l'app (`Singlet`, jetons `--game-*`), pas à copier** ; données inventées, ne pas les recopier. En cas d'écart avec l'issue, l'issue décide. Même langage que `boards/1480` (Manager au style Jeu).

## Écrans (`jeu/`, captures à 390 px)

| Capture | Source |
|---|---|
| `01-mgrjournee-sombre.png`, `01-mgrjournee-clair.png` | `MgrJournee.dc.html` (clair : `MgrJourneeClair.dc.html`) |
| `02-mgrpoints-sombre.png`, `02-mgrpoints-clair.png` | `MgrPoints.dc.html` (clair : `MgrPointsClair.dc.html`) |

## Lire les sources

- Chaque écran clair est le même fichier que le sombre avec `theme="clair"` ; les variables (`--page`, `--card`, `--ring`, `--ink`, `--soft`…) correspondent aux jetons `--game-*` (`docs/DESIGN.md`, « Variante claire »). Tartan, damier, dossards, débardeurs, bouton rouge et pastilles or et vertes ne changent pas avec le thème.
- `Singlet.dc.html` = composant `Singlet` de l'app (repris de `boards/1480`).
- Captures faites par un rendu local des sources (polices Barlow Condensed et Inter), pas dans le visualiseur de maquettes. Canvas d'origine : https://claude.ai/artifact/J6vhNBFjfmLJztfXijzEx5 (privé au propriétaire).
