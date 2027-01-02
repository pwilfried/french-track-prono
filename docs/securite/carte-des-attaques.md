# Carte des attaques

Issue #2361, 1er janvier 2027. Tout ce qu'un visiteur, un joueur ou un admin peut ouvrir ou appeler, avec ce qui est
déjà testé et ce qui ne l'est pas. Les issues d'attaque de la v0.78 partent d'ici et y reportent leurs résultats.

**Le dépôt est public.** Une faille encore ouverte n'a ici que « faille suivie » et son numéro : jamais la façon de
s'en servir.

## Lire la carte

- **Tests** : les plus précis, trois au plus par ligne, pas la liste complète. `nom` est un fichier de `supabase/tests/`
  (fonctions, tables) ou de `e2e/` (pages, actions). « Journal 2367 » est une répétition jouée à la main
  (`docs/repetition/`), sans test gardé : elle ne vaut donc pas un « oui ».
- **Taille réelle ?** : testé avec une équipe, une ligue, un classement ou une liste pleins ? Pour un classement, au moins
  une page pleine ; pour une limite, le premier appel refusé.
- **Temps passé ?** : testé quand la compétition a commencé ou fini, le tour est clos, ou la saison d'après ?
- **« non »** veut dire qu'aucun test trouvé ne le montre, pas que l'app se trompe. **« s. o. »** (sans objet) : la question
  n'a pas de sens pour cette ligne.
- Un test qui avance l'heure d'une finale pour simuler le temps compte. Un test qui écrit un état que l'app ne produit
  jamais ne compte pas.
- **Manque** : ce qui reste à attaquer. « Non joué » : ni les issues de la v0.78 ni leur contrôle final ne l'ont attaqué, et aucune
  issue ne le suit. « Rien de connu » n'est pas une preuve.
- Les séries et les demies sont dans la carte pour leurs droits seulement : le jeu n'a que des finales.

Les colonnes viennent des phrases des tests et de leurs appels, relues ligne par ligne, pas d'une exécution test par test.
Une attaque qui contredit la carte la corrige.

## Tenir la carte à jour

`src/infra/attack-map.test.ts` (lancé par `npm run test:db`) compare les parties « Fonctions SQL » et « Tables et vues » à
la base : une fonction ouverte à `anon` ou `authenticated`, ou une table lisible, qui manque ici ou dont le droit a changé,
fait échouer. Une ligne dont la fonction a disparu aussi. Les pages, routes et actions ne sont pas comparées par un test :
qui en ajoute une ajoute sa ligne.

## Vue d'ensemble

| Partie | Lignes | Taille réelle : « non » | Temps passé : « non » |
|---|---|---|---|
| Pages | 121 | 68 | 9 |
| Routes | 10 | 2 | 2 |
| Actions serveur | 222 | 93 | 64 |
| Fonctions SQL | 383 | 147 | 38 |
| Tables et vues | 98 | 52 | 1 |

Ce que la carte montre :

1. **Les droits sont la partie la mieux tenue.** `function_rights.test.sql` et `intruder_back_office_writes.test.sql` lisent
   toute la base : aucune fonction ouverte aux visiteurs hors d'une liste, et chaque fonction réservée à l'admin refuse un
   joueur. Une nouvelle fonction `admin_*` y est soumise d'office.
2. **La taille réelle est le grand trou.** Les tests prouvent une ligue de 50, un classement de 900 joueurs, 1 600 athlètes et un
   mercato de 16 athlètes, et #2369 a joué une soirée de 500 joueurs. Presque tout le reste est testé avec deux à cinq joueurs.
3. **Le temps passé est bien tenu autour du verrou**, beaucoup moins après : ligue rouverte, saison suivante, mercato encore
   ouvert au changement de saison.
4. **Les actions serveur du back-office n'ont pas de test qui les appelle sans l'écran** : leur refus a été joué à la main
   (#2363) ; seul celui de la base est gardé par un test.

## Manques par issue

| Issue | À prendre en premier |
|---|---|
| #2362, lire ce qui est caché | fait, attaque par attaque : voir « Lire ce qui est caché » ci-dessous ; suivies : #3252, #3255, #3257, #3258, #3259, #3260 |
| #2363, compte et back-office | fait, attaque par attaque : voir « Prendre un compte ou entrer dans le back-office » ci-dessous ; repoussées, aucune faille ouverte |
| #2364, pronos et points | fait, attaque par attaque : voir « Gagner des points en trichant » ci-dessous ; suivies : #3265, #3266, #3267 |
| #2365, Manager | fait, attaque par attaque : voir « Tricher au Manager » ci-dessous ; suivies : #3270 à #3275 |
| #2366, plusieurs comptes | fait, attaque par attaque : voir « Jouer à plusieurs comptes » ci-dessous ; suivies : #3278 à #3283 |
| #2369, soirée pleine | fait, palier par palier : voir « Une soirée pleine » ci-dessous ; suivies : #3286 à #3290. Le reste des « taille réelle » n'a pas été joué |
| #2370, préprod | fait, en lecture seule : voir « Hors de la carte ». Aucun compte factice (décision du propriétaire du 1er janv. 2027) : pare-feu, cookies, e-mails, `/api/public-cache`, `/auth/demo-return` et joueurs de démo non joués |
| #2372, contrôle final | fait pour les croisements, enchaînés : voir « Attaques combinées » ci-dessous ; suivies : #3294, #3295, et #3283 et #3068 complétées. **Pas joué** : les lignes marquées « non joué » plus bas (surtout la taille réelle des listes, et les actions à l'écran après coup) |

## Lire ce qui est caché

Résultat de chaque attaque de #2362 : base locale, appel direct à l'API ou à la base, jamais par l'écran. Joué sans compte, en
inconnu, en joueur parti, exclu ou remplacé, puis en membre resté, qui lit ce que les autres ne lisent pas : un zéro est donc
un refus.

| Attaque | Résultat |
|---|---|
| Lire un prono, un joker, une enchère, un brouillon ou un alignement avant l'heure | repoussée : `intruder_manager_reads`, `prediction_rules`, `league_jokers` |
| Lire une ligue de pronos en ancien membre, membre exclu ou inconnu | repoussée : `intruder_hidden_reads`, `league_departures` |
| Lire une ligue Manager par son adresse, en joueur remplacé, parti ou inconnu | repoussée, sur toutes les tables et 15 appels de fonction : `intruder_manager_reads` |
| Deviner des codes à la chaîne | repoussée pour les ligues de pronos ; faille suivie #3252 pour les ligues Manager |
| Savoir qu'un joueur est dans une ligue privée | faille suivie #3257 |
| Consensus, jokers et équipes express avant le verrou, déduits sans les lire | `event_consensus` refuse ; faille suivie #3255 |
| Classements et messages d'erreur | repoussée : une ligue Manager privée et une ligue inconnue donnent la même réponse |
| Notifications | faille suivie #3258 ; Sabotage, chambrage et changement d'admin ne visent que les membres présents (code lu) |
| Cartes à partager | repoussée : 401 sans compte, toujours la carte du joueur connecté, jamais gardée en cache (`e2e/season-card`, `e2e/evening-card`) ; visuels stories : `e2e/story-attacks` |
| Cache public | repoussée : lu avec le client sans session, aucune donnée personnelle (code lu) |
| Compétition en brouillon, par la participation des athlètes | repoussée : `draft_competition_functions` |
| Retrouver un e-mail | aucune table ne le donne à un joueur ; faille suivie #3260 |
| Retrouver un compte bloqué | colonne fermée (`profile_columns`) ; faille suivie #3259 |
| Retrouver un joueur supprimé | repoussée : plus de profil, de podium ni de points (`delete_account`) |

## Prendre un compte ou entrer dans le back-office

Résultat de chaque attaque de #2363 : base locale, appel direct à l'API ou à la base, jamais par l'écran. Aucune faille :
toutes repoussées.

| Attaque | Résultat |
|---|---|
| Ouvrir une action ou une lecture du back-office sans être admin | repoussée : la base refuse chaque fonction réservée à l'admin (42501), la liste tirée de `pg_proc` (`intruder_back_office_writes`, `function_rights`) ; la couche `adminOnly()` renvoie 404 (joué à la main sur chaque action du manifeste) |
| La même en admin sans second facteur (session `aal1`, ou jeton sans `aal`) | repoussée : `is_admin()` reste faux hors `aal2`, même refus qu'un joueur (`intruder_back_office_writes`, `admin_role`) ; l'écran renvoie vers `/admin/securite` |
| Se donner les droits d'admin (`is_admin`, `is_owner`) par l'API | repoussée : `protect_admin_flag` (« is_admin can only be set from SQL »), RLS sur `is_owner` (`admin_role`, `profile_columns`) |
| Agir avec l'identifiant d'un autre joueur (en-tête de session forgé, écrire sa ligne) | repoussée : l'en-tête `x-ftp-session` est retiré sur un POST (`proxy.test.ts`) ; la RLS refuse d'écrire le profil d'un autre |
| Rejouer un lien de connexion déjà utilisé, ou après 10 min, ou après un nouveau | repoussée : `e2e/install-attacks` (« works once… », « no longer works after 10 minutes ») |
| Rejouer un jeton d'une session fermée sur une écriture | suppression du compte, changement d'adresse et notifications fermés tout de suite (`admin_sign_out_player`) ; le reste, fenêtre d'une heure au plus, risque accepté par Prince (voir « Croisements ») |
| Détourner la redirection après connexion vers un autre site | repoussée : `safeRedirectPath` (`redirect.test.ts`), `e2e/next-address-attacks`, `e2e/install-attacks`, `/auth/callback` |
| Glisser du code dans un texte libre (pseudo, nom de ligue, suggestion), vu côté joueur, back-office, notification, image partagée | repoussée par construction : React échappe tout le JSX ; les cartes à partager tracent le pseudo en texte satori (des glyphes, jamais exécuté) ; les notifications sont du texte remis à l'OS ; aucun `dangerouslySetInnerHTML` ne porte un texte de joueur (code lu) ; caractères invisibles et sosies : #1762, #2975 |

## Gagner des points en trichant

Résultat de chaque attaque de #2364 : base locale, appel direct à la base, jamais par l'écran.

| Attaque | Résultat |
|---|---|
| Poser, changer ou retirer un podium à la seconde du verrou ou après le départ | repoussée, comme le choix des ligues et les cartes : `cheater_predictions`, `prediction_rules` |
| Horloge de téléphone fausse | repoussée : seule l'heure de la base décide (`enforce_prediction_lock`) ; le compte à rebours affiché, lui, suit le téléphone (anomalie suivie #2973) |
| Envoyer pendant que l'admin change l'heure | repoussée : l'admin attend le podium en cours d'écriture, puis plus rien n'entre (`cheater_lock_race`) ; dans l'autre ordre, un podium envoyé pendant les quelques millisecondes où l'admin enregistre passe encore, sans avantage : personne ne connaît alors la nouvelle heure |
| Podium impossible : même athlète trois fois, podium vide, athlète d'une autre finale ou non engagé, brouillon | repoussée : `cheater_predictions`, `prediction_rules`, `other_athlete`, `draft_competitions` |
| Déplacer un podium vers une autre finale, écrire ses points | repoussée : `prediction_columns`, `cheater_predictions` |
| Même joker deux fois : deux onglets, envoi répété | repoussée pour Sabotage et Chrono (`restored_sabotage_race`) |
| Même joker deux fois : podium retiré puis reposé, ligue quittée puis rejointe | repoussée : `cheater_predictions` |
| Même joker deux fois : deux ligues | permis : une main par ligue, et la carte ne compte que dans la sienne (`league_jokers`) |
| Même joker deux fois : par le créateur de la ligue | faille suivie #3266 |
| Même joker deux fois : carte rendue, puis résultat complété | anomalie suivie #3265 |
| Joker et changement de saison | une carte jouée reste jouée ; nouvelle main prévue par #2327 ; Miroir et totaux sur deux saisons : anomalie suivie #3267 |
| Quitter ou rejoindre une ligue au bon moment | repoussée : seules comptent les finales verrouillées en étant membre ; un joueur retiré n'y gagne rien par un appel direct (`cheater_predictions`, `league_joining`) |
| Jokers, correction, disqualification, ex æquo et recalcul | le total reste le même, recalculé dans un autre ordre : `cheater-points.use-cases.test.ts`, `cheater_predictions` ; restent #2554, #3069 et #3265 |
| Dépasser le maximum de points | repoussée : 300 soirées au hasard, 80 actions au plus par soirée, jamais au-dessus du maximum d'un podium, d'une carte ou d'une ligue (`src/infra/cheater-points.use-cases.test.ts`, sur le calcul de l'app et le faux dépôt de jokers) ; le vainqueur y a toujours une marque, à cause de #3265 |
| Pentathlon et « Ma sélection » au changement de saison | repoussée : ni réponse ni choix rouverts, trophée dans une seule saison (`pentathlon_ranking`, `national_team_ranking`) |

## Tricher au Manager

Résultat de chaque attaque de #2365 : base locale, appel direct à la base, jamais par l'écran. Après chacune, les crédits et les
athlètes de la ligue sont recomptés : personne au-dessus de son budget, chaque athlète dans une seule équipe.

