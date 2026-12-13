# #795 — Athlète favori (maquette validée par Prince le 13 déc. 2026 à 14 h 29 UTC)

Référence visuelle de l'issue #795. **À reproduire avec les composants et jetons de l'app, pas à copier** ; données inventées (athlètes, joueurs, ligue), ne pas les recopier. Maquette source : canevas « Athlètes, Prix Manager et Croissance au style Jeu » (privé au compte de Prince).

Direction « Jeu » (12 déc.) en nuit, règle du clair de `boards/1546` en clair. Chaque `.dc.html` prend la prop `theme` (`nuit` ou `clair`) : l'objet `t` du script donne les couleurs exactes des deux modes. Aucun emoji, aucun « · », pas de « → » dans les boutons.

## Fichiers (`jeu/`)
- `Favori.dc.html` : captures `favori-choix-nuit.png`, `favori-choix-clair.png`, `favori-confirme-nuit.png`.

## Ce qui est validé
- 3e étape facultative de « Compléter mon profil » (barre en 3 segments) : titre « Ton athlète favori », recherche par nom, athlètes des familles choisies d'abord, choix unique (bord or), bouton « Choisir <nom> » (« Choisis un athlète » tant que rien n'est choisi, « Enregistrement en cours… »), lien « Passer ».
- Confirmation « Profil complet » : carte du joueur avec « Fan de <nom> » et son débardeur ; prochaine course de l'athlète ; « Changer d'athlète ».
- Validé : favori public sur la carte du joueur, rappel quand il est sur une liste de départ, modifiable dans le profil. Un seul athlète par joueur, choisi parmi les athlètes du jeu.

## Lire un `.dc.html`
Trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="…">` insère un composant (`Animal` = dessins de Ma bande, `Singlet` = débardeur aux couleurs du pays, `Barre` = barre du bas). Captures à 390 px, rendu du visualiseur de maquettes.
