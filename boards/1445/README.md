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

## Direction Jeu (12 déc. 2026) : le look de référence

Direction « Jeu » validée par Prince le 12 déc. 2026 : fond nuit `#052B5C`, cartes `#0A3A7A`, piste tartan `#C24A33` à lignes blanches, ligne d'arrivée en damier, rouge `#E03020` pour l'action principale, or `#FFC857` pour les points et la sélection, vert `#2BB673` seulement pour les points gagnés ; titres en Barlow Condensed 900 capitales, texte en Inter ; dossards blancs, animaux de Ma bande, aucune emoji. Voir `docs/DESIGN.md`, section « Direction Jeu ».

- `jeu/` donne le **look** de l'écran ; la **structure** des blocs reste celle de l'issue et de la maquette du 8 déc. ci-dessus. En cas d'écart entre les deux, l'issue décide ; le signaler dans la PR.
- `1-mes-pronos-jeu.png` : capture à 390 px (rendu statique, sans interaction).

Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="…">` insère un dessin (Animal, JokerArt, Singlet). Données inventées : ne pas les recopier.
