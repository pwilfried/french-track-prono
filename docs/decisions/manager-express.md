# Manager express (v0.66)

Faire découvrir le Manager en une soirée, sans ligue, sans mercato ni saison (#1841, cadré avec le
propriétaire le 21 déc. 2026). Maquette validée par Prince le 22 déc. 2026 : `boards/2039/`.

## L'admin prépare une soirée (#2039)

- Back-office, Manager › Express (`/admin/manager/express`) : l'admin part d'une compétition à
  venir et crée une soirée, puis la prépare sur sa page (`/admin/manager/express/<id>`).
- **Rien en dur** : le nombre de crédits et le nombre d'épreuves sont des réglages de chaque
  soirée. À la création, la base donne 30 crédits et 3 épreuves (valeurs par défaut des colonnes
  de `express_evenings`, jamais écrites dans le code ni dans `messages.fr.ts`). Bornes contrôlées
  en base et dans `EXPRESS_BOUNDS` (`src/domain/manager-express.ts`) : crédits de 5 à 100, 3 à 5
  épreuves, chaque prix de 1 à 100 crédits entiers.
- Un athlète par épreuve dans une équipe : 5 épreuves = 5 athlètes. Avec 3 épreuves : un sprint,
  un demi-fond et un concours (familles du Manager à trois familles, `private.manager_in_family`) ;
  au-delà, l'admin choisit librement. Les relais ne sont pas proposés.
- Par épreuve, l'admin retient 5 ou 6 engagés (liste de départ de l'épreuve) et fixe chaque prix.
  Un brouillon peut rester incomplet ; on l'enregistre d'un bloc (`admin_save_express_evening`).
