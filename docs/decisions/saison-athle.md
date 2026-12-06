# Saison d'athlé

Issue #1225, décisions du propriétaire du 29 novembre 2026. Ce document fixe les règles ; le code
suit (`src/domain/season.ts`, fonction SQL `season_of`).

## Règles

- **Une saison va d'octobre à septembre** : de la date de bascule à la veille de la même date
  l'année suivante. Une seule bascule pour tout le jeu, par défaut le **1er octobre**.
- **Bascule réglable** dans le back-office (« Trophées », section « Début de saison »), par les
  admins de l'app seulement : un jour réel de juillet à décembre. Le changement demande une
  confirmation et laisse une ligne dans l'Historique (« Début de saison modifié », avec la date
  d'avant et d'après).
- **Une compétition appartient à la saison de son dernier jour** (heure de Paris). Une compétition
  à cheval sur la bascule compte pour la nouvelle saison.
- **Nom** : « 2026-27 » (format `AAAA-AA`), produit par une seule fonction, `seasonName()`. En
  interne, une saison est connue par l'année de son été (2027 va du 1er octobre 2026 au
  30 septembre 2027) : c'est la valeur de `trophies.season`.
- **Ce qui suit la saison** : le classement général et ses clubs, « Ce soir » de tous les joueurs,
  les trophées (dont le Témoin d'or et la tâche quotidienne), les badges et les chiffres de saison
  du profil, le défi « Battez FrenchTrack » et l'avertissement de changement de barème.
- **Ce qui ne la suit pas** : le SB des athlètes reste sur l'année civile (règle de l'athlétisme).
- **Pas de cas particulier pour la première saison** : tout se calcule depuis la date. En prod, la
  première saison est 2026-27 ; en préprod, l'Ultimate Championship de septembre 2026 tombe en
  2025-26 et sert à voir une saison passée.
- **Reprise** : les trophées déjà attribués gardent leur saison ; la migration ne touche pas la
  table `trophies`.

## Saison affichée

Décision du propriétaire du 6 décembre 2026 : **tant que la nouvelle saison n'a aucun résultat,
l'app affiche la saison précédente** ; elle bascule seule sur la nouvelle saison au premier résultat
saisi. Une seule fonction du domaine la donne, `displayedSeason()` : la saison la plus récente qui a
au moins une épreuve avec un résultat officiel ; sans aucun résultat, la saison du jour. Une saison
après celle du jour n'est jamais affichée (compétition de test loin dans le futur).

- Le classement général et ses clubs, « Ce soir » de tous les joueurs, les badges et les chiffres
  de saison du profil l'utilisent.
- L'attribution d'un trophée reste liée à la saison de la compétition (`competitionSeason()`).
- Les tests de bout en bout qui comptent sur la saison affichée créent une compétition qui finit
  le jour même, avec un résultat (`enterResultToday`, `e2e/competitions.ts`) : la saison affichée
  est alors celle du jour, quelle que soit la date, même autour du 1er octobre.

## Ligues de pronos : une saison, un classement, la clôture (#1200)

Décisions du propriétaire des 23 et 29 novembre 2026 (règle de relance du 29 nov., 9 h 27). Code :
`src/domain/league-season.ts`, migration `20261206090000_league_seasons.sql`.

- **La ligue survit d'une saison à l'autre** (mêmes membres, nom, code, fil) ; **son classement
  repart à zéro chaque saison** : seules comptent les épreuves de ses compétitions de cette saison
  (règles habituelles : entrée de la compétition, familles, jokers). Saison montrée d'abord : celle
  de sa compétition pas encore finie la plus proche, sinon celle de la dernière
  (`currentLeagueSeason`).
- **Un seul classement par ligue et par saison** (`league_season_ranking(ligue, saison)`). Quand la
  saison est finie et que toutes les épreuves de ses compétitions de la saison sont calculées, la
  tâche quotidienne (`league-seasons`, 3 h 15 UTC) le fige une fois pour toutes dans
  `league_season_rankings` : un calcul refait ensuite ne le change pas, personne ne l'écrit.
  **Pas de clôture automatique** à la bascule.
- **Clôture** : l'admin de la ligue (son créateur) ou l'admin de l'app (`close_league`), jamais un
  membre, et seulement si aucune épreuve de la ligue n'est en cours (verrouillée, points pas encore
  là : FT062). Le classement de la saison est figé, les trophées sont tirés (la ligue est « finie »
  pour `admin_trophy_facts`), et la ligue passe en lecture seule (`leagues.closed_at`) : la base
  refuse prono de ligue, joker et arrivée (FT063), même par un appel direct.
- **Rouvrir** (clôturée dans la saison en cours, `reopen_league`) : la saison reprend avec ses
  points ; le classement figé et les trophées de la clôture sont retirés, puis redonnés à la
  prochaine clôture ou en fin de saison. **Relancer** (clôturée dans une saison finie, même
  fonction) : la nouvelle saison part de zéro, l'ancien classement reste figé. Ajouter une
  compétition à une ligue clôturée la rouvre ou la relance. Un classement figé d'une saison finie
  n'est jamais touché.
- **Trophées** : une étagère par saison ; une ligue est tirée pour chaque saison où elle a une
  compétition, avec seulement les compétitions et jokers de cette saison.
- Ligues de pronos seulement : les ligues Manager gardent leur fin de saison (`manager_honours`).
- L'écran (#1201) : sélecteur de saison (`?saison=`), podium final, bandeau « Ligue terminée », bouton de clôture / réouverture / relance de l'admin, carte « Nouvelle saison », groupe « Ligues terminées » de la liste. Le moment `season_end` du fil et la notification restent à faire.

## Manager

La saison d'une ligue Manager reste ses compétitions choisies. Les champs « Saison › Début / Fin »
du règlement Manager sont retirés (aucune règle ne les lisait ; les ligues déjà créées gardent leur
copie). La feuille des règles d'une ligue affiche la saison du jeu de sa dernière compétition
(« Saison 2026-27 »).
