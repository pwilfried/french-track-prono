# Créer une ligue Manager : nombre de joueurs et format (maquette validée par Prince le 22 déc. 2026)

Référence visuelle de #2100. Canevas : https://claude.ai/artifact/1XJJRdnosabuW27Y8cfeCd (écrans 5 à 8). **À reproduire avec les composants et jetons de l'app, pas à copier.** Noms et compétitions inventés.

## Règles
- Le **créateur choisit le nombre de joueurs** : 4, 6, 8 ou 10. Puis les compétitions.
- **L'app choisit le format**, sans réglage. Avec N joueurs et J journées :
  - J ≥ 2 × (N − 1) : aller-retour ;
  - N − 1 ≤ J < 2 × (N − 1) : aller simple ;
  - J < N − 1 : lancement refusé, avec le nombre de compétitions qui manquent.
- Les journées en trop sont des **journées bonus** en fin de saison, comme aujourd'hui (points Manager, pas de duel).
- Le minimum de 6 compétitions disparaît : le minimum devient N − 1, soit 3 pour 4 joueurs.
- Le format est **annoncé au créateur avant le lancement** et aux joueurs avant de rejoindre. Il est recalculé si les compétitions changent ou si le mercato est repoussé, puis **figé au lancement**.
- Le nombre de joueurs reste modifiable avant le lancement, jamais sous le nombre d'inscrits.

| 9 journées | Format | Duels | Bonus |
|---|---|---|---|
| 4 joueurs | aller-retour | 6 | 3 |
| 6 joueurs | aller simple | 5 | 4 |
| 8 joueurs | aller simple | 7 | 2 |
| 10 joueurs | aller simple | 9 | 0 |

## Écrans (maquette)
- Création : « Nombre de joueurs » (4, 6, 8, 10) juste avant les compétitions. Tout le reste de l'écran ne change pas (nom, ligue publique, sélections rapides, filtres, liste par mois, jokers), même ce que la maquette ne dessine pas.
- Les trois cases deviennent « compétitions, format, bonus » : la case dorée donne « Aller simple », « Aller-retour » ou « Pas encore, il en manque 6 », en direct.
- Barre du bas : phrase du format, puis un conseil (« Ajoute 1 compétition pour un aller-retour »). Bouton bloqué tant qu'il manque des compétitions.
- Page de ligue avant le lancement : bloc du format visible de tous les membres. Si une compétition retirée fait changer le format, un message l'explique au créateur. Réglages du mercato, calendrier et invitation ne bougent pas.
- Le format est aussi annoncé avant de rejoindre (invitation et ligue publique), avec la même phrase.
- Partout ailleurs, « Aller » et « Retour » ne s'affichent qu'en aller-retour. #1459 (résultat du match aller) ne s'applique pas en aller simple.

