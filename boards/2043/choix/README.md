# Choisir les jokers de sa ligue (maquette validée par Prince le 23 déc. 2026)

Référence visuelle de #2043 (ligues de pronos) et #2212 (Manager). Canevas : https://claude.ai/artifact/GXvjCyqc3dEqxg2Fc2Uoz4. **À reproduire avec les composants et jetons de l'app, pas à copier.** Données inventées. L'issue décide en cas d'écart.

| Écran | Fichier |
|---|---|
| 1. Créer une ligue de pronos, cartes repliées (état d'arrivée) | `PronosSimple` |
| 2. Cartes dépliées, sélection Classique | `Main` |
| 3. Sélection Chaos, clair | `PronosChaosClair` |
| 4. Sixième carte touchée : refus expliqué sur la carte | `PronosPlein` |
| 5. Ligue publique, 4 cartes fixes, clair | `PronosPublique` |
| 6. Avant de rejoindre | `RejoindrePronos` |
| 7. Changer avant le premier verrou, clair | `ModifierPronos` |
| 8. Créer une ligue Manager, sélection proposée | `Manager` |
| 9. Il manque une carte, clair | `ManagerClair` |
| 10. Ligue Manager publique | `ManagerPublique` |
| 11. Avant de rejoindre, Manager, clair | `RejoindreManager` |
| 12. Manager à 320 px | `Manager320` |

`apercu-1.png` à `apercu-3.png` montrent tous les écrans. `Main.dc.html` porte toute la logique, les autres lui passent des réglages. Seule la section « Les jokers de la ligue » change dans les pages de création.
