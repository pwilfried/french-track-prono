# Les nouveaux jokers (maquette validée par Prince le 23 déc. 2026)

Référence visuelle de #2214 (Deux en or, Témoin, Couloir réservé), #2215 (Lièvre, Triplé) et de l'activation d'un joker (#1312). Canevas : https://claude.ai/artifact/PAVX1qaE6GhaJwRubnA1a5. **À reproduire avec les composants et jetons de l'app (`JokerCard`, `JokerArt`), pas à copier.** Données inventées, points compris. L'issue décide en cas d'écart.

| Écran | Fichier |
|---|---|
| 1, 2. Les cinq cartes, sombre et clair | `Main`, `CartesClair` |
| 3, 4. Deux en or | `Poser`, `PoserDoubleClair` |
| 5. Témoin | `PoserTemoin` |
| 6, 7. Couloir réservé, avant et après le verrou | `PoserCouloir`, `Renvoi` |
| 8, 10. Lièvre, à 390 et 320 px | `PoserLievre`, `Poser320` |
| 9. Triplé, clair | `PoserTriple` |
| 11 à 13. Back-office : activer, vérifier, annuler | `Activer1` à `Activer3` |
| 14 à 16. Le créateur est prévenu : échange, ligue déjà commencée | `Arrivee`, `ArriveeClair`, `ArriveeTard` |
| 17, 18. Créer une ligue avec un nouveau joker, puis avec les 12 cartes | `Creer`, `CreerTout` |

Les dessins sont dans `Joker.dc.html` : `double_win`, `baton_pass`, `reserved_lane`, `pacemaker`, `treble`.
