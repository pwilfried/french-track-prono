# Réglages du back-office vus par les joueurs (#2394)

Règle : un texte joueur ne contient **aucune valeur réglable en dur**. Il la reçoit en paramètre
(`src/app/messages.fr.ts`). Une règle à 0 n'est pas présentée comme un gain.

`src/app/player-settings.test.ts` échoue si une fonction `admin_set_*` / `admin_save_*`, une règle
du barème ou un joker manque ici. Nouveau réglage : ajoute sa ligne et, s'il a une valeur, son cas
de test.

## Barème et jokers (`admin_set_scale`, `admin_set_scoring_rule`)

Valeur montrée : celle de la compétition concernée sur les pages d'une épreuve (#1309) ; sinon
celle en vigueur, avec le changement prévu annoncé (#1310). Un résultat compté garde la sienne.

| Réglage | Où le joueur la voit |
|---|---|
| `exact_slot`, `wrong_place`, `perfect_podium` | « Comment jouer », feuille « Règles » de l'épreuve, accueil (course d'essai, « Comment ça marche »), « Le saviez-vous ? », points détaillés, annonce d'un changement |
| `flair_bonus`, `flair_threshold`, `flair_min_players` | « Comment jouer », feuille « Règles », points détaillés |
| `odds_exact`, `odds_one_off`, `odds_two_off` | « Comment jouer », feuille « Règles », ligne sous « Athlètes proposés », points détaillés |
| `mark_exact`, `mark_near` | « Comment jouer », feuille « Règles », « Le saviez-vous ? », points détaillés |
| `joker_double`, `joker_all_or_nothing` | Cartes, « Comment jouer », « Le saviez-vous ? » |
| `joker_outsider`, `joker_cocorico`, `joker_sabotage`, `joker_mirror`, `joker_chrono` | Cartes, « Comment jouer », phrase au moment de poser la carte, points détaillés |
| `joker_captain`, `joker_false_start`, `joker_home_advantage`, `joker_personal_best` | Cartes Manager (ligue, création, invitation, alignement) |

Jokers activés (`admin_set_scoring_rule` ne les touche pas), coupés (`admin_cut_joker`,
`admin_restore_joker`) : un joker retiré quitte les règles, les faits et le choix ; une carte déjà
jouée reste expliquée sur la page de la ligue. La coupure publie une annonce.

## Disciplines

| Réglage | Où le joueur la voit |
|---|---|
| `admin_set_discipline_rules` (tolérance, marge Chrono) | « Comment jouer », saisie des perfs, carte Chrono |
| `admin_set_discipline_sheet` | Fiche de la discipline |
| `admin_set_discipline_record` | Fiche de la discipline, records battus |

## Manager

| Réglage | Où le joueur la voit |
|---|---|
| `admin_set_manager_rules` (budget, équipe, alignement, diviseur, bonus, durée des tours) | « Comment jouer au Manager » (règles générales) ; feuille « Règles de la ligue », premier alignement et mercato (règles **propres à la ligue**, figées à sa création) |
| `admin_set_athlete_price`, `admin_set_athlete_manager_profile`, `admin_set_athlete_race_count`, `admin_set_competition_race_level` | Catalogue du mercato (prix), jamais dans un texte |
| `admin_set_manager_scores` | Points des ligues (calculé, pas un réglage) |
| `admin_save_express_evening` (budget, épreuves, prix) | Soirée express : l'écran lit la soirée |

## Jeux de championnat

| Réglage | Où le joueur la voit |
|---|---|
| `admin_save_national_team` (taille, parité, points, choix rare, dates) | « Ma sélection » : intro, « Comment on marque des points », annonce, bilan |
| `admin_save_pentathlon` (questions, points, retrait par écart) | « Le pentathlon » : intro et sous chaque question |

## Autres réglages

| Réglage | Effet pour le joueur |
|---|---|
| `admin_set_club_min_players` | Classement des clubs : texte « à partir de N joueurs » |
| `admin_set_event_odds` | Cote affichée à côté de l'athlète |
| `admin_set_featured_competition` | Compétition mise en avant |
| `admin_set_season_cutover` | Découpage des saisons ; aucun texte ne cite le mois aux joueurs |
| `admin_set_frenchtrack_pick`, `admin_set_frenchtrack_points` | Défi « Battez FrenchTrack » (le podium et ses points) |
| `admin_set_fun_facts_enabled`, `admin_save_fun_fact` | Carte « Le saviez-vous ? » (texte libre de l'admin : ses chiffres ne suivent pas le barème) |
| `admin_save_club`, `admin_save_race_meeting` | Données (clubs, meetings), pas de règle |
| `admin_set_athlete_discipline`, `admin_set_athlete_record`, `admin_set_competition_athlete`, `admin_set_performances`, `admin_set_next_round` | Données sportives, pas de règle |
| `admin_set_player_blocked` (retirée, #1324), `admin_suspend_player`, `admin_warn_player`, `admin_lift_suspension`, `admin_set_league_admin`, `admin_set_official_league`, `admin_set_suggestion_status`, `admin_set_trophy_witness` | Modération et vitrine, pas de valeur dans un texte |
| Rappels (`save_reminder_settings`), trophées, podcast | Heure ou présence des envois, aucune valeur dans un texte |

## Valeurs fixes (pas des réglages)

5 cartes par ligue (toutes celles qui restent s'il y a moins de 5 jokers actifs, #2549),
victoire 3 points et nul 1 au Manager, 50 membres (ligue privée) et 200 (ligue publique), 5 questions au pentathlon. `LEAGUE_FULL` ne cite aucune limite.
