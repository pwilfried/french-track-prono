# Archivage des compétitions et des ligues

Décision du propriétaire du 21 décembre 2026 (#1981). « Archiver » veut dire **ranger dans les
listes** : rien n'est effacé ni recalculé.

## Ligues (pronos et Manager)

- Les ligues en cours restent en haut de « Mes ligues ».
- Les ligues finies vont dans un groupe « Terminées (n) », **replié par défaut** : 5 ligues à
  l'ouverture, puis « Voir plus ».
- Une ligue de pronos est finie seulement quand son admin la **clôture** (règle inchangée ;
  « Rouvrir » et « Relancer » la sortent du groupe). Pas d'archivage automatique, pas de bouton
  « Masquer » par joueur.
- Une ligue Manager est finie quand sa saison est terminée (champion connu).
- Rejouer une ligue Manager avec les mêmes membres : plus tard, hors de ce milestone.

## Compétitions terminées

- Une saison à la fois, partout : page « Compétitions » et sélecteurs de compétition.
- La saison se choisit par un bouton qui ouvre une feuille (comme les classements, #1963), pas par
  des puces.
- La saison affichée au départ suit `displayedSeason()` (`docs/decisions/saison-athle.md`) : la
  saison précédente reste tant que la nouvelle n'a aucun résultat.
- 10 compétitions terminées, puis « Voir plus ».
- La recherche porte sur toutes les saisons et dit la saison de chaque résultat.

## Principes d'écran

Toujours paginer ou couper une liste, filtrer sobrement, peu de puces (`AGENTS.md`, « Penser
joueur », règle 8).

## Ce qui ne change pas

Points, rangs, classements figés (`league_season_rankings`), trophées, honneurs et badges. Les
rappels et notifications se traitent au milestone « Notifications repensées ».

## Sécurité

Aucune lecture ni écriture nouvelle : une ligue finie garde ses règles d'accès (membres seulement).
Si une migration devient nécessaire (paginer côté base), elle arrive avec ses tests pgTAP de droits.
