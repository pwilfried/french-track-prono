# #1440 — Manager : alignement façon jeu de foot (maquette validée par Prince le 12 déc. 2026)

Référence visuelle de l'issue #1440. **À reproduire avec les composants de l'app, pas à copier.**

Direction « Jeu » validée par Prince le 12 déc. 2026 : fond nuit `#052B5C`, cartes `#0A3A7A`, piste tartan `#C24A33` à lignes blanches, ligne d'arrivée en damier, rouge `#E03020` pour l'action principale, or `#FFC857` pour les points et la sélection, vert `#2BB673` seulement pour les points gagnés ; titres en Barlow Condensed 900 capitales, texte en Inter ; dossards blancs, animaux de Ma bande, aucune emoji. Voir `docs/DESIGN.md`, section « Direction Jeu ».

- `jeu/JeuManager.dc.html` : l'alignement d'une journée. Les 8 titulaires sont en débardeur **aux couleurs de leur pays** (`jeu/Singlet.dc.html`, code pays devant le nom), rangés sur le stade par famille : sprint et haies en haut, sauts et lancers sur la pelouse, demi-fond et fond en bas.
- Chaque titulaire : pastille or (moyenne de points), barre de forme sur 5 journées, nom en capitales condensées, épreuve avec l'animal de Ma bande ; icône d'échange s'il a un remplaçant prévu.
- Sous le stade : bandeau « Enregistré », « Mes remplaçants prévus » (titulaire, échange, remplaçant, seuil), « Mon banc », « Ma réserve » (blessé ou forfait grisé), « Historique des duels » (anneau victoires, nuls, défaites), bouton « Valider mon alignement » fixé en bas.
- Pas encore dans l'app, chacun dans sa propre issue : moyenne par athlète, barre de forme, statut blessé ou forfait, historique des duels contre un adversaire. Seule l'issue #1440 entre dans ce périmètre.

- `jeu/1-alignement-jeu.png` : capture à 390 px (rendu statique).

Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="…">` insère un dessin (Animal, JokerArt, Singlet). Données inventées : ne pas les recopier.
