# Manager au back-office : règles et mercatos (maquette validée par Prince le 22 déc. 2026)

Référence visuelle de #1313 et #1314. Canevas : https://claude.ai/artifact/FDhUP1nd1v4ZEwNo8A1KWP. **À reproduire avec les composants et jetons du back-office, pas à copier.** Noms inventés.

## Règles (#1313), aperçus 1 à 4
- Quatre onglets : Règles, Cotes, Mercatos, Points. Cotes et Points ne changent pas.
- Sept blocs repliés, un seul ouvert à la fois, chacun avec son résumé et son bouton d'enregistrement : budget et équipe, alignement, mercato, points, bonus, prix proposé, compétitions éligibles.
- **Contrôle de cohérence** sur l'ensemble des règles (`isPlayableManagerRules`, plus le prix de l'équipe valide la moins chère du catalogue). Incohérent : bandeau rouge, raison en clair (aussi sous le bouton), enregistrement refusé par le serveur.
- **Alerte sans blocage** quand le catalogue ne suffit pas pour une ligue de 10 : pour chaque famille, nombre d'athlètes avec un prix divisé par le minimum par équipe (et par sexe).
- Avant d'enregistrer : tableau avant / après. Les ligues déjà créées gardent leurs règles. Historique.
- Les chiffres de l'écran (80, 500, 18 lanceurs) viennent de la préprod du 22 déc. : ils se calculent, ils ne s'écrivent pas dans le code.

## Mercatos (#1314), aperçus 5 à 9
- Onglet Mercatos : tours bloqués en tête, mercatos en cours, puis ligues en saison (3, puis « Voir plus »).
- **Bloqué** = fin du tour dépassée de plus de 5 minutes sans clôture (la tâche automatique passe chaque minute).
- « Relancer la clôture du tour » appelle la même fonction que la tâche automatique, pour cette ligue seulement ; relancer deux fois ne change rien ; Historique avec le nom de l'admin.
- Échec : tout est annulé dans la ligue, message clair et code à transmettre (jamais le texte brut de l'erreur).
- **Montants jamais montrés, ni le nombre d'enchères par joueur** pendant un tour : seulement « a enchéri », « pas encore enchéri », « mercato fini ». L'admin joue aussi. Le serveur n'envoie pas les montants à la page.
