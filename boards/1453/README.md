# #1453 — Page d'une finale après le résultat (maquette validée par Prince le 8 déc. 2026, 8 h 09)

Référence visuelle de l'issue #1453. **À reproduire avec les composants de l'app, pas à copier.** Données et noms d'athlètes inventés.

- `Main.dc.html` : la page entière (390 px de large, 1300 de haut), avec la feuille d'une ligue (état `sheet` dans le `<script>`) et le repli « D'où viennent tes points ».
- `Animal.dc.html` : les animaux de Ma bande (dans l'app : composant `Animal` + `animalOrHare(family)`).
- `1-page.png` : la page ; `2-feuille-ligue.png` : la feuille « Les Démos du Dimanche » ouverte.

Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition. La police de titre (Barlow Condensed) ne s'est pas chargée dans les captures.
