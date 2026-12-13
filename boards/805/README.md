# #805 — Récap du matin sur l'accueil (maquette validée par Prince le 13 déc. 2026 à 14 h 29 UTC)

Référence visuelle de l'issue #805. **À reproduire avec les composants et jetons de l'app, pas à copier** ; données inventées (athlètes, joueurs, ligue), ne pas les recopier. Maquette source : canevas « Athlètes, Prix Manager et Croissance au style Jeu » (privé au compte de Prince).

Direction « Jeu » (12 déc.) en nuit, règle du clair de `boards/1546` en clair. Chaque `.dc.html` prend la prop `theme` (`nuit` ou `clair`) : l'objet `t` du script donne les couleurs exactes des deux modes. Aucun emoji, aucun « · », pas de « → » dans les boutons.

## Fichiers (`jeu/`)
- `Recap.dc.html` : accueil le lendemain d'une soirée ; captures `recap-matin-nuit.png`, `recap-matin-clair.png`.

## Ce qui est validé
- Canal validé : une carte en tête de l'accueil le lendemain d'une soirée jouée, et une seule notification par soirée jouée (ex. « Hier soir : +23 pts, tu passes 2e de Bureau Athlé »), selon les réglages de notifications.
- Carte « Hier soir » : compétition, « Tu as gagné » et les points en pastille verte ; place gagnée dans la ligue avec une mini course sur le tartan (toi en or) et l'écart avec celui de devant ; meilleur coup avec l'animal ; boutons « Partager ma soirée » (carte de #1353) et « Voir le détail ».
- En dessous, sans changement d'ordre : défi reçu (#806, Accepter / Refuser), puis À jouer.

## Lire un `.dc.html`
Trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="…">` insère un composant (`Animal` = dessins de Ma bande, `Singlet` = débardeur aux couleurs du pays, `Barre` = barre du bas). Captures à 390 px, rendu du visualiseur de maquettes.
