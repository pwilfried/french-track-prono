# Sous-pages d’une ligue : résultat d’une finale, ajouter une famille, confier, direction Jeu (maquette du 14 déc. 2026, à valider par Prince)

Référence visuelle de #1625. Tant que l'issue porte `after-ui`, la maquette n'est pas validée. **À reproduire avec les composants et jetons de l'app, pas à copier** ; données inventées, ne pas les recopier. En cas d'écart avec l'issue, l'issue décide.

## Écrans (`jeu/`, captures à 390 px)

| Capture | Source |
|---|---|
| `01-ligueepreuve-sombre.png`, `01-ligueepreuve-clair.png` | `LigueEpreuve.dc.html` (clair : `LigueEpreuveClair.dc.html`) |
| `02-liguefamilles-sombre.png`, `02-liguefamilles-clair.png` | `LigueFamilles.dc.html` (clair : `LigueFamillesClair.dc.html`) |
| `03-ligueconfier-sombre.png`, `03-ligueconfier-clair.png` | `LigueConfier.dc.html` (clair : `LigueConfierClair.dc.html`) |



## Lire les sources

- Chaque écran clair est le même fichier que le sombre avec `theme="clair"` ; les variables (`--page`, `--card`, `--ring`, `--ink`, `--soft`…) correspondent aux jetons `--game-*` (`docs/DESIGN.md`, « Variante claire »). Tartan, damier, dossards, animaux, bouton rouge et pastilles or et vertes ne changent pas avec le thème.
- `Animal.dc.html` = composant `Animal` de l'app (repris de `boards/1451`).
- Captures faites par un rendu local des sources (polices Barlow Condensed et Inter), pas dans le visualiseur de maquettes. Canvas d'origine : https://claude.ai/artifact/J6vhNBFjfmLJztfXijzEx5 (privé au propriétaire).
