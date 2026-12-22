# #1352 — Fiche discipline pour néophytes : « L'épreuve dessinée » (piste B, choisie par Prince le 22 déc. 2026)

Remplace la fiche du 12 déc. (dossier `jeu/`, gardé plus bas pour mémoire). Canevas : https://claude.ai/artifact/C6mo8tbn9WmxgXfV9EWsxQ (planche B).
**À reproduire avec les composants et jetons de l'app, pas à copier.** Favoris inventés ; les records viennent de la base, jamais du texte.

- `dessin/Dessin.dc.html` : la feuille, sur deux disciplines (100 m femmes, 400 m haies hommes).
- `dessin/apercu-epreuve-dessinee.png` : capture.

Ordre de la feuille : schéma de l'épreuve à l'échelle, explication, records, conseil de prono, favoris de la finale. Aucun emoji.

## Les schémas (validés par Prince le 22 déc. 2026)

`dessin/Schemas.dc.html` et `dessin/apercu-16-schemas.png` : 16 schémas, plus les deux de la feuille (ligne droite, tour avec haies). Ils couvrent les 36 disciplines de la base. Le sous-titre de chaque carte est une note de maquette, pas un texte de l'app.

| Schéma | Disciplines | Ce qui varie |
|---|---|---|
| Ligne droite (feuille) | 50, 60, 100 m | longueur |
| Haies en ligne droite | 60, 100, 110 m haies | nombre, hauteur, distances (tableau plus bas) |
| Départ dans le virage | 150, 200, 300 m | place du départ |
| Un tour | 400 m | |
| Tour avec haies (feuille) | 400 m haies | hauteur : 91,4 cm hommes, 76,2 cm femmes |
| Plusieurs tours | 800, 1000, 1500, mile, 2000, 3000, 5000, 10 000 m | nombre de tours, place du départ |
| Steeple | 3000 m steeple | |
| Relais court, relais long | 4 x 100, 4 x 400, mixtes compris | |
| Longueur, triple, hauteur, perche | une chacune | planche du triple à 13 m du sable (hommes), 11 m (femmes) |
| Poids, cage, javelot | poids, disque et marteau, javelot | cercle de 2,135 m (disque : 2,50 m), distances repères |
| Sur route | marathon | |
| Épreuves combinées | décathlon, heptathlon, pentathlon | liste des épreuves selon le sexe et la salle |

| Haies | 1re haie | Entre deux | Dernière à l'arrivée | Hauteur |
|---|---|---|---|---|
| 110 m haies | 13,72 m | 9,14 m | 14,02 m | 106,7 cm |
| 100 m haies | 13 m | 8,50 m | 10,50 m | 84 cm |

Chiffres vérifiés le 22 déc. 2026 : haies (tableau 2026 de Scottish Athletics), relais, steeple, sauts et lancers (règles techniques de World Athletics, édition mise en ligne en 2021). **Non vérifiés, à contrôler avant de coder : 60 m haies, épreuves combinées en salle.**

---

## Ancienne version (12 déc. 2026), ne plus suivre

Référence visuelle de l'issue #1352. **À reproduire avec les composants de l'app, pas à copier.**

Direction « Jeu » validée par Prince le 12 déc. 2026 : fond nuit `#052B5C`, cartes `#0A3A7A`, piste tartan `#C24A33` à lignes blanches, ligne d'arrivée en damier, rouge `#E03020` pour l'action principale, or `#FFC857` pour les points et la sélection, vert `#2BB673` seulement pour les points gagnés ; titres en Barlow Condensed 900 capitales, texte en Inter ; dossards blancs, animaux de Ma bande, aucune emoji. Voir `docs/DESIGN.md`, section « Direction Jeu ».

- `jeu/JeuDiscipline.dc.html` : la fiche, ouverte par-dessus la page (feuille) : bandeau tartan avec l'animal et les haies, explication, records (à remplir depuis les données, jamais inventés), favorites du soir, conseil.

- `jeu/1-fiche-discipline-jeu.png` : capture à 390 px (rendu statique).

Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="…">` insère un dessin (Animal, JokerArt, Singlet). Données inventées : ne pas les recopier.
