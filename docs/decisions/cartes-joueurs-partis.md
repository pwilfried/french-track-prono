# Carte d'un joueur parti avant le verrou (#3099)

Décision du propriétaire du 29 déc. 2026 (8 h 25), après la répétition de la v0.77 (#2851) : un
joueur perdait la moitié de ses points à cause d'un Sabotage posé par quelqu'un qui n'était plus
dans la ligue.

## La règle

- **La carte d'un joueur parti avant le verrou de la finale est annulée** : elle ne compte plus pour
  personne, et la cible n'en garde aucune trace (points, fil, notification). Le Sabotage suivant sur
  la même cible redevient le premier.
- **Parti** : il a quitté la ligue, il en a été retiré, il est suspendu sans date de fin, ou son
  compte est supprimé. Une suspension de 7 ou 30 jours ne change rien.
- **Quelles cartes** : celles qui touchent un autre joueur, donc Sabotage en ligue de pronos et Faux
  départ en Manager.
- **Un départ après le verrou ne change rien.** Une finale reportée après son verrou se verrouille à
  nouveau plus tard : c'est ce nouveau verrou qui compte.
- **S'il revient avant le verrou**, la carte ne se remet pas seule. Elle est dans sa main : il peut la
  rejouer, une fois, comme s'il ne l'avait pas posée. Une suspension sans fin levée ou annulée suit la
  même règle.

## Ce qui change

- Base (`20261229123099_cards_of_departed_players.sql`) : la ligne de la carte est supprimée au moment
  du départ (déclencheurs sur `league_memberships.left_at` et `profiles.blocked_at`) ou du report de
  la finale (`events.lock_at`), par `private.void_departed_cards()`. Une carte posée au même instant
  que le départ est refusée (42501) ou retirée.
- Pourquoi en base, et pas dans `sabotageOutcomes()` : classement, résultat, fil, trophées,
  notification et main du joueur lisent tous ces lignes, et la carte d'un joueur revenu ou suspendu
  après le verrou n'y est pas à distinguer.
- Un résultat déjà publié ne bouge pas : la migration ne retire que des cartes sur des finales encore
  ouvertes.
- Règles du jeu : une phrase dans le texte de Sabotage. Test : `departed_player_cards.test.sql`.

## Limite connue

Un compte supprimé **après** le verrou emporte sa carte, comme toutes ses données : au calcul suivant,
la cible retrouve ses points. Suivi dans #3140.
