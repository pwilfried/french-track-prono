# PB et SB lus sur World Athletics

Issue #1392, 20 décembre 2026. Décision du propriétaire du 6 déc. 2026 : World Athletics lui a
donné son **accord écrit** pour lire les pages publiques des athlètes de worldathletics.org.
L'accord reste chez le propriétaire, hors du dépôt. Wikidata était trop pauvre (préprod au 6 déc. :
13 athlètes sur 162 avec au moins un record, #1391).

## Décision en une phrase

**Seul `scripts/world-athletics/` lit World Athletics**, à la main depuis l'onglet Actions, pour
remplir le PB et la SB de chaque discipline, en salle et en plein air, des athlètes déjà en base.
Rien d'autre ne lit le site (pas de Firecrawl, pas de lecture ailleurs dans l'app).

## 1. Ce qu'on lit

- La page « Bests » d'un athlète : `https://www.worldathletics.org/en/athletes/_-<id>/bests`
  (la partie nom de l'adresse ne sert pas). C'est une page Next.js : ses données sont poussées
  dans des blocs `self.__next_f` ; `src/domain/world-athletics.ts` les rassemble et y lit :
  - l'identité affichée (`view_athlete` : identifiant, nom, pays, disciplines), pour vérifier le
    lien ;
  - le tableau « Personal bests » : **un PB par discipline, avec sa surface** (`indoor` /
    `outdoor`), sa date et son lieu ;
  - le tableau « Seasons' bests » de la saison affichée (la dernière de l'athlète) : la SB par
    discipline, avec sa surface.
- Pas de date de naissance, pas de photo, rien d'autre (non-objectifs).
- Une marque ventée (`notLegal`) et les relais sont laissés de côté ; un temps manuel (« 22.7h »)
  garde son dixième (« 22.7 ») ; une discipline inconnue de la table
  `WORLD_ATHLETICS_DISCIPLINES` (écrite à la main, libellé anglais sans « Men's » / « Women's »)
  est ignorée, comme une discipline absente de notre table `disciplines`.
- **Limite** : la page ne donne qu'un PB par discipline, celui de la meilleure surface. Quand le
  meilleur saut à la perche d'un athlète est en salle, la page ne donne pas son PB plein air : il
  reste celui de nos résultats, de l'admin ou de Wikidata. Lire toutes les saisons d'un athlète
  (une page par année) le donnerait, au prix de dix requêtes par athlète : pas fait.
- Une SB n'est écrite que si la saison affichée est l'année en cours (règle de la SB :
  `src/domain/athlete.ts`) ; **pas de SB de la saison précédente** (décision du 19 déc. 2026).

## 2. Lien athlète ↔ page