| Attaque | Résultat |
|---|---|
| Enchérir un montant négatif, nul, énorme, à virgule ou sous le prix | repoussée : `cheater_manager_league`, `manager_bids` |
| Dépasser son budget : enchères ensemble, deux onglets, brouillon validé pendant qu'on l'écrit | repoussée : `cheater_manager_race`, `cheater_manager_league` |
| Dépasser la taille d'équipe | pas de taille maximum (règle du jeu) ; maximum par sexe d'une famille : anomalie suivie #3274 |
| Connaître l'enchère d'un rival avant la clôture | repoussée : `intruder_manager_reads`, `manager_bids` |
| Enchérir pendant ou après la clôture du tour | repoussée : l'offre attend, puis l'athlète est déjà attribué (`cheater_manager_race`) ; après l'heure, FT020 (`manager_open_ended_mercato`) |
| Clore un tour trop tôt ou le bloquer | repoussée : il se clôt tôt seulement si tous ont fini, sinon à son heure, au plus tard à la date limite (`manager_round_finish`, `manager_open_ended_mercato`) |
| Profiter d'un prix, d'une règle ou d'une saison changés pendant le mercato | repoussée : l'offre posée garde son montant, la ligue garde ses règles (`cheater_manager_league`) |
| Changer son alignement après le départ, aligner l'athlète d'un autre ou deux fois le même | repoussée : `cheater_manager_league`, `manager_lineups` |
| Aligner un athlète qu'on vient de rendre | faille suivie #3271 |
| Jouer deux fois une carte : deux onglets, deux journées | repoussée : `cheater_manager_race`, `manager_jokers` |
| Signer deux « Transfert express », ou le même athlète libre à deux | repoussée : `cheater_manager_race` |
| « Transfert express » pendant une compétition ou après la saison | faille suivie #3270 |
| Quitter la ligue, être remplacé, retiré ou supprimer son compte en plein mercato | rien de perdu ni de doublé : le remplaçant reprend athlètes, crédits dépensés et offres ; les athlètes d'un joueur parti sont remis en vente (`cheater_manager_league`, `cheater_manager_race`) ; restent les blocages suivis #3124 |
| Une saison entière, athlète par athlète : bonus, cartes, capitaine, remplaçants, forfaits | points identiques au calcul à part, aussi après une correction en fin de saison (`src/infra/cheater-manager-season.use-cases.test.ts` : 300 saisons au hasard, sans recalcul ; une par la base jusqu'au palmarès, corrigée après la fin) ; restent #3272, #3273, #3275 |
| Joker Espion et cartes du choix « Chaos » (ligues de pronos) | voir « Gagner des points en trichant » : les neuf cartes y sont |
| Manager express : budget, athlète hors liste ou deux fois, équipe après le verrou, deux onglets | repoussée : `manager_express_teams`, `break_check_v066`, `manager_express_lock_moves`, `cheater_manager_race` |
| Manager express : enchères, cartes, remplacement | sans objet : ce jeu n'en a pas |

## Jouer à plusieurs comptes

Résultat de chaque attaque de #2366 : base locale, appel direct à la base, ou calcul de l'app, jamais par l'écran. Un compte
par personne est la règle (conditions d'utilisation) ; un compte de plus ne demande qu'une adresse e-mail. Ce que chaque triche
rapporte et coûte, et la proposition à trancher par Prince, sont dans les issues suivies et le bilan de #2366. Le cas de l'Espion
reste à #1647.

| Attaque | Résultat |
|---|---|
| Faire monter ses points au général avec d'autres comptes | repoussée : un podium vaut ce qu'il vaut, quoi que posent les autres (`src/infra/cheater-accomplices.use-cases.test.ts`), sauf le coup de flair : anomalie suivie #3279 |
| Couvrir plusieurs podiums dans la même ligue | possible : chaque compte a sa propre ligne, rien ne s'additionne, mais plusieurs comptes ont plusieurs chances ; à trancher par Prince, #3278 |
| Gagner un trophée dans une ligue de faux comptes | anomalie suivie #3280 |
| Gagner un badge | aucun lien avec les autres comptes, sauf Flair (#3279) ; faille suivie #2678 |
| Faire classer un club avec des comptes sans point | repoussée : ils ne comptent ni dans le minimum ni dans la moyenne (`cheater_accomplices`) |
| Faire baisser un club rival | anomalie suivie #3282 |
| Peser sur un sondage | possible : un vote par compte (`community`), aucun point en jeu ; à trancher par Prince (#2372) |
| Signaler à plusieurs un joueur ou une ligue | repoussée : rien ne change sans l'admin, chaque compte compte une fois (`cheater_accomplices`, `report_queue`) ; faille suivie #2693 |
| Sabotages de plusieurs complices sur le même joueur | un seul compte par finale (`src/domain/league-jokers.test.ts`) ; sur des finales différentes, permis, et jamais dans une ligue publique |
| Faire entrer ou revenir un compte après la dernière finale | repoussée, même avec un nouveau code (`cheater_accomplices`, `league_seasons`) |
| Mercato : faire payer un rival plus que son offre, ou vider son budget | repoussée : il ne paie que sa propre offre gagnante (`cheater_manager_accomplices`) |
| Mercato : donner au tricheur un athlète, des crédits ou une équipe | repoussée par appel direct (`cheater_manager_accomplices`) |
| Mercato : faire passer un athlète par un complice | faille suivie #3283 |
| Donner un duel | possible : au plus les duels contre le complice ; les points des rivaux dans leurs duels ne bougent pas (`src/infra/cheater-accomplices.use-cases.test.ts`) ; anomalie suivie #3281 |
| Ce que le back-office voit | les mêmes podiums à la même minute, dans une ligue de pronos (`podium_flags`) ; le reste : anomalies suivies #3278, #3281 ; date de création du compte : faille suivie #1464 |
| Exclure les comptes après le tirage des trophées | le podium est refait, sans doublon (`cheater_accomplices`) ; pas dans une ligue Manager : #3281 |

## Une soirée pleine

Résultat de #2369 : base locale, par l'API, avec les lectures et écritures de l'app et les vraies limites de temps de chaque
rôle ; les pages elles-mêmes, seulement pour une ligue pleine. Rejouable : `npm run rehearsal -- evening`
(`docs/repetition/2369.md`, temps mesurés). Ce n'est pas un test de la CI : les lignes concernées disent « joué ».

| Attaque | Résultat |
|---|---|
| Envoyer un prono au moment du verrou, tous ensemble | repoussée à 100 et 500 joueurs (les jokers, eux, sont partis avant) : rien d'écrit après le verrou, rien de perdu ni de doublé |
| Entrer à plusieurs dans une ligue presque pleine | repoussée : 50 membres, jamais 51 (aussi `league_join_race`, `e2e/full-league`) |
| Lire les classements pendant la saisie et la correction d'un résultat | points justes à la fin, au général, en ligue et par club ; lectures lentes ou sans réponse à 500 : anomalies suivies #3287, #3289 |
| Valider 16 athlètes tous en même temps, puis enchérir jusqu'à la dernière seconde | repoussée : aucun crédit ni athlète perdu ou doublé, chaque offre à l'heure compte ; catalogue lent : anomalie suivie #3288 |
| Dépasser 1 000 joueurs sur une finale, une soirée ou une ligue | anomalie suivie #3286 |
| Remplir une ligue à 50 et l'ouvrir à 390 et 320 px | rien ne sort de l'écran (`e2e/full-league`) ; listes sans fin : anomalie suivie #3290 |

## Attaques combinées

Résultat de #2372 : les attaques des parties ci-dessus, enchaînées. Base locale, appel direct à la base, jamais par l'écran.

| Enchaînement | Résultat |
|---|---|
| Ligue de 50 : tous posent « Double », la finale est annulée, la moitié rejoue la carte, un compte part et revient, la finale est rétablie | repoussée : une carte chacun, jamais deux (`combined_attacks_league`) |
| Un compte rejoint le club rival, le résultat est corrigé deux fois, le compte est exclu puis supprimé | repoussée : club, famille et général suivent chaque étape, personne d'autre ne bouge (`combined_attacks_league`) |
| Après la soirée, l'admin annule, supprime, rouvre, change le barème, la discipline ou une carte | refusé, ou sans effet sur la soirée jouée (`combined_attacks_league`) |
| Sabotage rendu et rejoué, puis le premier Sabotage disparaît ou la finale est reportée | anomalie suivie #3294 |
| Comptes exclus d'une ligue après un Sabotage | anomalie suivie #3295 |
| Trois poses de la même carte ensemble, sur trois finales | repoussée pour Sabotage et Chrono, dix fois sur dix (joué ; deux onglets : `restored_sabotage_race`) |
| Manager à dix : l'équipe passe à un second compte puis revient, pour rejouer une carte ou le « Transfert express » | repoussée : une équipe, un budget, une main (`combined_attacks_manager`) |
| Manager à dix : alignements oubliés reportés, compte supprimé entre deux journées, résultat corrigé | repoussée : dix reports, une seule fois ; la journée jouée ne bouge pas (`combined_attacks_manager`) |
| Complice, suppression de compte et « Transfert express » | faille suivie #3283 |
| Programme de 36 finales et 96 athlètes créés, importé deux fois, pronostiqué, puis annulé | repoussée : refusé en double, rien ne part tant qu'un prono existe, tout part ensuite (`combined_attacks_program`) |
| Deux admins envoient la feuille d'une même finale au même instant | anomalie suivie #3068 |

## Croisements

Les endroits où deux fonctions se rencontrent. « Testé » cite le test qui joue les deux ensemble.

### Pronos, résultats et jokers

| Croisement | Testé | Manque |
|---|---|---|
| Joker de ligue et finale annulée, puis rétablie | `cancel_event`, `restored_sabotage`, `restored_sabotage_race`, `break_check_v073`, `combined_attacks_league` (50 membres) | anomalie suivie #3294 |
| Joker de ligue et correction d'un résultat | `cheater-points.use-cases.test.ts` (les neuf cartes, avec disqualification et ex æquo), `cheater_predictions` | anomalies suivies #3069, #3265 |
| Joker de ligue et départ avant ou après le verrou, puis retour | `departed_player_cards`, `league_departures`, `cheater_predictions` (départ, retour, correction) | rien de connu |
| Sabotage et suppression du compte de la cible ou de l'auteur | `chaotic_player`, `departed_player_cards` | anomalies suivies #3140, #3294 |
| Joker et changement de saison | joué (journal 2932 et #2364) : une carte jouée reste jouée | nouvelle main prévue par #2327 ; anomalie suivie #3267 |
| Joker coupé partout et finale rouverte | `joker_stop_reopened` | rien de connu |
| Joker de ligue, double appui et deux onglets | `restored_sabotage_race` (Sabotage et Chrono), joué (journal 2367) | rien de connu ; #2785 à fermer |
| Résultat saisi avant le verrou et prono en cours | `result_locks_event`, `e2e/result-before-lock` | rien de connu |
| Heure de la finale changée et prono en cours | `cheater_lock_race` (au même instant), `event_edit_keeps_lock`, `event_settings_locked`, `break_check_v0772` | anomalie suivie #3066 |
| Liste en cache public et verrou passé | `e2e/public-cache` | rien de connu |
| Forfait et prono déjà posé | `withdrawn_athlete`, `break_check_v0775`, `podium_gaps` | anomalie suivie #3144 |
| Forfait et nouvel import du programme | `import_withdrawn`, `break_check_v0775` | rien de connu |
| Programme annulé et finale déjà pronostiquée ou verrouillée | `program_import_undo_race`, `program_import_undo_locked`, `program_import_undo_break`, `combined_attacks_program` (36 finales) | rien de connu |
| Barème changé et compétition commencée | `competition_scale`, `scale_first_lock`, `scale_late_first_lock` | rien de connu |
| Recalcul et compte supprimé | `scores_deleted_account_race` | anomalie suivie #2968 |
| Fusion de deux athlètes et pronos, résultats, équipes | `athlete_merge`, `break_check_v0775`, `merged_duplicate_records` | anomalies suivies #2871, #2963, #3065 |
| Résultat corrigé et records de l'athlète | `corrected_result_records`, `record_gap_reopened`, `record_read_unlink_race` | anomalie suivie #2777 |
| Deux admins sur la même finale | `result_sheet` (corrections à la suite) | anomalie suivie #3068 |

### Ligues

| Croisement | Testé | Manque |
|---|---|---|
| Ligue pleine et deux arrivées au même instant | `league_join_race`, `e2e/full-league` | anomalie suivie #3290 |
| Ligue pleine, départ et retour | `league_departures`, `league_join_race` | rien de connu |
| Arrivée en cours de saison et points déjà comptés | `league_joining`, `cheater_predictions`, `e2e/league-member-points` | rien de connu |
| Départ et classement, fil, réactions | `league_departures`, `intruder_hidden_reads` | anomalie suivie #3088 |
| Clôture et finale en cours, arrivée, joker | `league_seasons` | anomalie suivie #2554 |
| Créateur qui part, supprime son compte ou est suspendu | `delete_account`, `chaotic_player`, `league_admin` | anomalie suivie #2958 |
| Statut officiel et créateur de la ligue | `official_league_creator`, `league_official_switch` | faille suivie #2694 |
| Exclusion d'un classement et saison figée, fil, trophées | `ranking_exclusions`, `ranking_exclusion_reads`, `cheater_accomplices` (après le tirage des trophées), `combined_attacks_league` (puis résultat corrigé) | anomalies suivies #3281, #3295 |
| Suspension et ligue, réaction, joker, enchère | `player_sanctions`, `break_check_v071`, `chaotic_player` | anomalie suivie #2656 |
| Annulation dans l'historique et changement plus récent | `break_check_v0711`, `report_queue`, `league_official_switch` | rien de connu |

### Manager

| Croisement | Testé | Manque |
|---|---|---|
| Départ ou suppression de compte et mercato ouvert | `manager_mercato_departure`, `cheater_manager_league`, `cheater_manager_race` (crédits et athlètes recomptés) | anomalie suivie #3124 ; faille suivie #3283 |
| Départ et duels joués ou à jouer | `manager_player_left`, `manager_creator_deleted`, `break_check_v0771` | anomalie suivie #3124 |
| Remplacement et alignement déjà validé | `manager_replacement`, `manager_replacement_refusal`, `break_check_v063` | rien de connu |
| Enchère et fin du tour au même instant | `cheater_manager_race`, `manager_round_finish` | joué dans 50 ligues de dix, à la dernière seconde (journal 2369) |
| Brouillon et catalogue changé avant la validation | `manager_bid_drafts` ; prix changé pendant le mercato : `cheater_manager_league` | rien de connu |
| Mercato ouvert et changement de saison | `cheater_manager_league` : la saison change le jour même, rien ne bouge dans la ligue | rien de connu |
| Compétition annulée et alignement ou carte posés | `cancel_event` (effets comptés), joué (journal 2851) | anomalie suivie #2957 |
| Compétition supprimée et saison en cours | aucun trouvé | anomalie suivie #2960 |
| Compétition reportée et journée | joué (journal 2853) | anomalie suivie #2956 |
| Résultat corrigé et duel en cours | `result_sheet`, `manager_scores`, `cheater-manager-season.use-cases.test.ts` (capitaine, remplaçant et carte) | anomalies suivies #3272, #3273 |
| Résultat corrigé et saison finie | `manager_honours_corrected`, `cheater-manager-season.use-cases.test.ts` | anomalie suivie #3275 |
| « Transfert express » et alignement envoyé au même instant | joué (#2365) | faille suivie #3271 |
| « Transfert express » et compétition en cours | `manager_scout_express_transfer` (avant le premier score) | faille suivie #3270 |
| Coaching et athlète absent ou déjà parti | `manager_jokers` | anomalie suivie #3002 |
| Joker coupé partout et journée rouverte | `joker_stop_reopened`, `joker_emergency_stop` | rien de connu |
| Alignement reporté et alignement validé trop tard | `manager_lineup_carry_over`, `combined_attacks_manager` (10 participants) | rien de connu |
| Équipe express et forfait, heure avancée, épreuve supprimée | `manager_express_keeps_rows`, `manager_express_lock_moves`, `manager_express_withdrawal_undone` | anomalie suivie #3024 |

### Jeux du championnat, saison et notifications

| Croisement | Testé | Manque |
|---|---|---|
| « Ma sélection » et championnat avancé ou retardé | `national_team_lock_follows`, `national_team_publish_race` | rien de connu |
| Pentathlon et première finale déplacée | `pentathlon_questions` | rien de connu |
| Pentathlon, « Ma sélection » et changement de saison | `pentathlon_ranking`, `national_team_ranking` : le jeu et son trophée suivent la compétition, une seule fois | rien de connu |
| Début de saison déplacé et classements, trophées | `season`, `chaotic_player` | rien de connu |
| Finale de brouillon et classements, records, FrenchTrack | `draft_competition_rankings`, `draft_competition_results`, `draft_frenchtrack_consensus` | rien de connu |
| Limite de trois notifications par jour et envoi du back-office | `push_daily_cap`, `break_check_v061` | faille suivie #1974 |
| Session fermée par l'admin et jeton encore valable | `admin_sign_out_player` | risque accepté (#2363) : seules suppression du compte, changement d'adresse et notifications ferment tout de suite (`require_live_session`, testé) ; les autres écritures acceptent la fenêtre d'une heure au plus, dite dans la confirmation (`docs/decisions/profils.md`) |

## Hors de la carte

- **Connexion** : l'inscription, les codes et les liens passent par Supabase Auth, pas par nos fonctions. Déjà joué :
  `e2e/install-attacks`, `e2e/next-address-attacks`, `hostile-address.contract`. Rien n'a été rejoué en préprod (#2370).
- **Ce que seul l'hébergement montre** (#2370, préprod, en lecture seule, 1er janvier 2027) : les droits de la base sont ceux
  de cette carte ; les en-têtes de sécurité de `/` sont posés ; le code envoyé au navigateur ne contient aucun secret.
  Pare-feu, cookies et e-mails réels : non joués.
- **Tâches planifiées et fonction `push-notifications`** : aucun joueur ne les appelle ; `cron_jobs`, `push_cron`.
- **Stockage de fichiers et temps réel** : non utilisés, aucun espace de fichiers ni table publiée en local. Pas confirmé en
  préprod.

## Pages

### Visiteur et connexion

| Page | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `/` | tous | `home`, `home-championship`, `photo-finish` | non | oui : `evening-card`, `manager-home-todo` | taille réelle : non joué ; anomalie suivie #3089 |
| `/connexion` | tous | `sign-up`, `profile-edit`, `install-attacks`, `next-address-attacks` | s. o. | oui : `install-attacks` | faille suivie #1469, #1707, #3260 |
| `/bienvenue` | connecté sans profil | `sign-up`, `next-address-attacks`, `welcome-tour` | s. o. | s. o. | rien de connu |
| `/visite` | connecté | `welcome-tour`, `next-address-attacks`, `install-attacks` | s. o. | s. o. | rien de connu |
| `/nouvelles-regles` | connecté | `consent`, `next-address-attacks` | s. o. | oui : `consent` | faille suivie #2311 |
| `/au-revoir` | tous | `delete-account` | s. o. | s. o. | rien de connu |
| `/installer` | tous | `install`, `install-attacks` | s. o. | s. o. | rien de connu |
| `/regles` | tous | `rules`, `rules-sheet`, `joker-values` | s. o. | s. o. | anomalie suivie #3216 |
| `/regles/manager` | tous | `rules`, `joker-values` | s. o. | s. o. | rien de connu |
| `/conditions-utilisation` | tous | `legal` | s. o. | s. o. | rien de connu |
| `/confidentialite` | tous | `legal` | s. o. | s. o. | rien de connu |
| `/mentions-legales` | tous | `legal` | s. o. | s. o. | rien de connu |
| `/rejoindre/[code]` | tous ; entrer : connecté | `leagues`, `league-joker-choice` | oui : `full-league` | oui : `leagues` | rien de connu |

### Compétitions, finales et athlètes

| Page | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `/competitions` | tous | `competitions-tab`, `admin-competition-filters`, `events-my-leagues` | non | oui : `competitions-tab` | taille réelle : non joué ; anomalie suivie #3055 |
| `/competitions/[slug]` | tous ; brouillon : admin | `competition-page`, `rounds` | non | oui : `competition-page` | taille réelle : non joué |
| `/competitions/[slug]/pentathlon` | connecté | `pentathlon` | s. o. | oui : `pentathlon` | rien de connu |
| `/competitions/[slug]/pentathlon/classement` | connecté, après le verrou | `pentathlon` | non | oui : `pentathlon` | taille réelle : non joué |
| `/competitions/[slug]/selection` | connecté | `national-team`, `national-selection` | s. o. | oui : `national-team` | rien de connu |
| `/competitions/[slug]/selection/classement` | connecté, après le verrou | `national-team-ranking` | non | oui : `national-team-ranking` | taille réelle : non joué |
| `/competitions/[slug]/selection/classement/[ligue]/[joueur]` | membre de la même ligue, après le verrou | `national-team-ranking` | s. o. | oui : `national-team-ranking` | rien de connu |
| `/epreuves/[slug]` | tous ; pronostiquer : connecté | `prediction`, `final-result`, `reveal`, `chaotic-player` | non | oui : `final-result`, `reveal`, `result-before-lock` | taille réelle : non joué ; faille suivie #1463 |
| `/athletes` | tous | `athletes-list` | non | s. o. | taille réelle : non joué |
| `/athletes/[slug]` | tous | `athlete`, `athlete-from-picker` | s. o. | s. o. | rien de connu |

### Classement, pronos et communauté

| Page | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `/classement` | tous ; ses ligues : connecté | `general-ranking`, `ranking-attacks`, `ranking-seasons`, `club-ranking`, `family-ranking` | oui : `general-ranking` | oui : `ranking-seasons` | rien de connu |
| `/classement/frenchtrack` | connecté | `frenchtrack-challenge` | non | oui : `frenchtrack-challenge` | taille réelle : non joué |
| `/communaute` | connecté | `community`, `game-moments` | non | oui : `game-moments` | taille réelle : non joué |
| `/mes-pronos` | connecté | `my-predictions`, `league-predict` | non | oui : `my-predictions` | taille réelle : non joué |
| `/mes-points` | tous (renvoie vers « Mes pronos ») | `my-predictions` | s. o. | s. o. | rien de connu |

### Ligues de pronos

| Page | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `/ligues` | tous ; les siennes : connecté | `leagues`, `visitor-teasers` | non | oui : `leagues` | taille réelle : non joué |
| `/ligues/creer` | connecté | `leagues`, `double-submit`, `network-cut`, `public-leagues` | s. o. | s. o. | faille suivie #1763 |
| `/ligues/creer/competitions` | connecté | `league-competitions` | non | oui : `league-competitions` | taille réelle : non joué |
| `/ligues/rejoindre` | connecté | `leagues` | s. o. | oui : `leagues` | rien de connu |
| `/ligues/[id]` | membre | `leagues`, `league-departures`, `league-feed`, `ranking-attacks` | oui : `full-league` | oui : `league-departures`, `ranking-seasons` | anomalies suivies #3287, #3290 |
| `/ligues/[id]/confier` | créateur | `official-league`, joué (journal 2368) | non | non | taille réelle : non joué ; après coup : non joué ; faille suivie #2694 |
| `/ligues/[id]/epreuves/[slug]` | membre, après le verrou | `league-result`, `final-result` | oui : `full-league` | oui : `league-result` | anomalies suivies #3287, #3290 |
| `/ligues/[id]/familles` | créateur | `league-families` | s. o. | non | après coup : non joué |
| `/ligues/[id]/jokers` | créateur | `league-joker-choice` | s. o. | oui : `league-joker-choice` | rien de connu |

### Manager

| Page | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `/manager` | tous ; les siennes : connecté | `manager-home`, `manager-tutorial`, `visitor-teasers` | non | oui : `manager-season-end` | taille réelle : non joué |
| `/manager/creer` | connecté | `manager-league`, `manager-picker` | s. o. | s. o. | faille suivie #1763 |
| `/manager/rejoindre` | connecté | `manager-join` | s. o. | oui : `manager-join` | rien de connu |
| `/manager/invitations/[invitation]` | l'invité | `manager-replacement` | s. o. | oui : `manager-replacement` | rien de connu |
| `/manager/[id]` | participant | `manager-home`, `manager-launch`, `manager-first-steps` | non | oui : `manager-season-end` | taille réelle : non joué |
| `/manager/[id]/catalogue` | participant | `manager-catalogue` | non | non | taille réelle : non joué ; après coup : non joué |
| `/manager/[id]/mercato` | participant | `manager-bids`, `manager-draft`, `manager-round-finish`, `suspended-player` | non | oui : `manager-close-mine`, `manager-round-finish` | taille réelle : non joué ; anomalie suivie #3006 |
| `/manager/[id]/tour/[round]` | participant, tour clos | `manager-round-finish` | non | oui : `manager-round-finish` | taille réelle : non joué |
| `/manager/[id]/equipe` | participant | `manager-team` | non | oui : `manager-team` | taille réelle : non joué |
| `/manager/[id]/jokers` | créateur, avant le mercato | `manager-joker-choice` | s. o. | non | après coup : non joué |
| `/manager/[id]/journee/[[...round]]` | participant | `manager-championship`, `manager-duel` | non | oui : `manager-championship` | taille réelle : non joué ; anomalie suivie #2956 |
| `/manager/[id]/alignement` | participant | `manager-lineup` | non | oui : `manager-lineup` | taille réelle : non joué |
| `/manager/[id]/alignement/[slug]` | participant, pour soi | `manager-lineup`, `manager-jokers` | non | oui : `manager-lineup` | taille réelle : non joué |
| `/manager/[id]/confrontation/[round]/[home]` | participant, après le verrou | `manager-duel` | non | oui : `manager-duel` | taille réelle : non joué ; anomalie suivie #3003 |
| `/manager/[id]/points/[slug]` | participant, pour soi | `manager-points` | non | oui : `manager-points` | taille réelle : non joué |
| `/manager/[id]/classement` | participant | `manager-championship` | non | oui : `manager-season-end` | taille réelle : non joué |
| `/manager/[id]/fin-de-saison` | participant | `manager-season-end` | non | oui : `manager-season-end` | taille réelle : non joué |
| `/manager/[id]/remplacer` | le partant, le créateur | `manager-replacement` | s. o. | oui : `manager-replacement` | rien de connu |
| `/manager/express/[id]` | tous ; valider : connecté | `manager-express-team`, `manager-express-ranking` | non | oui : `manager-express-ranking` | taille réelle : non joué |

### Profil

| Page | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `/profil` | connecté | `profile-start`, `trophies`, `personal-bests` | non | oui : `trophies` | taille réelle : non joué |
| `/profil/modifier` | connecté | `profile-edit`, `complete-profile` | s. o. | s. o. | rien de connu |
| `/profil/email` | connecté | `profile-edit` | s. o. | s. o. | rien de connu |
| `/profil/supprimer` | connecté | `delete-account` | s. o. | oui : `manager-mercato-departure` | faille suivie #2677 |
| `/profil/consentements` | connecté | joué (journal 2851) | s. o. | s. o. | rien de connu |
| `/profil/rappels` | connecté | `reminders`, `notifications` | s. o. | s. o. | rien de connu |
| `/profil/reglages` | connecté | `install`, `welcome-tour` | s. o. | s. o. | rien de connu |
| `/profil/tenue` | connecté | `outfit`, `animal-unlock` | s. o. | s. o. | rien de connu |
| `/profil/pb` | connecté, pour soi | `personal-bests` | non | oui : `personal-bests` | taille réelle : non joué |
| `/profil/pb/discipline` | connecté, pour soi | `personal-bests` | non | oui : `personal-bests` | taille réelle : non joué |
| `/profil/pronos` | connecté, pour soi | `my-predictions` | non | oui : `my-predictions` | taille réelle : non joué |
| `/profil/idee` | connecté | `suggestions` | s. o. | s. o. | rien de connu |
| `/profil/suggestions` | connecté, pour soi | `suggestions` | non | s. o. | taille réelle : non joué |

### Back-office

| Page | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `/admin` | admin | `admin-second-factor` | s. o. | s. o. | rien de connu |
| `/admin/securite` | admin, même sans second facteur | `admin-second-factor` | s. o. | non | après coup : non joué |
| `/admin/tableau-de-bord` | admin | `admin-dashboard`, `admin-second-factor` | non | oui : `admin-dashboard` | taille réelle : non joué ; anomalie suivie #3089 |
| `/admin/equipe` | admin ; changer : propriétaire, code récent | `admin-team` | s. o. | s. o. | rien de connu |
| `/admin/historique` | admin | `admin-log-undo` | non | s. o. | taille réelle : non joué ; anomalie suivie #3000 |
| `/admin/joueurs` | admin | `admin-players` | non | s. o. | taille réelle : non joué |
| `/admin/joueurs/[id]` | admin | `admin-players` | non | oui : `admin-players` | taille réelle : non joué ; anomalie suivie #3034 |
| `/admin/joueurs-demo` | admin, préprod seulement | `demo-login` | s. o. | s. o. | rien de connu |
| `/admin/signalements` | admin | `pseudo-reports`, `league-reports`, `league-reactions` | non | s. o. | taille réelle : non joué |
| `/admin/ligues` | admin | `league-reports`, `admin-manager-leagues` | non | s. o. | taille réelle : non joué |
| `/admin/ligues/[id]` | admin | `admin-league-file`, `league-closure` | non | oui : `league-closure` | taille réelle : non joué |
| `/admin/competitions` | admin | `admin-competitions`, `admin-competition-filters` | non | s. o. | taille réelle : non joué |
| `/admin/competitions/nouvelle` | admin | `admin-competitions`, `competition-venue` | s. o. | s. o. | rien de connu |
| `/admin/competitions/[slug]` | admin | `admin-competitions`, `admin-cancel-event`, `admin-program-pdf` | non | oui : `admin-cancel-event` | taille réelle : non joué |
| `/admin/competitions/[slug]/modifier` | admin | `admin-competition-dates` | non | non | taille réelle : non joué ; après coup : non joué |
| `/admin/competitions/[slug]/resultats` | admin | `evening-results`, `result-chain` | non | oui : `evening-results` | taille réelle : non joué |
| `/admin/competitions/[slug]/pentathlon` | admin | `admin-pentathlon` | s. o. | oui : `admin-pentathlon` | rien de connu |
| `/admin/competitions/[slug]/selection` | admin | `admin-national-team`, `national-selection` | non | oui : `national-selection` | taille réelle : non joué |
| `/admin/[slug]` | admin | `event-checklist`, `admin-competitions` | s. o. | oui : `event-checklist` | rien de connu |
| `/admin/[slug]/depart` | admin | `start-list` | non | oui : `start-list-import` | taille réelle : non joué |
| `/admin/[slug]/import` | admin | `start-list-import` | non | oui : `start-list-import` | taille réelle : non joué ; anomalie suivie #3062 |
| `/admin/[slug]/cotes` | admin | `odds` | non | oui : `odds` | taille réelle : non joué |
| `/admin/[slug]/performances` | admin | `performances`, `result-import` | non | oui : `performances` | taille réelle : non joué |
| `/admin/[slug]/frenchtrack` | admin | `frenchtrack-challenge` | s. o. | oui : `frenchtrack-challenge` | rien de connu |
| `/admin/bareme` | admin | `scale` | s. o. | oui : `scale` | rien de connu |
| `/admin/bareme/verifier` | admin | `scale` | s. o. | s. o. | rien de connu |
| `/admin/jokers` | admin | `admin-jokers`, `joker-emergency-stop` | non | oui : `joker-emergency-stop` | taille réelle : non joué |
| `/admin/jokers/[game]/[joker]` | admin | `admin-jokers`, `joker-values` | s. o. | s. o. | rien de connu |
| `/admin/recompenses` | admin | joué (journal 2851) | s. o. | s. o. | rien de connu |
| `/admin/badges` | admin | joué (journal 2851) | non | s. o. | taille réelle : non joué |
| `/admin/temoin-or` | admin | joué (journal 2851) | s. o. | s. o. | rien de connu |
| `/admin/trophees` | admin | `trophies`, `season-cutover` | non | oui : `season-cutover` | taille réelle : non joué |
| `/admin/trophees/exclure` | admin | `admin-ranking-exclusion` | non | oui : `admin-ranking-exclusion` | taille réelle : non joué |
| `/admin/athletes` | admin | `admin-athletes` | non | s. o. | taille réelle : non joué |
| `/admin/athletes/[slug]` | admin | `admin-athletes`, `manager-price-suggestion` | s. o. | s. o. | rien de connu |
| `/admin/athletes/a-traiter` | admin | `admin-athlete-queue` | non | s. o. | taille réelle : non joué |
| `/admin/clubs` | admin | `admin-clubs` | non | s. o. | taille réelle : non joué |
| `/admin/clubs/[id]` | admin | `admin-clubs` | non | s. o. | taille réelle : non joué |
| `/admin/disciplines` | admin | `disciplines`, `discipline-sheet` | s. o. | s. o. | rien de connu |
| `/admin/meetings` | admin | `race-history` | non | s. o. | taille réelle : non joué ; faille suivie #1927 |
| `/admin/meetings/[id]` | admin | `race-history` | non | s. o. | taille réelle : non joué |
| `/admin/communaute` | admin | `community` | non | s. o. | taille réelle : non joué |
| `/admin/communaute/push` | admin | `admin-push` | non | s. o. | taille réelle : non joué |
| `/admin/idees` | admin | `suggestions` | non | s. o. | taille réelle : non joué |
| `/admin/le-saviez-vous` | admin | `fun-facts` | non | s. o. | taille réelle : non joué |
| `/admin/stories` | admin | `admin-story-images`, `story-attacks` | non | oui : `story-attacks` | taille réelle : non joué |
| `/admin/manager` | admin | `manager-rules` | s. o. | non | après coup : non joué |
| `/admin/manager/cotes` | admin | `manager-price-suggestion` | non | non | taille réelle : non joué ; après coup : non joué |
| `/admin/manager/points` | admin | `manager-points` | non | oui : `manager-points` | taille réelle : non joué |
| `/admin/manager/mercatos` | admin | `admin-manager-mercatos` | non | oui : `admin-manager-mercatos` | taille réelle : non joué |
| `/admin/manager/express` | admin | `admin-manager-express` | non | s. o. | taille réelle : non joué |
| `/admin/manager/express/[id]` | admin | `admin-manager-express` | non | non | taille réelle : non joué ; après coup : non joué ; anomalie suivie #3024 |

## Routes

| Route | Qui y a droit | Tests | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `/api/public-cache` | qui a le secret (absent en prod) | `public-cache` | s. o. | s. o. | rien de connu |
| `/api/push-open` | tous, jeton à usage unique | `push_opens` | oui : `push_opens` | oui : `push_opens` | rien de connu |
| `/auth/callback` | qui a le lien de l'e-mail | `install-attacks`, `next-address-attacks` | s. o. | oui : `install-attacks` | rien de connu |
| `/auth/demo-return` | admin, préprod seulement | `demo-login` | s. o. | s. o. | rien de connu |
| `/auth/sign-out` | connecté | `sign-up`, `profile-edit` | s. o. | non | après coup : non joué |
| `/profil/carte` | connecté, pour soi | `season-card` | s. o. | non | au changement de saison : non joué |
| `/profil/soiree` | connecté, pour soi | `evening-card` | non | oui : `evening-card` | taille réelle : non joué |
| `/admin/stories/[visuel]` | admin | `admin-story-images`, `story-attacks` | non | oui : `story-attacks` | taille réelle : non joué |
| `/offline.html` | tous | `offline` | s. o. | s. o. | rien de connu |
| `/sw.js` | tous | `offline`, `new-version` | s. o. | s. o. | rien de connu |

## Actions serveur

Chaque action de `src/app/admin/` passe par `adminOnly()` (vérifié par lecture du code le 1er janvier 2027), sauf les deux
de `admin/securite/actions.ts`, ouvertes à un admin qui n'a pas encore son second facteur. Peu de tests déclenchent une
action du back-office depuis son écran (d'où les « pas de test à l'écran » ci-dessous), aucun sans l'écran ; mais la double barrière d'un
appel direct est désormais jouée, pas un échantillon (#2363, voir « Prendre un compte » ci-dessous) : la base refuse
chaque fonction réservée à l'admin pour un joueur **et** pour un admin dont la session n'a pas passé le second facteur
(`intruder_back_office_writes`, la liste tirée de `pg_proc`), et la couche `adminOnly()` renvoie 404 à un visiteur ou à un
joueur et vers `/admin/securite` un admin en `aal1` (joué à la main, appel direct de chaque action du manifeste). L'en-tête
`x-ftp-session` forgé est retiré sur un POST (`proxy.test.ts`).

### `connexion/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `signInAction` | tous | `sign-up`, `install-attacks`, `next-address-attacks` | s. o. | oui : `install-attacks` | faille suivie #1469, #1707 |

### `demo-login-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `signInAsDemoAction` | admin, préprod seulement | `demo-login` | s. o. | s. o. | rien de connu |

### `bienvenue/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `createProfileAction` | connecté sans profil | `sign-up` | s. o. | s. o. | rien de connu |

### `complete-profile-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `completeProfileAction` | connecté | `complete-profile` | s. o. | s. o. | rien de connu |
| `completeProfileLaterAction` | connecté | `complete-profile` | s. o. | s. o. | rien de connu |

### `visite/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `leaveWelcomeTourAction` | connecté | `welcome-tour`, `next-address-attacks` | s. o. | s. o. | rien de connu |

### `nouvelles-regles/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `acceptRulesAction` | connecté | `consent`, `next-address-attacks` | s. o. | oui : `consent` | faille suivie #2311 |

### `club-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `findClubsAction` | tous | `sign-up`, `profile-edit` | non | s. o. | taille réelle : non joué |

### `club-notice-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `dismissClubNoticeAction` | connecté | `club-notices` | s. o. | s. o. | rien de connu |

### `community-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `votePollAction` | connecté | `community`, joué (journal 2367) | s. o. | non ; joué (journal 2367) | après coup : non joué |
| `recordAnnouncementUseAction` | connecté | `community` | s. o. | non | après coup : non joué |

### `push-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `turnOnNotificationsAction` | connecté | `notifications` | s. o. | s. o. | faille suivie #1974 |
| `turnOffNotificationsAction` | connecté | `notifications` | s. o. | s. o. | rien de connu |
| `hasNotificationsAction` | connecté | `notifications` | s. o. | s. o. | rien de connu |

### `pseudo-report-action.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `reportPseudoAction` | connecté | `pseudo-reports` | s. o. | s. o. | faille suivie #2693 |

### `sanction-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `closeSanctionNoticeAction` | connecté | `suspended-player` | s. o. | oui : `suspended-player` | rien de connu |

### `season-places-action.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `mySeasonPlacesAction` | connecté, pour soi | `ranking-seasons` | non | oui : `ranking-seasons` | taille réelle : non joué |

### `competitions/program-alert-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `toggleProgramAlertAction` | connecté | `competitions-tab` | s. o. | non | après coup : non joué |

### `competitions/[slug]/pentathlon/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `answerPentathlonAction` | connecté | `pentathlon` | s. o. | oui : `pentathlon` | rien de connu |
| `searchPentathlonAthletesAction` | connecté | `pentathlon` | non | s. o. | taille réelle : non joué |

### `competitions/[slug]/selection/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `setNationalTeamPickAction` | connecté | `national-team` | s. o. | oui : `national-team` | rien de connu |

### `epreuves/[slug]/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `savePredictionAction` | connecté | `prediction`, `chaotic-player`, `prediction-marks`, `public-cache` | non | oui : `public-cache`, `result-before-lock`, joué (journal 2367) | taille réelle : non joué |
| `savePredictionLeaguesAction` | connecté | `prediction-leagues` | non | oui, en base : `cheater_predictions` | taille réelle : non joué |
| `playLeagueJokerAction` | membre | `league-jokers`, joué (journal 2367) | non | oui, en base : `cheater_predictions` | taille réelle : non joué ; faille suivie #2785 |

### `epreuves/[slug]/discipline-sheet-action.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `disciplineSheetAction` | tous | `discipline-sheet` | s. o. | s. o. | rien de connu |

### `epreuves/[slug]/react-action.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `reactAction` | connecté | `reveal` | s. o. | oui : `reveal` | rien de connu |

### `epreuves/[slug]/sheet-action.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `leagueSheetAction` | membre, après le verrou | `final-result`, `league-result` | non | oui : `final-result` | taille réelle : non joué |

### `ligues/[id]/reaction-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `reactToMomentAction` | membre | `league-reactions`, joué (journal 2367) | non | oui : `new-version` | taille réelle : non joué |
| `sendMomentMessageAction` | membre | `league-reactions`, joué (journal 2367) | non | non | taille réelle : non joué ; après coup : non joué |
| `reportMomentReactionAction` | membre | `league-reactions` | s. o. | non | après coup : non joué ; faille suivie #2693 |

### `ligues/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `createLeagueAction` | connecté | `leagues`, `double-submit`, `network-cut` | s. o. | oui : `league-competitions` | faille suivie #1763 |
| `joinLeagueAction` | connecté | `leagues`, joué (journal 2367) | non | oui : `leagues` | taille réelle : non joué |
| `joinPublicLeagueAction` | connecté | `public-leagues`, `official-league` | non | non | taille réelle : non joué ; après coup : non joué |
| `showLeagueInviteAction` | connecté | `leagues` | s. o. | non | à l'écran après coup : non joué ; en base : `league_joining` |
| `changeLeagueJokersAction` | créateur | `league-joker-choice` | s. o. | oui : `league-joker-choice` | rien de connu |
| `leaveLeagueAction` | membre | `league-departures`, joué (journal 2367) | non | oui : `league-departures` | taille réelle : non joué ; faille suivie #2694 |
| `removeLeagueMemberAction` | créateur | `league-departures` | non | oui : `league-departures` | taille réelle : non joué ; faille suivie #2694 |
| `rejoinLeagueAction` | ancien membre | `league-departures` | non | non | taille réelle : non joué ; après coup : non joué |
| `changeLeagueCodeAction` | créateur | joué (journal 2367) | s. o. | non | après coup : non joué |
| `handOverLeagueAction` | créateur | joué (journal 2367) | non | non | taille réelle : non joué ; après coup : non joué ; faille suivie #2694 |
| `addLeagueCompetitionAction` | créateur | `next-address-attacks` | non | non | taille réelle : non joué ; après coup : non joué |
| `addLeagueFamilyAction` | créateur | `league-families` | s. o. | oui : `league-families` | rien de connu |
| `reportLeagueAction` | connecté | `league-reports` | s. o. | s. o. | faille suivie #2693 |
| `closeLeagueAction` | créateur | `league-closure`, joué (journal 2367) | non | oui : `league-closure` | taille réelle : non joué |
| `reopenLeagueAction` | créateur | `league-closure`, joué (journal 2367) | non | oui : `league-closure` | taille réelle : non joué |

### `manager/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `createManagerLeagueAction` | connecté | `manager-league`, joué (journal 2367) | s. o. | s. o. | faille suivie #1763 |
| `joinManagerLeagueAction` | connecté | `manager-join`, joué (journal 2367) | non | oui : `manager-join` | taille réelle : non joué |
| `joinPublicManagerLeagueAction` | connecté | `manager-join` | non | non | taille réelle : non joué ; après coup : non joué |
| `leaveManagerLeagueAction` | participant | `manager-leave` | s. o. | oui : `manager-leave` | rien de connu |
| `deleteManagerLeagueAction` | créateur | `manager-delete` | s. o. | oui : `manager-delete` | rien de connu |
| `changeManagerLeagueJokersAction` | créateur | `manager-joker-choice` | s. o. | non | après coup : non joué |

### `manager/mercato-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `setMercatoAction` | créateur | `manager-launch` | s. o. | oui : `manager-launch` | rien de connu |
| `setCompetitionsAction` | créateur | `manager-league-competitions` | non | oui : `manager-league-competitions` | taille réelle : non joué |
| `launchMercatoAction` | créateur | `manager-launch` | non | oui : `manager-league-competitions` | taille réelle : non joué |

### `manager/catalogue-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `countCatalogueAction` | participant | `manager-catalogue` | non | s. o. | taille réelle : non joué |

### `manager/bid-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `managerBidAction` | participant | `manager-bids`, `suspended-player`, joué (journal 2367) | non | oui : `suspended-player` | taille réelle : non joué |
| `validateDraftAction` | participant | `manager-draft` | non | oui : `manager-draft` | taille réelle : non joué |
| `finishRoundAction` | participant | `manager-round-finish`, joué (journal 2367) | non | oui : `manager-round-finish` | taille réelle : non joué |
| `closeMyMercatoAction` | participant | `manager-close-mine` | non | oui : `manager-close-mine` | taille réelle : non joué |

### `manager/reveal-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `leaveRoundRevealAction` | participant | `manager-close-mine` | s. o. | s. o. | rien de connu |

### `manager/lineup-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `saveLineupAction` | participant | `manager-lineup` | non | oui : `manager-lineup` | taille réelle : non joué |

### `manager/joker-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `playManagerJokerAction` | participant | `manager-jokers` | s. o. | oui : `manager-jokers` | rien de connu |
| `coachManagerLineupAction` | participant | aucun | s. o. | non | pas de test à l'écran : non joué ; après coup : non joué |
| `signExpressTransferAction` | participant | `manager-jokers` | non | non | taille réelle : non joué ; après coup : non joué |

### `manager/replacement-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `inviteReplacementAction` | le partant, le créateur | `manager-replacement` | s. o. | oui : `manager-replacement` | rien de connu |
| `cancelReplacementAction` | le partant, le créateur | aucun | s. o. | non | pas de test à l'écran : non joué ; après coup : non joué |
| `keepTeamAction` | le remplacé | `manager-replacement` | s. o. | oui : `manager-replacement` | rien de connu |
| `answerReplacementAction` | l'invité | `manager-replacement` | s. o. | oui : `manager-replacement` | rien de connu |

### `manager/express/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `saveExpressTeamAction` | connecté | `manager-express-team` | non | non | taille réelle : non joué ; après coup : non joué |

### `profil/animal-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `wearAnimalAction` | connecté | `animal-unlock` | s. o. | s. o. | rien de connu |
| `keepAnimalAction` | connecté | `animal-unlock` | s. o. | s. o. | rien de connu |

### `profil/badge-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `markBadgesSeenAction` | connecté | `profile-start` | s. o. | s. o. | faille suivie #2678 |

### `profil/trophy-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `markTrophiesSeenAction` | connecté | `trophies` | s. o. | s. o. | rien de connu |

### `profil/email/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `changeEmailAction` | connecté | `profile-edit`, joué (journal 2367) | s. o. | non | après coup : non joué |

### `profil/idee/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `sendSuggestionAction` | connecté | `suggestions` | s. o. | s. o. | rien de connu |

### `profil/modifier/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `editProfileAction` | connecté | `profile-edit`, `sign-up` | s. o. | s. o. | rien de connu |

### `profil/rappels/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `saveReminderSettingsAction` | connecté | `reminders` | s. o. | s. o. | rien de connu |

### `profil/supprimer/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `deleteAccountAction` | connecté | `delete-account`, joué (journal 2367) | non | oui : `manager-mercato-departure`, joué (journal 2368) | taille réelle : non joué ; faille suivie #2677 |

### `profil/tenue/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `saveOutfitAction` | connecté | `outfit` | s. o. | s. o. | rien de connu |

### `admin/securite/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `startEnrolmentAction` | admin, même sans second facteur | `admin-second-factor` | s. o. | non | après coup : non joué |
| `verifySecondFactorAction` | admin, même sans second facteur | `admin-second-factor` | s. o. | non | après coup : non joué |

### `admin/equipe/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `addAdminAction` | propriétaire, code récent | `admin-team` | s. o. | s. o. | rien de connu |
| `removeAdminAction` | propriétaire, code récent | `admin-team` | s. o. | s. o. | rien de connu |

### `admin/historique/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `undoAdminActionAction` | admin | `admin-log-undo` | s. o. | non | après coup : non joué |

### `admin/joueurs/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `searchPlayersAction` | admin | `admin-players` | non | s. o. | taille réelle : non joué |
| `findPlayerByEmailAction` | admin | `admin-players` | s. o. | s. o. | rien de connu |
| `suspendPlayerAction` | admin | `admin-players` | s. o. | oui : `suspended-player` | faille suivie #2677 |
| `liftSuspensionAction` | admin | `admin-players` | s. o. | oui : `admin-players` | rien de connu |
| `undoSanctionAction` | admin | `admin-players` | s. o. | non | après coup : non joué |
| `replacePseudoAction` | admin | `pseudo-reports` | s. o. | s. o. | rien de connu |
| `signPlayerOutAction` | admin | `admin-players` | s. o. | s. o. | rien de connu |
| `deletePlayerAction` | admin | `admin-players` | non | non | taille réelle : non joué ; après coup : non joué |

### `admin/signalements/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `decideReportAction` | admin | `pseudo-reports`, `league-reports`, `league-reactions` | non | s. o. | taille réelle : non joué |
| `undoReportAction` | admin | `league-reactions` | s. o. | non | après coup : non joué |

### `admin/ligues/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `renameLeagueAction` | admin | `league-reports` | s. o. | s. o. | rien de connu |
| `dismissReportsAction` | admin | aucun | s. o. | s. o. | pas de test à l'écran : non joué |
| `deleteLeagueAction` | admin | `admin-league-file` | non | non | taille réelle : non joué ; après coup : non joué |
| `deleteLeaguesAction` | admin | aucun | non | non | pas de test à l'écran : non joué ; taille réelle : non joué ; après coup : non joué |
| `removeMemberAction` | admin | `league-reports` | non | non | taille réelle : non joué ; après coup : non joué |
| `setLeagueAdminAction` | admin | `admin-league-file` | s. o. | oui : `admin-league-file` | rien de connu |
| `setOfficialLeagueAction` | admin | `official-league` | non | non | taille réelle : non joué ; après coup : non joué ; faille suivie #2694 |
| `undoFileAction` | admin | `admin-league-file` | s. o. | non | après coup : non joué |
| `setLeagueClosedAction` | admin | `league-closure` | s. o. | oui : `league-closure` | rien de connu |
| `renameManagerLeagueAction` | admin | `admin-manager-leagues` | s. o. | s. o. | rien de connu |
| `deleteManagerLeaguesAction` | admin | `admin-manager-leagues` | non | non | taille réelle : non joué ; après coup : non joué |
| `removeManagerMemberAction` | admin | `admin-manager-leagues` | s. o. | non | après coup : non joué |
| `managerMembersAction` | admin | `admin-manager-leagues` | non | s. o. | taille réelle : non joué |

### `admin/competitions/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `createCompetitionAction` | admin | `admin-competitions`, `competition-venue` | s. o. | s. o. | rien de connu |
| `duplicateCompetitionAction` | admin | `admin-competitions` | s. o. | non | après coup : non joué |
| `editCompetitionAction` | admin | `admin-competition-dates` | non | non | taille réelle : non joué ; après coup : non joué |
| `publishCompetitionAction` | admin | `admin-competitions`, `competition-venue` | s. o. | non | après coup : non joué |
| `deleteCompetitionAction` | admin | aucun | non | non | pas de test à l'écran : non joué ; taille réelle : non joué ; après coup : non joué ; anomalie suivie #2960 ; anomalie suivie #2979 |
| `setFeaturedCompetitionAction` | admin | `admin-competitions` | s. o. | s. o. | rien de connu |
| `setAthleteAction` | admin | `admin-competitions` | non | s. o. | taille réelle : non joué |
| `addEventAction` | admin | `admin-competitions`, `disciplines`, `paris-time` | s. o. | non | après coup : non joué ; anomalie suivie #3066 |
| `addTimetableAction` | admin | `link-rounds` | non | non | taille réelle : non joué ; après coup : non joué |
| `editEventAction` | admin | `admin-competitions`, `public-cache` | s. o. | oui : `admin-competitions` | rien de connu |
| `deleteEventAction` | admin | `admin-competitions` | non | non | taille réelle : non joué ; après coup : non joué ; anomalie suivie #2979 |
| `chooseNextRoundAction` | admin | `link-rounds` | s. o. | s. o. | déroulé des séries hors jeu |
| `applySuggestedOddsAction` | admin | `odds` | non | oui : `odds` | taille réelle : non joué |
| `recomputeCompetitionAction` | admin | `manager-points`, `game-moments` | non | non | taille réelle : non joué ; après coup : non joué ; anomalie suivie #2968 |
| `computeManagerScoresAction` | admin | `manager-points` | non | oui : `manager-points` | taille réelle : non joué |

### `admin/competitions/[slug]/program-pdf-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `previewProgramPdfAction` | admin | `admin-program-pdf` | non | s. o. | taille réelle : non joué |
| `importProgramPdfAction` | admin | `admin-program-pdf` | non | non | taille réelle : non joué ; après coup : non joué ; anomalie suivie #3081 |
| `undoProgramImportAction` | admin | `admin-program-pdf` | non | non | taille réelle : non joué ; après coup : non joué |

### `admin/competitions/[slug]/resultats/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `readEveningAction` | admin | `evening-results` | non | s. o. | taille réelle : non joué |
| `sendEveningEventAction` | admin | `evening-results`, `result-chain` | non | oui : `evening-results` | taille réelle : non joué |

### `admin/competitions/[slug]/pentathlon/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `pentathlonAction` | admin | `admin-pentathlon` | s. o. | non | après coup : non joué |
| `validateAnswerAction` | admin | `admin-pentathlon` | s. o. | oui : `admin-pentathlon` | rien de connu |
| `rankPentathlonAction` | admin | `admin-pentathlon` | non | oui : `admin-pentathlon` | taille réelle : non joué |

### `admin/competitions/[slug]/selection/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `nationalTeamAction` | admin | `admin-national-team` | s. o. | non | après coup : non joué |
| `createSelectedAthletesAction` | admin | `national-selection` | non | s. o. | taille réelle : non joué |
| `publishNationalSelectionAction` | admin | `national-selection` | non | oui : `national-selection` | taille réelle : non joué |

### `admin/[slug]/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `saveStartListAction` | admin | `start-list`, `start-list-import` | non | oui : `start-list-import` | taille réelle : non joué |
| `importStartListAction` | admin | `start-list-import` | non | non | taille réelle : non joué ; après coup : non joué ; anomalie suivie #3062 |
| `promoteAction` | admin | `link-rounds`, `rounds` | s. o. | s. o. | déroulé des séries hors jeu |
| `saveOddsAction` | admin | `odds` | non | non | taille réelle : non joué ; après coup : non joué |
| `saveFrenchTrackPickAction` | admin | `frenchtrack-challenge` | s. o. | non | après coup : non joué |
| `computePointsAction` | admin | aucun | non | non | pas de test à l'écran : non joué ; taille réelle : non joué ; après coup : non joué |
| `cancelEventAction` | admin | `admin-cancel-event` | non | non | taille réelle : non joué ; après coup : non joué |
| `restoreEventAction` | admin | `admin-cancel-event` | non | oui : `admin-cancel-event` | taille réelle : non joué |
| `cancelRestAction` | admin | `admin-cancel-event` | non | non | taille réelle : non joué ; après coup : non joué |

### `admin/[slug]/performances/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `savePerformancesAction` | admin | `performances`, `result-import`, `prediction`, `result-before-lock` | non | oui : `performances`, `result-before-lock` | taille réelle : non joué ; anomalie suivie #3068 |

### `admin/bareme/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `saveScaleAction` | admin | `scale` | s. o. | oui : `scale` | rien de connu |
| `undoScaleAction` | admin | `scale` | s. o. | oui : `scale` | rien de connu |

### `admin/jokers/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `setJokerActiveAction` | admin | `admin-jokers` | s. o. | non | après coup : non joué |
| `setJokerValueAction` | admin | `joker-values` | s. o. | non | après coup : non joué |
| `cutJokerAction` | admin | `joker-emergency-stop` | non | oui : `joker-emergency-stop` | taille réelle : non joué |
| `cancelJokerCutAction` | admin | `joker-emergency-stop` | s. o. | non | après coup : non joué |
| `finishJokerCutAction` | admin | `joker-emergency-stop` | non | oui : `joker-emergency-stop` | taille réelle : non joué |
| `restoreJokerAction` | admin | `joker-emergency-stop` | s. o. | oui : `joker-emergency-stop` | rien de connu |

### `admin/trophees/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `awardTrophiesAction` | admin | `trophies` | non | oui : `trophies` | taille réelle : non joué |
| `setCutoverAction` | admin | `season-cutover`, joué (journal 2368) | non | oui : `season-cutover`, joué (journal 2368) | taille réelle : non joué |

### `admin/trophees/exclusion-actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `dismissFlagAction` | admin | `admin-ranking-exclusion` | s. o. | s. o. | rien de connu |
| `undoFlagAction` | admin | `admin-ranking-exclusion` | s. o. | s. o. | rien de connu |
| `excludeAction` | admin | `admin-ranking-exclusion` | s. o. | oui : `admin-ranking-exclusion` | rien de connu |
| `undoExclusionAction` | admin | `admin-ranking-exclusion` | s. o. | oui : `admin-ranking-exclusion` | rien de connu |

### `admin/temoin-or/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `pickWitnessAction` | admin | `trophies`, joué (journal 2851) | s. o. | non ; joué (journal 2851) | après coup : non joué |

### `admin/athletes/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `createAthleteAction` | admin | `admin-athletes` | s. o. | s. o. | rien de connu |
| `editAthleteAction` | admin | aucun | s. o. | s. o. | pas de test à l'écran : non joué |
| `editDisciplineAction` | admin | `admin-athletes` | s. o. | s. o. | rien de connu |
| `removeVariantAction` | admin | `start-list-import` | s. o. | s. o. | rien de connu |
| `setPriceAction` | admin | `manager-catalogue`, `manager-price-suggestion` | s. o. | non | après coup : non joué |
| `setManagerProfileAction` | admin | `manager-price-suggestion` | s. o. | non | après coup : non joué |
| `setRecordAction` | admin | `admin-athletes` | s. o. | s. o. | rien de connu |
| `settleRecordGapAction` | admin | `admin-athletes` | s. o. | s. o. | rien de connu |
| `linkWikidataAction` | admin | `admin-athletes` | s. o. | s. o. | rien de connu |
| `markAbsentFromWikidataAction` | admin | `admin-athletes` | s. o. | s. o. | rien de connu |
| `unlinkWikidataAction` | admin | `admin-athletes` | s. o. | s. o. | rien de connu |
| `linkWorldAthleticsAction` | admin | `admin-athletes` | s. o. | s. o. | rien de connu |
| `markAbsentFromWorldAthleticsAction` | admin | `admin-athletes` | s. o. | s. o. | rien de connu |
| `unlinkWorldAthleticsAction` | admin | `admin-athletes` | s. o. | s. o. | rien de connu |
| `previewAthletesAction` | admin | `admin-athletes` | non | s. o. | taille réelle : non joué |
| `importAthletesAction` | admin | `admin-athletes` | non | s. o. | taille réelle : non joué |
| `mergeAthleteAction` | admin | `admin-athletes`, `admin-athlete-queue` | non | oui : `admin-athletes` | taille réelle : non joué ; anomalie suivie #3065 |
| `deleteAthleteAction` | admin | `admin-athletes` | s. o. | s. o. | rien de connu |
| `reviewDuplicateAction` | admin | `admin-athletes` | s. o. | s. o. | rien de connu |
| `takeDeducedDisciplinesAction` | admin | `admin-athletes` | non | s. o. | taille réelle : non joué |
| `undoDeducedDisciplinesAction` | admin | `admin-athletes` | non | s. o. | taille réelle : non joué |
| `applyProposedPricesAction` | admin | aucun | non | non | pas de test à l'écran : non joué ; taille réelle : non joué ; après coup : non joué |
| `undoProposedPricesAction` | admin | aucun | non | non | pas de test à l'écran : non joué ; taille réelle : non joué ; après coup : non joué |
| `linkSafeWikidataAction` | admin | aucun | non | s. o. | pas de test à l'écran : non joué ; taille réelle : non joué |
| `undoSafeWikidataLinksAction` | admin | aucun | non | s. o. | pas de test à l'écran : non joué ; taille réelle : non joué |

### `admin/athletes/a-traiter/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `queueAction` | admin | `admin-athlete-queue` | non | s. o. | taille réelle : non joué |

### `admin/clubs/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `saveClubAction` | admin | aucun | s. o. | s. o. | pas de test à l'écran : non joué |
| `validateClubsAction` | admin | `admin-clubs`, `club-notices` | non | s. o. | taille réelle : non joué |
| `deleteClubsAction` | admin | aucun | non | s. o. | pas de test à l'écran : non joué ; taille réelle : non joué |
| `updateClubAction` | admin | `admin-clubs` | s. o. | s. o. | rien de connu |
| `mergeClubAction` | admin | `admin-clubs` | non | s. o. | taille réelle : non joué |
| `undoClubChangeAction` | admin | `admin-clubs` | non | s. o. | taille réelle : non joué |
| `setClubMinPlayersAction` | admin | aucun | non | non | pas de test à l'écran : non joué ; taille réelle : non joué ; après coup : non joué |

### `admin/disciplines/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `createDisciplineAction` | admin | `disciplines` | s. o. | s. o. | rien de connu |
| `deleteDisciplineAction` | admin | `disciplines` | s. o. | s. o. | rien de connu |
| `saveRulesAction` | admin | `disciplines` | s. o. | non | après coup : non joué ; anomalie suivie #3103 |
| `undoRulesAction` | admin | `disciplines` | s. o. | non | après coup : non joué |
| `saveSheetTextsAction` | admin | `discipline-sheet` | s. o. | s. o. | rien de connu |
| `saveRecordAction` | admin | `discipline-sheet` | s. o. | s. o. | rien de connu |

### `admin/meetings/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `previewMeetingAction` | admin | `race-history` | non | s. o. | taille réelle : non joué ; faille suivie #1927 |
| `saveMeetingAction` | admin | `race-history` | non | s. o. | taille réelle : non joué |
| `undoMeetingImportAction` | admin | aucun | non | s. o. | pas de test à l'écran : non joué ; taille réelle : non joué |
| `deleteMeetingAction` | admin | aucun | non | s. o. | pas de test à l'écran : non joué ; taille réelle : non joué |
| `setRaceCountAction` | admin | aucun | s. o. | s. o. | pas de test à l'écran : non joué |
| `recordProposalAction` | admin | aucun | s. o. | s. o. | pas de test à l'écran : non joué |
| `setCompetitionLevelAction` | admin | aucun | s. o. | s. o. | pas de test à l'écran : non joué |

### `admin/communaute/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `publishAnnouncementAction` | admin | `community` | s. o. | non | après coup : non joué |
| `createPollAction` | admin | `community` | s. o. | s. o. | rien de connu |
| `removeCommunityItemAction` | admin | aucun | s. o. | s. o. | pas de test à l'écran : non joué |
| `publishEpisodeAction` | admin | `community` | s. o. | s. o. | rien de connu |
| `dismissEpisodeAction` | admin | aucun | s. o. | s. o. | pas de test à l'écran : non joué |
| `setPodcastFeedAction` | admin | aucun | s. o. | s. o. | pas de test à l'écran : non joué |

### `admin/communaute/push/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `pushAudienceAction` | admin | `admin-push` | non | s. o. | taille réelle : non joué |
| `schedulePushAction` | admin | `admin-push` | non | s. o. | taille réelle : non joué ; anomalie suivie #3103 |
| `cancelPushAction` | admin | `admin-push` | s. o. | non | après coup : non joué |
| `sendPushNowAction` | admin | aucun | non | s. o. | pas de test à l'écran : non joué ; taille réelle : non joué |

### `admin/idees/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `reviewSuggestionAction` | admin | `suggestions` | s. o. | s. o. | rien de connu |

### `admin/le-saviez-vous/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `saveFunFactAction` | admin | `fun-facts` | s. o. | s. o. | rien de connu |
| `deleteFunFactAction` | admin | `fun-facts` | s. o. | s. o. | rien de connu |
| `setFunFactsEnabledAction` | admin | aucun | s. o. | s. o. | pas de test à l'écran : non joué |

### `admin/manager/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `saveManagerRulesAction` | admin | `manager-rules` | s. o. | non | après coup : non joué ; anomalie suivie #3009 |
| `applyManagerPricesAction` | admin | `manager-price-suggestion` | non | non | taille réelle : non joué ; après coup : non joué |

### `admin/manager/mercatos/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `rerunRoundAction` | admin | `admin-manager-mercatos` | non | oui : `admin-manager-mercatos` | taille réelle : non joué |

### `admin/manager/express/actions.ts`

| Action | Qui y a droit | Tests (`e2e/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|
| `createExpressEveningAction` | admin | `admin-manager-express` | s. o. | non | après coup : non joué ; anomalie suivie #3024 |
| `saveExpressEveningAction` | admin | `admin-manager-express` | non | non | taille réelle : non joué ; après coup : non joué ; anomalie suivie #3024 |

## Fonctions SQL

« Ouverte à » est le droit d'appel (`grant`), comparé à la base par le test. « Qui y a droit » est ce que la fonction accepte
ensuite. Une fonction `private.*` n'est pas joignable par l'API : elle sert aux règles de sécurité par ligne, et ses tests
passent par la table ou la fonction qui l'appelle.

### Compte, profil et réglages

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `accept_legal_texts(text[],text[])` | connecté | soi | `e2e/consent`, `consents` | s. o. | oui : `e2e/consent` | faille suivie #2311 |
| `read_profile(uuid)` | connecté | soi, admin | `profile_columns`, `player_sanctions` | s. o. | s. o. | rien de connu |
| `delete_my_account()` | connecté | soi, session encore ouverte | `admin_sign_out_player`, `chaotic_player`, `break_check_v068` | non | oui : `admin_sign_out_player`, `chaotic_player` | taille réelle : non joué ; failles suivies #2677, #3283 |
| `mark_my_animals_seen(text[])` | connecté | soi | `break_check_v074`, `new_animals`, `break_check_v0741` | s. o. | s. o. | rien de connu |
| `mark_my_trophies_seen()` | connecté | soi | `trophy_seen` | s. o. | s. o. | rien de connu |
| `mark_my_sanction_read(uuid)` | connecté | soi | `player_sanctions`, `break_check_v071` | s. o. | oui : `player_sanctions` | rien de connu |
| `my_sanctions()` | connecté | soi | `player_sanctions`, `break_check_v071`, `pseudo_reports` | s. o. | oui : `player_sanctions` | rien de connu |
| `my_new_animals()` | connecté | soi | `new_animals`, `break_check_v0741` | non | non | taille réelle : non joué ; après coup : non joué |
| `my_outfit_unlocks()` | connecté | soi | `player_outfit`, `break_check_v074` | s. o. | oui : `player_outfit` | rien de connu |
| `raise_my_badge_levels(jsonb)` | connecté | soi | `badge_levels`, `manager_moments` | s. o. | s. o. | faille suivie #2678 |
| `publish_my_badge_moments(jsonb)` | connecté | soi | `manager_moments`, `break_check_v0711` | s. o. | s. o. | faille suivie #2678 |
| `save_push_subscription(text,text,text)` | connecté | soi, session encore ouverte | `limits`, `admin_sign_out_player`, `push_notifications` | oui : `limits` | s. o. | faille suivie #1974 |
| `delete_push_subscription(text)` | connecté | soi | `push_notifications` | s. o. | s. o. | rien de connu |
| `save_reminder_settings(boolean,boolean,boolean,boolean,boolean,integer,boolean)` | connecté | soi | `reminders`, `push_daily_cap` | s. o. | s. o. | rien de connu |
| `turn_on_program_alert(text)` | connecté | connecté | `draft_competition_functions`, `program_alerts` | s. o. | non | après coup : non joué |
| `turn_off_program_alert(text)` | connecté | soi | `program_alerts` | s. o. | s. o. | rien de connu |
| `record_push_open(text)` | visiteur | tous, jeton à usage unique | `push_opens` | oui : `push_opens` | oui : `push_opens` | rien de connu |
| `dismiss_club_notice(uuid)` | connecté | soi | `club_notices` | s. o. | s. o. | rien de connu |
| `propose_club(text,text)` | connecté | connecté | `player_details` | non | s. o. | taille réelle : non joué |
| `search_clubs(text,integer)` | visiteur, connecté | tous | `clubs`, `admin_clubs` | non | s. o. | taille réelle : non joué |
| `club_search_key(text)` | visiteur, connecté | tous | `clubs` | s. o. | s. o. | rien de connu |
| `club_key_matches(text,text)` | visiteur, connecté | tous | `clubs` | s. o. | s. o. | rien de connu |
| `is_banned_name(text)` | connecté | connecté | `banned_names`, `readable_names` | s. o. | s. o. | rien de connu |
| `is_banned_league_name(text)` | connecté | connecté | `banned_names` | s. o. | s. o. | rien de connu |
| `report_pseudo(text,text)` | connecté | connecté | `pseudo_reports`, `break_check_v0711`, `pseudo_report_variants` | oui : `pseudo_reports` | oui : `pseudo_reports` | faille suivie #2693 |
| `my_pseudo_reports()` | connecté | soi | `pseudo_report_variants`, `pseudo_reports` | non | oui : `pseudo_report_variants` | taille réelle : non joué |
| `send_suggestion(text,text,text)` | connecté | joueur inscrit | `suggestions`, `player_sanctions`, `break_check_v065` | s. o. | non | après coup : non joué |
| `vote_poll(uuid,integer)` | connecté | joueur inscrit | `community`, `stand_reactions_attacks` | non | oui : `community` | taille réelle : non joué |
| `community_polls(integer)` | connecté | connecté | `community` | non | oui : `community` | taille réelle : non joué |
| `record_announcement_view(uuid)` | connecté | connecté | `announcement_schedule`, `break_check_v059`, `announcement_count_once` | s. o. | oui : `announcement_schedule` | rien de connu |
| `record_announcement_click(uuid)` | connecté | connecté | `announcement_schedule`, `break_check_v059`, `announcement_count_once` | s. o. | oui : `announcement_schedule` | rien de connu |

### Pronos, résultats et points

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `is_predictable(uuid)` | connecté | connecté | `rounds`, `break_check_v0772`, `draft_competitions` | s. o. | oui : `rounds` | rien de connu |
| `mark_in_range(uuid,numeric)` | connecté | connecté | `discipline_bounds` | s. o. | s. o. | rien de connu |
| `mark_range(text,text)` | connecté | connecté | `prediction_marks` | s. o. | s. o. | rien de connu |
| `discipline_mark_range(text,text,text)` | connecté | connecté | `prediction_marks`, `discipline_bounds` | s. o. | s. o. | rien de connu |
| `parse_mark(text)` | connecté | connecté | `athlete_records` | s. o. | s. o. | rien de connu |
| `lower_is_better(text)` | connecté | connecté | `disciplines` | s. o. | s. o. | rien de connu |
| `is_better_mark(text,numeric,numeric)` | connecté | connecté | `athlete_records`, `disciplines` | s. o. | s. o. | rien de connu |
| `season_of(date)` | connecté | connecté | `season`, `pentathlon_ranking`, `national_team_ranking` | s. o. | oui : `season` | rien de connu |
| `competition_scale(text)` | visiteur, connecté | tous | `competition_scale`, `scale_first_lock`, `break_check_v069` | s. o. | oui : `competition_scale`, `scale_first_lock` | rien de connu |
| `event_consensus(uuid,uuid)` | connecté | connecté ; membre pour une ligue | `event_consensus`, `spy_trend`, `draft_frenchtrack_consensus` | joué à 500 (journal 2369) | oui : `event_consensus`, `spy_trend` | faille suivie #1463, #3255 ; anomalie suivie #3286 |
| `can_react(uuid)` | connecté | connecté | `e2e/reveal` | s. o. | oui : `e2e/reveal` | rien de connu |
| `my_podium_gaps()` | connecté | soi | `break_check_v0775`, `podium_gaps` | non | oui : `break_check_v0775` | taille réelle : non joué |
| `my_finals()` | connecté | soi | `personal_bests`, `break_check_v064` | non | oui : `personal_bests` | taille réelle : non joué |
| `my_season(text[])` | connecté | soi | `break_check_v060`, `e2e/ranking-seasons`, `break_check_v0601` | oui : `break_check_v060` | oui : `e2e/ranking-seasons` | rien de connu |
| `evening_ranking(text[],date,boolean)` | connecté | connecté | `evening_ranking`, `break_check_v060`, `ranking_exclusion_reads` | oui : `evening_ranking`, `break_check_v060` | oui : `evening_ranking` | anomalies suivies #3286, #3287 |
| `ranking_page(text[],text[],text,integer,integer)` | visiteur, connecté | tous ; par famille : connecté | `ranking_page`, `player_sanctions`, `ranking_exclusions` | oui : `ranking_page` | oui : `player_sanctions`, `ranking_exclusions` | rien de connu |
| `club_ranking(text[],integer)` | visiteur, connecté | tous | `ranking_page`, `draft_competition_rankings`, `combined_attacks_league` | joué à 500 (journal 2369) | oui : `combined_attacks_league` | anomalie suivie #3282 |
| `family_ranking_counts()` | connecté | connecté | `family_ranking` | non | non | taille réelle : non joué ; après coup : non joué |
| `family_ranking_members(text)` | connecté | connecté | `family_ranking` | non | non | taille réelle : non joué ; après coup : non joué |
| `frenchtrack_challenge(uuid)` | connecté | connecté, podium après le verrou | `frenchtrack_challenge`, `draft_frenchtrack_consensus`, `break_check_v0601` | s. o. | oui : `frenchtrack_challenge` | rien de connu |
| `frenchtrack_challenges(integer)` | connecté | connecté | `frenchtrack_challenge`, `draft_competition_results`, `cancel_event` | non | oui : `frenchtrack_challenge` | taille réelle : non joué |
| `frenchtrack_season(integer)` | connecté | connecté | `frenchtrack_challenge`, `draft_frenchtrack_consensus`, `break_check_v0601` | non | oui : `frenchtrack_challenge` | taille réelle : non joué |
| `game_moments(integer)` | connecté | connecté | `season_game_moments`, `ranking_exclusion_reads`, `game_moments` | non | oui : `season_game_moments`, `ranking_exclusion_reads` | taille réelle : non joué |
| `trophy_moment_data(text,jsonb)` | connecté | connecté (aide des fils) | `trophy_announcements` | s. o. | s. o. | rien de connu |
| `set_prediction_leagues(uuid,uuid[])` | connecté | soi, avant le verrou | `league_predictions`, `league_jokers`, `player_sanctions` | joué à 500 (journal 2369) | oui : `league_predictions` | rien de connu |

### Jeux du championnat

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `home_championship_games()` | connecté | connecté | `championship_home`, `break_check_v0681`, `national_team_lock_follows` | non | oui : `championship_home` | taille réelle : non joué |
| `national_team_athletes(text)` | connecté | connecté | `national_team_picks`, `break_check_v068` | non | oui : `national_team_picks` | taille réelle : non joué |
| `my_national_team(text)` | connecté | soi | `national_team_picks`, `national_team_ranking`, `break_check_v068` | s. o. | oui : `national_team_picks` | rien de connu |
| `set_national_team_pick(text,uuid,boolean)` | connecté | soi, avant le verrou | `break_check_v068`, `national_team_lock_follows`, `national_team_picks` | oui : `break_check_v068` | oui : `break_check_v068`, `national_team_lock_follows` | rien de connu |
| `national_team_ranking(text,uuid,integer,integer)` | connecté | connecté ; membre pour une ligue | `national_team_ranking`, `break_check_v068`, `break_check_v0681` | non | oui : `national_team_ranking` | taille réelle : non joué |
| `national_team_leagues(text)` | connecté | ses propres ligues | `national_team_ranking`, `break_check_v068` | non | oui : `national_team_ranking` | taille réelle : non joué |
| `national_team_of(text,uuid,uuid)` | connecté | membre de la même ligue, après le verrou | `break_check_v068`, `national_team_ranking`, `outfit_reads` | s. o. | oui : `break_check_v068`, `national_team_ranking` | rien de connu |
| `pentathlon_lock_at(uuid)` | connecté | connecté | `pentathlon_questions`, `break_check_v0681` | s. o. | oui : `pentathlon_questions` | rien de connu |
| `my_pentathlon(text)` | connecté | soi | `pentathlon_ranking`, `pentathlon_answers`, `break_check_v0681` | s. o. | oui : `pentathlon_ranking` | rien de connu |
| `answer_pentathlon(uuid,text)` | connecté | soi, avant le verrou | `break_check_v068`, `pentathlon_answers`, `break_check_v0681` | s. o. | oui : `break_check_v068` | rien de connu |
| `pentathlon_athletes(text,text,text[])` | connecté | connecté | `pentathlon_answers` | non | oui : `pentathlon_answers` | taille réelle : non joué |
| `pentathlon_ranking(text,integer,integer)` | connecté | connecté | `pentathlon_ranking`, `break_check_v0681` | non | oui : `pentathlon_ranking` | taille réelle : non joué |

### Ligues de pronos

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `create_league(text,text[],boolean,text[],text[])` | connecté | connecté | `league_competitions`, `break_check_v049`, `league_joker_choice` | joué à 500 (journal 2369) | oui : `league_competitions` | faille suivie #1763 |
| `join_league(text)` | connecté | connecté, avec le code | `league_rules`, `league_join_race`, `league_joining`, `league_seasons` | oui : `league_rules`, `league_join_race` | oui : `league_joining`, `league_seasons` | rien de connu |
| `join_public_league(uuid)` | connecté | connecté | `public_leagues`, `official_league`, `league_joining` | oui : `public_leagues`, `official_league` | oui : `league_joining` | rien de connu |
| `rejoin_league(uuid)` | connecté | ancien membre non exclu | `league_join_race`, `league_departures`, `player_sanctions` | oui : `league_join_race` | oui : `league_departures` | rien de connu |
| `leave_league(uuid)` | connecté | membre | `league_departures`, `break_check_v0711`, `official_league_creator` | oui : `league_departures` | oui : `league_departures` | faille suivie #2694 |
| `my_left_leagues()` | connecté | soi | `league_departures` | non | oui : `league_departures` | taille réelle : non joué |
| `remove_league_member(uuid,uuid)` | connecté | créateur | `league_departures`, `break_check_v0711`, `official_league_creator` | non | oui : `league_departures` | taille réelle : non joué ; faille suivie #2694 |
| `transfer_league(uuid,uuid)` | connecté | créateur | `break_check_v0711`, `official_league_creator`, `cheater_accomplices` | non | oui : `cheater_accomplices` | taille réelle : non joué ; faille suivie #2694 |
| `regenerate_league_code(uuid)` | connecté | créateur, ligue non officielle | `league_admin`, `league_departures`, `league_official_switch` | s. o. | s. o. | rien de connu |
| `new_invite_code()` | connecté | connecté (code au hasard, n'ouvre rien) | `league_departures` | s. o. | s. o. | rien de connu |
| `league_invite_status(text)` | connecté | connecté, avec le code | `league_joining`, `break_check_v049`, `league_joker_choice` | non | oui : `league_joining` | taille réelle : non joué |
| `league_invite_jokers(text)` | connecté | connecté, avec le code | `joker_emergency_stop`, `league_joker_choice` | s. o. | oui : `joker_emergency_stop` | rien de connu |
| `list_public_leagues()` | connecté | connecté | `league_joining`, `official_league`, `public_leagues` | non | oui : `league_joining` | taille réelle : non joué ; faille suivie #1763 |
| `close_league(uuid)` | connecté | créateur, admin | `league_seasons`, `league_official_switch` | non | oui : `league_seasons` | taille réelle : non joué |
| `reopen_league(uuid)` | connecté | créateur, admin | `league_seasons`, `league_official_switch` | non | oui : `league_seasons` | taille réelle : non joué |
| `add_league_competition(uuid,text)` | connecté | créateur | `league_competitions`, `draft_competition_functions` | non | oui : `league_competitions` | taille réelle : non joué |
| `add_league_family(uuid,text)` | connecté | créateur | `league_families`, `cheater_accomplices` | s. o. | oui : `cheater_accomplices` | rien de connu |
| `report_league(uuid)` | connecté | connecté, ligue publique | `limits`, `league_report_repeats`, `league_reports` | oui : `limits`, `league_report_repeats` | oui : `league_report_repeats` | faille suivie #2693 |
| `is_league_member(uuid)` | connecté | connecté, pour soi | `e2e/league-departures` | s. o. | oui : `e2e/league-departures` | rien de connu |
| `shares_a_league(uuid)` | connecté | connecté, pour soi | `trophies`, `intruder_hidden_reads`, `cheater_accomplices` | s. o. | oui : `intruder_hidden_reads` | rien de connu |
| `in_league_of_competition(uuid,uuid)` | connecté | connecté | `league_to_predict` | s. o. | non | faille suivie #3257 |
| `league_ranking_exclusions(uuid)` | connecté | membre, admin | `ranking_exclusions` | s. o. | oui : `ranking_exclusions` | rien de connu |
| `league_season_ranking(uuid,integer)` | connecté | membre, admin | `league_seasons`, `ranking_exclusions` | non | oui : `league_seasons` | taille réelle : non joué ; anomalie suivie #2554 |
| `league_feed(uuid,integer)` | connecté | membre | `break_check_v065`, `league_jokers_feed_and_alert`, `cheater_accomplices` | joué à 500 (journal 2369) | oui : `intruder_hidden_reads` | rien de connu |
| `league_feed_reactions(uuid)` | connecté | membre | `break_check_v074`, `moment_reactions`, `cheater_accomplices` | non | oui : `intruder_hidden_reads` | taille réelle : non joué |
| `add_moment_reaction(uuid,text,text)` | connecté | membre | `moment_reactions`, `stand_reactions_attacks`, `cheater_accomplices` | non | oui : `cheater_accomplices` | taille réelle : non joué |
| `remove_moment_reaction(uuid,text,text)` | connecté | membre | `moment_reactions`, `player_sanctions`, `cheater_accomplices` | s. o. | oui : `cheater_accomplices` | rien de connu |
| `send_moment_message(uuid,text,text)` | connecté | membre | `moment_reactions`, `player_sanctions`, `cheater_accomplices` | non | oui : `cheater_accomplices` | taille réelle : non joué |
| `report_moment_reaction(uuid)` | connecté | membre | `limits`, `moment_reactions`, `stand_reactions_attacks` | oui : `limits` | oui : `limits` | faille suivie #2693 |

### Jokers de ligue

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `set_league_jokers(uuid,text[])` | connecté | créateur, avant le premier verrou | `league_joker_choice`, `break_check_v0651`, `break_check_v065` | s. o. | oui : `league_joker_choice` | rien de connu |
| `league_jokers_editable(uuid)` | connecté | membre | `league_joker_choice` | s. o. | oui : `league_joker_choice` | rien de connu |
| `league_new_jokers(uuid)` | connecté | créateur | `new_league_jokers`, `break_check_v065`, `joker_emergency_stop` | s. o. | oui : `new_league_jokers` | rien de connu |
| `play_league_joker(uuid,uuid,text,uuid,numeric)` | connecté | membre, avant le verrou | `break_check_v0772`, `break_check_v073`, `break_check_v069` | joué à 500 (journal 2369) | oui : `break_check_v0772` | faille suivie #2785 |
| `remove_league_joker(uuid,uuid)` | connecté | membre, avant le verrou | `league_jokers`, `player_sanctions` | s. o. | oui : `league_jokers` | rien de connu |
| `league_joker_plays_of(uuid)` | connecté | membre, après le verrou ; soi avant | `cancel_event`, `league_jokers_sabotage_mirror`, `break_check_v073` | joué à 500 (journal 2369) | oui : `cancel_event` | rien de connu |
| `league_spy_trend(uuid,uuid)` | connecté | membre qui a joué l'Espion | `league_jokers`, `spy_trend` | non | oui : `league_jokers`, `spy_trend` | taille réelle : non joué ; faille suivie #1647 |

### Ligues Manager : entrer, régler, partir

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `create_manager_league(text,boolean,uuid[],integer,text[])` | connecté | connecté | `manager_mercato_launch`, `manager_league_joker_choice`, `break_check_v062` | non | oui : `manager_mercato_launch` | taille réelle : non joué ; faille suivie #1763 |
| `join_manager_league(text)` | connecté | connecté, avec le code | `manager_join_closed`, `manager_join`, `manager_delete` | oui : `manager_join_closed` | oui : `manager_join`, `manager_join_closed` | rien de connu |
| `join_public_manager_league(uuid)` | connecté | connecté | `manager_join_closed`, `manager_join`, `player_sanctions` | oui : `manager_join_closed` | oui : `manager_join` | rien de connu |
| `list_public_manager_leagues()` | connecté | connecté | `manager_join`, `manager_join_closed`, `manager_season_format` | oui : `manager_join` | oui : `manager_join_closed` | rien de connu |
| `manager_invite_status(text)` | connecté | connecté, avec le code | `manager_join_closed`, `joker_emergency_stop`, `manager_league_joker_choice` | oui : `manager_join_closed` | oui : `manager_join_closed` | faille suivie #3252 |
| `is_manager_member(uuid)` | connecté | connecté, pour soi | `e2e/manager-leave` | s. o. | oui : `e2e/manager-leave` | rien de connu |
| `leave_manager_league(uuid)` | connecté | participant, avant le mercato | `manager_leave`, `break_check_v071`, `manager_mercato_departure` | s. o. | oui : `manager_leave` | rien de connu |
| `delete_manager_league(uuid)` | connecté | créateur, avant le mercato | `manager_delete`, `break_check_v063`, `break_check_v0771` | s. o. | oui : `manager_delete` | rien de connu |
| `list_manager_available_competitions()` | connecté | connecté | `break_check_v075`, `manager_mercato_launch`, `manager_competition_details` | non | oui : `break_check_v075`, `manager_mercato_launch` | taille réelle : non joué |
| `list_manager_league_competitions(uuid)` | connecté | participant | `e2e/manager-league-competitions` | non | oui : `e2e/manager-league-competitions` | taille réelle : non joué |
| `set_manager_competitions(uuid,uuid[],integer)` | connecté | créateur, avant le mercato | `manager_mercato_launch`, `break_check_v062`, `break_check_v075` | non | oui : `manager_mercato_launch` | taille réelle : non joué |
| `set_manager_league_jokers(uuid,text[])` | connecté | créateur, avant le mercato | `manager_league_joker_choice`, `break_check_v0691`, `joker_hand_size` | s. o. | oui : `manager_league_joker_choice` | rien de connu |
| `manager_league_new_jokers(uuid)` | connecté | créateur | `manager_league_joker_choice` | s. o. | oui : `manager_league_joker_choice` | rien de connu |
| `set_manager_mercato(uuid,timestamp with time zone,text,integer,integer)` | connecté | créateur, avant le mercato | `manager_mercato_launch`, `break_check_v070`, `manager_join_closed` | s. o. | oui : `manager_mercato_launch` | rien de connu |
| `launch_manager_mercato(uuid)` | connecté | créateur | `manager_mercato_launch`, `break_check_v0771`, `break_check_v070` | oui : `manager_mercato_launch` | oui : `manager_mercato_launch` | rien de connu |
| `public_manager_rules()` | visiteur, connecté | tous | `public_manager_rules`, `break_check_v0771`, `manager_creator_deleted` | s. o. | s. o. | rien de connu |
| `manager_feed(uuid)` | connecté | participant | `manager_moments`, `break_check_v0771`, `manager_personal_best` | non | oui : `manager_moments` | taille réelle : non joué |

### Mercato et équipe Manager

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `manager_catalogue(uuid)` | connecté | participant | `cheater_manager_league`, `manager_catalogue`, `break_check_v075` | joué à 500 (journal 2369) | oui : `cheater_manager_league` | anomalie suivie #3288 |
| `place_manager_draft(uuid,uuid,integer)` | connecté | participant | `manager_full_draft`, `manager_bid_drafts` | oui : `manager_full_draft` | oui : `manager_bid_drafts` | rien de connu |
| `withdraw_manager_draft(uuid,uuid)` | connecté | participant | `cheater_manager_league`, `break_check_v071`, `manager_bid_drafts` | s. o. | oui : `cheater_manager_league` | rien de connu |
| `validate_manager_draft(uuid)` | connecté | participant, mercato ouvert | `manager_full_draft`, `manager_bid_drafts` | oui : `manager_full_draft` | oui : `manager_bid_drafts` | rien de connu |
| `place_manager_bid(uuid,uuid,integer)` | connecté | participant, mercato ouvert | `manager_full_draft`, `manager_bids`, `manager_round_finish` | oui : `manager_full_draft` | oui : `manager_bids`, `manager_round_finish` | anomalie suivie #3274 |
| `withdraw_manager_bid(uuid,uuid)` | connecté | participant, mercato ouvert | `manager_round_finish`, `manager_bids` | s. o. | oui : `manager_round_finish` | rien de connu |
| `finish_manager_round(uuid)` | connecté | participant, tour en cours | `manager_round_finish`, `manager_open_ended_mercato`, `mercato_reveal` | non | oui : `manager_round_finish` | taille réelle : non joué |
| `close_my_manager_mercato(uuid)` | connecté | participant, équipe conforme | `e2e/manager-close-mine`, `manager_open_ended_mercato` | non | oui : `e2e/manager-close-mine` | taille réelle : non joué |
| `manager_round_progress(uuid)` | connecté | participant | `cheater_manager_league`, `break_check_v070`, `manager_round_finish` | joué à 500 (journal 2369) | oui : `cheater_manager_league` | rien de connu |
| `manager_bid_rounds(uuid)` | connecté | participant | `manager_mercato_review`, `manager_round_reveal` | non | oui : `manager_mercato_review` | taille réelle : non joué |
| `mark_manager_round_revealed(uuid,integer)` | connecté | participant | `manager_round_reveal` | s. o. | oui : `manager_round_reveal` | rien de connu |
| `manager_express_transfer_state(uuid)` | connecté | participant | `manager_scout_express_transfer`, `joker_emergency_stop` | s. o. | oui : `manager_scout_express_transfer` | faille suivie #3270 |
| `sign_manager_express_transfer(uuid,uuid,uuid)` | connecté | participant | `manager_scout_express_transfer` | non | oui : `manager_scout_express_transfer` | taille réelle : non joué ; failles suivies #3270, #3271 |

### Alignement, duel et cartes Manager

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `my_manager_lineups(uuid)` | connecté | participant, pour soi | `manager_lineups` | non | oui : `manager_lineups` | taille réelle : non joué |
| `save_manager_lineup(uuid,uuid,jsonb)` | connecté | participant, avant le verrou | `manager_lineup_carry_over`, `manager_lineups`, `break_check_v062` | non | oui : `manager_lineup_carry_over`, `manager_lineups` | taille réelle : non joué ; faille suivie #3271 |
| `my_manager_sheet(uuid,uuid)` | connecté | participant, pour soi | `cheater_manager_league`, `manager_sheet_read` | non | oui : `cheater_manager_league` | taille réelle : non joué |
| `my_manager_score(uuid,uuid)` | connecté | participant, pour soi | `manager_scores` | non | oui : `manager_scores` | taille réelle : non joué |
| `manager_duel_lineups(uuid,uuid)` | connecté | participant, après le verrou | `manager_duel_lineups`, `break_check_v062` | non | oui : `manager_duel_lineups`, `break_check_v062` | taille réelle : non joué |
| `coach_manager_lineup(uuid,uuid,uuid,uuid,text)` | connecté | participant qui a la carte | `manager_jokers` | s. o. | oui : `manager_jokers` | faille suivie #3270 ; anomalie suivie #3002 |
| `play_manager_joker(uuid,uuid,text,uuid,text)` | connecté | participant, avant le verrou | `manager_jokers`, `manager_personal_best`, `manager_scout_express_transfer` | s. o. | oui : `manager_jokers`, `manager_personal_best` | anomalies suivies #3272, #3273 |
| `remove_manager_joker(uuid,uuid)` | connecté | participant, avant le verrou | `manager_jokers`, `manager_scout_express_transfer` | s. o. | oui : `manager_jokers` | rien de connu |
| `manager_joker_duel(uuid,uuid)` | connecté | participant, son propre duel | `manager_jokers` | s. o. | oui : `manager_jokers` | rien de connu |
| `manager_scout_report(uuid,uuid)` | connecté | participant qui a joué Scout | `manager_scout_express_transfer` | s. o. | oui : `manager_scout_express_transfer` | rien de connu |
| `manager_starter_records(uuid,uuid)` | connecté | participant, pour soi | `cheater_manager_league`, `manager_personal_best` | s. o. | oui : `cheater_manager_league` | rien de connu |

### Remplacer un participant Manager

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `manager_replaceable(uuid)` | connecté | participant | `manager_replacement_refusal`, `manager_replacement_inactive` | s. o. | oui : `manager_replacement_refusal` | rien de connu |
| `manager_replacement_place(uuid,uuid)` | connecté | qui peut remplacer cette place | `cheater_manager_league`, `manager_replacement`, `manager_replacement_inactive` | s. o. | oui : `cheater_manager_league` | rien de connu |
| `search_manager_replacement(uuid,uuid,text)` | connecté | qui peut remplacer cette place | `combined_attacks_manager`, `manager_replacement`, `break_check_v063` | oui : `manager_replacement` | oui : `combined_attacks_manager` | rien de connu |
| `invite_manager_replacement(uuid,uuid,text)` | connecté | le partant, ou le créateur si inactif | `break_check_v063`, `manager_replacement_refusal`, `manager_replacement` | s. o. | oui : `break_check_v063`, `manager_replacement_refusal` | rien de connu |
| `cancel_manager_replacement(uuid)` | connecté | le partant, le créateur, l'invité | `manager_replacement_break_check`, `manager_replacement_inactive`, `manager_replacement` | s. o. | oui : `manager_replacement_break_check` | rien de connu |
| `answer_manager_replacement(uuid,boolean)` | connecté | l'invité | `break_check_v063`, `manager_replacement_inactive`, `manager_replacement` | s. o. | oui : `break_check_v063`, `manager_replacement_inactive` | rien de connu |
| `my_manager_replacement_invitations()` | connecté | soi | `break_check_v063`, `manager_replacement`, `manager_replacement_inactive` | s. o. | oui : `break_check_v063` | rien de connu |
| `my_manager_replacement_notices()` | connecté | soi | `cheater_manager_league`, `manager_replacement_inactive` | s. o. | oui : `cheater_manager_league` | rien de connu |
| `manager_takeovers(uuid)` | connecté | participant | `cheater_manager_league`, `break_check_v063`, `manager_replacement` | s. o. | oui : `cheater_manager_league` | rien de connu |

### Manager express

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `save_express_team(uuid,jsonb)` | connecté | connecté, avant le verrou | `break_check_v066`, `manager_express_lock_moves`, `manager_express_teams` | non | oui : `break_check_v066`, `manager_express_lock_moves` | taille réelle : non joué |
| `express_ranking(uuid,boolean)` | connecté | connecté ; membre pour une ligue | `manager_express_ranking`, `manager_express_break_check_v0661` | non | oui : `manager_express_ranking` | taille réelle : non joué |

### Athlètes, côté public

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `athlete_list(text,text[],text,boolean,text,boolean,integer,text,integer,integer)` | visiteur, connecté | tous | `france_elite_participation`, `public_athletes`, `athletes_private_columns` | oui : `france_elite_participation` | non | au changement de saison : non joué |
| `athlete_participation(uuid)` | visiteur, connecté | tous | `france_elite_participation`, `manager_price_three_seasons`, `draft_competition_functions` | oui : `france_elite_participation` | oui : `manager_price_three_seasons` | rien de connu |
| `athlete_game_season()` | visiteur, connecté | tous | `public_athletes` | s. o. | oui : `public_athletes` | rien de connu |
| `athlete_countries()` | connecté | connecté | `admin-log-repository.contract`, `athlete-admin-repository.contract` | s. o. | s. o. | rien de connu |
| `search_athletes(text,text,text,text,integer)` | connecté | connecté | `admin-log-repository.contract`, `athlete-admin-repository.contract` | non | s. o. | taille réelle : non joué |

### Back-office : compétitions, finales, résultats

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `admin_create_competition(text,text,text,text,text,date,date,text)` | connecté | admin | `admin_competitions`, `break_check_v046`, `competition_venue` | s. o. | s. o. | rien de connu |
| `admin_update_competition(text,text,text,text,text,date,date,text)` | connecté | admin | `chaotic_player`, `edit_competitions`, `national_team_publish_race` | non | oui : `chaotic_player` | taille réelle : non joué |
| `admin_delete_competition(text)` | connecté | admin | `edit_competitions`, `national_team_publish_race` | non | non | taille réelle : non joué ; après coup : non joué ; anomalie suivie #2960 |
| `admin_publish_competition(text)` | connecté | admin | `break_check_v046`, `break_check_v0681`, `draft_competitions` | s. o. | non | après coup : non joué |
| `admin_set_featured_competition(text)` | connecté | admin | `featured_competition` | s. o. | non | après coup : non joué |
| `admin_set_competition_athlete(text,uuid,boolean)` | connecté | admin | `admin_competitions` | non | non | taille réelle : non joué ; après coup : non joué |
| `admin_add_event(text,text,text,text,text,timestamp with time zone,timestamp with time zone)` | connecté | admin | `scale_late_first_lock`, `admin_competitions`, `national_team_publish_race` | s. o. | oui : `scale_late_first_lock` | rien de connu |
| `admin_update_event(text,text,timestamp with time zone,timestamp with time zone,boolean,text)` | connecté | admin | `event_edit_keeps_lock`, `joker_stop_reopened`, `event_settings_locked` | non | oui : `event_edit_keeps_lock`, `joker_stop_reopened` | taille réelle : non joué |
| `admin_delete_event(text)` | connecté | admin | `manager_express_keeps_rows`, `edit_competitions`, `scale_first_lock` | non | oui : `manager_express_keeps_rows` | taille réelle : non joué |
| `admin_shift_competition_events(text,integer)` | connecté | admin | `manager_express_lock_moves`, `break_check_v0694`, `shift_competition_events` | non | oui : `manager_express_lock_moves`, `break_check_v0694` | taille réelle : non joué |
| `admin_set_next_round(text,text)` | connecté | admin | `break_check_v0772`, `link_rounds`, `break_check_v0775` | s. o. | s. o. | déroulé des séries hors jeu |
| `promote_to_next_round(uuid,integer)` | connecté | admin | `break_check_v0775`, `break_check_v0772`, `import_withdrawn` | s. o. | oui : `break_check_v0775` | déroulé des séries hors jeu |
| `admin_import_program(text,jsonb,jsonb)` | connecté | admin | `program_import_undo_locked`, `break_check_v0762`, `admin_import_program`, `program_pdf_marks`, `import_name_variants`, `program_import_size` | oui : `program_import_size` | oui : `program_import_undo_locked` | rien de connu |
| `admin_program_finals(text)` | connecté | admin | `admin_import_program`, `program-import-repository.contract` | oui : `program-import-repository.contract` | non | après coup : non joué |
| `admin_undo_program_import(text)` | connecté | admin | `program_import_undo_race`, `program_import_undo_locked`, `program_import_undo_merged`, `undo_import_keeps_merged`, `break_check_v0793`, `break_check_v0795`, `admin_import_program`, `program_import_size` | oui : `program_import_size` | oui : `program_import_undo_race`, `program_import_undo_locked` | engagés d'un doublon fusionné : non rejoué, #3391 |
| `admin_import_start_list(uuid,jsonb,jsonb,uuid[])` | connecté | admin | `break_check_v0772`, `withdrawn_athlete`, `break_check_v061_1`, `import_name_variants` | non | oui : `break_check_v0772`, `withdrawn_athlete` | taille réelle : non joué |
| `set_start_list(uuid,jsonb,uuid[])` | connecté | admin | `break_check_v0772`, `withdrawn_athlete`, `set_start_list` | non | oui : `break_check_v0772`, `withdrawn_athlete` | taille réelle : non joué |
| `admin_start_list_picks(uuid)` | connecté | admin | `withdrawn_athlete` | non | s. o. | taille réelle : non joué |
| `admin_set_event_odds(uuid,jsonb)` | connecté | admin | `event_odds`, `podium_gaps`, `withdrawn_athlete` | non | oui : `event_odds` | taille réelle : non joué |
| `admin_event_prediction_count(uuid)` | connecté | admin | `admin_event_prediction_count`, `break_check_v058` | non | oui : `admin_event_prediction_count` | taille réelle : non joué |
| `set_results(uuid,jsonb)` | connecté | admin | `result_locks_event`, `cancel_event`, `set_results` | non | oui : `result_locks_event`, `cancel_event` | taille réelle : non joué |
| `admin_set_performances(uuid,jsonb)` | connecté | admin | `result_sheet`, `break_check_v073`, `event_performances` | joué à 500 (journal 2369) | oui : `result_sheet`, `break_check_v073` | rien de connu |
| `set_event_scores(uuid,jsonb)` | connecté | admin | `cancel_event`, `break_check_v0731`, `set_event_scores` | joué à 500 (journal 2369) | oui : `cancel_event`, `break_check_v0731` | rien de connu |
| `admin_cancel_event(text,text,text)` | connecté | admin | `break_check_v073`, `cancel_event`, `break_check_v0772` | non | oui : `break_check_v073`, `cancel_event` | taille réelle : non joué |
| `admin_restore_event(text)` | connecté | admin | `cancel_event`, `restored_sabotage`, `break_check_v073` | non | oui : `cancel_event`, `restored_sabotage` | taille réelle : non joué |
| `admin_event_cancellation(uuid)` | connecté | admin | `cancel_event`, `break_check_v073` | joué à 500 (journal 2369) | s. o. | rien de connu |
| `admin_cancel_competition_rest(text,text,text)` | connecté | admin | `cancel_competition_rest`, `break_check_v073`, `break_check_v0731` | non | oui : `cancel_competition_rest` | taille réelle : non joué |
| `admin_competition_cancellation(text)` | connecté | admin | `cancel_competition_rest` | non | oui : `cancel_competition_rest` | taille réelle : non joué |
| `admin_evening_story(text,date)` | connecté | admin | `break_check_v076`, `admin_evening_story`, `break_check_v0761` | joué à 500 (journal 2369) | oui : `break_check_v076` | rien de connu |
| `admin_game_evenings(text)` | connecté | admin | `game_moments`, `break_check_v065` | joué à 500 (journal 2369) | oui : `game_moments` | rien de connu |
| `admin_publish_game_moments(text,date[],jsonb)` | connecté | admin | `game_moments`, `season_game_moments`, `break_check_v065` | non | oui : `game_moments` | taille réelle : non joué |
| `admin_game_season(integer)` | connecté | admin | `season_game_moments`, `ranking_exclusion_reads` | joué à 500 (journal 2369) | oui : `season_game_moments` | rien de connu |
| `admin_publish_season_moments(integer,jsonb)` | connecté | admin | `season_game_moments` | non | oui : `season_game_moments` | taille réelle : non joué |
| `admin_moment_leagues(text)` | connecté | admin | `league_moments`, `league_jokers_feed_and_alert` | joué à 500 (journal 2369) | non | après coup : non joué ; anomalie suivie #3286 |
| `admin_publish_league_moments(uuid,jsonb)` | connecté | admin | `league_moments`, `league_jokers_feed_and_alert` | joué à 500 (journal 2369) | non | après coup : non joué ; anomalie suivie #3289 |
| `admin_set_frenchtrack_pick(uuid,uuid,uuid,uuid)` | connecté | admin, avant le verrou | `frenchtrack_challenge` | s. o. | oui : `frenchtrack_challenge` | rien de connu |
| `admin_remove_frenchtrack_pick(uuid)` | connecté | admin, avant le verrou | `frenchtrack_challenge` | s. o. | oui : `frenchtrack_challenge` | rien de connu |
| `admin_set_frenchtrack_points(uuid,integer)` | connecté | admin | `frenchtrack_challenge`, `cancel_event` | s. o. | oui : `frenchtrack_challenge` | rien de connu |

### Back-office : jeux du championnat

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `admin_national_team(text)` | connecté | admin | `national_team_lock_follows`, `national_team_games` | s. o. | oui : `national_team_lock_follows` | rien de connu |
| `admin_save_national_team(text,date,timestamp with time zone,integer,integer,integer,integer,integer,integer,integer[])` | connecté | admin | `break_check_v068`, `national_team_publish_race`, `national_team_games` | s. o. | non | après coup : non joué |
| `admin_publish_national_team(text)` | connecté | admin | `national_team_lock_follows`, `national_team_publish_race`, `national_team_games` | s. o. | oui : `national_team_lock_follows`, `national_team_publish_race` | rien de connu |
| `admin_national_selection(text)` | connecté | admin | `national_selection`, `national_team_lock_follows` | non | oui : `national_selection` | taille réelle : non joué |
| `admin_publish_national_selection(text,date,date,jsonb,uuid,integer)` | connecté | admin | `national_selection`, `national_team_lock_follows` | non | oui : `national_selection` | taille réelle : non joué |
| `admin_pentathlon(text)` | connecté | admin | `pentathlon_questions`, `break_check_v0681` | s. o. | non | après coup : non joué |
| `admin_save_pentathlon(text,date,jsonb)` | connecté | admin | `pentathlon_questions`, `break_check_v068` | s. o. | oui : `pentathlon_questions` | rien de connu |
| `admin_publish_pentathlon(text)` | connecté | admin | `pentathlon_questions` | s. o. | non | après coup : non joué |
| `admin_pentathlon_answers(text)` | connecté | admin | `pentathlon_right_answers` | non | non | taille réelle : non joué ; après coup : non joué |
| `admin_validate_pentathlon_answer(uuid,text[],jsonb)` | connecté | admin | `pentathlon_right_answers`, `pentathlon_ranking` | s. o. | oui : `pentathlon_right_answers` | rien de connu |
| `admin_rank_pentathlon(text)` | connecté | admin | `pentathlon_right_answers`, `pentathlon_ranking` | non | non | taille réelle : non joué ; après coup : non joué |

### Back-office : barème, saison, jokers

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `admin_set_scale(jsonb,text,text)` | connecté | admin | `manager_joker_values`, `scoring_rules_admin`, `break_check_v069` | s. o. | non | après coup : non joué |
| `admin_correct_scale(text,jsonb,text,text,text,boolean)` | connecté | admin | `competition_scale`, `break_check_v069`, `break_check_v0691` | non | oui : `competition_scale` | taille réelle : non joué |
| `admin_set_scoring_rule(text,numeric)` | connecté | admin | `competition_scale`, `scoring_rules_admin`, `scoring_rule_bounds` | s. o. | oui : `competition_scale` | rien de connu |
| `admin_set_season_cutover(integer,integer)` | connecté | admin | `chaotic_player`, `season` | non | oui : `chaotic_player`, `season` | taille réelle : non joué |
| `set_joker_active(text,text,boolean)` | connecté | admin | `joker_stop_reopened`, `admin_joker_stats`, `break_check_v069` | s. o. | oui : `joker_stop_reopened` | rien de connu |
| `admin_cut_joker(text,text,text,text,text)` | connecté | admin | `joker_emergency_stop`, `joker_stop_reopened`, `break_check_v069` | non | oui : `joker_emergency_stop`, `joker_stop_reopened` | taille réelle : non joué |
| `admin_cancel_joker_cut(uuid)` | connecté | admin | `joker_emergency_stop` | s. o. | oui : `joker_emergency_stop` | rien de connu |
| `admin_finish_joker_cut(uuid)` | connecté | admin | `joker_emergency_stop`, `break_check_v069`, `joker_stop_reopened` | non | oui : `joker_emergency_stop` | taille réelle : non joué |
| `admin_restore_joker(text,text)` | connecté | admin | `joker_emergency_stop`, `break_check_v069`, `break_check_v0691` | non | oui : `joker_emergency_stop` | taille réelle : non joué |
| `admin_joker_cuts()` | connecté | admin | `break_check_v0691`, `joker_emergency_stop`, `break_check_v069` | s. o. | oui : `break_check_v0691` | rien de connu |
| `admin_joker_stats()` | connecté | admin | `admin_joker_stats` | joué à 500 (journal 2369) | non | après coup : non joué |

### Back-office : trophées, badges, exclusions

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `admin_badge_levels()` | connecté | admin | `rewards_admin` | non | s. o. | taille réelle : non joué |
| `admin_season_trophies(integer)` | connecté | admin | `trophy_announcements`, `cheater_accomplices` | non | oui : `cheater_accomplices` | taille réelle : non joué |
| `admin_replace_trophies(integer,jsonb,jsonb,jsonb)` | connecté | admin | `trophies`, `break_check_v0681`, `cheater_accomplices` | non | oui : `cheater_accomplices` | taille réelle : non joué |
| `admin_trophy_counts(integer)` | connecté | admin | `cheater_accomplices` | non | oui : `cheater_accomplices` | taille réelle : non joué |
| `admin_trophy_facts(integer)` | connecté | admin | `season`, `rewards_admin`, `break_check_v0681` | joué à 500 (journal 2369) | oui : `season`, `rewards_admin` | rien de connu |
| `admin_trophy_leagues(integer)` | connecté | admin | `rewards_admin`, `national_team_ranking`, `cheater_accomplices` | non | oui : `cheater_accomplices` | taille réelle : non joué |
| `admin_trophy_roll(integer,uuid)` | connecté | admin | `break_check_v0681`, `rewards_admin`, `cheater_accomplices` | non | oui : `cheater_accomplices` | taille réelle : non joué |
| `admin_trophy_witness()` | connecté | admin | `rewards_admin`, `trophies` | s. o. | oui : `rewards_admin` | rien de connu |
| `admin_trophy_witness_candidates()` | connecté | admin | `rewards_admin` | non | s. o. | taille réelle : non joué |
| `admin_trophy_witness_pending()` | connecté | admin | `rewards_admin` | s. o. | oui : `rewards_admin` | rien de connu |
| `admin_pick_trophy_witness(uuid,boolean)` | connecté | admin | `rewards_admin` | s. o. | oui : `rewards_admin` | rien de connu |
| `admin_set_trophy_witness(text)` | connecté | admin | `trophies` | s. o. | s. o. | rien de connu |
| `admin_podium_flags(integer)` | connecté | admin | `podium_flags`, `break_check_v067` | joué à 500 (journal 2369) | oui : `podium_flags` | anomalie suivie #3278 |
| `admin_dismiss_podium_flag(uuid,integer,uuid[])` | connecté | admin | `podium_flags`, `break_check_v067` | s. o. | s. o. | rien de connu |
| `admin_exclude_from_ranking(uuid[],uuid,integer,text)` | connecté | admin | `ranking_exclusions`, `break_check_v067`, `break_check_v0681` | non | oui : `ranking_exclusions` | taille réelle : non joué ; anomalie suivie #3281 |

### Back-office : ligues et signalements

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `admin_list_leagues()` | connecté | admin | `league_admin`, `admin_leagues`, `league_reports` | joué à 500 (journal 2369) | non | après coup : non joué |
| `admin_league_file(uuid)` | connecté | admin | `league_admin`, `break_check_v071` | joué à 500 (journal 2369) | non | après coup : non joué |
| `admin_league_counting(uuid)` | connecté | admin | `admin_leagues`, `outfit_reads` | non | non | taille réelle : non joué ; après coup : non joué |
| `admin_rename_league(uuid,text)` | connecté | admin | `league_reports`, `official_league`, `break_check_v0711` | s. o. | s. o. | rien de connu |
| `admin_delete_league(uuid)` | connecté | admin | `official_league`, `report_queue` | non | non | taille réelle : non joué ; après coup : non joué |
| `admin_remove_league_member(uuid,uuid)` | connecté | admin | `admin_leagues`, `league_departures` | non | non | taille réelle : non joué ; après coup : non joué |
| `admin_set_league_admin(uuid,uuid)` | connecté | admin | `league_admin`, `break_check_v071`, `break_check_v0711` | s. o. | oui : `league_admin` | rien de connu |
| `admin_set_official_league(uuid,boolean)` | connecté | admin | `league_official_switch`, `break_check_v0711`, `official_league_creator` | oui : `league_official_switch` | oui : `league_official_switch` | faille suivie #2694 |
| `admin_dismiss_league_reports(uuid)` | connecté | admin | `league_report_repeats`, `admin_leagues` | s. o. | oui : `league_report_repeats` | rien de connu |
| `admin_next_report(uuid)` | connecté | admin | `report_queue`, `stand_reactions_attacks`, `moment_reactions` | non | oui : `report_queue` | taille réelle : non joué |
| `admin_decide_report(text,uuid,text,text)` | connecté | admin | `report_queue`, `pseudo_reports`, `break_check_v071` | s. o. | oui : `report_queue` | rien de connu |

### Back-office : joueurs, équipe, journal

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `admin_list_players(text,text,uuid,integer,integer)` | connecté | admin | `admin_player_search`, `pseudo_reports`, `admin_player_file` | joué à 500 (journal 2369) | s. o. | rien de connu |
| `admin_player_counts()` | connecté | admin | `admin_player_search`, `pseudo_report_variants`, `pseudo_reports` | non | s. o. | taille réelle : non joué |
| `admin_player_file(uuid)` | connecté | admin | `admin_player_file`, `pseudo_reports`, `pseudo_report_variants` | joué à 500 (journal 2369) | oui : `admin_player_file` | rien de connu |
| `admin_player_leagues(uuid)` | connecté | admin | `admin_players` | non | non | taille réelle : non joué ; après coup : non joué |
| `admin_find_player_by_email(text)` | connecté | admin | `admin_player_search`, `break_check_v071` | s. o. | non | après coup : non joué |
| `admin_suspend_player(uuid,text,text)` | connecté | admin | `player_sanctions`, `player_moderation`, `break_check_v071` | s. o. | oui : `player_sanctions` | faille suivie #2677 |
| `admin_lift_suspension(uuid)` | connecté | admin | `player_sanctions`, `player_moderation`, `admin_player_file` | s. o. | oui : `player_sanctions` | rien de connu |
| `admin_warn_player(uuid,text)` | connecté | admin | `player_sanctions`, `break_check_v071` | s. o. | oui : `player_sanctions` | rien de connu |
| `admin_replace_pseudo(uuid,text)` | connecté | admin | `pseudo_reports`, `break_check_v071`, `pseudo_report_variants` | s. o. | oui : `pseudo_reports` | rien de connu |
| `admin_sign_out_player(uuid)` | connecté | admin | `admin_sign_out_player`, `break_check_v071` | s. o. | oui : `admin_sign_out_player` | rien de connu |
| `admin_delete_player(uuid,text)` | connecté | admin | `manager_player_left`, `admin_player_file`, `manager_creator_deleted` | non | oui : `manager_player_left` | taille réelle : non joué |
| `admin_record_sign_in(text)` | connecté | admin | `admin_devices` | s. o. | s. o. | rien de connu |
| `admin_log_security_event(text,jsonb)` | connecté | admin | `admin_log_history`, `admin_player_search`, `break_check_v071` | s. o. | s. o. | rien de connu |
| `admin_undo_action(uuid)` | connecté | admin | `break_check_v0711`, `admin_log_history`, `break_check_v071` | non | oui : `break_check_v0711`, `admin_log_history` | taille réelle : non joué |
| `admin_team()` | connecté | admin | `admin_team` | s. o. | s. o. | rien de connu |
| `admin_add_admin(text)` | connecté | propriétaire de l'app | `admin_team` | s. o. | s. o. | rien de connu |
| `admin_remove_admin(uuid)` | connecté | propriétaire de l'app | `admin_team` | s. o. | s. o. | rien de connu |
| `admin_job_runs()` | connecté | admin | `job_runs`, `admin_push_health` | non | oui : `job_runs` | taille réelle : non joué |
| `admin_game_pulse()` | connecté | admin | `admin_game_pulse` | joué à 500 (journal 2369) | oui : `admin_game_pulse` | rien de connu |

### Back-office : communauté et push

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `admin_publish_announcement(text,text,text,text,boolean,timestamp with time zone,timestamp with time zone)` | connecté | admin | `announcement_schedule`, `break_check_v059`, `stand_reactions_attacks` | s. o. | oui : `announcement_schedule` | rien de connu |
| `admin_remove_announcement(uuid)` | connecté | admin | `community.contract` | s. o. | s. o. | rien de connu |
| `admin_create_poll(text,text[],timestamp with time zone,boolean)` | connecté | admin | `community`, `stand_reactions_attacks` | s. o. | s. o. | rien de connu |
| `admin_remove_poll(uuid)` | connecté | admin | `community.contract` | s. o. | s. o. | rien de connu |
| `admin_polls(integer)` | connecté | admin | `community_notify` | non | non | taille réelle : non joué ; après coup : non joué |
| `admin_suggestions()` | connecté | admin | `suggestions` | non | s. o. | taille réelle : non joué |
| `admin_set_suggestion_status(uuid,text,text)` | connecté | admin | `suggestions` | s. o. | s. o. | rien de connu |
| `admin_fun_facts()` | connecté | admin | `fun_facts` | non | s. o. | taille réelle : non joué |
| `admin_save_fun_fact(uuid,jsonb)` | connecté | admin | `fun_facts` | s. o. | s. o. | rien de connu |
| `admin_delete_fun_fact(uuid)` | connecté | admin | `fun_facts` | s. o. | s. o. | rien de connu |
| `admin_set_fun_facts_enabled(boolean)` | connecté | admin | `fun_facts` | s. o. | s. o. | rien de connu |
| `admin_schedule_push(text,text,text,text,uuid,boolean)` | connecté | admin | `admin_push`, `break_check_v059` | non | oui : `admin_push` | taille réelle : non joué |
| `admin_send_push_now(uuid)` | connecté | admin | `break_check_v059`, `admin_push` | non | oui : `break_check_v059` | taille réelle : non joué |
| `admin_cancel_push(uuid)` | connecté | admin | `break_check_v059`, `admin_push` | s. o. | oui : `break_check_v059` | rien de connu |
| `admin_push_audience(text,uuid)` | connecté | admin | `push_daily_cap`, `admin_push`, `break_check_v059` | non | oui : `push_daily_cap` | taille réelle : non joué |
| `admin_push_state()` | connecté | admin | `break_check_v059`, `admin_push` | s. o. | non | après coup : non joué |
| `admin_push_targets()` | connecté | admin | `break_check_v059` | non | s. o. | taille réelle : non joué |
| `admin_pushes_history(integer)` | connecté | admin | `break_check_v059`, `push_opens`, `push_daily_cap` | non | s. o. | taille réelle : non joué |

### Back-office : clubs

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `admin_list_clubs(text,boolean,integer)` | connecté | admin | `admin_clubs`, `club_merge` | oui : `admin_clubs` | s. o. | rien de connu |
| `admin_save_club(uuid,text,text,text)` | connecté | admin | `admin_clubs`, `club_notices` | s. o. | s. o. | rien de connu |
| `admin_validate_club(uuid)` | connecté | admin | `admin_clubs`, `club_notices`, `club_undo` | s. o. | s. o. | rien de connu |
| `admin_delete_club(uuid)` | connecté | admin | `admin_clubs`, `club_notices` | non | s. o. | taille réelle : non joué |
| `admin_merge_club(uuid,uuid)` | connecté | admin | `club_merge`, `break_check_v061`, `club_undo` | non | s. o. | taille réelle : non joué |
| `admin_club_merges(uuid)` | connecté | admin | `break_check_v061`, `club_undo` | non | s. o. | taille réelle : non joué |
| `admin_undo_club_change(uuid)` | connecté | admin | `club_undo`, `break_check_v061` | non | oui : `club_undo` | taille réelle : non joué |
| `admin_set_club_min_players(integer)` | connecté | admin | `break_check_v058`, `club_ranking_settings` | non | non | taille réelle : non joué ; après coup : non joué |

### Back-office : athlètes et disciplines

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `create_athlete(text,text,text,text)` | connecté | admin | `break_check_v061`, `create_athlete` | s. o. | s. o. | rien de connu |
| `admin_create_athletes(jsonb,text)` | connecté | admin | `break_check_v058`, `break_check_v0761`, `admin_import_relay_teams`, `program_import_size` | oui : `program_import_size` | s. o. | rien de connu |
| `admin_import_athletes(jsonb)` | connecté | admin | `athlete_merge` | non | s. o. | taille réelle : non joué |
| `admin_update_athlete(uuid,text,text,text)` | connecté | admin | `admin_athletes` | s. o. | s. o. | rien de connu |
| `admin_delete_athlete(uuid)` | connecté | admin | `athlete_merge`, `combined_attacks_league` | s. o. | oui : `combined_attacks_league` | rien de connu |
| `admin_athlete_uses(uuid)` | connecté | admin | `athlete_merge` | non | non | taille réelle : non joué ; après coup : non joué |
| `admin_athlete_merge_conflicts(uuid,uuid)` | connecté | admin | `athlete_merge` | non | non | taille réelle : non joué ; après coup : non joué |
| `admin_merge_athlete(uuid,uuid)` | connecté | admin | `break_check_v0775`, `athlete_merge`, `break_check_v075` | non | oui : `break_check_v0775`, `athlete_merge` | taille réelle : non joué ; anomalie suivie #2871 |
| `admin_mark_not_duplicate(uuid,uuid)` | connecté | admin | `athlete_quality`, `athletes_v057_attacks` | s. o. | s. o. | rien de connu |
| `admin_unmark_not_duplicate(uuid,uuid)` | connecté | admin | `athletes_v057_attacks`, `athlete_quality` | s. o. | s. o. | rien de connu |
| `admin_next_athlete_duplicate()` | connecté | admin | `athlete_quality`, `athletes_v057_attacks` | non | s. o. | taille réelle : non joué |
| `admin_athlete_quality_counts()` | connecté | admin | `athlete_quality`, `athletes_v057_attacks` | non | s. o. | taille réelle : non joué |
| `admin_athletes_by_quality(text,integer)` | connecté | admin | `athlete_quality`, `athletes_v057_attacks` | non | s. o. | taille réelle : non joué |
| `admin_add_athlete_name_variants(jsonb)` | connecté | admin | `break_check_v058`, `athlete_name_variants` | s. o. | s. o. | rien de connu |
| `admin_remove_athlete_name_variant(uuid,text)` | connecté | admin | `athlete_name_variants` | s. o. | s. o. | rien de connu |
| `admin_set_athlete_discipline(uuid,text,boolean)` | connecté | admin | `admin_athletes` | s. o. | s. o. | rien de connu |
| `admin_remove_athlete_discipline(uuid,text)` | connecté | admin | `admin_athletes`, `combined_attacks_league` | s. o. | oui : `combined_attacks_league` | rien de connu |
| `admin_apply_deduced_disciplines(jsonb)` | connecté | admin | `deduced_disciplines`, `athletes_v057_attacks` | non | s. o. | taille réelle : non joué |
| `admin_undo_deduced_disciplines(uuid)` | connecté | admin | `deduced_disciplines`, `athletes_v057_attacks` | non | s. o. | taille réelle : non joué |
| `admin_discipline_evidence(integer)` | connecté | admin | `deduced_disciplines`, `athletes_v057_attacks` | non | s. o. | taille réelle : non joué |
| `admin_set_athlete_record(uuid,text,text,text,numeric,date)` | connecté | admin | `break_check_v0731`, `break_check_v0733`, `admin_athletes`, `combined_attacks_league`, `break_check_v0793` | s. o. | oui : `combined_attacks_league` | rien de connu |
| `admin_settle_record_gap(uuid,text,text,text)` | connecté | admin | `record_gap_reopened`, `athlete_record_gaps`, `break_check_v0731` | s. o. | oui : `record_gap_reopened` | rien de connu |
| `admin_dismiss_record_proposal(uuid,text,text)` | connecté | admin | `athlete_race_counts` | s. o. | s. o. | rien de connu |
| `admin_link_athlete_wikidata(uuid,text)` | connecté | admin | `athletes_wikidata`, `athlete_record_gaps`, `forgotten_waiting_marks` | s. o. | s. o. | rien de connu |
| `admin_unlink_athlete_wikidata(uuid)` | connecté | admin | `record_read_unlink_race`, `unlinked_page_gives_records_back`, `athletes_wikidata` | s. o. | oui : `record_read_unlink_race` | rien de connu |
| `admin_mark_athlete_absent_from_wikidata(uuid)` | connecté | admin | `athletes_wikidata`, `break_check_v0733`, `forgotten_waiting_marks` | s. o. | s. o. | rien de connu |
| `admin_link_safe_wikidata(jsonb)` | connecté | admin | `safe_wikidata_links`, `break_check_v058`, `break_check_v0733` | non | s. o. | taille réelle : non joué |
| `admin_undo_safe_wikidata_links(uuid)` | connecté | admin | `safe_wikidata_links`, `break_check_v058`, `break_check_v0733` | non | s. o. | taille réelle : non joué |
| `admin_wikidata_save_candidates(uuid,jsonb)` | connecté | admin (script) | `athletes_wikidata` | s. o. | s. o. | rien de connu |
| `admin_wikidata_save_identity(uuid,text,date,text)` | connecté | admin (script) | `athletes_wikidata` | s. o. | s. o. | rien de connu |
| `admin_wikidata_save_link(uuid,text)` | connecté | admin (script) | `athletes_wikidata` | s. o. | s. o. | rien de connu |
| `admin_wikidata_save_record(uuid,text,text,text,numeric,date,text)` | connecté | admin (script) | `record_read_unlink_race`, `athletes_wikidata`, `break_check_v0733` | s. o. | oui : `record_read_unlink_race` | anomalie suivie #2777 |
| `admin_link_athlete_world_athletics(uuid,text)` | connecté | admin | `athletes_world_athletics_admin`, `break_check_v0733`, `forgotten_waiting_marks` | s. o. | s. o. | rien de connu |
| `admin_unlink_athlete_world_athletics(uuid)` | connecté | admin | `record_read_unlink_race`, `athletes_world_athletics_admin`, `unlinked_page_gives_records_back` | s. o. | oui : `record_read_unlink_race` | rien de connu |
| `admin_mark_athlete_absent_from_world_athletics(uuid)` | connecté | admin | `athletes_world_athletics_admin`, `forgotten_waiting_marks`, `unlinked_page_gives_records_back` | s. o. | s. o. | rien de connu |
| `create_discipline(text,text,text,boolean,numeric)` | connecté | admin | `create_discipline` | s. o. | s. o. | rien de connu |
| `admin_delete_discipline(text)` | connecté | admin | `discipline_bounds`, `combined_attacks_league` | s. o. | oui : `combined_attacks_league` | rien de connu |
| `admin_set_discipline_rules(text,numeric,numeric,boolean,numeric,numeric)` | connecté | admin | `discipline_bounds`, `discipline_rules`, `break_check_v069`, `combined_attacks_league` | s. o. | oui : `combined_attacks_league` | rien de connu |
| `set_discipline_tolerance(text,numeric)` | connecté | admin | `disciplines`, `discipline_rules`, `combined_attacks_league` | s. o. | oui : `combined_attacks_league` | rien de connu |
| `admin_discipline_marks()` | connecté | admin | `discipline_bounds` | non | s. o. | taille réelle : non joué |
| `admin_set_discipline_sheet(text,text,text)` | connecté | admin | `break_check_v064`, `discipline_sheets` | s. o. | s. o. | rien de connu |
| `admin_set_discipline_record(text,text,text,numeric,text,integer)` | connecté | admin | `break_check_v064`, `discipline_sheets` | s. o. | s. o. | rien de connu |

### Back-office : courses du passé et participation

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `admin_import_race_meeting(uuid,text,date,text,text,jsonb,jsonb,jsonb,jsonb)` | connecté | admin | `break_check_v061`, `admin_import_race_meeting`, `break_check_v061_1` | non | s. o. | taille réelle : non joué |
| `admin_save_race_meeting(uuid,text,date,text,text,jsonb,jsonb)` | connecté | admin | `athlete_race_counts`, `break_check_v0701`, `manager_price_same_race` | non | s. o. | taille réelle : non joué |
| `admin_delete_race_meeting(uuid)` | connecté | admin | `break_check_v0701` | non | non | taille réelle : non joué ; après coup : non joué |
| `admin_undo_meeting_import(uuid)` | connecté | admin | `break_check_v061_1`, `meeting_import_undo`, `undo_import_keeps_merged`, `break_check_v0795`, `break_check_v061` | non | oui : `break_check_v061_1` | failles suivies #3404, #3405 |
| `admin_set_competition_race_level(uuid,text)` | connecté | admin | `athlete_race_counts` | s. o. | non | après coup : non joué |
| `admin_set_athlete_race_count(uuid,integer,text,integer)` | connecté | admin | `break_check_v0701`, `athlete_race_counts`, `break_check_v070` | s. o. | oui : `break_check_v0701` | rien de connu |
| `athlete_race_counts(uuid)` | connecté | admin | `athlete_race_counts`, `athletes_private_columns`, `break_check_v061` | non | oui : `athlete_race_counts` | taille réelle : non joué |
| `admin_athlete_participation(uuid)` | connecté | admin | `france_elite_participation`, `manager_price_curve`, `every_athlete_participation` | oui : `france_elite_participation` | oui : `manager_price_curve` | rien de connu |
| `admin_every_athlete_participation()` | connecté | admin | `every_athlete_participation`, `break_check_v073` | non | non | taille réelle : non joué ; après coup : non joué |

### Back-office : Manager

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `admin_set_manager_rules(jsonb,text[])` | connecté | admin | `cheater_manager_league`, `break_check_v0621`, `manager_rules_playable` | s. o. | oui : `cheater_manager_league` | rien de connu |
| `admin_set_athlete_price(uuid,integer)` | connecté | admin | `cheater_manager_league`, `manager_catalogue`, `break_check_v0701` | s. o. | oui : `cheater_manager_league` | rien de connu |
| `admin_set_athlete_manager_profile(uuid,text)` | connecté | admin | `cheater_manager_league`, `manager_price_suggestion` | s. o. | oui : `cheater_manager_league` | rien de connu |
| `admin_apply_manager_prices(jsonb)` | connecté | admin | `manager_price_curve`, `break_check_v070`, `manager_price_eligible` | non | oui : `manager_price_curve` | taille réelle : non joué |
| `admin_apply_proposed_prices(jsonb)` | connecté | admin | `proposed_prices`, `break_check_v070`, `break_check_v058` | non | s. o. | taille réelle : non joué |
| `admin_undo_proposed_prices(uuid)` | connecté | admin | `proposed_prices`, `break_check_v058` | non | non | taille réelle : non joué ; après coup : non joué |
| `admin_frozen_manager_athletes()` | connecté | admin | `manager_price_curve` | non | oui : `manager_price_curve` | taille réelle : non joué |
| `admin_manager_price_eligible_athletes()` | connecté | admin | `manager_price_eligible`, `break_check_v0701`, `manager_price_corrected` | non | oui : `manager_price_eligible` | taille réelle : non joué |
| `admin_manager_pricing_season()` | connecté | admin | `manager_price_curve` | s. o. | oui : `manager_price_curve` | rien de connu |
| `admin_list_manager_leagues()` | connecté | admin | `admin_manager_leagues` | non | oui : `admin_manager_leagues` | taille réelle : non joué |
| `admin_manager_league_members(uuid)` | connecté | admin | `cheater_manager_league`, `admin_manager_leagues` | non | oui : `cheater_manager_league` | taille réelle : non joué |
| `admin_rename_manager_league(uuid,text)` | connecté | admin | `admin_manager_leagues` | s. o. | s. o. | rien de connu |
| `admin_delete_manager_league(uuid)` | connecté | admin | `cheater_manager_league`, `admin_manager_leagues` | non | oui : `cheater_manager_league` | taille réelle : non joué |
| `admin_remove_manager_member(uuid,uuid)` | connecté | admin | `manager_mercato_departure`, `admin_manager_leagues`, `manager_player_left` | s. o. | oui : `manager_mercato_departure` | rien de connu |
| `admin_manager_mercato_members(uuid)` | connecté | admin | `cheater_manager_league`, `admin_manager_mercatos`, `break_check_v067` | non | oui : `cheater_manager_league` | taille réelle : non joué |
| `admin_rerun_manager_round(uuid)` | connecté | admin | `admin_manager_mercatos` | non | oui : `admin_manager_mercatos` | taille réelle : non joué |
| `admin_manager_lined_up(uuid)` | connecté | admin | `cheater_manager_league`, `event_performances` | non | oui : `cheater_manager_league` | taille réelle : non joué |
| `admin_manager_scoring_sheet(text)` | connecté | admin | `manager_scores`, `manager_personal_best` | non | oui : `manager_scores` | taille réelle : non joué ; anomalie suivie #3275 |
| `admin_set_manager_scores(uuid,jsonb)` | connecté | admin | `manager_scores`, `manager_honours_corrected`, `break_check_v0771` | non | oui : `manager_scores`, `manager_honours_corrected` | taille réelle : non joué |
| `admin_manager_score_runs()` | connecté | admin | `manager_score_runs`, `cancel_event` | non | oui : `manager_score_runs`, `cancel_event` | taille réelle : non joué |
| `admin_finished_manager_seasons(uuid)` | connecté | admin | `manager_honours_corrected` | non | oui : `manager_honours_corrected` | taille réelle : non joué |
| `admin_create_express_evening(text)` | connecté | admin | `break_check_v066`, `manager_express_admin`, `break_check_v070` | s. o. | non | après coup : non joué |
| `admin_save_express_evening(uuid,integer,integer,jsonb)` | connecté | admin | `manager_express_lock_moves`, `break_check_v066`, `manager_express_admin` | non | oui : `manager_express_lock_moves` | taille réelle : non joué |
| `admin_publish_express_evening(uuid)` | connecté | admin | `manager_express_admin`, `manager_express_break_check_v0661`, `manager_express_keeps_rows` | s. o. | oui : `manager_express_admin` | rien de connu |

### Aides internes

| Fonction | Ouverte à | Qui y a droit | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `is_admin()` | connecté | connecté, pour soi | `admin_role`, `slow_query_indexes`, `trophy_announcements` | s. o. | s. o. | rien de connu |
| `private.is_owner()` | connecté | aide, pour soi | `admin-team.contract` | s. o. | s. o. | rien de connu |
| `private.is_blocked(uuid)` | connecté | aide | `player_sanctions`, `private_is_blocked`, `visitor_ranking` | s. o. | oui : `player_sanctions` | rien de connu |
| `private.hidden_from_ranking(uuid,uuid)` | connecté | aide | `ranking_exclusions` | s. o. | oui : `ranking_exclusions` | rien de connu |
| `private.general_exclusions(uuid[])` | connecté | aide | `ranking_exclusions`, `ranking_exclusion_reads` | non | oui : `ranking_exclusions` | taille réelle : non joué |
| `private.event_open(uuid)` | connecté | aide | `league_predictions` | s. o. | oui : `league_predictions` | rien de connu |
| `private.my_prediction(uuid)` | connecté | aide, pour soi | `league_predictions` | s. o. | s. o. | rien de connu |
| `private.league_counts_event(uuid,uuid)` | connecté | aide | `league_competitions` | s. o. | oui : `league_competitions` | rien de connu |
| `private.manager_locked(uuid)` | connecté | aide | `manager_jokers` | s. o. | oui : `manager_jokers` | rien de connu |
| `private.express_published(uuid)` | visiteur, connecté | aide | `manager_express_admin` | s. o. | s. o. | rien de connu |
| `private.express_team_visible(uuid,uuid)` | connecté | aide | `manager_express_teams` | s. o. | oui : `manager_express_teams` | rien de connu |
| `private.check_moment_member(uuid,text)` | connecté | aide | `moment_reactions` | s. o. | s. o. | rien de connu |
| `private.check_report_limit()` | connecté | aide | `limits`, `pseudo_reports` | oui : `limits` | oui : `limits` | faille suivie #2693 |
| `private.pseudo_key(text)` | connecté | aide | `pseudo_report_variants`, `unique_pseudo` | s. o. | s. o. | rien de connu |
| `private.lock_event_on_result(uuid)` | connecté | aide des résultats | `result_locks_event` | s. o. | oui : `result_locks_event` | rien de connu |
| `private.log_admin_action(text,uuid,jsonb)` | connecté | aide du journal | `admin_log_history` | s. o. | s. o. | rien de connu |
| `private.log_admin_change(text,uuid,jsonb,jsonb,jsonb,boolean,text)` | connecté | aide du journal | `admin_log_history` | s. o. | s. o. | rien de connu |

## Tables et vues

« Ouverte à » est le droit de lecture sur au moins une colonne. Le filtre est la règle de sécurité par ligne (RLS), résumée dans
« Qui lit quoi » : une table ouverte aux visiteurs sans règle pour eux ne leur rend rien. Les tables sans aucun droit de lecture
(`frenchtrack_picks`, `pseudo_reports`, `manager_replacements`, `reminder_log`…) ne sont pas dans la carte.

### Joueur et compte

| Table | Ouverte à | Qui lit quoi | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `profiles` | connecté | connecté (colonnes publiques) ; un visiteur n'y lit rien | `profile_columns`, `profiles`, `visitor_ranking`, `player_outfit` | non | s. o. | taille réelle : non joué ; faille suivie #1464 |
| `player_details` | visiteur, connecté | soi | `player_details`, `break_check_v074`, `visitor_ranking` | s. o. | s. o. | rien de connu |
| `consents` | visiteur, connecté | soi, admin | `consents` | s. o. | s. o. | faille suivie #2311 |
| `player_sanctions` | connecté | soi, admin | `player_sanctions`, `break_check_v071` | s. o. | oui : `player_sanctions` | rien de connu |
| `push_subscriptions` | visiteur, connecté | soi | `push_notifications`, `limits` | oui : `limits` | s. o. | faille suivie #1974 |
| `reminder_settings` | visiteur, connecté | soi | `reminders` | s. o. | s. o. | rien de connu |
| `program_alerts` | visiteur, connecté | soi | `program_alerts` | s. o. | s. o. | rien de connu |
| `club_notices` | visiteur, connecté | soi | `club_notices` | s. o. | s. o. | rien de connu |
| `clubs` | visiteur, connecté | tous ; club à valider : son auteur | `clubs`, `admin_clubs` | non | s. o. | taille réelle : non joué |
| `club_ranking_settings` | visiteur, connecté | tous | `club_ranking_settings`, `break_check_v058` | s. o. | s. o. | rien de connu |
| `badges` | visiteur, connecté | connecté | `badge_levels` | s. o. | s. o. | rien de connu |
| `user_badges` | visiteur, connecté | connecté | `badge_levels` | non | s. o. | taille réelle : non joué ; faille suivie #2678 |
| `trophies` | visiteur, connecté | soi, membres d'une même ligue | `trophies`, `trophy_seen`, `intruder_hidden_reads` | non | oui : `intruder_hidden_reads` | taille réelle : non joué |
| `suggestions` | visiteur, connecté | soi, admin | `suggestions` | non | s. o. | taille réelle : non joué |
| `announcements` | visiteur, connecté | connecté, une fois publiée ; admin | `announcement_schedule`, `community` | s. o. | oui : `announcement_schedule` | rien de connu |
| `polls` | visiteur, connecté | connecté | `community` | s. o. | oui : `community` | rien de connu |
| `poll_votes` | visiteur, connecté | soi | `community`, `stand_reactions_attacks` | s. o. | s. o. | rien de connu |
| `fun_facts` | connecté | connecté, si actif | `fun_facts` | s. o. | s. o. | rien de connu |
| `fun_fact_settings` | connecté | connecté | `fun_facts` | s. o. | s. o. | rien de connu |

### Compétitions, finales, pronos et points

| Table | Ouverte à | Qui lit quoi | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `competitions` | visiteur, connecté | tous ; brouillon : admin | `draft_competitions` | non | s. o. | taille réelle : non joué |
| `competition_athletes` | visiteur, connecté | tous ; brouillon : admin | `draft_competitions`, `admin_competitions` | non | s. o. | taille réelle : non joué |
| `events` | visiteur, connecté | tous ; brouillon : admin | `draft_competitions`, `seed_and_public_reads` | non | s. o. | taille réelle : non joué |
| `entries` | visiteur, connecté | tous ; brouillon : admin | `draft_competitions`, `seed_and_public_reads`, `set_start_list` | non | oui : `break_check_v0772` | taille réelle : non joué |
| `entry_withdrawals` | visiteur, connecté | tous ; brouillon : admin | `withdrawn_athlete`, `break_check_v0775` | s. o. | oui : `break_check_v0775` | rien de connu |
| `event_odds` | visiteur, connecté | tous ; brouillon : admin | `event_odds`, `draft_competitions` | non | oui : `event_odds` | taille réelle : non joué |
| `event_performances` | visiteur, connecté | tous ; brouillon : admin | `event_performances`, `draft_competition_results` | non | oui : `draft_competition_results` | taille réelle : non joué |
| `results` | visiteur, connecté | tous ; brouillon : admin | `draft_competition_results`, `seed_and_public_reads`, `set_results` | non | oui : `draft_competition_results` | taille réelle : non joué |
| `predictions` | visiteur, connecté | soi ; les autres après le verrou | `prediction_rules`, `prediction_columns`, `break_check_v064` | non | oui : `prediction_rules`, `result_locks_event` | taille réelle : non joué ; faille suivie #1463, #3255 |
| `reactions` | visiteur, connecté | connecté | `reactions`, `stand_reactions_attacks` | non | oui : `reactions` | taille réelle : non joué |
| `score_events` | connecté | connecté, sauf joueur caché ; admin | `visitor_ranking`, `set_event_scores`, `private_is_blocked` | oui : `ranking-repository.contract` | oui : `set_event_scores` | faille suivie #3259 |
| `scoring_rules` | visiteur, connecté | tous | `scoring_rules_admin`, `scoring_rule_bounds` | s. o. | s. o. | rien de connu |
| `season_settings` | visiteur, connecté | tous | `season` | s. o. | oui : `season` | rien de connu |
| `pentathlons` | connecté | connecté, une fois publié | `pentathlon_questions`, `break_check_v0681` | s. o. | s. o. | rien de connu |
| `bonus_questions` | connecté | connecté, une fois publié | `pentathlon_questions`, `pentathlon_right_answers` | s. o. | oui : `pentathlon_right_answers` | rien de connu |
| `bonus_answers` | connecté | soi | `pentathlon_answers`, `pentathlon_right_answers` | non | oui : `pentathlon_right_answers` | taille réelle : non joué ; faille suivie #1464 |
| `national_team_games` | connecté | connecté, une fois publié | `national_team_games`, `national_team_lock_follows` | s. o. | oui : `national_team_lock_follows` | rien de connu |
| `national_team_picks` | connecté | soi | `national_team_picks`, `break_check_v068` | oui : `break_check_v068` | oui : `national_team_ranking` | rien de connu |

### Ligues de pronos

| Table | Ouverte à | Qui lit quoi | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `leagues` | visiteur, connecté | créateur, membres | `league_rules`, `league_names_scope`, `break_check_v0711` | non | oui : `league_seasons` | taille réelle : non joué |
| `league_members` | visiteur, connecté | membres de la ligue | `league_rules`, `league_to_do_slugs`, `league_departures` | oui : `official_league` | oui : `league_departures` | rien de connu |
| `league_memberships` | visiteur, connecté | membres de la ligue, partis compris | `league_departures` | oui : `league_departures` | oui : `league_departures` | anomalie suivie #2656 |
| `league_competitions` | visiteur, connecté | membres | `league_competitions` | non | oui : `league_competitions` | taille réelle : non joué |
| `league_families` | visiteur, connecté | membres | `league_families` | s. o. | s. o. | rien de connu |
| `league_predictions` | connecté | membres ; écriture : soi, avant le verrou | `league_predictions`, `intruder_hidden_reads` | non | oui : `league_predictions`, `intruder_hidden_reads` | taille réelle : non joué |
| `league_jokers` | visiteur, connecté | membres, admin | `league_jokers`, `break_check_v065` | s. o. | oui : `joker_emergency_stop` | rien de connu |
| `league_joker_plays` | visiteur, connecté | soi ; membres après le verrou | `league_jokers`, `spy_trend` | non | oui : `league_jokers` | taille réelle : non joué ; faille suivie #3255 |
| `jokers` | visiteur, connecté | tous | `league_jokers`, `joker_emergency_stop` | s. o. | s. o. | rien de connu |
| `league_member_absences` | visiteur, connecté | membres | `league_departures` | non | oui : `league_departures` | taille réelle : non joué |
| `league_moments` | visiteur, connecté | membres | `league_moments`, `break_check_v065`, `intruder_hidden_reads` | non | oui : `intruder_hidden_reads` | taille réelle : non joué |
| `moment_reactions` | visiteur, connecté | membres | `moment_reactions`, `stand_reactions_attacks`, `intruder_hidden_reads` | non | oui : `intruder_hidden_reads` | taille réelle : non joué ; faille suivie #3258 |
| `moment_reaction_reports` | visiteur, connecté | soi | `moment_reactions` | s. o. | s. o. | rien de connu |
| `league_reports` | visiteur, connecté | soi | `league_reports` | s. o. | s. o. | rien de connu |
| `league_season_rankings` | visiteur, connecté | membres, admin | `league_seasons`, `ranking_exclusions` | non | oui : `league_seasons` | taille réelle : non joué ; anomalie suivie #2554 |

### Manager

| Table | Ouverte à | Qui lit quoi | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `manager_leagues` | visiteur, connecté | participants | `manager_leagues`, `break_check_v062` | s. o. | oui : `manager_mercato_launch` | rien de connu |
| `manager_members` | visiteur, connecté | participants | `manager_leagues`, `manager_round_reveal` | s. o. | oui : `manager_replacement` | rien de connu |
| `manager_competitions` | visiteur, connecté | connecté ; brouillon : admin | `draft_competition_results`, `manager_rules` | non | s. o. | taille réelle : non joué |
| `manager_rules` | visiteur, connecté | connecté | `manager_rules`, `manager_rules_playable` | s. o. | s. o. | rien de connu |
| `manager_league_jokers` | visiteur, connecté | participants, admin | `manager_jokers`, `joker_emergency_stop` | s. o. | oui : `joker_emergency_stop` | rien de connu |
| `manager_drafts` | visiteur, connecté | soi | `manager_bid_drafts`, `manager_full_draft` | oui : `manager_full_draft` | oui : `manager_leave` | rien de connu |
| `manager_bids` | visiteur, connecté | soi ; tous au tour clos, par `manager_round_bids` | `manager_bids`, `manager_round_reveal` | non | oui : `manager_round_reveal` | taille réelle : non joué |
| `manager_round_bids` | visiteur, connecté | participants, tour clos | `manager_round_reveal`, `manager_mercato_review` | non | oui : `manager_mercato_review` | taille réelle : non joué |
| `manager_round_done` | visiteur, connecté | participants | `manager_round_finish` | non | oui : `manager_round_finish` | taille réelle : non joué |
| `manager_rounds` | visiteur, connecté | participants | `manager_round_finish`, `manager_open_ended_mercato` | s. o. | oui : `manager_open_ended_mercato` | rien de connu |
| `manager_awards` | visiteur, connecté | soi | `manager_awards` | non | oui : `manager_replacement` | taille réelle : non joué |
| `manager_express_transfers` | visiteur, connecté | participants, admin | `manager_league_joker_choice`, `intruder_manager_reads` | s. o. | oui : `manager_scout_express_transfer` | faille suivie #3270 |
| `manager_matchdays` | visiteur, connecté | participants | `manager_schedule` | non | oui : `manager_mercato_departure` | taille réelle : non joué |
| `manager_fixtures` | visiteur, connecté | participants | `manager_schedule`, `manager_mercato_departure` | non | oui : `manager_player_left` | taille réelle : non joué |
| `manager_lineups` | visiteur, connecté | soi | `manager_lineups`, `manager_duel_lineups`, `break_check_v062` | non | oui : `manager_lineup_carry_over` | taille réelle : non joué |
| `manager_lineup_entries` | visiteur, connecté | soi | `manager_match_sheet`, `break_check_v062` | non | oui : `manager_lineup_carry_over` | taille réelle : non joué |
| `manager_joker_plays` | visiteur, connecté | soi ; participants après le verrou | `manager_jokers`, `break_check_v071` | non | oui : `manager_jokers` | taille réelle : non joué ; faille suivie #3255 |
| `manager_scores` | visiteur, connecté | participants | `manager_scores`, `manager_player_left` | non | oui : `manager_scores` | taille réelle : non joué |
| `manager_honours` | visiteur, connecté | participants | `manager_honours`, `manager_honours_corrected` | non | oui : `manager_honours_corrected` | taille réelle : non joué |
| `manager_moments` | visiteur, connecté | participants | `manager_moments`, `intruder_manager_reads` | non | non | taille réelle : non joué ; après coup : non joué |
| `express_evenings` | visiteur, connecté | tous, une fois publiée ; admin | `manager_express_admin` | s. o. | oui : `manager_express_lock_moves` | rien de connu |
| `express_events` | visiteur, connecté | tous, une fois publiée ; admin | `manager_express_keeps_rows`, `break_check_v066` | s. o. | s. o. | rien de connu |
| `express_prices` | visiteur, connecté | tous, une fois publiée ; admin | `break_check_v070`, `manager_express_admin` | non | s. o. | taille réelle : non joué |
| `express_teams` | connecté | soi ; ligue commune après le verrou | `manager_express_teams`, `break_check_v066` | non | oui : `manager_express_teams` | taille réelle : non joué |
| `express_picks` | connecté | soi ; ligue commune après le verrou | `manager_express_teams`, `break_check_v066` | non | oui : `manager_express_teams` | taille réelle : non joué ; faille suivie #3255 |

### Athlètes

| Table | Ouverte à | Qui lit quoi | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `athletes` | visiteur, connecté | tous (colonnes publiques) | `athletes_private_columns` | non | s. o. | taille réelle : non joué |
| `athlete_disciplines` | visiteur, connecté | tous | `athlete_disciplines`, `athletes_private_columns` | non | s. o. | taille réelle : non joué |
| `athlete_records` | visiteur, connecté | tous | `athlete_records`, `athletes_v057_attacks` | non | oui : `break_check_v073` | taille réelle : non joué |
| `disciplines` | visiteur, connecté | tous | `disciplines`, `discipline_rules` | s. o. | s. o. | rien de connu |
| `discipline_records` | visiteur, connecté | tous | `discipline_sheets`, `break_check_v064` | s. o. | s. o. | rien de connu |

### Réservées au back-office

| Table | Ouverte à | Qui lit quoi | Tests (`supabase/tests/`) | Taille réelle ? | Temps passé ? | Manque |
|---|---|---|---|---|---|---|
| `admin_actions` | visiteur, connecté | admin | `admin_log_history`, `admin_actions` | non | s. o. | taille réelle : non joué |
| `admin_athletes` | connecté | admin (vue) | `athletes_private_columns` | non | s. o. | taille réelle : non joué |
| `admin_devices` | connecté | admin | `admin_devices` | s. o. | s. o. | rien de connu |
| `athlete_name_variants` | connecté | admin | `athlete_name_variants`, `break_check_v058` | non | s. o. | taille réelle : non joué |
| `athlete_race_adjustments` | connecté | admin | `break_check_v0701` | s. o. | s. o. | rien de connu |
| `athlete_record_gaps` | connecté | admin | `athlete_record_gaps`, `athletes_v057_attacks` | non | s. o. | taille réelle : non joué |
| `athlete_record_proposals` | connecté | admin | `break_check_v061_1` | non | s. o. | taille réelle : non joué |
| `athlete_wikidata_candidates` | connecté | admin | `athletes_wikidata` | non | s. o. | taille réelle : non joué |
| `athlete_world_athletics_candidates` | connecté | admin | `athletes_world_athletics`, `athletes_v057_attacks` | non | s. o. | taille réelle : non joué |
| `job_runs` | connecté | admin | `job_runs` | non | oui : `job_runs` | taille réelle : non joué |
| `podcast_episodes` | connecté | admin | `podcast_episodes` | s. o. | s. o. | rien de connu |
| `podcast_settings` | connecté | admin | `podcast_episodes` | s. o. | s. o. | rien de connu |
| `podium_flag_dismissals` | connecté | admin | `break_check_v067` | s. o. | s. o. | rien de connu |
| `race_history_entries` | connecté | admin | `break_check_v061_1` | non | s. o. | taille réelle : non joué |
| `race_history_meetings` | connecté | admin | `meeting_import_undo`, `athlete_race_counts` | non | s. o. | taille réelle : non joué |
| `ranking_exclusions` | connecté | admin | `ranking_exclusions`, `break_check_v067` | s. o. | oui : `ranking_exclusions` | rien de connu |
