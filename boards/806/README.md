# #806 — Duel entre deux membres d'une ligue de pronos (maquette validée par Prince le 13 déc. 2026 à 14 h 29 UTC)

Référence visuelle de l'issue #806. **À reproduire avec les composants et jetons de l'app, pas à copier** ; données inventées (athlètes, joueurs, ligue), ne pas les recopier. Maquette source : canevas « Athlètes, Prix Manager et Croissance au style Jeu » (privé au compte de Prince).

Direction « Jeu » (12 déc.) en nuit, règle du clair de `boards/1546` en clair. Chaque `.dc.html` prend la prop `theme` (`nuit` ou `clair`) : l'objet `t` du script donne les couleurs exactes des deux modes. Aucun emoji, aucun « · », pas de « → » dans les boutons.

## Fichiers (`jeu/`)
- `Duel.dc.html` : classement de la ligue avec « Défier » et la feuille de défi ; captures `duel-defier-nuit.png`, `duel-defier-clair.png`.
- `DuelMatch.dc.html` (prop `etat` : `encours` ou `fini`) : captures `duel-en-cours-nuit.png`, `duel-termine-clair.png`.
- Le défi reçu est sur l'accueil : `boards/805/jeu/Recap.dc.html`.

## Ce qui est validé
- Règles validées : duel entre membres d'une même ligue, sur une compétition pas encore commencée ; l'invité accepte ou refuse avant le début de la compétition, sinon le défi tombe ; on compte les points des deux joueurs sur les finales de cette compétition ; égalité = match nul ; un seul duel par paire et par compétition ; revanche proposée à la fin ; pas de badge pour l'instant.
- Classement de la ligue : bouton « Défier » au trait sur chaque membre (pas sur soi, « en duel » si déjà en duel), carte « Tes duels » en tête.
- Feuille « Défier <pseudo> » : règle en une phrase, choix de la compétition (boutons radio, choisie en or), délai d'acceptation, « Envoyer le défi » puis « Envoi en cours… », confirmation dans la carte « Tes duels ».
- Écran du duel : bandeau tartan avec les deux dossards et les scores (le meneur en or), « Les dernières finales » point par point (le gagnant de chaque finale en gras), finales à venir ; terminé : « Tu gagnes le duel », « Revanche », « Partager ». Le résultat s'affiche dans la ligue et sur le profil.
- Sécurité : seul l'invité accepte ; pronos de l'autre visibles seulement après le verrou ; un non-membre ne voit ni ne crée de duel (RLS + pgTAP).

## Lire un `.dc.html`
Trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="…">` insère un composant (`Animal` = dessins de Ma bande, `Singlet` = débardeur aux couleurs du pays, `Barre` = barre du bas). Captures à 390 px, rendu du visualiseur de maquettes.