- Colonne `athletes.world_athletics_id` (le nombre au bout de l'adresse), unique, et
  `world_athletics_status` (`unknown`, `linked`, `to_review`, `absent`).
- La recherche du site est interdite par son `robots.txt` (`Disallow: /*?q=`) : le lien vient de
  l'identifiant World Athletics de l'élément Wikidata de l'athlète (`P1146` ; souvent deux : l'ancien
  identifiant IAAF et l'actuel, trois lus au plus).
- **Sûr** : même nom (sans accents ni casse, dans n'importe quel ordre des mots : WA écrit
  « Inès FICTIVE »), même pays, et une de nos disciplines de l'athlète sur la page. Posé seul,
  s'il n'est pas déjà celui d'un autre athlète.
- **Doute** (autre nom, autre pays, aucune discipline commune, page déjà prise) : l'athlète passe
  `to_review` avec la ou les pages lues (`athlete_world_athletics_candidates`, lue par l'admin
  seul). Jamais de choix deviné. Un lien posé ne change plus de lui-même.
- **L'admin tranche** dans `/admin/athletes` (liste « À relier à World Athletics ») : « Relier » à
  une des pages, ou « Aucune ne correspond » (`absent` : le script ne lit plus l'athlète). Sur la
  fiche admin (bloc « World Athletics »), il colle l'adresse de la page (ou son numéro) pour relier
  à la main, ou défait le lien : l'athlète est cherché de nouveau, et les records non vérifiés lus
  sur la page partent avec leurs écarts ; un record saisi à la main reste. Fonctions
  `admin_link_athlete_world_athletics`, `admin_unlink_athlete_world_athletics`,
  `admin_mark_athlete_absent_from_world_athletics`
  (`20261220180000_athletes_world_athletics_admin.sql`) : admin avec second facteur, Historique.

## 3. Écriture et priorités

- Clé des records : `(athlete_id, discipline, kind, surface)`, `surface` = `outdoor` (défaut) ou
  `indoor` (#1949, repris ici). Même clé pour `athlete_record_gaps`.
- Fonctions `admin_wa_save_link`, `admin_wa_save_candidates`, `admin_wa_save_record`
  (`20261220170000_athletes_world_athletics.sql`) : `security definer`, exécutables par le
  `service_role` seul (ni `anon` ni `authenticated`, admin compris).
- **Record saisi à la main** (`verified`) : jamais remplacé ; une autre valeur lue est gardée comme
  écart (#1319), la même valeur l'efface.
- **World Athletics > Wikidata** : un record WA remplace un record Wikidata (ou sans source) ;
  Wikidata ne remplace jamais un record WA, ni l'écart que WA a lu (`admin_wikidata_save_record`).
- **Nos résultats** : un PR de nos résultats reste s'il est meilleur que celui de la page (la page
  peut être en retard) ; une SB de nos résultats reste si elle est de la même année et meilleure.
  La marque lue n'est pas perdue : elle attend sous le nôtre, et revient s'il est corrigé (#2765).
- **Liste de départ** (PDF d'un programme) : la même règle, mais la même valeur est remplacée, car la
  page en donne la date et le lieu (#3342).
- **Plein air partout ailleurs** (sauf nos résultats, les listes de départ et les cotes suggérées
  d'une compétition en salle, #3342) : la saisie de l'admin, Wikidata, la liste des
  athlètes, le catalogue, les jokers et les cotes du Manager lisent et écrivent les records plein
  air seulement, comme avant (décision de l'issue #1949). La fiche athlète affiche aussi le plein
  air ; le PB et la SB en salle y viennent avec #1968.

## 4. Débit et arrêt

- Une requête toutes les 2 s au plus (`robots.txt` compris), en série ; `User-Agent` :
  `french-track-prono/1.0 (+https://github.com/pwilfried/french-track-prono; <adresse de contact>)`.
- `robots.txt` lu en premier : une page qu'il interdit n'est jamais demandée.
- Coupure réseau ou délai dépassé (30 s, lecture de la réponse comprise) : 2 nouveaux essais au
  plus, après 10 s puis 30 s, toujours un à la fois ; ensuite le passage s'arrête (#2503 : une
  seule coupure avait arrêté le passage du 25 déc. 2026 après 410 athlètes).
- 429 ou 403 : arrêt immédiat, sans nouvel essai (World Athletics dit stop) ; toute autre erreur
  HTTP aussi.
- Un passage arrêté en erreur affiche le nombre de fiches lues avant l'arrêt. Un identifiant
  inconnu répond 200 sans athlète : « pas de fiche ». 10 pages de suite sans athlète arrêtent le
  passage (`WORLD_ATHLETICS_UNREADABLE` : le site a sans doute changé). Rien n'est jamais effacé.
- Les athlètes déjà reliés passent en premier : une panne de Wikidata, lue ensuite pour relier les
  autres, garde ce qu'ils ont donné.
- Workflow `world-athletics.yml`, `workflow_dispatch` seulement, cibles `production` /
  `preprod`, secrets de Wikidata (`docs/SETUP.md`, « Import World Athletics »).

## 5. Reste à faire

- Back-office : le bouton « Lire World Athletics pour ces n » (maquette validée du 19 déc. 2026,
  `boards/1318/`). Il attend le workflow `world-athletics.yml` dans `.github/workflows/` et un
  jeton dédié (`actions:write` sur ce dépôt) rangé dans Vercel.
- Fiche athlète : PB et SB en salle (#1968).