- **Prix proposés** (#2513) : « Proposer les prix » remplit les prix des athlètes retenus, que
  l'admin corrige avant d'enregistrer ; un prix déjà saisi est gardé, sauf « Le remplacer aussi ».
  La force d'un athlète vient des cotes de l'épreuve quand elle en a (sans cote : celle d'« un
  autre athlète »), sinon de sa SB, sinon de sa PB dégradée, sur la surface de la compétition puis
  sur l'autre ; à défaut de SB sur ses records, celle de la liste de départ. Le prix moyen est
  crédits ÷ nombre d'épreuves : le plus fort coûte 1,5 fois ce prix (arrondi au-dessus), le plus
  faible la moitié (arrondi au-dessous), les autres sont répartis entre les deux, à égalité même
  prix, dans les bornes d'un prix. Sans cote ni marque : prix à saisir. Règle pure :
  `suggestExpressPrices` (`src/domain/express-price-suggestion.ts`).
- **Publication** (`admin_publish_express_evening`) refusée, avec le premier motif trouvé : épreuves
  en nombre différent de celui de la soirée ou familles manquantes avec 3 épreuves (FT091), épreuve
  sans 5 à 6 athlètes avec un prix (FT092), première épreuve commencée (FT094), pas de vrai choix
  (FT093) : il faut au moins 2 équipes dans les crédits de la soirée et au moins 1 au-dessus.
  L'écran fait le même calcul en direct (`expressTeamCounts`, `expressProblem`) ; la base le refait.
- **Verrou commun** : le départ de la première épreuve de la soirée (`lock_at`, posé à la
  publication). Il suit les épreuves (#2409) : une épreuve déplacée (heure corrigée, compétition
  décalée) le déplace au nouveau premier départ, et un résultat saisi avant le verrou ferme la
  soirée (un forfait « DNS » ne la ferme pas). Un verrou passé ne recule jamais : les équipes ont
  déjà été lues. `save_express_team` refuse aussi (FT095) dès qu'une épreuve a commencé ou a un
  résultat.
- **Gel** : une fois publiée, ni les réglages, ni les épreuves, ni les prix ne changent (FT090),
  quel que soit l'auteur de l'écriture (déclencheurs) ; seule la suppression en cascade d'une
  compétition, d'une épreuve ou d'un engagé passe encore.
- Droits : seul un admin (second facteur compris, `is_admin()`) crée, enregistre ou publie ; les
  tables ne s'écrivent pas par l'API. Une soirée publiée se lit par tous, un brouillon par les
  admins seuls. Tests : `supabase/tests/manager_express_admin.test.sql`.
- Les résultats sont ceux des épreuves existantes : rien n'est saisi deux fois. Les ligues Manager
  de saison ne changent pas (tables à part).

## Le joueur compose son équipe (#2040)

- Page `/manager/express/<id>` (maquette, vues 1 à 5) : les épreuves de la soirée, leurs athlètes
  et leurs prix, lisibles par tous, visiteurs compris. Un toucher choisit l'athlète d'une épreuve
  (un seul par épreuve) ; la jauge et le bouton restent en bas de l'écran. Le texte, la jauge et
  les refus lisent les réglages de la soirée (« Choisis 5 athlètes pour 50 crédits »).
- Sans compte, on compose aussi ; « Me connecter pour valider » garde l'équipe dans l'adresse
  (`?equipe=`) et la rend après la connexion.
- Une équipe par joueur et par soirée (`express_teams`, ses athlètes dans `express_picks`), écrite
  d'un bloc par `save_express_team`, qui la remplace jusqu'au verrou commun. La base refuse : sans
  compte (42501), joueur suspendu (FT014, #2380), soirée non publiée (P0002), verrou passé (FT095), pas un athlète
  par épreuve de la soirée (FT096), athlète sans prix pour cette épreuve (FT097), athlète forfait
  (FT098), plus que les crédits de la soirée (FT099). Les crédits dépensés sont gardés (`spent`)
  pour le départage de #2041. Le domaine fait le même contrôle (`expressTeamProblem`,
  `src/domain/manager-express-team.ts`).
- **Forfait** : un athlète dont l'admin a saisi un « DNS » (`event_performances`) avant le verrou
  est barré et ne peut plus être choisi ; l'écran demande au joueur qui l'avait de le remplacer.
  Après le verrou, il rapporte 0 (#2041).
- **Épreuve annulée** (`events.cancelled_at`, #2763) : avant le verrou, l'écran dit « annulée,
  rapporte 0 point » ; l'équipe garde un athlète par épreuve et le verrou ne change pas (soirée
  gelée). Après, la ligne de l'athlète dit « annulée » et l'épreuve ne compte plus dans celles qui
  restent à courir (`expressEventsLeft`).
- **Soirée publiée, lignes gardées** (#2410) : une épreuve d'une soirée publiée ne se supprime pas
  avant son verrou (`admin_delete_event`, FT100, « EVENT_IN_EXPRESS ») ; après, la supprimer
  l'annule. Un athlète d'une soirée publiée retiré de la liste de départ (`set_start_list`) reste
  inscrit avec un « DNS » : c'est un forfait, l'équipe et ses crédits ne changent pas. Une fusion
  d'athlètes donne ses prix et ses choix à l'athlète gardé. La suppression de toute la compétition
  emporte toujours ses soirées. Tests : `supabase/tests/manager_express_keeps_rows.test.sql`.
- Lecture : son équipe, toujours ; celle d'un autre joueur, seulement après le verrou et s'ils ont
  une ligue en commun (pronos ou Manager, `private.express_team_visible`). Un visiteur ne lit aucune
  équipe. Tests : `supabase/tests/manager_express_teams.test.sql`.

## Les points et le classement de la soirée (#2041)

- Barème par place dans l'épreuve (`event_performances`) : 10, 7, 5, 3, 2 et 1 pour les six
  premiers, rien sinon (pas encore de résultat, DNS, DNF, DQ). Une valeur du jeu, pas un réglage de
  la soirée : `EXPRESS_PLACE_POINTS` (`src/domain/manager-express-score.ts`), et le même tableau
  dans `express_ranking`. Le texte du barème se construit à partir de lui.
- **Départage** (Prince, 22 déc. 2026) : à égalité de points, le moins de crédits dépensés passe
  devant ; mêmes points et mêmes crédits : ex æquo (même rang, le suivant saute). Les crédits sont
  ceux de toute l'équipe verrouillée (`express_teams.spent`, calculés par `save_express_team` à
  partir des prix figés), même l'athlète d'une épreuve annulée. Quand les crédits départagent deux
  voisins, leur ligne le dit (« 24 crédits », `expressRanking`, `showSpent`). Le même ordre vaut
  pour « Tous » et « Mes ligues ».
- **Calcul à la lecture** : `express_ranking(soirée, ligues)` fait la somme en base à chaque
  lecture ; un résultat saisi ou corrigé change le classement tout de suite, sans tâche ni table de
  points. Une épreuve annulée (`events.cancelled_at`, #2302) ne compte pour personne : elle n'a pas
  de résultat. Supprimée, ses choix partent avec elle (cascade), les crédits restant ceux de
  l'équipe.
- **Droits** : joueurs connectés seulement (42501 sinon), soirée publiée (P0002 sinon). Avant le
  verrou, aucune ligne : les crédits d'un autre joueur ne se lisent pas. Un joueur suspendu sans fin sort du
  classement des autres, garde sa ligne. Rien ne s'écrit par l'API (`express_teams`, résultats).
- **Écran** (maquette, vues 6 et 7) : après le verrou, `/manager/express/<id>` montre mes points, mon
  rang (« 12e sur 148 ce soir à Lisbonne, il reste une épreuve. »), les points de chaque athlète
  (« +5 », sa place, « annulée », ou l'heure de départ), puis le classement, coupé à 20 lignes (« Voir plus »,
  `?voir=`), ma ligne toujours visible. « Mes ligues » (`?vue=ligues`) garde les joueurs qui
  partagent au moins une ligue Prono avec moi, classés entre eux ; sans ligue, l'écran le dit et
  mène aux ligues ; seul de mes ligues à jouer, il propose de partager le lien. Un visiteur est
  invité à se connecter. Dans « Mes ligues », la ligne d'un joueur déplie son équipe sous elle
  (`?joueur=<id>`), avec les points de chaque athlète ; mêmes droits que #2040 (`teamOf`, lu à
  travers `express_team_visible`) : après le verrou, et seulement avec une ligue en commun. Aucun cumul : rien sur le classement général ni les ligues, pas de ligue
  Manager express. Tests : `supabase/tests/manager_express_ranking.test.sql`,
  `src/infra/manager-express-ranking.use-cases.test.ts`, `e2e/manager-express-ranking.spec.ts`.

## L'accueil et les jokers des ligues (#2042, #2212)

- La ligne d'accueil de l'unique soirée ouverte et le signal de réussite (joueurs avec une équipe
  dans deux soirées) sont décrits dans `docs/architecture.md`, « Manager express : ligne d'accueil
  et signal de réussite (#2042) ».
- Les jokers d'une ligue Manager (5 au choix du créateur d'une ligue privée, jeu fixe pour une
  ligue publique) vivent dans `docs/architecture.md`, « Jokers Manager », et
  `src/domain/manager-joker-choice.ts`. Le Manager express n'a aucun joker.
