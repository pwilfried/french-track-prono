# #1447 — Ma ligue épurée (maquette validée par Prince le 8 déc. 2026, 7 h 10)

Référence visuelle de l'issue #1447. **À reproduire avec les composants de l'app, pas à copier.**

## Fichiers
- `Main.dc.html` : l'écran entier (390 × 844), source exacte de la maquette : couleurs, tailles,
  espacements, textes et comportement (états dans le bloc `<script>` en bas). Les données sont
  inventées (ligue « Les Démos du Dimanche », athlètes, Paris, Monaco, Rome).
- Captures (rendu de la maquette ; les polices Inter et Barlow Condensed y sont remplacées par une
  police système, l'app garde les siennes) :
  - `1-pronos.png` : onglet Pronos (ouverture par défaut), « À pronostiquer » sans prono et avec prono ;
  - `2-choisir-competition.png` : feuille « Choisir une compétition » (En cours / À venir / Terminées) ;
  - `3-en-cours-terminees.png` : bas de l'onglet Pronos, « En cours » et « Terminées » dépliées ;
  - `4-classement.png` : onglet Classement, ligne du joueur surlignée ;
  - `5-jokers.png` : onglet Jokers, carte Filet choisie et sa règle.

## Lire le `.dc.html`
HTML avec des trous `{{ … }}` remplis par `renderVals()` dans le script ; `<sc-for>` répète,
`<sc-if>` affiche selon une condition. Les styles sont en ligne : ce sont les valeurs à reprendre
(via les jetons de `docs/DESIGN.md` quand ils existent).

## Écarts voulus avec la maquette (décrits dans l'issue)
- Disciplines : dessins de Ma bande (`animalOrHare(family)`), pas d'emoji ni de picto générique.
- Cartes « À pronostiquer » : mêmes composants que #1445 (Mes pronos épuré).
- Volume réaliste : soirée la plus proche d'abord (5 cartes au plus), puis « Voir les N autres ».

La description complète et les critères d'acceptation sont dans l'issue #1447.

## Direction Jeu (12 déc. 2026) : le look de référence

Direction « Jeu » validée par Prince le 12 déc. 2026 : fond nuit `#052B5C`, cartes `#0A3A7A`, piste tartan `#C24A33` à lignes blanches, ligne d'arrivée en damier, rouge `#E03020` pour l'action principale, or `#FFC857` pour les points et la sélection, vert `#2BB673` seulement pour les points gagnés ; titres en Barlow Condensed 900 capitales, texte en Inter ; dossards blancs, animaux de Ma bande, aucune emoji. Voir `docs/DESIGN.md`, section « Direction Jeu ».

- `jeu/` donne le **look** de l'écran ; la **structure** des blocs reste celle de l'issue et de la maquette du 8 déc. ci-dessus. En cas d'écart entre les deux, l'issue décide ; le signaler dans la PR.
- `1-ligue-jeu.png` : capture à 390 px (rendu statique, sans interaction).

Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="…">` insère un dessin (Animal, JokerArt, Singlet). Données inventées : ne pas les recopier.
