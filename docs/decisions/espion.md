# Espion : l'athlète le plus choisi, sans compte (#1643)

Décision du propriétaire du 14 déc. 2026 (20 h 21, Paris), sur l'issue #1643, vue par le
break-check de la v0.46 (#1497).

## Le problème

Avant, l'Espion rendait, par place, chaque athlète choisi et son nombre de pronos, plus le total
(#1493). Le seuil de 3 autres pronos et l'instantané figé au moment du jeu (#1518) ne suffisaient
pas, car des comptes exacts sur un petit groupe se soustraient :

- **Faux comptes ou complices** : une ligue {attaquant, 2 complices au podium connu, victime} ;
  les comptes moins ceux de l'attaquant et des complices = le podium de la victime.
- **Deux ligues** : L1 = {attaquant, X, Y, Z, victime}, L2 = {attaquant, X, Y, Z} ; l'Espion
  joué dans les deux sur la même épreuve : comptes(L1) − comptes(L2) = le podium de la victime.

En plus, le joueur lisait ces comptes directement dans sa ligne de `league_joker_plays.spy_trend`.

## La décision

- **Par place, seulement l'athlète le plus choisi, sans aucun compte** : ni nombre, ni part, ni
  tranche, ni total de pronos.
- **Égalité : rien pour cette place.** Départager (par exemple par identifiant) laisserait la
  différence entre deux ligues révéler un choix.
- Le seuil de 3 autres pronos de membres et le non-débit de la carte sous le seuil (FT075, #1518)
  restent, comme l'instantané figé au moment du jeu.
- Le prono de celui qui joue l'Espion compte, comme avant (« la tendance de la ligue »).

## Ce qui change

- Base (`20261214190000_spy_trend_leaders.sql`) : `private.spy_leaders` tire les meneurs des
  comptes ; `play_league_joker` ne garde que les meneurs dans `spy_trend` (les comptes ne sont plus
  stockés, ceux des Espions déjà joués sont remplacés) ; `league_spy_trend` rend `(place, athlete)`.
- Domaine : `spyLeaders` (`src/domain/consensus.ts`), même règle que la base, pour le fake.
- Carte « Tendance dans … » : un athlète par place, sans pourcentage ; le texte dit qu'il s'agit de
  l'athlète le plus choisi, sans les chiffres, et qu'une place à égalité n'apparaît pas.
- Test pgTAP `supabase/tests/spy_trend.test.sql` : les deux attaques ci-dessus ne rendent plus
  aucun choix de la victime.

## Limite connue

Tout résumé exact d'un petit groupe fuit quand le choix d'un membre fait basculer le résultat.
Un attaquant prêt à créer un faux compte par athlète de la liste de départ, chacun à une place
différente, fait de la victime l'unique athlète à 2 choix à chaque place, donc le meneur : il
retrouve son podium. Fermer ce cas demande de choisir qui compte (ancienneté dans la ligue, un
seul Espion par épreuve toutes ligues confondues…), piste écartée pour l'instant ; voir l'issue
de suivi citée dans la PR.
