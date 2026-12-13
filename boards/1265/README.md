# #1265 — Écran du back-office des cotes Manager (maquette validée par Prince le 13 déc. 2026 à 14 h 29 UTC)

Référence visuelle de l'issue #1265. **À reproduire avec les composants et jetons de l'app, pas à copier** ; données inventées (athlètes, joueurs, ligue), ne pas les recopier. Maquette source : canevas « Athlètes, Prix Manager et Croissance au style Jeu » (privé au compte de Prince).

Direction « Jeu » (12 déc.) en nuit, règle du clair de `boards/1546` en clair. Chaque `.dc.html` prend la prop `theme` (`nuit` ou `clair`) : l'objet `t` du script donne les couleurs exactes des deux modes. Aucun emoji, aucun « · », pas de « → » dans les boutons.

## Fichiers (`jeu/`)
- `BoCotes.dc.html` (prop `theme`) : captures `bo-cotes-nuit.png`, `bo-cotes-clair.png`, `bo-cotes-confirmation-nuit.png`.

## Ce qui est validé
- Style du back-office de `boards/1474` : pas de tartan, de dossard ni d'animal.
- Carte « Courbe de prix » (a, b, plafond, poids des saisons) avec « Modifier dans les règles ».
- Puces Toutes, Qui changent, Achetées figées ; une ligne par athlète : cote actuelle, suggérée et écart ; dépliée, le détail Niveau (points), Courses (nombre et facteur), Forme (facteur).
- Bouton rouge « Appliquer les n prix suggérés » ; dialogue de confirmation (Annuler, Appliquer) ; « Application en cours… » ; puis « n cotes mises à jour à hh:mm », ligne dans l'Historique.
- Admins de l'app seulement (refus testé côté serveur).

## Lire un `.dc.html`
Trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="…">` insère un composant (`Animal` = dessins de Ma bande, `Singlet` = débardeur aux couleurs du pays, `Barre` = barre du bas). Captures à 390 px, rendu du visualiseur de maquettes.
