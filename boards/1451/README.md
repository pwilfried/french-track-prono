# #1451 — Accueil en 4 blocs (maquette validée par Prince le 8 déc. 2026, 7 h 50)

Référence visuelle de l'issue #1451. **À reproduire avec les composants de l'app, pas à copier.** Les données sont inventées ; l'anecdote entre crochets sera une anecdote active de Back-office › Le saviez-vous.

- `Main.dc.html` : l'accueil entier (390 px de large, 1400 de haut : on défile). Styles en ligne = valeurs à reprendre via les jetons de `docs/DESIGN.md` ; comportement dans le `<script>` du bas.
- `Animal.dc.html` : les animaux de Ma bande (dans l'app : composant `Animal` + `animalOrHare(family)`).
- `1-accueil.png` : l'accueil complet ; `2-accueil-replis-ouverts.png` : « Dernier résultat » et « Manager » dépliés.
- « Tout voir (7) » mène à la page Ma communauté : `boards/1452/`.
- La phrase « t'a doublé » et les voisins viennent de #1450.

Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="Animal">` insère le dessin. La police de titre (Barlow Condensed) ne s'est pas chargée dans les captures.

## Direction Jeu (12 déc. 2026) : le look de référence

Direction « Jeu » validée par Prince le 12 déc. 2026 : fond nuit `#052B5C`, cartes `#0A3A7A`, piste tartan `#C24A33` à lignes blanches, ligne d'arrivée en damier, rouge `#E03020` pour l'action principale, or `#FFC857` pour les points et la sélection, vert `#2BB673` seulement pour les points gagnés ; titres en Barlow Condensed 900 capitales, texte en Inter ; dossards blancs, animaux de Ma bande, aucune emoji. Voir `docs/DESIGN.md`, section « Direction Jeu ».

- `jeu/` donne le **look** de l'écran ; la **structure** des blocs reste celle de l'issue et de la maquette du 8 déc. ci-dessus. En cas d'écart entre les deux, l'issue décide ; le signaler dans la PR.
- `1-accueil-jeu.png`, `2-accueil-jeu-court.png` : capture à 390 px (rendu statique, sans interaction).

Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="…">` insère un dessin (Animal, JokerArt, Singlet). Données inventées : ne pas les recopier.
