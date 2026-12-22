# Coût des specs e2e d'une passe de préprod (#1559)

Contexte : la passe e2e de la v0.44 a épuisé le budget d'IO disque de l'instance Nano gratuite
(REX v0.44.0). Ce document mesure les specs les plus lourdes pour que le propriétaire décide.
**Aucun test n'est sauté ni supprimé par cette issue.**

## Source des chiffres

Deux passes partielles du 13 déc. 2026 : run `49149468690` (38 tests, 29,9 min) et run
`49153969531` (36 tests, 1 sauté, 16,6 min), soit 74 tests, 1 564 s cumulées. Durées : lignes
`✓ … (Ns)` du journal de chaque job, additionnées par fichier.

**Limite connue** : le tableau « E2E cost per spec » (durée et instructions SQL, #1555) est écrit
dans le résumé du job (`GITHUB_STEP_SUMMARY`), que l'API GitHub ne renvoie pas ; il n'est pas dans
les journaux. La colonne « Requêtes » n'a donc pas pu être remplie ici. À la place, la colonne
« Écritures » est un indicateur : nombre de lignes de la spec qui insèrent, mettent à jour,
suppriment ou appellent un `create…` / `enter…` d'aide (comptage `grep`, ordre de grandeur, pas une
mesure). Pour les vrais chiffres : ouvrir le résumé des deux runs dans l'interface GitHub
(onglet « Summary ») et reporter la colonne « SQL statements » ici.

## Les 10 specs les plus coûteuses

