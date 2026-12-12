# #1453 — Page d'une finale après le résultat (maquette validée par Prince le 8 déc. 2026, 8 h 09)

Référence visuelle de l'issue #1453. **À reproduire avec les composants de l'app, pas à copier.** Données et noms d'athlètes inventés.

- `Main.dc.html` : la page entière (390 px de large, 1300 de haut), avec la feuille d'une ligue (état `sheet` dans le `<script>`) et le repli « D'où viennent tes points ».
- `Animal.dc.html` : les animaux de Ma bande (dans l'app : composant `Animal` + `animalOrHare(family)`).
- `1-page.png` : la page ; `2-feuille-ligue.png` : la feuille « Les Démos du Dimanche » ouverte.

Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition. La police de titre (Barlow Condensed) ne s'est pas chargée dans les captures.

## Direction Jeu (12 déc. 2026) : le look de référence

Direction « Jeu » validée par Prince le 12 déc. 2026 : fond nuit `#052B5C`, cartes `#0A3A7A`, piste tartan `#C24A33` à lignes blanches, ligne d'arrivée en damier, rouge `#E03020` pour l'action principale, or `#FFC857` pour les points et la sélection, vert `#2BB673` seulement pour les points gagnés ; titres en Barlow Condensed 900 capitales, texte en Inter ; dossards blancs, animaux de Ma bande, aucune emoji. Voir `docs/DESIGN.md`, section « Direction Jeu ».

- `jeu/` donne le **look** de l'écran ; la **structure** des blocs reste celle de l'issue et de la maquette du 8 déc. ci-dessus. En cas d'écart entre les deux, l'issue décide ; le signaler dans la PR.
- `1-finale-jeu.png` : capture à 390 px (rendu statique, sans interaction).

Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="…">` insère un dessin (Animal, JokerArt, Singlet). Données inventées : ne pas les recopier.
