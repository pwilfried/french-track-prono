# Page d'une compétition (maquette validée par Prince le 22 déc. 2026)

Référence visuelle de #2103. Canevas : https://claude.ai/artifact/1XJJRdnosabuW27Y8cfeCd (page « Page d'une compétition »). **À reproduire avec les composants et jetons de l'app, pas à copier.** Noms et résultats inventés.

## Écrans (maquette)
- **À venir ou en cours** : état, nom, lieu ; compte à rebours en grand sur la piste ; « Composer mon podium » ; « Voir les n épreuves » ; les 3 prochaines épreuves (`EventCard`, inchangée) ; ma place.
- **Pour tout le championnat** : les cartes du pentathlon et de Ma sélection, seulement si le jeu est ouvert ou terminé pour cette compétition. Sans jeu, ni cartes ni titre. Le code de ces cartes vient de #1833 et #2098 ; cette issue prépare l'emplacement.
- **Terminée** : ma place et mes points en tête, « Voir le classement », puis les 3 dernières épreuves avec mes points. Joueur qui n'a rien joué : pas de bandeau, juste les résultats.
- **Sans compte** : même page, bouton « Jouer gratuitement » vers la connexion avec retour ici ; pas de bloc de classement.

## Corrections de comportement
- Le compte à rebours et « Composer mon podium » visent la **première épreuve ouverte sans prono du joueur**. Tout est posé : le bouton devient « Voir mes pronos » et le compte à rebours reste sur la prochaine fermeture.
- « Ton rang général » est faux : le rang est calculé sur cette compétition (`competitionSlugs: [slug]`). Écrire « Ton classement sur cette compétition », et « Pas encore classé » tant qu'aucune finale n'a donné de points. Le lien ouvre le classement de cette compétition, pas le général.
- Moins d'une heure : minutes et secondes. Aucune épreuve publiée : « programme à venir », sans bouton.

