# Vitesse des pages en préprod (spike #1852)

Pourquoi : le propriétaire ne veut pas d'une app qui paraît lente au lancement (fév.–mars 2027).
Chaque correction de vitesse de v0.56 part d'une mesure, pas d'une supposition. Suite du spike
#966 (`docs/decisions/performance.md`), qui avait décidé sur la lecture du code.

## Ce que mesure le script

`playwright.perf.config.ts` et `perf/pages.spec.ts`, lancés à la main, jamais dans la CI d'une PR,
jamais contre la prod (la configuration refuse toute adresse qui n'est ni `localhost` ni une
adresse de préprod).

- **Pages** : Accueil, Compétitions, une épreuve (la première de `/competitions`), Ligues, une
  ligue (« Démo Les Sprinteurs », 15 joueurs du jeu de démo), Classement, Mes pronos, Profil,
  Communauté, Manager et une ligue Manager (« Démo Manager »).
- **Joueur** : créé par le script (`e2e-perf-…@example.test`, comme les tests e2e), ajouté à la
  ligue de démo, supprimé à la fin ; un passage raté est nettoyé par le passage e2e suivant
  (`ci/preprod/cleanup-e2e.sql`). Aucune donnée réelle. Le joueur n'a pas de pronos : Mes pronos et
  Profil sont mesurés pour un nouveau joueur, donc au mieux.
- **Temps** (médiane de 3 visites, après une visite d'échauffement non comptée ; chaque visite
  ouvre un navigateur neuf, cache vide, comme une première visite) :
  - TTFB : temps de réponse du serveur (`responseStart` de la navigation) ;
  - Contenu : affichage du contenu principal (Largest Contentful Paint) ;
  - Interactive : la page répond aux gestes (marqueur `data-hydrated` posé par le layout racine).
- **Deux connexions** : normale, puis téléphone lent (Pixel 7, processeur ralenti 4×, réseau
  « Fast 4G » de Chrome : 150 ms de latence, 9 Mbit/s en descente, 1,5 Mbit/s en montée).
- **Requêtes Supabase par page** : lues dans le journal de la passerelle du projet de préprod
  (`edge_logs`, API de gestion Supabase), par fenêtre de visite, avec les chemins les plus appelés :
  une page n+1 y montre la même table appelée en boucle. Requêtes du serveur et du navigateur
  comprises ; une lecture servie par le cache public de l'app ne compte pas (c'est voulu : on
  mesure ce que la base reçoit vraiment).
- **Base** : conseillers de performance Supabase (lecture seule) et les 15 requêtes qui coûtent
  le plus (`pg_stat_statements`).

Aucun outil de mesure d'audience ni de suivi des vrais joueurs (règle du consentement, #1341) : le
script ne tourne que sur la machine qui le lance.

## Relancer la mesure

