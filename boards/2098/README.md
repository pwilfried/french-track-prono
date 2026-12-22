# Ma sélection (maquette validée par Prince le 22 déc. 2026)

Référence visuelle de #2098. Canevas : https://claude.ai/artifact/SUNrMHvsZA6jjQH3fzDwNA. **À reproduire avec les composants et jetons de l'app, pas à copier.** Noms et résultats inventés.

## Écrans (maquette)
- À 10 athlètes d'un sexe, l'app bloque ce sexe et garde 5 places à l'autre ; chaque choix s'enregistre seul.
- Liste : recherche par nom ou épreuve, famille, femmes ou hommes, puis « Voir plus ».
- Ami de ligue (après le verrou) : choix en commun et choix différents.
- Fin : part des points de la France, détail par athlète, points des Français non choisis.
- Back-office : noms collés, noms presque reconnus à confirmer, absents à créer ; publication bloquée tant qu'un nom est à vérifier.

## Règles
- **Ouverture** par l'admin, championnat par championnat, avec sa date de verrou (Pékin 2027 : avant l'annonce du 2 août).
- **15 athlètes** parmi tous les Français de l'app, dont **au moins 5 femmes et 5 hommes**. On choisit un athlète, pas une épreuve.
- **Verrou** : plus aucun changement ensuite, même en cas de blessure. Une sélection incomplète compte telle quelle.
- **À l'annonce** : 1 point par athlète vraiment sélectionné, +2 si le choix était rare (pris par moins de 10 % des joueurs, à partir de 50 participants).
- **Au championnat** : 8 points pour le 1er jusqu'à 1 pour le 8e, dans chaque finale individuelle. Les relais ne comptent pas.
- **Classement à part**, sans effet sur le général ni sur les ligues. Un trophée au vainqueur.
- **Réglables au back-office, rien en dur** : nombre d'athlètes, minimum par sexe, points de sélection, bonus et seuils du choix rare, barème des finales. Figés à la publication.
- **Vraie sélection** saisie au back-office en plusieurs vagues (annonce, puis compléments). Les sélectionnés absents de l'app sont signalés à l'admin.
- **« Le grand absent »** : l'athlète non retenu le plus choisi, un seul nom, avec son pourcentage, ton positif. Pas de commentaire libre, jamais de « pire choix ».
- Après le verrou, les 15 d'un joueur sont visibles des membres de ses ligues seulement.

## Classement (validé le 22 déc. 2026)
- S'ouvre sur tous les joueurs ; un menu permet de choisir une de ses ligues, places recalculées entre membres. Sans ligue, pas de menu. Aucun effet sur les points de ligue.
- Les 15 d'un joueur s'ouvrent depuis le classement d'une ligue seulement. **Le serveur vérifie l'appartenance à la ligue** avant de renvoyer son classement ou les 15 d'un membre.

## Carte sur l'accueil (validée le 22 déc. 2026, commune à #2098 et #1833)
- Une seule carte au nom du championnat, après « À jouer » et après le bloc Manager (#1988) s'il est là. Une ligne par jeu.
- Visible seulement s'il y a quelque chose à faire (sélection ou pentathlon ouvert et incomplet, avec le temps avant le verrou) ou un résultat de moins de 24 heures (annonce, fin du championnat). Sinon, pas de carte ni de titre.
- Une seule lecture groupée côté serveur, données du joueur connecté seulement. Maquette : `boards/2098/`, aperçus 11 à 14.
- La première des deux issues codée crée la carte, l'autre ajoute sa ligne.

Aperçus : 1 entrée sur la compétition, 2 composer, 3 complète, 4 ami de ligue, 5 annonce, 6 fin, 7 réglages, 8 vraie sélection, 9 et 10 classement, 11 à 14 carte sur l'accueil (le reste de l'accueil sert de décor).
