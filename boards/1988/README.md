# Bloc « Manager » sur l'accueil (maquette validée par Prince le 22 déc. 2026)

Référence visuelle de #1988. Canevas : https://claude.ai/artifact/TBbpKHS57US9KAvVqEkyX5. **À reproduire avec les composants et jetons de l'app, pas à copier.** Données inventées.

**Seul le bloc « Manager » est à coder.** Le reste de l'accueil sert de décor, simplifié (deux finales, classement raccourci, bas de page absent) : ne rien y changer.

- Place : après « À jouer », avant « Toi et tes potes ».
- Une ligne par ligue où quelque chose attend le joueur, échéance la plus proche d'abord, résultats en dernier. Trois lignes au plus ; au-delà, « Tout voir (n) » vers `/manager`, n = nombre de lignes en tout.
- Ligne : débardeur (J3 = journée, T2 = tour du mercato), action, ligue et adversaire, échéance. Toute la ligne est le lien vers le bon écran.
- Textes d'action : ceux de `messages.managerLeagueCard.cue`. Échéance en `--game-alert-text` sous 3 heures.
- Résultat d'une journée : affiché 24 heures après l'arrivée des points, puis retiré.
- Rien à faire, ou pas de ligue Manager : pas de bloc, pas de titre.

| Aperçu | Cas |
|---|---|
| 1 | une action, nuit |
| 2 et 4 | cinq lignes dont trois affichées, nuit et clair |
| 3 | rien à faire |
| 5 | noms longs, clair |