Variables (celles de l'environnement GitHub `preprod`, déjà utilisées par `preprod-e2e.yml`) :
`E2E_BASE_URL` (par défaut https://french-track-preprod.vercel.app), `NEXT_PUBLIC_SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` (refusé s'il n'est pas
celui de la préprod) et `VERCEL_AUTOMATION_BYPASS_SECRET`.

```sh
npx playwright install chromium
npx playwright test -c playwright.perf.config.ts
```

Le résultat s'écrit dans `perf-results/<date>.md` (à recopier ci-dessous) et `perf-results/<date>.json`
(ignorés par Git). Compter environ 15 minutes. `PERF_VISITS=5` augmente le nombre de visites.
Sans `SUPABASE_SERVICE_ROLE_KEY`, seules les pages visiteur sont mesurées, sans compte de requêtes.

**Règle pare-feu de la préprod (19 déc. 2026)** : la préprod n'a pas de protection de déploiement,
donc pas de secret de contournement ; le filtre anti-bots de Vercel bloque pourtant les machines de
GitHub. Le script ajoute donc le jeton `FTP-Perf-bf3a9c1e` à son user agent, et une règle du pare-feu
du projet préprod (« speed measurement bypass » : user agent contient le jeton, action Bypass,
y compris les protections du système) le laisse passer. Le jeton n'est pas un secret : il ne vaut que
pour la préprod, qui ne contient que des données de démo. À retirer quand les mesures sont finies.

Vercel coupe aussi une machine qui visite sans arrêt pendant environ cinq minutes (constaté le
19 déc. : il bloque alors même la page d'une ligue, pendant au moins quatre minutes de suite). La
mesure se fait donc par lots de quatre ou cinq pages : l'entrée `pages` du workflow (ou
`PERF_ONLY="Accueil,Profil"`) en donne la liste, un passage par lot, et le tableau se recompose des
résumés.

**Charge de volume (19 déc. 2026, accord de Prince)** : le joueur mesuré est neuf, sans prono, dans
une ligue de 15 ; ce n'est pas ce que vivra le lancement. Les scripts `volume-charge.sql` et
`volume-retrait.sql` (dossier `preprod/` des fichiers du projet, pas dans le dépôt) ajoutent 5 000
joueurs fictifs (`vol-NNNNN@example.test`, pseudos « Volume N ») qui jouent environ 20 % des
épreuves terminées avec un podium copié d'un prono existant (mêmes points), et une ligue publique
« Ligue volume » qui les contient tous : environ 85 000 pronos et autant de lignes de points en
plus (+90 Mo). Avec `active` = 1 (variable `PERF_ACTIVE`), le joueur mesuré a joué toutes les
épreuves terminées et rejoint la Ligue volume.

Si le point de contrôle réapparaît malgré la règle (Vercel le sert aussi à une rafale de visites
venues d'une seule machine), la visite attend une minute et recommence, 5 essais au plus.

**Sinon, le secret de contournement de Vercel est indispensable** : sans lui, Vercel répond à un
navigateur sans écran par sa page « Vercel Security Checkpoint » (403), puis bloque aussi `curl`
au bout de quelques requêtes. Le script s'arrête alors avec ce message au lieu de mesurer la page
de Vercel.

Depuis l'onglet Actions : workflow « Pre-production speed » (`.github/workflows/perf.yml`,
lancé à la main seulement). Le tableau sort dans le résumé du passage et dans l'artefact
`perf-results`.

### Mesurer à froid (#2528)

Après un moment calme, la première visite est plus lente : Vercel a endormi le serveur, et les
données gardées en cache ont expiré. L'entrée `cold` du workflow (ou `PERF_COLD=15`) mesure cette
visite : avant chaque page, le script attend 15 minutes sans rien visiter, note la première visite,
puis fait les visites habituelles à chaud. Compter 16 minutes par page ; connexion normale seulement.

- **Pourquoi 15 minutes** : la doc de Vercel ne donne pas de durée
  ([démarrage à froid](https://vercel.com/kb/guide/improve-function-cold-start-performance-on-vercel),
  lue le 25 déc. 2026). Constaté ce jour-là en préprod : après 16 minutes sans visite, la première
  requête est partie à froid.
- **Le script ne dit pas si le serveur dormait** : quelqu'un a pu le réveiller, et le premier octet
  n'en montre rien (25 ms même après un calme : la coquille de la page part tout de suite). Le
  rapport donne le numéro de la requête : les métriques de Vercel (`functionStartType`, par
  `requestId`) disent `cold` ou `hot`, pendant 30 minutes seulement.
- **« Vu par »** : « visiteur » alors qu'un joueur était attendu veut dire que la session du joueur de
  test est perdue ; la mesure ne vaut alors que pour un visiteur non connecté.
- Une seule première visite par page : un ordre de grandeur, pas une médiane.

Deux passages le 25 déc. 2026 (préprod, joueur neuf, base chargée de 5 000 joueurs fictifs), contenu
affiché, en secondes : première visite, puis médiane des trois suivantes.

| Page | Passage 1, 1re visite | Ensuite | Passage 2, 1re visite | Ensuite |
|---|---:|---:|---:|---:|
| Accueil | 1,6 | 1,2 | 11,9 | 8,4 |
| Compétitions | 1,2 | 0,6 | 3,3 | 1,5 |
| Classement | 4,9 | 1,3 | 3,0 | 2,3 |
| Profil | non valable | non valable | 9,3 | 1,7 |

- La première visite est plus lente à chaque fois, mais les écarts d'un passage à l'autre sont trop
  grands pour en tirer un chiffre. Au passage 1, le joueur de test a perdu sa session en route.
- Le réveil du serveur n'explique pas ces temps : au passage 2, Vercel donne `hot` pour les quatre
  premières visites. Un réveil, vu sur d'autres requêtes, coûte environ 1 s.
- Au passage 2, l'Accueil est resté lent quatre visites de suite, avec 3,6 à 10,8 s passées dans la
  fonction. Piste non prouvée : les lectures dans la base gratuite de préprod, plus lente à certains
  moments (`docs/e2e-preprod-cost.md`). La mesure qui compte sera celle de la prod (#1987).

## Mesures

### 19 déc. 2026 : première mesure complète

Passage par lots de 1 à 4 pages (Vercel coupe une machine après environ cinq minutes de visites,
voir plus haut), sur la préprod, joueur neuf sans pronos, médiane de 3 visites, en ms. Les temps
sont ceux du jeu de démo (une ligue de 15 joueurs) : un classement général de milliers de joueurs
sera plus lent, ce que ce passage ne montre pas.

| Page | TTFB | Contenu | Interactive | TTFB lent | Contenu lent | Interactive lent | Requêtes |
|---|---:|---:|---:|---:|---:|---:|---:|
| Accueil | 68 | 1848 | 949 | 200 | 1984 | 1910 | n/d |
| Compétitions | 68 | 1224 | 994 | 199 | 1436 | 1898 | n/d |
| Épreuve | 67 | 1396 | 963 | 197 | 1524 | 1754 | n/d |
| Ligues | 67 | 1028 | 1103 | 198 | 1456 | 1929 | n/d |
| Une ligue | 85 | 1100 | 797 | 208 | 1712 | 1757 | n/d |
| Classement | 41 | 1240 | 993 | 180 | 1568 | 1955 | n/d |
| Mes pronos | 88 | 1112 | 914 | 210 | 952 | 1767 | n/d |
| Profil | 84 | 4812 | 1828 | 208 | 10576 | 4400 | n/d |
| Communauté | 49 | 1292 | 1076 | 186 | 1552 | 2019 | n/d |
| Manager | 48 | 1480 | 1259 | 185 | 1424 | 1878 | n/d |
| Une ligue Manager | 106 | 1404 | 1140 | 224 | 1700 | 1576 | n/d |

Les requêtes par page ne sont pas comptées : le script lit le journal de la passerelle Supabase par
un point d'accès que Supabase a supprimé (réponse 410, remplacé par
`/v1/projects/{ref}/analytics/endpoints/logs`). Les conseillers de la base ont répondu : seulement
des clés étrangères sans index (niveau INFO, par exemple `athlete_record_proposals`).

**Les plus lentes** : Profil, de loin (contenu à 4,8 s, 10,6 s sur téléphone lent, alors que le
joueur n'a aucun prono : un joueur actif sera plus lent). Toutes les autres pages affichent leur
contenu en 1,0 à 1,5 s (1,4 à 2,0 s sur téléphone lent).

### 22 déc. 2026 : classement et profil avant le go de la v0.60

Passage « Pre-production speed » sur le commit `9bd92c9`, `pages` = Classement et Profil, `active` = 1 :
le joueur a joué toutes les épreuves terminées, avec la charge de volume (5 000 joueurs fictifs).
Médiane de 3 visites, en ms. Objectif du propriétaire pour `/classement` : moins de 2 s, tenu.

| Page | TTFB | Contenu | Interactive | TTFB lent | Contenu lent | Interactive lent |
|---|---:|---:|---:|---:|---:|---:|
| Classement | 43 | 1676 | 1114 | 179 | 1916 | 1721 |
| Profil | 40 | 1908 | 1030 | 179 | 2156 | 2005 |

Le joueur du 19 déc. était neuf, sans prono : les deux tableaux ne se comparent pas directement.

## Décision (19 déc. 2026, après la mesure)

- **Gardées, sans attendre** : #1853 (Profil : la seule page qui sort de la mesure) et #1854
  (Classement général : coupure silencieuse au-delà de 20 000 lignes, une question de justesse).
- **#1860 (les deux pages les plus lentes restantes) : fermée sans correction.** Aucune autre page
  ne dépasse nettement les autres (1,0 à 1,5 s) : la règle écrite plus haut s'applique.
- **#1859 (index)** : faite d'après les requêtes les plus coûteuses de la préprod chargée, sans
  attendre le compte des requêtes par page (voir « Index et requêtes » plus bas).

## Index et requêtes (#1859, 19 déc. 2026)

Source : le passage du 19 déc. sur la préprod chargée (5 300 joueurs, run 50539180202) ; le compte
des requêtes par page n'y était pas encore lu (#1945), mais les conseillers et les 15 requêtes les
plus coûteuses (`pg_stat_statements`) l'étaient. Chaque changement est mesuré par `explain analyze`
sur la base locale : jeu de démo et année d'histoire (`supabase/preprod/demo.sql`, `history.sql`),
plus 5 000 joueurs fictifs (script local, hors dépôt, comme la charge de volume de la préprod :
environ 73 000 pronos et autant de lignes de points). Le détail est dans la migration
`20261219150000_slow_query_indexes.sql`.

| Requête | Préprod (moyenne) | Avant | Après | Changement |
|---|---:|---:|---:|---|
| `private.reminder_due()`, soir de récap (4 834 joueurs avec un appareil) | 342 ms | 19,2 s | 0,47 s | classements calculés une fois par compétition et par ligue, plus une fois par joueur |
| Journal d'admin (`admin_actions` par date, 50 lignes sur 30 000) | 404 ms | 263 ms | 0,9 ms | index `admin_actions (at desc)`, politique `(select is_admin())` |
| Points d'une compétition (`score_events`, 12 224 lignes, en joueur) | 132 ms | 250 ms | 148 ms | politiques `read_all` et `admin_write` : `auth.uid()` et `is_admin()` évalués une fois |
| Suppression d'une compétition (cascade `score_events` par épreuve) | jusqu'à 1,5 s | 47 ms | 1,5 ms | index complet `score_events (event_id)` à la place de l'index partiel |

Restent signalés par les conseillers, sans changement ici :

- **Index inutilisés** (listés, pas supprimés sans le propriétaire) : `manager_rounds_closed_at_idx`,
  `trophy_news_created_at_idx`, `manager_joker_plays_played_at_idx`,
  `program_alerts_competition_id_idx`. Les trois premiers servent aux tâches `pg_cron` qui sortent
  tout de suite quand il n'y a rien à faire (#1410) : « inutilisé » peut venir d'une préprod sans
  manche ni trophée récents.
- **Clés étrangères sans index** (niveau INFO) : aucune n'apparaît dans une requête lente ; un index
  sur `predictions (competition_id)` ne gagne que 5 ms sur la suppression d'une compétition.
- **`auth_rls_initplan`** sur une quarantaine d'autres politiques : seules celles de `score_events`
  et `admin_actions` sont dans une requête lente mesurée. Réglé depuis par #1961
  (`20261223010000_rls_initplan.sql`) : toutes les politiques appellent `auth.uid()`, `auth.jwt()`
  et `is_admin()` une fois par requête, mêmes règles ; `supabase/tests/rls_initplan.test.sql`
  refuse un appel ligne par ligne.

### Chambrage (#2123, 22 déc. 2026)

En préprod, `private.trash_talk_due()` prenait 46 % du temps de la base (16,9 s par appel, pour
0 message, avec 2 appareils inscrits) : elle classait toutes les ligues avant de garder les joueurs à
prévenir. Elle part maintenant de ces joueurs, ne garde que leurs ligues et les soirées finies qu'ils
n'ont pas encore reçues, puis lit les points (`20261222160000_trash_talk_due_targets.sql`). Mesure
locale : jeu de démo et année d'histoire, toutes les épreuves de l'histoire déplacées sur les deux
derniers soirs (30 ligues à classer), `explain analyze` de l'appel.

| Joueurs à prévenir | Avant | Après |
|---|---:|---:|
| aucun | 22 ms | 20 ms |
| 2 | 380 ms | 32 ms |
| 324 (tous) | 395 ms | 290 ms |

Sur la même base, `private.prediction_reminder_due()` prend 115 à 128 ms avec 2 appareils (26 ms
sans soirée récente) : restreindre `league_scores` aux ligues des joueurs à récapituler ne gagne que
30 à 60 ms et ajoute 20 ms de planification à chaque appel ; inchangée. Les autres fonctions `…_due`
restent sous 35 ms.

### Saison du profil (#2124, 22 déc. 2026)

En préprod, `public.my_season` prenait 3,5 s par appel (7,9 s au pire, 320 appels) et a été coupée
quatre fois par le `statement timeout` pendant la passe e2e du 22 déc. ; `ranking_page` une fois.
Mesure locale : jeu de démo, année d'histoire et 5 000 joueurs fictifs (script local, hors dépôt),
soit 76 550 lignes de points sur la saison mesurée (environ 84 000 en préprod). Appel en joueur
connecté, troisième de trois appels.

Où partait le temps (`explain (analyze, buffers)`) : le regroupement par joueur **et** par épreuve
de toutes les lignes de la saison (76 000 groupes, débordement sur disque avec `work_mem` à 4 Mo),
puis les deux tests `jsonb @>` (podium parfait, vainqueur trouvé) sur chaque ligne : sans eux, la
même lecture prend 24 ms au lieu de 60. Ces deux nombres ne servent qu'à départager des joueurs à
égalité de points (R9).

`20261222190000_my_season_ties_only.sql` : une seule lecture additionne les points, regroupés par
joueur et par épreuve (`grouping sets`, environ 5 300 lignes en mémoire) ; podiums parfaits et
vainqueurs trouvés ne sont comptés que pour le joueur et ceux qui ont ses points. Résultat identique
à l'octet près sur 700 joueurs et trois saisons ; `my_season.test.sql` passe sans changer ses
attentes, plus quatre cas d'égalité (passés aussi par l'ancienne version).

| Requête | Avant | Après |
|---|---:|---:|
| `my_season` (saison de 4 compétitions) | 130 ms | 32 ms |
| `ranking_page` (première page) | 76 ms | inchangée |
| `ranking_page` avec le classement précédent (`p_previous`) | 126 ms | inchangée |

`ranking_page` garde sa lecture : elle classe tous les joueurs et affiche leurs podiums parfaits et
vainqueurs trouvés, donc compte les deux sur chaque ligne ; c'est aussi l'essentiel de son temps.
Mesure en préprod après la mise en ligne (22 déc. 2026, 8 appels de la mesure ci-dessous, par
différence des totaux de `pg_stat_statements`) : `my_season` prend environ 0,2 s par appel, contre
3,5 s avant ; `ranking_page` reste à environ 2 s (9 appels).

### Tenue dans les classements (#2583, 27 déc. 2026)

Chaque ligne de classement rend maintenant la tenue du joueur (`profiles.outfit`), en plus du dossard
gardé pour une version. Mesure locale : jeu de démo, année d'histoire et 5 000 joueurs fictifs
(script local, hors dépôt), environ 80 000 lignes de points ; avant et après sur les mêmes données.

| Requête (médiane de 7 appels, joueur connecté) | Avant | Après |
|---|---:|---:|
| `ranking_page` (première page) | 100 ms | 103 ms |
| `ranking_page` avec le classement précédent (`p_previous`) | 174 ms | 177 ms |
| `evening_ranking` (dernier soir d'une compétition) | 699 ms | 720 ms |

Page `/classement?vue=general` servie par `next start` sur la même machine, réponse complète, médiane
de 11 pages différentes (donc pas encore en cache), deux passages. Autre chargement des joueurs
fictifs que le tableau du dessus ; avant = l'app d'avant sur la base déjà migrée.

| Lecteur | Avant | Après | Page HTML avant | Après |
|---|---:|---:|---:|---:|
| Visiteur | 227 à 231 ms | 237 à 249 ms | 344 ko | 348 ko |
| Joueur connecté | 409 ms | 412 à 429 ms | 364 ko | 368 ko |

**Pas encore mesuré en préprod** : la tenue n'y est qu'après la fusion, et `ranking_page` y prenait
environ 2 s le 22 déc., bien plus qu'en local. À relancer après le déploiement de la version (workflow
« Pre-production speed », entrée `pages` = `Classement`), base chargée des 5 000 joueurs fictifs, pour
vérifier les 2 s.
