# Tâches pg_cron : légères, sans chevauchement (#1410)

Décision du 6 déc. 2026 (agent, sur le critère de l'issue #1410). Ce soir-là, vers 20 h 57, la
base gratuite de préprod a saturé pendant la suite e2e de la v0.39 : les tâches lancées chaque
minute duraient jusqu'à 105 s, 118 lancements ont échoué en « job startup timeout » et se sont
empilés. La prod a les mêmes tâches.

## Ce qui change (`20261206210000_lighter_cron_jobs.sql`)

| tâche | fréquence | fonction |
|---|---|---|
| `push-notifications` | chaque minute | `private.push_notifications_call()` |
| `manager-rounds` | chaque minute | `private.close_manager_rounds()` |
| `manager-lineup-carry-over` | toutes les 5 minutes | `private.manager_carry_over_lineups()` |
| `joker-cuts` (#2378) | chaque minute | `private.apply_joker_cuts()` |
| `cron-history-purge` | toutes les 10 minutes | `private.purge_cron_history()`, `private.purge_job_runs()`, `private.purge_push_tokens()` (#2106) |

- **Un passage à la fois** : chaque tâche passe par `private.cron_run('<tâche>')`, qui prend
  `pg_try_advisory_xact_lock` ; si le passage précédent tourne encore, il renvoie `busy` et ne
  fait rien. Le verrou part avec la transaction : un passage planté ne bloque pas le suivant.
  Un appel direct à la fonction (tests, e2e) ne prend pas ce verrou.
- **Sortie immédiate** quand il n'y a rien à faire : aucun appareil inscrit → pas d'appel à
  l'Edge Function (toute notification va à un appareil) ; aucun mercato à ouvrir ni en cours → pas
  de tour à clore ; reprise d'alignements : on lit d'abord les paires ligue / compétition pas encore
  reprises, puis l'heure de verrouillage seulement pour elles.
- **Index** pour ces lectures et pour `private.reminder_due()` : `events (competition_id, lock_at)`,
  `events (lock_at)`, jour de Paris de `events.starts_at`, `score_events (event_id)` des pronos,
  `manager_rounds (closed_at)`, `trophy_news (created_at)`, `manager_joker_plays (played_at)`,
  `suggestions (done_at)`, mercatos non clos de `manager_leagues`.
- **Historique de pg_cron** (`cron.job_run_details`) : il n'est plus purgé par la tâche des
  notifications, chaque minute, d'un seul `delete` (annulé par le délai d'exécution le 6 déc.),
  mais par sa propre tâche, par lots de 1 000 lignes de plus de 7 jours, les plus anciennes
  d'abord.

## Fréquences

- **Reprise d'alignements : 5 minutes.** Rien n'exige la minute : la copie arrive au plus
  5 minutes après le verrouillage, bien avant les résultats et les points.
- **Tours d'enchères : la minute.** Entre la fin d'un tour et sa clôture, une offre est refusée
  (`FT020`) et le tour suivant n'est pas ouvert : à 5 minutes, le joueur attendrait jusqu'à
  5 minutes devant un mercato bloqué. Sans mercato en cours, la sortie immédiate rend la tâche
  presque gratuite.
- **Coupures de jokers : la minute** (#2378). La page de l'admin applique elle-même la coupure au
  bout des 10 secondes ; la tâche ne sert que si la page a été fermée avant. Sans coupure en
  attente, elle lit une table vide.
- **Notifications : la minute.** Les rappels partent dans l'heure qui précède un verrouillage
  (délai réglable) et certains ne vivent que 15 minutes.

## Préprod : plus lentes (#2084)

Le 21 déc. 2026, après une dizaine de fusions, la base gratuite de préprod était affamée
(« job startup timeout » jusqu'à 10 par tranche de 5 min, écritures de 15 à 65 s) et deux passes
e2e de la v0.58 ont échoué sans régression. En préprod seulement, `ci/preprod/db-push.sh` remet
après chaque `supabase db push` (`ci/preprod/cron-preprod.sql`, `cron.alter_job`) :

| tâche | préprod | prod |
|---|---|---|
| `push-notifications` | toutes les 5 minutes | chaque minute |
| `manager-rounds` | toutes les 5 minutes | chaque minute |
| `joker-cuts` | toutes les 5 minutes | chaque minute |
| `manager-lineup-carry-over` | toutes les 15 minutes | toutes les 5 minutes |

Personne n'attend un rappel ni un tour d'enchères en préprod (un tour s'y clôt jusqu'à 5 minutes
après sa fin) ; les tests e2e appellent ces fonctions eux-mêmes. Une migration qui reprogramme une
tâche est ralentie au déploiement suivant de la préprod. Dans le même but, le jeu de démo n'est
plus rechargé pour une migration seule (`ci/preprod/demo-changed.sh`), et la passe e2e de version
sonde la base avant de tester (`ci/preprod/db-probe.sh`).

## Mesurer

À relever en préprod avant / après le déploiement (`pg_stat_statements` puis
`select pg_stat_statements_reset()`) :

```sql
select calls, round(mean_exec_time) as mean_ms, round(max_exec_time) as max_ms, query
from extensions.pg_stat_statements
where query ~ 'cron_run|push_notifications_call|close_manager_rounds|manager_carry_over_lineups|reminder_due'
order by total_exec_time desc;

select status, count(*) from cron.job_run_details
where start_time > now() - interval '1 day' group by status;
```
