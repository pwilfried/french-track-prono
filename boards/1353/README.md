# #1353 — Carte à partager après la soirée (maquette validée par Prince le 12 déc. 2026)

Référence visuelle de l'issue #1353. **À reproduire avec les composants de l'app, pas à copier.**

Direction « Jeu » validée par Prince le 12 déc. 2026 : fond nuit `#052B5C`, cartes `#0A3A7A`, piste tartan `#C24A33` à lignes blanches, ligne d'arrivée en damier, rouge `#E03020` pour l'action principale, or `#FFC857` pour les points et la sélection, vert `#2BB673` seulement pour les points gagnés ; titres en Barlow Condensed 900 capitales, texte en Inter ; dossards blancs, animaux de Ma bande, aucune emoji. Voir `docs/DESIGN.md`, section « Direction Jeu ».

- `jeu/JeuStory.dc.html` : la carte 9:16 (360 × 640) : gain de la soirée en grand, meilleur coup, rang dans la ligue, joker joué, dossard et adresse du site en pied.

- `jeu/1-carte-soiree-jeu.png` : capture à 390 px (rendu statique).

Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="…">` insère un dessin (Animal, JokerArt, Singlet). Données inventées : ne pas les recopier.
