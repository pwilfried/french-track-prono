# #1445 — Mes pronos épuré (maquette validée par Prince le 8 déc. 2026, 7 h 11)

Référence visuelle de l'issue #1445. **À reproduire avec les composants de l'app, pas à copier.**

## Fichiers
- `Main.dc.html` : l'écran entier (390 × 844), source exacte de la maquette : couleurs, tailles,
  espacements, textes et comportement (états dans le bloc `<script>` en bas). Les données sont
  inventées.
- `Animal.dc.html` : les animaux de Ma bande, recopiés de `src/components/band/animal-drawings.tsx`.
  Dans l'app, utiliser le composant `Animal` existant avec `animalOrHare(family)`.
- Captures (rendu de la maquette, réduites) :
  - `1-a-jouer.png` : puce À jouer, soirée en tête, rien de posé ;
  - `2-deux-poses.png` : deux finales posées, l'anneau avance ;
  - `3-plus-tard.png` : bas de liste, « Plus tard » déplié par compétition ;
  - `4-poses.png` : puce Posés ;
  - `5-corriges.png` : puce Corrigés.

## Lire le `.dc.html`
HTML avec des trous `{{ … }}` remplis par `renderVals()` dans le script ; `<sc-for>` répète,
`<sc-if>` affiche selon une condition, `<dc-import name="Animal">` insère le dessin. Les styles
sont en ligne : ce sont les valeurs à reprendre (via les jetons de `docs/DESIGN.md` quand ils
existent).

La description complète et les critères d'acceptation sont dans l'issue #1445.
