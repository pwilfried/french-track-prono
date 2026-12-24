# Annuler une épreuve, podium incomplet (maquette validée par Prince le 24 déc. 2026)

Référence visuelle de #2302 (écrans 1, 2, 3, 7, 8), #2383 (écrans 4, 5) et #2382 (écrans 6, 9). Canevas : https://claude.ai/artifact/EeZPBZQifR7vcGQroJCJbW. **À reproduire avec les composants et jetons de l'app, pas à copier.** Données inventées. L'issue décide en cas d'écart.

- **1. L'épreuve n'a pas eu lieu** : second bouton du bloc « Résultat », sous « Saisir la feuille ».
- **2. Annuler l'épreuve** : feuille par-dessus la page, motif obligatoire, effets chiffrés avant l'envoi, pas de page de confirmation. Une épreuve reportée ne s'annule pas : le bouton ouvre le changement d'heure.
- **3. Épreuve annulée** : « Rétablir l'épreuve » au même endroit, puis l'épreuve suivante. Aucun résultat accepté tant qu'elle est annulée.
- **4 et 5. Annuler le reste** : depuis la soirée, un seul motif pour toutes les finales sans résultat. Les finales corrigées gardent leurs points.
- **6. Podium incomplet** : avec un ou deux classés, les places attribuées comptent, la place vide ne rapporte rien, personne n'a le bonus du podium parfait. Aucun classé : l'épreuve s'annule.
- **7 à 9. Côté joueur** : « annulée » et son motif, joker rendu, place vide expliquée en une phrase.
- Des finales seulement : ni séries ni demi-finales.
- Sécurité : admin avec second facteur, droits et effets recalculés par la base, rien de l'écran n'est cru, tout est noté dans l'Historique.

`Main.dc.html` contient tout le parcours ; les autres fichiers le montrent dans un état donné (`*Clair` en clair, `*320` à 320 px). `Animal.dc.html` est le dessin de famille. Dans les aperçus PNG, les ronds blancs de l'écran 7 remplacent ce dessin : dans l'app, garder les dessins « Ma bande ».
