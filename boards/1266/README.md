# #1266 — Courses de la saison au mercato (maquette validée par Prince le 13 déc. 2026 à 14 h 29 UTC)

Référence visuelle de l'issue #1266. **À reproduire avec les composants et jetons de l'app, pas à copier** ; données inventées (athlètes, joueurs, ligue), ne pas les recopier. Maquette source : canevas « Athlètes, Prix Manager et Croissance au style Jeu » (privé au compte de Prince).

Direction « Jeu » (12 déc.) en nuit, règle du clair de `boards/1546` en clair. Chaque `.dc.html` prend la prop `theme` (`nuit` ou `clair`) : l'objet `t` du script donne les couleurs exactes des deux modes. Aucun emoji, aucun « · », pas de « → » dans les boutons.

## Fichiers (`jeu/`)
- `Catalogue.dc.html` : catalogue du mercato ; captures `mercato-courses-nuit.png`, `mercato-courses-clair.png`.

## Ce qui est validé
- Seule une ligne s'ajoute aux lignes du catalogue de `boards/1480` : « n courses en 2025-26 », plus l'étiquette au trait « Régulier / Régulière » à 6 courses ou plus ; à 1 ou 2 courses, texte cuivre « … il rapportera peu ».
- Phrase sous le titre quand la saison affichée est la précédente : « Courses comptées sur la saison 2025-26 : la saison 2026-27 n'a pas encore 3 compétitions du jeu. »
- Puces Tous, Réguliers, Courent rarement.
- Le vert reste réservé aux points gagnés ; pas d'emoji ni d'alerte rouge.

## Lire un `.dc.html`
Trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="…">` insère un composant (`Animal` = dessins de Ma bande, `Singlet` = débardeur aux couleurs du pays, `Barre` = barre du bas). Captures à 390 px, rendu du visualiseur de maquettes.

> **19 déc. 2026 : la version à suivre est dans `jeu-19dec/`** (voir son README). Elle remplace `jeu/` là où elles diffèrent.