| # | Spec | Tests | Durée (s) | Écritures (indicateur) | Requêtes |
|--:|---|--:|--:|--:|---|
| 1 | `e2e/leagues.spec.ts` | 4 | 91,8 | 1 | à reporter du résumé |
| 2 | `e2e/manager-launch.spec.ts` | 2 | 71,0 | 4 | à reporter |
| 3 | `e2e/manager-join.spec.ts` | 2 | 65,0 | 3 | à reporter |
| 4 | `e2e/prediction-leagues.spec.ts` | 2 | 60,6 | 10 | à reporter |
| 5 | `e2e/result-import.spec.ts` | 1 | 59,5 | 6 | à reporter |
| 6 | `e2e/manager-duel.spec.ts` | 1 | 57,1 | 12 | à reporter |
| 7 | `e2e/league-result.spec.ts` | 1 | 56,2 | 13 | à reporter |
| 8 | `e2e/result-before-lock.spec.ts` | 1 | 54,0 | 8 | à reporter |
| 9 | `e2e/prediction.spec.ts` | 1 | 52,9 | 0 (parcours par l'interface) | à reporter |
| 10 | `e2e/odds.spec.ts` | 2 | 48,4 | 6 | à reporter |

Ces 10 fichiers pèsent 616 s sur 1 564 s (39 %). Suivent `manager-championship` (48,1 s) et
`public-cache` (48,0 s).

## Décisions proposées

Trois options : **garder** contre la préprod ; **CI seule** (la suite tourne déjà en CI sur base
locale, pas sur la préprod) ; **alléger** (moins d'écritures, jeux de données plus petits). Le
propriétaire tranche.

| Spec | Proposition | Raison |
|---|---|---|
| `leagues` | Garder, alléger | Parcours central (deux amis, même classement). 4 tests : fusionner « depuis la barre du bas » (6,9 s) dans un test voisin ; le reste est surtout de la navigation. |
| `manager-launch` | CI seule pour le test « fin du mercato après la 1re compétition » (20 s) ; garder le lancement à 3 amis | Cas limite de règle, déjà couvert plus bas par Vitest ; le lancement reste le parcours Manager. |
| `manager-join` | Alléger | Deux parcours (public en un tap, privé par lien) ; le refus « mercato lancé » se teste en CI seule ou en Vitest. |
| `prediction-leagues` | Alléger | Deux tests qui recréent chacun ligues et joueurs ; partager le décor ou ne garder que le cas #1068 en préprod. |
| `result-import` | Garder | Seul test du collage d'un tableau World Athletics jusqu'au calcul des points ; une écriture par étape, pas de volume. |
| `manager-duel` | CI seule | 12 écritures de décor pour un écran de lecture (duel sur le stade) ; l'affichage est vérifié en Storybook et en CI. |
| `league-result` | Alléger | 13 écritures de décor pour déplier les points d'un membre ; réduire la ligue au minimum (2 joueurs) ou le couvrir par `league-member-points`. |
| `result-before-lock` | Garder | Règle de verrouillage (résultat avant l'heure limite), risque réel ; le décor est modeste. |
| `prediction` | Garder | Parcours principal du critère de la version (prono → résultat → 12 points). |
| `odds` | Alléger | Deux tests ; fusionner la proposition de cotes et l'application aux finales ouvertes dans un seul décor. |

Estimation si tout est appliqué : environ 160 à 200 s de moins par passe complète, pas de test
supprimé de la CI sauf décision contraire. À confirmer avec les vraies requêtes : la durée est un
mauvais proxy de l'IO disque (un test long en navigation coûte peu en base).

## Suite

1. Le propriétaire reporte (ou demande de reporter) la colonne « SQL statements » depuis le
   résumé des deux runs, puis valide ou corrige les propositions.
2. Chaque décision retenue devient une issue sans milestone (alléger : `chore`, `zone:ci`, `p3` ;
   CI seule : ajouter la spec à la liste exclue de la passe de préprod, `preprod.yml`).

## Réglage de la passe hebdomadaire (#1993)

Première passe (`preprod-weekly.yml`, dimanche 20 déc. 2026) : 3 lots, 10 min de pause, lot 1 =
31 min. La base Nano a cédé : délais dépassés dans les lots 1 et 2 (#1986, #1990), puis
`EAUTHQUERY auth_query secret check timed out` à la connexion des migrations du déploiement qui
suivait. Cause probable, non mesurée : le budget d'E/S disque de l'instance gratuite.

**Réglage retenu** : **4 lots** (`ci/preprod/weekly-batches.sh`, environ 23 min chacun au lieu de
31) et **20 min de pause** entre deux lots, au lieu de 10. Pourquoi :

- un lot plus court use moins le crédit d'E/S d'un seul coup, et une pause deux fois plus longue
  lui laisse le temps de se recharger ;
- le total (environ 4 × 23 + 3 × 20 ≈ 2 h 30) tient dans la fenêtre de nuit (01 h-05 h UTC) en
  partant à 01 h 17 UTC, avec plus d'une heure de marge pour le retard de GitHub ; un lot qui
  partirait après 05 h 00 UTC est sauté (`ci/preprod/weekly-gate.sh`) ;
- aucun test n'est sauté ni retiré de la passe : alléger les specs reste la décision des tableaux
  ci-dessus.

**Ne jamais retenir une version** (choix retenu) : la passe garde le groupe de concurrence
`preprod`, mais avant chaque lot et chaque minute de la pause, `weekly-gate.sh` regarde si un run
de `preprod.yml` (déploiement ou passe de release) n'est pas terminé, donc attend. Si oui, la passe
s'arrête en vert : le lot en cours finit (on n'interrompt pas un lot au milieu, ses comptes e2e
doivent être supprimés), aucun autre ne part, et le groupe se libère. Au pire, un déploiement
attend la fin d'un lot (environ 23 min), plus jamais toute la passe.

Si une prochaine passe épuise encore la base : passer à 5 lots (second argument de
`weekly-batches.sh` et un lot de plus dans le workflow) plutôt que d'allonger encore les pauses,
qui sortiraient de la fenêtre.

## Où tournent les passes (#2032)

Depuis le 21 déc. 2026, les passes e2e de préprod (avant tag, hebdomadaire, `full`) ne visent plus
https://french-track-preprod.vercel.app : l'app est construite et servie sur le runner GitHub
(`ci/preprod/e2e-local.sh`, `next start` sur localhost), branchée sur la base Supabase de préprod.
Raison : la prod et la préprod de l'équipe Vercel partagent le même crédit mensuel (plan Pro depuis
le 22 déc. 2026 : 20 $ par mois, puis usage facturé ; on limite la dépense). Sur l'ancien plan
gratuit Hobby (4 h de CPU actif et 1 000 000 d'appels de fonctions par mois), une passe en envoyait
des milliers, et le 21 déc. 2026 l'équipe a été mise en pause (prod comprise). Le coût côté Vercel d'une passe est
désormais nul ; le coût côté base (E/S disque de l'instance Nano, plus haut) ne change pas : mêmes
requêtes SQL, mêmes lots. Seul le test de fumée du déploiement (quelques requêtes) touche encore
Vercel.
