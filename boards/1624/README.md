# Page d’une ligue : fil, invitation, saison, membres, direction Jeu (maquette du 14 déc. 2026, à valider par Prince)

Référence visuelle de #1624. Tant que l'issue porte `after-ui`, la maquette n'est pas validée. **À reproduire avec les composants et jetons de l'app, pas à copier** ; données inventées, ne pas les recopier. En cas d'écart avec l'issue, l'issue décide.

## Écrans (`jeu/`, captures à 390 px)

| Capture | Source |
|---|---|
| `01-liguesaison-sombre.png`, `01-liguesaison-clair.png` | `LigueSaison.dc.html` (clair : `LigueSaisonClair.dc.html`) |
| `02-liguefil-sombre.png`, `02-liguefil-clair.png` | `LigueFil.dc.html` (clair : `LigueFilClair.dc.html`) |
| `03-liguemembres-sombre.png`, `03-liguemembres-clair.png` | `LigueMembres.dc.html` (clair : `LigueMembresClair.dc.html`) |

`LigueSaison` = le bas de l'onglet Classement (le classement lui-même est déjà fait, #1447) ; plusieurs états sont posés l'un sous l'autre pour la maquette (seul, nouvelle saison, ligue terminée) : dans l'app, chacun n'apparaît que dans son cas.

## Lire les sources

- Chaque écran clair est le même fichier que le sombre avec `theme="clair"` ; les variables (`--page`, `--card`, `--ring`, `--ink`, `--soft`…) correspondent aux jetons `--game-*` (`docs/DESIGN.md`, « Variante claire »). Tartan, damier, dossards, animaux, bouton rouge et pastilles or et vertes ne changent pas avec le thème.
- `Animal.dc.html` = composant `Animal` de l'app (repris de `boards/1451`).
- Captures faites par un rendu local des sources (polices Barlow Condensed et Inter), pas dans le visualiseur de maquettes. Canvas d'origine : https://claude.ai/artifact/J6vhNBFjfmLJztfXijzEx5 (privé au propriétaire).
