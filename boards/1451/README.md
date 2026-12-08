# #1451 — Accueil en 4 blocs (maquette validée par Prince le 8 déc. 2026, 7 h 50)

Référence visuelle de l'issue #1451. **À reproduire avec les composants de l'app, pas à copier.** Les données sont inventées ; l'anecdote entre crochets sera une anecdote active de Back-office › Le saviez-vous.

- `Main.dc.html` : l'accueil entier (390 px de large, 1400 de haut : on défile). Styles en ligne = valeurs à reprendre via les jetons de `docs/DESIGN.md` ; comportement dans le `<script>` du bas.
- `Animal.dc.html` : les animaux de Ma bande (dans l'app : composant `Animal` + `animalOrHare(family)`).
- `1-accueil.png` : l'accueil complet ; `2-accueil-replis-ouverts.png` : « Dernier résultat » et « Manager » dépliés.
- « Tout voir (7) » mène à la page Ma communauté : `boards/1452/`.
- La phrase « t'a doublé » et les voisins viennent de #1450.

Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="Animal">` insère le dessin. La police de titre (Barlow Condensed) ne s'est pas chargée dans les captures.
