# Programme depuis un PDF (maquette validée par Prince le 22 déc. 2026)

Référence visuelle de #2057. Canevas : https://claude.ai/artifact/Lwz6mRGbjyq4FVDmvLHsBK. **À reproduire avec les composants et jetons du back-office, pas à copier.** Données inventées.

- **Rien n'est créé avant la confirmation**, et « Créer » reste bloqué tant qu'il reste un point à régler : heure de la ville du stade, jour (si plusieurs jours), discipline inconnue, nom presque reconnu.
- **Heures** : le PDF donne l'heure du stade ; l'admin confirme la ville, l'app garde et affiche l'heure de Paris. Verrou 5 minutes avant par défaut, comme pour une épreuve ajoutée à la main.
- **Jour** : question posée seulement si la compétition dure plusieurs jours et que le PDF ne le dit pas. L'app propose la coupure là où les heures repartent en arrière ; « Couper ailleurs » la déplace.
- **Discipline inconnue** : « Ajouter » ouvre la fiche de discipline, déjà remplie ; « Ignorer l'épreuve » la laisse de côté, avec ses athlètes.
- **Meneurs d'allure** (PM, PACE) écartés, liste consultable.
- **Après création** : la compétition garde son état, brouillon ou publiée ; « Tout annuler » possible tant que personne n'a pronostiqué, et ne retire que les fiches créées par cet import et utilisées nulle part ailleurs.
- **PDF mis à jour** : nouveaux ajoutés, absents signalés et gardés par défaut (avec le nombre de podiums concernés), heure changée à confirmer. Une épreuve verrouillée ne change plus.
- **PDF sans texte** (scan) : rien n'est créé, l'app propose un autre PDF ou le texte collé.
- La liste des athlètes à créer reprend l'aperçu commun de l'import de meeting (`src/app/admin/unknown-athletes`, `boards/1318/`).

| Aperçu | Écran |
|---|---|
| 1 | compétition sans épreuve, clair |
| 2, 3 | aperçu : points à régler, puis tout réglé (clair) |
| 4 | une épreuve ouverte |
| 5 | programme créé, reste à faire, clair |
| 6 | nouvelle version du PDF, clair |
| 7 | PDF illisible |
