# French Track Prono — Architecture

Statut : phases 1 à 5 faites (définition, stack, couches, harnais de tests, planification de la
v0.1). La v0.1 est construite ; reste la vérification à la main du critère « It works when… ».
Le calcul des points est dans le domaine TypeScript (décision B, 6 nov. 2026). Les phases 6 à 8
(agents sur GitHub, garde-fous) sont reportées après la v0.1.

Langue : docs du dépôt en français ; code, noms et commentaires de code en anglais.

## Vision

French Track Prono est un jeu web gratuit, pensé pour le mobile, où des amis pronostiquent les
podiums des épreuves d'athlétisme, s'affrontent dans des ligues privées et grimpent au
classement. C'est le pendant « athlétisme » de Mon Petit Prono (football), conçu pour la
communauté du podcast FrenchTrack.

Promesse : intuitif, moderne, facile, drôle, attractif. Un pronostic prend moins de 20 secondes ;
le suspense (compte à rebours, pronos révélés au verrouillage) et le chambrage (réactions
emoji) font partie du jeu, ce ne sont pas des options.

Joueurs : fans d'athlétisme francophones de 15 ans et plus, surtout sur téléphone. Quelques
dizaines à quelques centaines de joueurs au lancement. En ligne uniquement.

Première compétition de test : World Athletics Ultimate Championship, Budapest, 11-13
septembre 2026 (déjà terminée, rejouée dans une base de test).

## Non-objectifs

1. Pas d'argent : ni mise ni gain en espèces. Jeu gratuit (lots symboliques de sponsors
   possibles plus tard).
2. Pas d'application mobile native : un site adapté au mobile suffit.
3. Pas d'import automatique des listes de départ ni des résultats : l'admin les saisit.
4. Pas de pronostics sur les temps ou les marques : uniquement les podiums.
5. Pas de résultats en direct : les points sont calculés quand les résultats officiels sont validés.
6. Pas de messagerie libre : emojis d'une liste fixe et messages prédéfinis seulement, pour éviter
   la modération (confirmé en v0.19 pour le fil de ligue, `docs/decisions/communaute.md`).
   La boîte à idées (#1349) reste dans cette règle : son texte libre ne va qu'aux admins, jamais à
   un autre joueur, et l'équipe ne répond que par un statut et une phrase courte.
7. Pas de photos d'athlètes (droits) : code pays, initiales et couleurs à la place.
8. Pas de mode hors ligne ni de langue d'interface autre que le français en v1.

## Utilisateurs et contraintes

- Comptes : lien magique par e-mail, pseudo public, tenue (maillot, animal, numéro, accessoire). L'e-mail n'est jamais affiché.
- Âge minimum 15 ans (âge du consentement numérique en France), via une case à cocher à
  l'inscription.
- Données personnelles réduites au minimum (e-mail, pseudo). Page de confidentialité,
  suppression de compte et export des données obligatoires (RGPD).
- Budget : 0 € par mois pour la v1 et les tests, sur offres gratuites. À revérifier en phase 2 :
  mise en pause des projets gratuits après inactivité, limites d'usage commercial si un
  sponsor arrive.
- Les faits (noms, résultats, marques) sont utilisés avec la source citée ; pas de logos officiels.
- Code dans un dépôt public, sans licence open source pour l'instant.
- Accessibilité : contrastes AA, cibles tactiles de 44 px, animations réduites respectées.
- Les secrets (clé service role) restent côté serveur et hors du dépôt.

## Fonctionnalités

Numérotées pour la planification. F11 et F12, d'abord repoussées, arrivent avec le profil de la v0.11.

| # | Fonctionnalité | Valeur |
|---|---|---|
| F1 | Inscription par lien magique, pseudo, dossard (avatar, #537), case « j'ai 15 ans ou plus » | S'inscrire en 10 secondes |
| F2 | Consulter compétitions, épreuves, listes de départ et podiums officiels | Savoir sur quoi on pronostique |
| F3 | Composer son podium (1er, 2e, 3e), compte à rebours, verrouillage automatique | Le cœur du jeu |
| F4 | Ligues privées avec code d'invitation | Jouer entre amis |
| F5 | Classements de ligue et général, avec départage | Se comparer |
| F6 | Back-office admin : créer compétitions et épreuves, saisir listes de départ et résultats | Faire vivre le jeu sans toucher à la base |
| F7 | Calcul automatique des points (barème modifiable) et détail lisible (« +9 pts, vainqueur trouvé ») | Comprendre son score |
| F8 | Jokers de ligue : plusieurs jokers par ligue (Double, Tout ou rien, Filet, Espion, Outsider ; Sabotage, Miroir, Chrono et Cocorico depuis v0.34), chacun joué une fois dans la ligue, un par épreuve, comptés au classement de la ligue seulement (v0.24, #1090 ; le joker d'une compétition, ×2, a disparu) | Un choix stratégique |
| F9 | Bonus « coup de flair » (points en plus si on trouve un vainqueur peu choisi) | Récompenser l'audace |
| F10 | Pronos des autres révélés après verrouillage, plus réactions emoji | Suspense et chambrage |
| F11 | Séries en feu et badges, avec leur progression dans le profil (v0.11) | Des raisons de revenir |
| F12 | Carte « Ma saison » à partager depuis le profil (v0.11) ; carte « Mon podium du 100 m » plus tard | Faire connaître le jeu et le podcast |
| F13 | Page de confidentialité, suppression de compte, export des données | Conformité RGPD |
| F14 | Plusieurs compétitions (internationales, françaises), accueil par type, ligue sur plusieurs compétitions (v0.9) | Jouer toute la saison |
| F15 | Cotes fixées par l'admin, « Autre athlète », perf pronostiquée par athlète, barème ajustable (v0.9) | Des choix plus fins, plus de suspense |
| F16 | Page « Comment jouer » et premier prono guidé (v0.9) | Comprendre des règles plus riches |
| F17 | Ligues publiques jusqu'à 200 joueurs, sans code, noms modérés, signalement (v0.7) | Jouer avec la communauté FrenchTrack |
| F18 | Gestion des profils : pseudo, dossard, e-mail, club, disciplines ; fiche minimale ; admin chercher, avertir, suspendre, supprimer (v0.10, puis v0.71, `docs/decisions/profils.md`) | Un compte que le joueur maîtrise |
| F19 | French Track Manager : équipe recrutée aux enchères secrètes, alignement avant chaque compétition, barème hongrois, bonus et pronos, championnat aller-retour (v0.12 à v0.16, `docs/decisions/french-track-manager.md`) | Jouer toute la saison en manager |
| F20 | Ligues thématiques : une ligue limitée à une ou plusieurs familles d'épreuves (sprint, haies, lancers…), seul son classement change (v0.17, #613) | Jouer entre spécialistes d'une famille |
| F21 | Communauté : fil de ligue écrit par l'app, réactions par emojis et messages prédéfinis, « Battez FrenchTrack », annonces et sondages de l'admin, « Le saviez-vous ? » (v0.19, `docs/decisions/communaute.md`) | Faire vivre les ligues sans texte libre |
| F22 | Jeux du grand championnat : pentathlon (cinq questions, #2339) et Ma sélection (son équipe de France, #2098), chacun avec son classement à part (v0.68) | Jouer le championnat au-delà des podiums |

Barème (modifiable en base) : 3 points par athlète à la bonne place, 1 point pour un athlète sur
le podium mais à la mauvaise place, +3 pour un podium parfait, +2 de bonus coup de flair
(vainqueur choisi par moins de 15 % des joueurs, avec au moins 10 pronos). Les jokers de ligue
ne changent que le classement de leur ligue (voir « Jokers de ligue »).

Ex æquo : les athlètes partagent la place (décision du 07/11/2026). Forfait : l'athlète ne rapporte
rien. Reste à trancher : relais pronostiqués par équipe (pays).

## Stack

Versions vérifiées le 6 novembre 2026 ; à reconfirmer à l'installation (`npm view next version`,
`node --version`).

| Décision | Choix | Raison | Alternative écartée |
|---|---|---|---|
| Langage | TypeScript sur Node.js 24 (LTS actif) | Un seul langage pour le site et l'API, bien maîtrisé par les agents | Node 22 (en maintenance) ; Node 26 (trop récent tant que 24 suffit) |
| Framework | Next.js 16, App Router | Front et API dans un seul projet, déploiement direct sur Vercel ; seule version majeure encore supportée | SvelteKit : plus léger, mais écosystème et exemples plus riches côté React |
| Interface | Tailwind CSS v4 + shadcn/ui | Look moderne et très personnalisable, composants accessibles dont le code nous appartient | MUI, Mantine : plus lourds à personnaliser |
| Base, comptes, sécurité | Supabase : PostgreSQL, lien magique, Row Level Security | Tout-en-un, tourne en local via Docker, sécurité appliquée en base | Neon + Auth.js : plus d'assemblage pour le même résultat |
| Hébergement | Vercel Pro (payant : 20 $ par mois, crédit d'usage de 20 $ compris) | Déploiement simple depuis GitHub | Netlify, Cloudflare : non évalués, à voir si Vercel pose problème |
| Tests | Vitest (logique, dont le barème), pgTAP (règles de la base : verrouillage, sécurité), Playwright (parcours principal), Storybook (composants du design system « Officiel », pas les pages) | Chaque couche testée au plus bas niveau utile | Cypress ; Storybook sur tous les écrans (trop lourd en solo) |
| Langue de l'interface | Textes français regroupés dans un seul fichier, sans bibliothèque d'i18n | Français seul en v1 (non-objectif 8) | next-intl |
| Packaging | Aucun : site web + manifeste PWA pour l'écran d'accueil | Pas d'app native (non-objectif 2) | Application native |
| Documentation utilisateur | Page « Comment ça marche » dans l'app | Une seule source, toujours à jour | Site de documentation séparé |

Risques connus, à surveiller :

- **Supabase gratuit** : mise en pause après une semaine d'inactivité (source secondaire, mai 2026).
  Parade à tester : un appel automatique régulier ; sinon, relance manuelle depuis le tableau de
  bord. Limites utiles : 2 projets, 500 Mo de base, 5 Go de bande passante par mois,
  50 000 utilisateurs actifs par mois.
- **Vercel Pro** : l'équipe est passée du plan gratuit Hobby (usage non commercial
  uniquement) au plan Pro le 22 déc. 2026 (accord du propriétaire, vérifié par l'API Vercel). Le
  plan Pro coûte 20 $ par mois et par place qui déploie, avec 20 $ de crédit d'usage par mois ;
  au-delà, l'usage est facturé à la demande (https://vercel.com/docs/plans/pro-plan, lu le
  22 déc. 2026). Risque : une dépense qui dérive ; parade : plafond de dépense (« spend
  management »), contrôle hebdomadaire (`ci/vercel-usage.sh`, `docs/SETUP.md`) et sobriété (un
  déploiement de préprod par version).

## Couches

Architecture en couches vérifiable automatiquement (règle d'import contrôlée dans la CI) :

```
src/domain/        règles pures, sans accès à la base ni au réseau
src/application/   un cas d'usage = un fichier : ses ports (interfaces) + execute()
src/infra/         adaptateurs : Supabase (réel) et fakes en mémoire (tests)
src/app/           pages Next.js, fines : appellent les cas d'usage, aucune règle métier
supabase/          migrations SQL, seed, tests pgTAP (verrouillage et sécurité)
```

Règles :

- `domain` n'importe rien d'autre que lui-même ; `application` n'importe que `domain` ;
  `infra` implémente les ports de `application` ; `app` assemble le tout.
- Un port n'existe que s'il a deux implémentations : l'adaptateur réel et un fake de test.
  Pas de framework d'injection, pas de bus d'événements, pas de dépôt générique.
- Les erreurs sont des types énumérés ; le cœur renvoie des codes (`PREDICTION_LOCKED`,
  `LEAGUE_CODE_UNKNOWN`), jamais des phrases. Les textes français vivent dans le fichier
  de messages de l'interface.
- L'API de Supabase rend au plus 1 000 lignes par réponse (`max_rows`). Une lecture qui doit
  tout ramener (listes du back-office : clubs, joueurs, ligues, athlètes, compétitions) passe par
  `readAll` (`src/infra/supabase/read-all.ts`), qui lit par paquets jusqu'au bout ; la requête
  a un ordre total (l'id départage) et pas de plafond à elle (#508).

**Comptes et session (v0.2).**

- Connexion sans mot de passe : le même e-mail contient un code à 6 chiffres et un lien. Le code
  marche dans n'importe quel navigateur (utile sur téléphone) ; le lien passe par `/auth/callback`.
- La session vit dans des cookies (`@supabase/ssr`). `src/proxy.ts` la rafraîchit à chaque page et
  envoie un joueur connecté sans profil vers `/bienvenue` (règle pure : `src/domain/profile-gate.ts`).
- Une seule vérification auth par page (#1021) : le proxy passe à la page l'utilisateur vérifié et
  le profil lu par l'en-tête de requête interne `x-ftp-session` (`src/app/proxied-session.ts`),
  seulement sur GET/HEAD. Il efface toujours celui venu du navigateur (`src/proxy.test.ts`). Les
  server actions (POST) et les routes (`getVerifiedUser`) revérifient auprès de l'auth.
  `auth.getClaims()` n'aiderait pas : le projet signe ses jetons en HS256 (clé symétrique), donc
  elle rappelle `/auth/v1/user`.
- Les paramètres de redirection n'acceptent que des chemins de l'application
  (`src/domain/redirect.ts`).
- En préprod seulement (`PREPROD_DEMO_LOGIN=1`), un admin peut se connecter en tant qu'un joueur
  démo `@example.test` (#637, `src/application/demo-login.ts`) : seul usage de la clé `service_role`
  dans l'application, côté serveur (`src/infra/supabase/demo-accounts.ts`).
- L'adresse e-mail n'est jamais affichée ni copiée dans `profiles`. Pseudo : 2 à 24 caractères,
  unique sans tenir compte des majuscules, des accents ni des séparateurs (index sur
  `private.pseudo_key()`, #3031). Un **dossard** (#537, `src/domain/bib.ts`) : numéro de 0 à
  999 sans zéro devant et une couleur parmi six (bleu, rouge, or, vert, blanc, nuit), pas unique.
  Il est tiré au hasard à l'inscription (numéro 1 à 99), le joueur le change dans « Ma tenue ».
- La **tenue** (#2579, `src/domain/outfit.ts`) ajoute au dossard, dont la couleur est celle du
  maillot, un animal, un motif, sa couleur et un accessoire (`profiles.animal`, `singlet_pattern`,
  `pattern_color`, `accessory`). La base tire au hasard le motif et sa couleur, et vérifie à chaque
  écriture ce que le joueur a gagné (`private.dress_player()`, FT140) ; règles dans
  `docs/decisions/profils.md`, « La tenue ».
- **Dessiner un joueur** : un seul composant, `PlayerFigure` (`src/components/game/`), qui prend
  la tenue du domaine ; un dessin par animal (`animal-drawings.tsx`) et par motif
  (`SingletPatternShapes`), partagés avec `Animal`, le débardeur des athlètes et les images de
  partage (`share-figure.tsx`).
- **Lire une tenue** (#2583) : la colonne calculée `profiles.outfit` (jsonb) la réunit sous les noms
  de l'app ; toute lecture d'un classement ou d'un fil rend cette colonne avec le joueur, et
  `outfitOf` (`src/domain/outfit.ts`) la lit : absente ou inconnue, c'est la tenue par défaut. Les
  fonctions SQL rendent encore `bib_number` et `bib_color` le temps d'une version
  (`docs/SETUP.md`, « Migrations rétrocompatibles ») ; seules les listes du back-office et le profil
  du joueur connecté lisent encore le dossard.
- Pages : `/connexion`, `/bienvenue`, `/profil` ; l'en-tête affiche « Se connecter » ou le
  pseudo et la tête du joueur.
- Profil express (#539) : `/bienvenue` ne demande que le pseudo, le dossard (tiré au hasard,
  modifiable) et la case des 15 ans, puis renvoie le joueur où il allait ; le club et les
  disciplines se complètent depuis l'accueil (« Complète ton profil », #540) ou le profil.

**Décision B : le calcul des points vit dans le domaine TypeScript** (`src/domain/scoring.ts`,
fonction pure, testée avec Vitest et fast-check).
Raisons : le projet est piloté par des agents, et un cœur pur est plus simple à lire, à
tester et à faire évoluer ; une seule implémentation de la règle, donc pas de doublon à
synchroniser avec l'aperçu affiché dans l'interface.
Conséquences :

- Le cas d'usage `computeEventPoints` (`src/application/compute-event-points.ts`) lit le résultat,
  tous les pronos de l'épreuve et le barème de la compétition (`competition_scale()`, plus bas), appelle le domaine, puis remplace
  les lignes de `score_events` de l'épreuve. Les raisons sont stockées en codes dans
  `score_events.detail` (`{"reasons": [...]}`), jamais en phrases.
- L'écriture passe par la fonction SQL `set_event_scores` (une transaction : suppression puis
  insertion), donc relancer le calcul ne crée aucun doublon (S12). Un compte supprimé entre la
  lecture des pronos et l'écriture est ignoré : les autres ont leurs points (#2970).
  La fonction est appelée avec la session de l'admin (`profiles.is_admin`, posé en SQL seulement) :
  pas de clé `service_role` dans l'application.
- **Un barème par compétition (#1309).** Une compétition est notée avec le barème en vigueur à son
  premier verrou (la plus petite `events.lock_at`) : pour chaque règle, la dernière valeur
  enregistrée avant. Un changement en pleine compétition attend donc la suivante ; avant le premier
  verrou, il compte tout de suite. Ce verrou suit les épreuves tant qu'il est à venir ; une fois
  passé, il ne bouge plus (#2548) : déplacer, supprimer ou ajouter une épreuve ne change pas le
  barème, et la compétition reste « en cours » même si toutes ses épreuves sont reportées. Des
  déclencheurs sur `events` le gardent dans `competitions.first_lock_at` au premier changement qui
  suit (`private.first_lock()` le lit) ; un brouillon suit toujours ses épreuves. Un verrou écrit
  après son heure (date saisie par erreur dans le passé) n'est jamais gardé (#2565,
  `events.lock_typed_late`) : une fois la date corrigée, la compétition suit de nouveau ses épreuves.
  Laissé en place, il compte jusqu'au bout s'il a été écrit avant le premier verrou saisi à temps
  (#2604, `events.lock_typed_at`) : le barème ne change pas en cours de route. Corrigé ou supprimé,
  il laisse la place à ce premier verrou, gardé entre-temps ; écrit après lui, il ne compte pas.
  Chaque valeur enregistrée reste dans `scale_versions` (écrite par
  un déclencheur sur `scoring_rules`, qui garde le barème courant) ; `competition_scale(slug)` rend
  le barème d'une compétition, même règle que `src/domain/scale.ts`. Relancer un calcul donne donc
  les mêmes points, quel que soit le barème courant. Les pages d'une épreuve lisent le barème de sa
  compétition (`loadScale(slug)`), l'accueil le barème courant. `/regles` montre le barème en vigueur
  (celui de la dernière compétition verrouillée) et, si le barème courant en diffère, « À partir de
  <prochaine compétition> : … » (`playerScale`, `src/application/scale-calendar.ts`, #1310). Exception, « Corriger
  une erreur » (`correctScoringRules`, `admin_correct_scale()`) : la compétition en cours (premier
  verrou passé, pas finie) et les suivantes prennent la valeur, avec un motif dans l'historique et
  une annonce (`scale`), puis tous ses points sont recalculés ; les autres compétitions verrouillées
  gardent le leur.
- **La tolérance et la marge du Chrono par discipline (#1320)** suivent la même date d'effet. Les
  valeurs courantes sont dans `disciplines` (`tolerance`, `chrono_margin`) ; un déclencheur écrit
  leurs versions dans `scale_versions`, sous les clés `tolerance:<discipline>` et
  `chrono_margin:<discipline>`, que `competition_scale()` rend avec le reste
  (`disciplineRulesOf()`, `src/domain/discipline-rules.ts`). Renommer une discipline (#2390) devra
  donc renommer aussi ces clés. La tolérance compte au calcul des points, la marge à l'affichage
  (`RankingLine.chronoMargin`). Back-office › Disciplines les règle pour une discipline ou toute sa
  famille (`admin_set_discipline_rules()`, une ligne d'historique annulable d'un tap) : au centième,
  de 0,01 à 300 s, 5 m ou 500 points (`MAX_GAP`, contrôlé aussi en base).
- **Les marques plausibles d'une discipline (#2379)** n'ont pas de date d'effet : elles ne changent
  aucun point. Source unique : `disciplines.mark_min` et `mark_max`, posées à la création d'après la
  famille (`mark_range()`), puis réglées par l'admin pour cette discipline seule (même enregistrement
  et même ligne d'historique que la tolérance). `discipline_mark_range()` les lit en base ; dans
  l'app, elles arrivent avec la discipline (`markRange`), sans copie dans le code. Une nouvelle borne
  compte tout de suite, pour les marques saisies ensuite ; une marque enregistrée reste, et suit son
  athlète quand le joueur change son podium (`keptMark()` et `enforce_prediction_mark_range()`,
  #2552) ; la même marque pour un autre athlète est une nouvelle marque.
  `admin_discipline_marks()` donne par discipline les marques en base (feuilles, podiums, records ;
  sous la moitié ou au-dessus du double de la médiane, c'est une faute de frappe, écartée), d'où les
  bornes proposées (`suggestedRange` : 10 marques au moins, 5 % de marge, arrondi vers l'extérieur),
  et les résultats du mois hors des bornes, faute de frappe comprise (carte « À regarder »).
- **Supprimer une discipline (#2379)** : `admin_delete_discipline()`, seulement si rien ne la nomme
  (`private.discipline_used()` : épreuves, athlètes, records, Manager, profils, anecdotes), sinon
  FT128. Une nouvelle table qui nomme une discipline s'ajoute à cette fonction.
- **Les valeurs des jokers de pronos (#1311)** sont des lignes du barème (`joker_double`,
  `joker_all_or_nothing`, `joker_outsider`, `joker_cocorico`, `joker_sabotage`, `joker_mirror`,
  `joker_chrono`), réglées dans Back-office › Jokers, avec la même date d'effet. Leurs bornes et
  leur pas sont en base (`min_value`, `max_value`, `step`) et dans `JOKER_SETTINGS`
  (`src/domain/joker-values.ts`), comparés par un test. Double, Tout ou rien, Outsider et Cocorico
  comptent au calcul des points, arrondis au point le plus proche. Chrono, Miroir et Sabotage
  comptent à l'affichage : chaque ligne de points porte les valeurs de sa compétition
  (`RankingLine.jokerValues`), donc un changement ne touche jamais un classement déjà joué. Filet et
  Espion n'ont pas de valeur. Les cartes montrent la valeur en vigueur.
- **Les valeurs des jokers Manager (#2377)** suivent la même règle : `joker_captain`,
  `joker_personal_best` (×1,5 à ×3), `joker_false_start` (25 à 75 % retirés) et
  `joker_home_advantage` (1 à 15 %). Banc élargi, Coaching, Scout et Transfert express n'en ont pas.
  Une journée est comptée avec les valeurs de sa compétition (`ManagerScoringSheet.jokerValues`),
  toujours arrondie à l'entier inférieur : relancer le calcul ne change pas une journée passée. La
  carte de la journée montre la valeur de cette compétition, les autres écrans la valeur en vigueur.
  « Comment jouer » annonce un changement à venir dans l'onglet de son jeu (`playerScale`).
- **Rejouer un barème avant de l'enregistrer (#2376).** `replayScale`
  (`src/application/replay-scale.ts`, admin seulement) rejoue des valeurs proposées sur la dernière
  compétition finie avec au moins une finale au podium valide (même incomplet, #2382), sans rien écrire : pronos touchés sur
  le total, écart moyen de points par prono (donc par finale jouée), rangs 1 à 10 qui n'ont plus les
  mêmes joueurs. Les deux classements passent par `scoreEvent` ; « avant » prend le barème de cette
  compétition, et les joueurs suspendus sans fin ou exclus du général n'y comptent pas. Ne rend que des totaux.
- **Écran Barème (#1310).** `/admin/bareme` : valeurs avec − et +, bornées par règle (`scaleBounds`,
  `src/domain/scale.ts` ; 0 coupe un bonus ; les mêmes bornes en base, dans `scoring_rules`,
  comparées par un test, #2550 : une valeur enregistrée avant hors bornes reste jusqu'à son prochain
  changement), simulateur (`src/domain/scale-simulator.ts`, qui passe
  par `scorePrediction`). Le brouillon vit dans l'adresse (`?perfect_podium=4`) ;
  `/admin/bareme/verifier` le relit, le rejoue et l'enregistre en une fois : `saveScale`
  (`admin_set_scale()` : toutes les valeurs, une ligne d'historique, l'annonce, ou rien) pour la
  prochaine compétition, `correctScoringRules` pour une compétition en cours. « Annuler »
  (`admin_undo_action()`) remet toutes les valeurs et retire l'annonce ; une correction ne s'annule
  pas, les joueurs ont été prévenus et les points recalculés.
- Les joueurs ne peuvent pas écrire dans `score_events` (policy `admin_write` réservée à l'admin).
- Les classements général, de famille et des clubs (`/classement`) sont additionnés par la base
  (#1854) : `ranking_page(compétitions, précédentes, famille, décalage, limite)` rend une ligne par
  joueur déjà classée (R9, ex æquo listés par pseudo), une page à la fois (50, au plus 100), plus la
  ligne du lecteur (`is_me`), ses deux voisins de chaque côté et ce qu'il faut à « Ta place » ;
  `club_ranking(compétitions, minimum)` rend une ligne par club. Avant, l'app additionnait une ligne
  par joueur et par finale, coupée sans rien dire à 20 000 lignes (visiteur) ou 1 000 (`max_rows`).
  Ces deux fonctions (`security definer`) ne rendent jamais d'identifiant de joueur ni de joueur
  suspendu sans fin, sauf dans une saison finie avant sa suspension (#1357, #2380) ; un visiteur (`anon`, #573) n'a qu'elles : il ne lit ni `score_events` ni
  `profiles`, qui portent les identifiants des comptes, et n'écrit rien. Dans les lignes rendues,
  `userId` vaut le pseudo (unique, casse et accents compris), et l'identifiant du lecteur sur sa propre ligne.
  Les ligues lisent encore les lignes de score avec la session du joueur
  (`playerRanking`, `src/app/player-ranking.ts`), gardées le temps du rendu seulement.
- La page d'une compétition lit le rang du joueur par `ranking_page` ; « Ce soir » pour tous les
  joueurs par `evening_ranking(compétitions, aujourd'hui, finales ce soir)` (#1953, `security
  invoker` : la sécurité par ligne de `score_events` s'applique), une ligne par joueur de la
  soirée, avec son rang et les places gagnées sur la soirée. Les ligues, leur « Ce soir » et la
  page d'une finale lisent encore les lignes de points (une par joueur et par finale, pour les
  jokers et les dates d'entrée) : `competitionLines` les lit par pages de 1 000 (`max_rows`), sans
  coupure.
- Un joueur connecté (#912) lit des autres profils seulement `id`, `pseudo`, `bib_number`,
  `bib_color`, `club_id`, `created_at` et les quatre colonnes de la tenue (`animal`,
  `singlet_pattern`, `pattern_color`, `accessory`, #2579) avec leur réunion `outfit` (#2583), par des droits colonne par colonne. Son propre profil entier
  (`is_admin`, `age_confirmed_at`…) passe par `read_profile(p_user)`, qui rend aussi n'importe
  quel profil à l'admin ; les fonctions `admin_*` (security definer) lisent toutes les colonnes.
- Alternative écartée : calcul en SQL (`score_event()`), plus atomique mais plus dur à tester
  et à lire pour des agents.

**Exclure d'un classement de saison (#1316, règles : `docs/decisions/badges-et-trophees.md`).**
`ranking_exclusions` (joueur, ligue ou général, saison, motif lu par le seul admin) sort un joueur
d'un classement ; ses pronos et ses points restent. Une exclusion d'une ligue vaut pour le
classement de cette ligue et ses trophées, et pour « Ma sélection » dans la ligue. Une exclusion du
général vaut pour le général, les familles et les clubs, les grands moments du jeu, « Ma saison »,
« Ce soir », le pentathlon et « Ma sélection » (#2461, #2504). Une nouvelle lecture qui classe les
joueurs d'une saison doit donc les écarter aussi. `/admin/trophees` signale les « podiums à
vérifier » (`admin_podium_flags()`, d'après les seuls pronos et la date de création des comptes) et mène
à `/admin/trophees/exclure` ; exclure relance l'attribution de la saison, et « Annuler » défait
les deux. Les pages de « Récompenses » (trophées, badges, Témoin d'or) partent de
`/admin/recompenses`.

**Pronostics (v0.3).** On compose son podium en touchant les athlètes dans l'ordre (pas de
glisser-déposer) ; le compte à rebours passe à l'orange à 1 h et au rouge à 10 min du
verrouillage. La base refuse un prono après `lock_at`, un athlète hors liste de départ, et la
suppression d'un prono après le verrouillage.
Un joueur n'écrit que `p1`, `p2`, `p3`, `m1`, `m2` et `m3` de ses pronos (droits
colonne par colonne, #911) : l'épreuve, les points et les dates restent écrits par le serveur, et
le verrouillage couvre aussi un changement d'épreuve.

**Jokers de ligue (v0.24, #1090, décision du propriétaire du 22 nov. 2026).** Le joker devient une
ressource de ligue. Le catalogue `jokers` (par jeu : `predictions`, `manager`, avec `active`) se
règle dans Back-office › Jokers ; un nouveau type de joker demande du code. Depuis #2043 (v0.65),
le créateur d'une ligue de pronos privée choisit 5 jokers actifs (`create_league(…,
p_jokers)`), ou tous ceux qui restent s'il y en a moins de 5, voire aucun (#2549,
`private.check_joker_hand`) ; sélection « Classique » sans choix : Double, Tout ou rien, Filet,
Espion, Outsider (tous les actifs s'il en reste 5 ou moins) ;
« Chaos » : Sabotage, Miroir, Double, Tout ou rien, Chrono ; `src/domain/league-joker-choice.ts`),
qu'il change (`set_league_jokers`) jusqu'au premier verrou d'une épreuve de la ligue : une carte
retirée quitte les podiums où elle était posée, dans la même transaction, et le fil le dit
(moment `jokers_changed`). Une ligue publique a toujours Filet, Espion, Outsider et Cocorico. Un
joker retiré par l'admin est refusé à la création, au changement et à la pose (FT045) ; une ligue
existante garde les siens (`league_jokers`). Avant de rejoindre, `league_invite_jokers(code)`
montre les jokers d'un code, jamais le nom ni les joueurs, avec la même limite d'essais. Un joker
que l'admin active (`jokers.activated_at`) porte « Nouveau » 30 jours sur les cartes au choix
(`isNewJoker`) et n'entre jamais seul dans une ligue ; `league_new_jokers(ligue)` le propose au
seul créateur d'une ligue privée pas encore commencée, jusqu'à ce qu'il enregistre ses cartes,
changées ou non (`leagues.jokers_seen_at`). Ligues de pronos : Double (×2), Tout ou rien (×3 sur un podium parfait,
0 sinon), Filet (un athlète du podium mal placé compte bien placé, points et cote ; le bonus podium
parfait reste pour un vrai), Espion (avant le verrou, la tendance des pronos des membres de la
ligue sur l'épreuve : `league_spy_trend(ligue, épreuve)` rend, par place, seulement l'athlète le
plus choisi, sans aucun compte, et rien pour une place à égalité, jamais un podium (#1493, #1643,
`docs/decisions/espion.md`) ; cette tendance est
figée quand l'Espion est joué (`league_joker_plays.spy_trend`, les meneurs seuls), relue sans recalcul, et l'Espion est
refusé sans être dépensé tant que moins de 3 autres membres ont pronostiqué (FT075, #1518) ; sans effet
sur les points, joué dès qu'il est activé) et Outsider (points de cote de « Autre athlète » ×2). Un joker se pose par (prono,
ligue) dans `league_joker_plays` : une seule fois dans la ligue, un par épreuve (l'Espion compte),
sur un prono ajouté à la ligue (#1068 ; l'Espion aussi depuis #1121), changé ou retiré jusqu'au verrou
(`play_league_joker()`, `remove_league_joker()`), vu des autres membres après le verrou. Le calcul
des points écrit dans `score_events.detail.jokers` ce que chaque joker fait des points
(`jokerPoints()`, `src/domain/league-jokers.ts`) ; le classement de la ligue compte les points du
joker posé (`withLeagueJokers()` dans `getLeagueRanking`), le général compte `points`, sans joker.
Les fils de ligue (moments) et les trophées comptent le joker posé (#1114).

**Sabotage et Miroir (v0.34, #1247, maquette « Nouveaux jokers » validée le 29 nov. 2026).** Deux
cartes qui jouent sur les autres membres, calculées dans la ligue seulement (`leaguePoints()`,
`src/domain/league-jokers.ts`), épreuve après épreuve dans l'ordre des verrous. Sabotage : on vise
un autre membre présent (`league_joker_plays.target_id`) ; ses points de l'épreuve sont divisés par
2, arrondis au-dessus. Un membre ne prend qu'un Sabotage par épreuve, le premier posé
(`played_at`) ; les suivants, et celui qui vise un membre absent au verrou, sont ratés : la carte
revient dans la main de son auteur après le verrou (`private.sabotage_missed()`, lue par
`league_joker_plays_of()`). Qui a saboté reste caché aux autres jusqu'aux points de l'épreuve
(RLS). La carte d'un auteur parti avant le verrou est retirée de l'épreuve par la base (#3099,
`private.void_departed_cards()`, `docs/decisions/cartes-joueurs-partis.md`). Miroir : seulement hors du top 3 de la ligue au moment de le poser (au moins trois autres
membres présents ont plus de points ; la base compte les pronos ajoutés à la ligue, jokers des
lignes compris, sans Sabotage ni Miroir : `private.league_member_points()`) ; il marque les points
du leader au verrou (1er sur les épreuves verrouillées avant, ordre du classement de la ligue),
après son joker et un éventuel Sabotage, plus 5 ; son propre podium ne compte pas. Ordre : les
Sabotages, puis les Miroirs. Une ligue créée après la mise en prod reçoit les deux cartes, une
ligue existante garde les siennes. Erreurs : FT048 (cible invalide), FT049 (Miroir dans le top 3).

**Sabotage et Miroir racontés (v0.34, #1262).** Au verrou, la cible d'un Sabotage réussi reçoit
une notification « Chambrage » (`private.sabotaged_due()`, une fois par ligue, épreuve et cible,
notée dans `reminder_log`), sans le nom du saboteur ; rien pour un Sabotage raté. Aux résultats,
le calcul des points publie trois moments trouvés par `leagueJokerEffects()` (les points du
classement de la ligue) : `sabotage` (la cible, ses points avant et après), `mirror` (le leader
copié, ses points, ceux du joueur) et `sabotage_missed`, que seul son auteur lit (RLS de
`league_moments`, réactions comprises). Le résultat d'une épreuve dans la ligue compte ses points
comme le classement (`eventPointsInLeague()`), et le détail des points montre le Miroir et
« 💣 Saboté ».

**Chrono et Cocorico (v0.34, #1248, même maquette).** Chrono : on pose la carte avec la marque du
vainqueur (`league_joker_plays.mark`, lue comme une marque de prono : mêmes bornes plausibles,
`mark_in_range()` en base, `readMark()` à l'écran). Si la marque du vainqueur tombe dans la marge,
+15 points sur l'épreuve dans la ligue (`leaguePoints()`, avant un éventuel Sabotage) ; sinon rien
de perdu. Marge réglable par discipline (#1320), au départ celle de la famille
(`private.chrono_margin()`) : ±0,10 s jusqu'au 400 m (haies et relais compris), ±1 s au
800 m et 1500 m, ±3 s au-delà, ±5 cm en sauts, ±30 cm en lancers, ±50 points en épreuves combinées. La marque du vainqueur est gardée avec les points
(`score_events.detail.winnerMark`, écrite par `computeEventPoints`) ; sans marque saisie au rang 1,
pas de bonus et la carte revient dans la main une fois les points calculés
(`private.chrono_given_back()`). Cocorico : un joker de ligne (`detail.jokers.cocorico`) ; les
points « bonne place » de chaque athlète français bien placé (case et cote à la bonne place)
comptent double, jamais ceux d'un athlète à une ou deux places. Grisé et refusé en base aux
compétitions nationales (`competitions.scope = 'france'`, déjà réglable au back-office) et sans
Français sur la liste de départ (`cocoricoAllowed()`, `private.cocorico_allowed()`). Le Miroir ne
compte pas le bonus du Chrono pour le top 3 (`private.league_member_points()`). Erreurs : FT055
(marque absente ou implausible, ou marque sur un autre joker), FT056 (Cocorico grisé).

**Back-office › Jokers (#1312).** Un onglet par jeu : les jokers à activer, un à la fois (l'écran
conseille d'attendre les chiffres du dernier activé, `jokerToWatch`), puis ceux au choix. Activer
(`set_joker_active()`, admin seul, dans l'Historique, annulable) ne modifie aucune ligue. Les
chiffres de la saison en cours viennent de `admin_joker_stats()` (admin seul) : ligues ouvertes qui
ont le joker, créateurs prévenus à l'activation, cartes jouées (épreuve ou journée verrouillée,
hors cartes rendues), points changés en moyenne et part de gagnants. Les points sont ceux que les
calculs ont enregistrés (`score_events.detail`, `manager_scores.joker_effects`) ; pour Sabotage et
Miroir, ceux du fil de la ligue (`league_moments`), donc du premier calcul : un résultat corrigé
ensuite ne les change pas. La marge du Chrono est celle de la discipline dans la compétition (#1320). Un joker que ses ligues ne jouent presque pas (moins de 10 %) est encadré d'or
(`rarelyPlayed`, `src/domain/joker-stats.ts`) ; être choisi par peu de ligues n'est pas une alerte.

**Couper un joker partout (#2378).** L'arrêt d'urgence d'un joker (bug, trop fort, autre), depuis sa
page du back-office, en Pronos comme en Manager. `admin_cut_joker()` le demande avec son motif et
l'annonce aux joueurs ; la base attend 10 secondes (`joker_cuts.cut_at`), pendant lesquelles
`admin_cancel_joker_cut()` l'annule. Ensuite la page appelle `admin_finish_joker_cut()`, ou la tâche
`joker-cuts` s'en charge dans la minute si elle a été fermée. Le joker est éteint dans le catalogue :
les lignes de `league_jokers` et `manager_league_jokers` restent (leur clé étrangère effacerait des
cartes déjà jouées, donc des points). Les cartes posées sur une épreuve (une journée) pas encore
verrouillée sont rendues, Espion compris ; les autres gardent leur effet. Une finale (une journée)
rouverte après la coupure rend aussi les siennes (`private.give_back_reopened_cards()`, #2551) ; un
joker simplement retiré garde ses cartes. `admin_restore_joker()` le
remet dans les ligues qui l'avaient, sans toucher `activated_at` : ni « Nouveau » ni alerte aux
créateurs ; l'annonce est retirée. `set_joker_active()` refuse d'activer un joker coupé (FT070). Un
joker éteint, coupé ou non, n'apparaît plus dans la main, avant de rejoindre, dans les règles ni à la
création. Chaque action est dans l'Historique avec son motif (`cut_joker`, `cancel_joker_cut`,
`restore_joker`), non annulable depuis l'Historique.

**Jokers Manager (v0.24, #1091, décision du propriétaire du 22 nov. 2026).** Même catalogue (jeu
`manager`) : une ligue Manager reçoit ses jokers à sa création (`manager_league_jokers`). Depuis
#2212 (v0.66), le créateur d'une ligue privée en choisit 5 actifs, ou tous ceux qui
restent s'il y en a moins (#2549)
(`create_manager_league(…, p_jokers)`, sélection proposée sans choix : Capitaine, Banc élargi,
Coaching, Avantage terrain, Transfert express ; `src/domain/manager-joker-choice.ts`), qu'il change
(`set_manager_league_jokers`) jusqu'à l'ouverture du mercato. Une ligue publique a les cartes
actives de son jeu fixe : Avantage terrain, Record perso, Faux départ, Scout. Un joker retiré par
l'admin est refusé à la création, au changement et à la pose (FT045, carte de journée comme
Transfert express) ; un joker activé n'entre jamais seul dans une ligue :
`manager_league_new_jokers` le propose au créateur tant que le mercato n'est pas ouvert. Avant de
rejoindre, `manager_invite_status(code)` donne aussi les jokers. Les ligues créées avant gardent
leurs huit jokers. Chaque joueur joue chacun une fois dans la saison, au plus un par confrontation
(`manager_joker_plays`, par ligue, joueur et compétition de la journée), jamais sur une journée
bonus. Le joker se choisit avec l'alignement (`play_manager_joker()`, `remove_manager_joker()`),
modifiable jusqu'au verrou de l'alignement ; l'adversaire le voit à partir du verrou. Capitaine
(un titulaire × 2, valeur réglable depuis #2377 comme celles de Record perso, Faux départ et
Avantage terrain ; pas son remplaçant), Faux départ (un athlète de l'équipe adverse, visé à
l'aveugle dans `manager_joker_duel()` : ses points pour l'adversaire ÷ 2, entier inférieur, sinon
perdu), Banc élargi (un 9e titulaire de n'importe quelle famille, hors feuille de match), Coaching
(après le verrou, `coach_manager_lineup()` : un athlète hors feuille de match prend la place d'un
titulaire de la même famille, une fois, avant le départ de l'épreuve de l'un et de l'autre) et
Avantage terrain (+5 % du total, entier inférieur, à domicile seulement). Le calcul applique Banc
élargi et Coaching à la feuille de match (`lineupWithJoker()`), puis Capitaine, Faux départ et
Avantage terrain sur les deux scores de la confrontation (`managerDuelJokers()`,
`src/domain/manager-jokers.ts`) ; `manager_scores.total` les compte (`jokers`, `joker_effects`),
le classement du championnat aussi. Record perso (v0.34, #1250) vise un titulaire de la feuille de
match qui a un record personnel connu dans l'épreuve où il est aligné (`manager_starter_records()`) :
le record de sa fiche est copié avec la carte (`manager_joker_plays.record_mark`, `record_value`),
donc celui du verrou ; s'il le bat (égalé : rien), ses points de la confrontation sont doublés,
comme pour Capitaine. Le fil de la ligue raconte le record battu (`manager_feed()`, `records`). Scout
(v0.34, #1249) est la carte d'une confrontation, posée avant le verrou et définitive (ni reprise
ni remplacée, FT057) : `manager_scout_report()` montre les titulaires de l'adversaire à l'instant
(nom, famille) et s'il a posé un capitaine, jamais ses autres jokers, seulement à qui a posé la
carte sur cette confrontation ; l'adversaire est prévenu tout de suite (famille « Chambrage »,
`private.scout_due()`). Transfert express (#1249) ne se joue sur aucune journée : depuis « Mon
équipe », après le mercato et hors confrontation en cours (verrou passé, scores pas encore là,
FT058), `sign_manager_express_transfer()` libère un athlète (son prix d'achat revient) et recrute
un athlète libre (à son prix) dans une seule transaction, ligne du participant verrouillée :
budget (FT059), équipe conforme (une équipe déjà incomplète garde sa composition : même famille,
même sexe, FT053), athlète libre (FT060), une fois par ligue (`manager_express_transfers`, FT045)
en attendant les saisons de la v0.37. L'athlète libéré quitte les alignements encore ouverts et
les cartes qui le visaient ; le fil raconte la signature (`manager_feed()`, `transfers`). Même
règle en TypeScript : `expressTransferCheck()`.

**Résultats et points (v0.4, puis #665).** L'admin saisit une seule feuille de résultats par
épreuve (`/admin/<épreuve>/performances`) : le podium officiel des pronos en est tiré (places 1
à 3, ex æquo compris : les athlètes partagent la place, décision du propriétaire), et
l'envoi calcule tout de suite les points (`src/application/save-result-sheet.ts`) ; le
bouton « Recalculer » relance le même calcul en secours. Rien ne part sans vérification (#1303) :
« Vérifier avant d'envoyer » (`previewResultSheet`) contrôle la feuille comme l'envoi, puis calcule
en mémoire (`scoreEvent`, partagé avec `computeEventPoints`) le podium, les joueurs notés, les
podiums parfaits et ceux qui battent FrenchTrack, sans rien écrire ; « Envoyer » fait le calcul réel,
avec les mêmes chiffres (test de propriété). Le coup de flair est calculé sur tous les
pronos de l'épreuve. Le joueur voit le détail dans « Mes pronos › Corrigés » (`/mes-pronos`, #1347). Depuis #666, l'admin peut
coller le tableau de la page de résultats World Athletics : `src/domain/result-import.ts` le lit
(place, nom, pays, marque, records, DNS / DNF / DQ) et le rapproche de la liste de départ par nom
normalisé et pays ; la feuille est seulement pré-remplie, les lignes non reconnues sont listées à
part, et rien n'est enregistré avant « Enregistrer ». Aucun appel réseau vers World Athletics.

**Ligues et classements (v0.5).** Voir « Modèle de données » pour les règles des ligues. Le
classement (`src/domain/ranking.ts`, R9) départage aux points, puis aux podiums parfaits, puis
aux vainqueurs trouvés ; des joueurs toujours égaux partagent la place. Pages : `/ligues`,
`/ligues/[id]`, `/rejoindre/[code]` (lien d'invitation), `/classement`.

**Suspense (v0.6).** Après le verrouillage, la page d'une épreuve montre le podium de tous les
joueurs, avec un filtre par ligue (onglets « Tous » puis une ligue par onglet) ; avant, une case
rappelle que les pronos se dévoilent au verrouillage, et la base ne laisse lire que son propre
prono. Sous le podium d'un autre joueur : six réactions fixes, des moments de meeting dessinés au
trait (« La tribune », #1728 : `clap`, `false_start`, `photo_finish`, `record`, `hurdle_down`,
`on_the_line`, `REACTIONS` dans `src/domain/reveal.ts`, pas de texte libre), une par joueur et par prono, qu'on retire en la touchant à nouveau ; pas de réaction sur
son propre prono (décisions du propriétaire, issue #16).
**Réaction affichée tout de suite (#1857).** Une réaction (sous un podium révélé ou un moment de
ligue) s'affiche et change son compteur avant la réponse du serveur (`useOptimistic`,
`withTappedReaction`, `withMomentReaction`) ; les boutons attendent l'envoi, donc pas de double
envoi. Si le serveur refuse ou si le réseau tombe (`REACTION_UNAVAILABLE`), l'écran revient et le
message s'affiche à l'endroit du joueur. **Seules les réactions** vont plus vite que le serveur :
pronos, podiums, jokers et tout ce qui a une heure limite attendent sa réponse (le joueur ne doit
jamais croire un podium enregistré après le verrouillage). Le badge « Coup de flair » est lu dans les points
calculés (`score_events`, raison `flair`) : il suit toujours le barème de la base. Depuis #1155,
l'onglet « Tous les joueurs » ne liste plus aucun podium : seulement des stats (le consensus, puis,
une fois le résultat publié, la répartition des points, la moyenne, mon rang parmi tous et les
3 meilleurs pronos ; `eventPointsStats`, `src/domain/event-result.ts`). La liste des podiums est
celle d'une ligue, classée par points une fois le résultat publié, chaque carte dépliable sur le
détail de ses points (`pointsBreakdown`, lu dans les raisons stockées de `score_events` : pas de
second calcul, ni en SQL ni ailleurs ; un joker de ligue y est la différence qu'il fait). La même
liste vit dans la ligue, sur `/ligues/[id]/epreuves/[slug]` (`getLeagueEventResult`), avec les
membres sans prono en bas ; la ligue propose sa dernière finale terminée (« Dernier résultat »)
et liste ses finales verrouillées ou terminées. Un joueur membre d'une ligue ouvre la section sur sa première
ligue ; « Tous les joueurs » est l'onglet `?ligue=tous` (`revealFilter`, #984).

**Consensus (v0.18, #680).** Au-dessus des podiums, le bloc « Ce qu'ont pronostiqué les joueurs »
remplace l'ancienne répartition « Qui ont-ils vu gagner ? » : pour chaque place, les athlètes
choisis avec leur pourcentage (arrondis qui totalisent 100 %, méthode du plus fort reste), mon
choix surligné ; la part des joueurs qui ont exactement mon podium ; mon choix le plus original
(la place où je suis le moins suivi, la plus haute en cas d'égalité) ; après le résultat, la part
de podiums parfaits (un athlète ex æquo compte à la place qu'il partage). Les onglets « Tous les
joueurs · N » puis une ligue par onglet (« nom · N ») filtrent le bloc comme les podiums. Calcul :
`consensus()` dans `src/domain/consensus.ts` ; données : `event_consensus(événement, ligue)`, qui
rend les podiums sans nom (seulement « le mien »), refuse une épreuve non verrouillée (FT033,
aucune fuite avant le verrou, même par l'API, même avec l'Espion) et une ligue dont on n'est pas membre (42501).

**Battez FrenchTrack (v0.19, #674).** Sur une grande finale, l'admin (le compte FrenchTrack) pose
le podium de FrenchTrack depuis `/admin/<épreuve>/frenchtrack`, avant le verrouillage : l'épreuve
devient un défi. Le joueur voit la carte « Battez FrenchTrack » sur l'épreuve, et une ligne dans
« Toi et tes potes » à l'accueil (#1451 ; le défi ouvert qui verrouille le premier, sinon le
dernier joué) : avant le verrouillage, « posé,
dévoilé au verrouillage » ; après le résultat, les deux podiums côte à côte avec leurs points, le
verdict (« Tu as battu FrenchTrack », « FrenchTrack gagne », « Égalité », pas de prono), la part
des joueurs qui l'ont battu et « Partager ». Les points de FrenchTrack sont calculés avec ceux des
joueurs (même barème, même champ pour le coup de flair, jamais de marque :
`frenchTrackScore()` dans `src/domain/frenchtrack.ts`) ; le verdict compare les points du joueur
sur l'épreuve au général, sans joker de ligue. `/classement/frenchtrack` classe la saison (saison d'athlé du jeu, #1225, heure de
Paris) : victoires sur défis joués, puis points cumulés sur ces défis, ex æquo à la même place. Une fois les points calculés, le
défi devient un moment de « Dans ma communauté », sous « FrenchTrack » (#877) : l'épreuve, la part
des joueurs qui ont battu FrenchTrack et mon verdict, la carte mène à l'épreuve. Le moment est daté
par le premier calcul (`frenchtrack_picks.scored_at`) : recalculer garde la date, un seul moment
par épreuve.
Données : table `frenchtrack_picks`, lue et écrite seulement par les fonctions de #674 ;
`admin_set_frenchtrack_pick` et `admin_remove_frenchtrack_pick` (admin, refusées après le
verrouillage, FT034), `admin_set_frenchtrack_points()` (appelée par le calcul des points de
l'épreuve), `frenchtrack_challenge(événement)` (podium caché avant le verrouillage sauf
pour l'admin, puis mes points et ceux de tous sans nom), `frenchtrack_challenges(année)` et
`frenchtrack_season(année)` (pseudo et tenue seulement).

Les décisions du propriétaire prises pendant ces versions sont tracées dans l'issue #112.

**Compétitions du back-office (#647).** `/admin/competitions` filtre ses deux listes (à venir,
passées) par portée, lieu (salle, plein air), niveau et statut (à venir, en cours, terminée) :
quatre rangées de puces, une valeur chacune, gardées dans l'adresse (`portee`, `lieu`, `niveau`,
`statut`, valeur inconnue ignorée). Règles pures : `src/domain/competition-filter.ts`.

**Liste et fiche d'une compétition (v0.46.2, #1304, #1306, #1307, #1663).** `/admin/competitions` est une
liste avec recherche et un état de préparation par compétition (`src/application/competition-readiness.ts`) ;
l'admin peut forcer la compétition à la une (migration `featured_competition`) et revenir à l'automatique.
La fiche `/admin/competitions/[slug]` a trois onglets : Programme (épreuves groupées par jour, résumé du jour
replié, `src/domain/program-days.ts`), Engagés (recherche, collage) et Réglages ; on peut décaler les dates et
dupliquer la compétition en brouillon (`create-competition.ts`). Les points Manager se calculent seuls après
chaque feuille de résultats ; la fiche affiche le dernier calcul (voir `admin_manager_score_runs()`).

**Cache des données publiques (#693).** Les données qui changent rarement et sont les mêmes pour
tout le monde sont gardées d'une requête à l'autre par le cache de données de Next.js ; tout le
reste est relu à chaque page, comme avant.

- Outil : `unstable_cache` + `updateTag` / `revalidateTag` (`next/cache`), le modèle documenté
  sans Cache Components (`node_modules/next/dist/docs/01-app/02-guides/caching-without-cache-components.md`).
  `"use cache"`, `cacheTag` et `cacheLife` demandent `cacheComponents: true`, qui rend toute
  l'application dynamique par défaut, change la navigation (`<Activity>`) et impose des
  `<Suspense>` partout : une migration à part, écartée ici. Le guide de migration garde
  `unstable_cache` tel quel ; on passera à `"use cache"` avec cette migration.
- Ce qui est gardé (`src/app/public-cache.ts`, branché dans `src/app/public-data.ts`), lu avec le
  client anonyme, sans cookie :

  | Lecture | Tag | Pages |
  |---|---|---|
  | Liste des compétitions (`loadCompetitions`, `currentCompetition`) | `competitions` | toutes |
  | Épreuves d'une compétition (`EventReader.listByCompetition` : horaires, verrouillage, tours, statut) | `events` | accueil, compétitions, épreuve, profil, mes points, ligues |
  | Disciplines (`DisciplineRepository.list`) | `disciplines` | règles, profil, ligues |
  | Barème (`loadScale`) | `scale` | accueil, règles |
  | Pages des classements général et des clubs (`RankingPageRepository` par `ranking_page` et `club_ranking`, #824, #1357, #1854) : pseudo, tenue, club, points, rang, sans identifiant de joueur ; les mêmes pour tous les visiteurs (#573) | `rankings` | classement général d'un visiteur |

- Durée : 120 s (`PUBLIC_CACHE_SECONDS`) ; une invalidation manquée se répare d'elle-même dans ce
  délai. Au sein d'un rendu, une même lecture demandée deux fois (deux ligues sur une même
  compétition) n'est faite qu'une fois (#824). Un classement qui couvre plusieurs compétitions
  (général, saison) les lit par lots de quatre (`linesOf`, `src/application/rankings.ts`, #691) :
  des dizaines de lectures à la fois échouaient de temps en temps.
- Jamais au build : chaque lecture gardée commence par `connection()` (`next/server`). Pendant
  `next build`, le prérendu s'arrête là, avant Supabase ; la page est rendue à la demande. Une
  base lente ou en panne au moment d'un déploiement ne fait donc plus échouer le build (#919).
- Invalidation : chaque action du back-office appelle `publicDataChanged(<changement>)`, qui
  expire à l'instant (`updateTag`) les tags de `STALE_AFTER` : compétition (créer, modifier,
  supprimer, engagés) → `competitions`, `events` ; épreuve (créer, modifier, supprimer), liste de
  départ (saisie, import, qualifiés), cotes, feuille de résultats (qui passe aussi l'épreuve à
  « terminée ») → `events`, `competitions` (une compétition compte ses épreuves et ses engagés) ;
  discipline → `disciplines`, `events`, `scale` ; barème → `scale`. La feuille de résultats (points
  calculés) expire aussi `rankings`, comme un changement de ce qu'une ligne montre d'un joueur
  (`player` : profil modifié, club choisi, compte supprimé, joueur suspendu ou supprimé par
  l'admin). Athlète corrigé (nom, pays : les podiums des listes d'épreuves) → `events` ; club
  (créé, renommé, validé, fusionné, supprimé : le club d'une ligne) → `rankings` (#1070). Les
  autres sections (ligues, communauté, trophées, Manager, « Le saviez-vous ? ») ne lisent pas ce
  cache. Un changement fait en SQL directement (scripts `db:*`) attend au plus 120 s.
- Dates d'une compétition (#1070) : la ligue, l'accueil et la compétition montrent le jour de
  chaque **épreuve**. Changer les dates de la compétition ne les déplace que si l'admin laisse
  cochée « Décaler aussi les épreuves » (cochée par défaut, décision du propriétaire du 22 nov.
  2026) : chaque épreuve avance ou recule d'autant de jours que le début, à la même heure de Paris,
  verrouillage compris (`admin_shift_competition_events`). Une épreuve déjà verrouillée garde son
  verrouillage, et une épreuve qui a un résultat n'est jamais déverrouillée (#1282).
- Jamais en cache : une épreuve seule (`findBySlug` : sa liste de départ, ses résultats, son
  verrouillage), les pronos, les points du joueur, les ligues et leurs membres, le profil, le
  Manager, et tout ce qui dépend du joueur. Le refus d'un prono après le verrouillage reste décidé
  par la base. Le back-office lit la base directement (les trophées de fin de saison comptent sur
  les lignes fraîches). Le classement gardé est celui du visiteur (`ranking_page`, sans
  identifiant, #1357, #1854) ; un joueur connecté lit le sien avec sa session, sans cache partagé. Un test vérifie que `public-data.ts` ne bâtit ses lectures que sur le client
  anonyme et ne lit ni cookie, ni session, ni joueur (`src/app/public-cache.test.ts`).
- Par requête (#824) : `getSessionClient`, `getCurrentUser` et le profil du joueur
  (`getSessionProfiles`) sont lus une fois par rendu (React `cache`) ; l'en-tête et la page ne
  redemandent plus l'utilisateur à l'auth ni le profil à la base.
- Tests de bout en bout : ils écrivent souvent en SQL. `playwright.config.ts` donne au serveur un
  secret `PUBLIC_CACHE_FLUSH_SECRET` ; avec lui, `POST /api/public-cache` expire tous les tags, et
  `sql()` (`src/infra/contract/database.ts`) l'appelle après chaque écriture (sauf
  `keepCache: true`), puis attend, par `GET /api/public-cache` (une sonde par tag), que chaque tag
  ait expiré : sur Vercel, chacun expire à son tour (#814, #840). Sans ce secret (production), la
  route répond 404.
- Tests de bout en bout en CI (#1678) : 3 jobs parallèles (`playwright test --shard=i/3`), chacun
  avec sa base Supabase locale, et un seul check « End-to-end tests » qui attend les trois. Le
  périmètre vient de `ci/e2e-scope.sh` (testé par `tools/e2e-scope.test.ts`) : `none` si la PR ne
  touche ni l'app, ni la base, ni les tests (`ci/preprod/cleanup-e2e.sql`, lancé par le teardown,
  compte comme un test, #2734) ; `partial` si la dernière poussée d'une PR ne change que
  des fichiers `e2e/**/*.spec.ts` (seuls ceux-là tournent, check « End-to-end tests (partial) ») ;
  `full` sinon, toujours sur `main` et au deuxième essai d'une CI. Avant de fusionner une PR dont
  la passe était partielle, `ci/agents/merge-sweep.sh` relance sa CI : elle repasse toute la suite.
  On ne relance jamais seulement les tests tombés (décision de Prince du 15 déc. 2026) : le test
  réparé ne serait plus vérifié avec les autres.

**Nouvelle tentative sur une lecture (#1020).** `limitedFetch` (`src/infra/supabase/limited-fetch.ts`)
renvoie une fois, après 200 ms, une requête GET ou HEAD dont `fetch` a levé une erreur réseau
(« fetch failed »). Jamais une écriture (elle pourrait être jouée deux fois) ni une réponse HTTP
d'erreur. Chaque nouvelle tentative est journalisée (réussie ou non).

**Navigation instantanée (#824).** Chaque onglet de la barre du bas et la page d'une épreuve ont
un `loading.tsx` (squelette, `PageSkeleton` de `src/components/shell/page-skeleton.tsx`) ; la ligue,
l'épreuve d'une ligue, la compétition, l'athlète, Mes points et les pages du Manager en ont un aussi
(#1933). Les squelettes des onglets sont dessinés dans la direction « Jeu » (`game-skeleton.tsx`,
#1855) ; ceux de #1933 aussi (#1969, plus de blocs gris) ; celui
de l'accueil vit dans le groupe `src/app/(accueil)/`, pas à la racine : un squelette racine
envelopperait toutes les pages, et une page introuvable répondrait 200 au lieu de 404. Le routeur du navigateur garde une page
visitée 30 s (`experimental.staleTimes.dynamic`, `next.config.ts`) : revenir sur un onglet ne
redemande rien au serveur. Toute action du joueur qui change des données vide ce cache du
navigateur : `revalidatePath`, `updateTag` (`publicDataChanged`) ou `refresh()` dans son Server
Action (pronos, réactions, ligues, Manager, profil, rappels, e-mail) ; une connexion ou une
déconnexion le vide aussi (cookies changés). Exception assumée : « badges vus » ne rafraîchit
pas, pour ne pas couper la fête du lièvre.

### Mes pronos (#1347, #1445)

`/mes-pronos`, à côté du jeu, sur la nuit de la direction « Jeu » : un rail « Compétitions · Mes
pronos » en haut de l'onglet Compétitions (pastille rouge : finales sans podium qui ferment dans
les 24 h, `closingWithinADay`), la barre du bas garde Compétitions actif. Trois puces
(`?puce=a-jouer|poses|corriges`) : **À jouer** (#1445 : carte de la prochaine soirée, c'est-à-dire
la compétition et la journée de la première finale ouverte à fermer, avec son anneau « posés /
total », « Faire mes n podiums » et une ligne par finale, posée ou à faire ; puis « Plus tard »,
une carte repliable par compétition (`<details>`), deux au plus puis « n autres compétitions »
vers `?tout=1` ; règles dans `src/domain/my-evening.ts`, vue `myToPlay`), **Posés** (mes podiums
sans points, épreuves commencées depuis moins de 7 jours, par soirée, jokers joués, « Modifiable
jusqu'à HH:MM »), **Corrigés** (mes podiums calculés, du plus récent, par soirée avec le total ;
bonne place / mauvaise marche / absent dessinés, raison, effet du joker ; filtre
`?competition=`, pages de 20, `?page=`). Chaque finale porte l'animal de sa famille (`family`,
lu avec `disciplines(family)`). Une lecture PostgREST par puce, depuis `events` avec
`predictions`, `score_events`, `league_joker_plays` et `entries` embarqués et filtrés sur le
joueur (port `MyPredictionsReader`, `src/application/my-predictions.ts`) : la RLS des pronos
reste la seule garde (test de contrat : un autre joueur ne lit pas un podium ouvert). « À jouer »
réutilise les lectures « à faire » et « posés ». « À faire » (#1738, `getMyPredictionsToDo`) ne compte que
les finales ouvertes des compétitions des ligues du joueur (`leagueCompetitionSlugs`), chacune une
fois ; sans ligue, la prochaine soirée seulement. Les autres restent jouables depuis l'onglet
« Compétitions ».

Enchaînement de la soirée : « Faire mes n podiums » ouvre `/epreuves/<première>?soiree=a,b,c`
(slugs valides, sans doublon, 40 au plus : `readEveningChain`) ; après l'envoi (et la feuille des
ligues fermée), le formulaire passe à la finale suivante, puis revient à « À jouer » après la
dernière (`eveningChainNext`, `src/components/my-predictions/href.ts`).
`/mes-points` et `/profil/pronos` redirigent vers « Corrigés », compétition conservée.

### Classement : ligues et familles (#1385, #1342)

Vue « Ligues » de `/classement` : un bouton pleine largeur (`LeagueSelector`) ouvre la feuille
« Mes ligues · n » (une ligne par ligue : nom, joueurs, ma place) ; il remplace la rangée de puces,
qui ne reste que pour l'état sans ligue et pour la vue « Soirée ». Vue « Général » : une puce par
famille de la bande du joueur, plus « Autre famille » (`OtherFamilySheet`). Le classement d'une
famille ne montre que les joueurs qui ont accepté d'y paraître (`src/application/family-ranking.ts`,
règle dans `src/domain/family-ranking.ts`) et attend assez de joueurs (`FamilyNotEnough`).

### Mes PB (#1828)

Le PB d'un joueur est son meilleur score sur une finale, discipline par discipline, femmes et
hommes ensemble, en points du classement général (sans les jokers de ligue). Rien n'est stocké :
la fonction SQL `my_finals()` (`security definer`, lit `auth.uid()` seul, compétitions brouillon
exclues) rend les finales du joueur connecté avec leurs points, et `src/domain/personal-best.ts`
en tire les PB, le SB de la saison et l'annonce « PB ! » à chaque lecture : une finale corrigée
change le PB tout de suite. Privé : aucune autre lecture ne montre les PB d'un joueur. L'annonce
vient à partir de la 2e finale de la discipline ; égaler n'est pas battre. Écrans : entrée « Mes
PB » dans Mon profil, `/profil/pb` (par animal de la bande, trois familles puis un bouton),
`/profil/pb/discipline?nom=…` (PB, SB, finales par 7 puis « Voir plus »), bandeau « PB ! » au-dessus
de « Ton résultat ». Le mot est « PB », jamais « RP ».

### Épreuve annulée (#2302)

Une finale qui n'a pas eu lieu s'annule depuis sa page du back-office, avec un motif (orage ou météo,
aucun classé, retirée du programme, ou écrit en 80 caractères au plus) ; elle ne se supprime jamais
une fois pronostiquée. En base : `events.cancelled_at`, `cancel_reason`, `cancel_note`, et
`status = 'finished'`, pour que tout ce qui attend une épreuve finie passe outre (duels Manager, saison,
programme, « à saisir »). Un code qui cherche une finale ouverte passe par `isOpenEvent`
(`src/domain/event.ts`), pas par le seul verrou ; en SQL, `cancelled_at is null`.

- **Joueurs** : le podium reste visible, « annulée » avec le motif, sans point. Le récap du soir part
  sans elle, et aucun récap ne part si toute la soirée est annulée.
- **Jokers de ligue** : la carte garde sa ligne avec `league_joker_plays.returned_at` et compte comme
  rendue (`private.joker_given_back`), Espion compris. « Rétablir » la repose, sauf si elle a été
  rejouée ailleurs ; un Sabotage raté qui redevient le premier sur sa cible suit la même règle
  (#2768). Poser une carte et rétablir une finale se suivent, jamais en même temps (verrou
  `restore_event`, #2784).
- **Manager** : les points sont recalculés aussitôt. Un titulaire sans marque compte comme forfait
  (M18) ; une marque de ses séries compte toujours (M10).
- **Le reste de la compétition** (#2383) : dans « Soirées », un seul motif annule toutes les finales
  sans résultat, tous jours compris. Les séries et les demi-finales ne changent pas, ni les finales
  corrigées ou déjà annulées. `admin_cancel_competition_rest()` appelle `admin_cancel_event()` pour
  chacune, dans une seule transaction : une ligne d'Historique par finale, et chacune se rétablit
  seule. Le bouton est sur la première soirée où il reste une finale, une fois la compétition commencée.

### Podium incomplet (#2382)

Une finale où un ou deux athlètes seulement sont classés compte (décision de Prince du
24 déc. 2026) : les places attribuées rapportent leurs points, la place vide ne rapporte rien,
personne n'a le bonus du podium parfait. Aucun classé : l'épreuve s'annule. `sheetPodiumState`
(`src/domain/official-result.ts`) juge la feuille, saisie ou collée avec toute la soirée :

- **Incomplet** : l'admin voit « Podium incomplet » avant l'envoi ; dans le collage d'une soirée, il
  le confirme, et le serveur refuse l'envoi sans cette confirmation.
- **Refusé** : une place sautée (1 et 3 sans 2 ; 1, 2 et 4), ou un athlète arrivé sans place alors
  que le podium n'est pas plein (place oubliée). Une place sautée par des ex aequo n'est pas vide.
- **Joueurs** : la marche vide dit « Personne », avec la phrase qui l'explique.

### Podium à compléter (#3050)

Un athlète choisi quitte une finale encore ouverte (liste de départ, #3049, ou « Cotes ») : sa marche
est à remplir (décision de Prince du 29 déc. 2026). La vue `private.podium_gaps` trouve ces trous,
`my_podium_gaps()` donne au joueur les siens seulement, et le port `listGaps` les lit. Tant qu'il en
reste un, la finale n'est plus « posée » : épreuve (« Podium incomplet »), accueil, « Mes pronos »
(« À jouer », même hors de ses ligues), carte de l'épreuve (« À compléter »). Chaque écran dit qui
remplacer.

- **Raison** : « forfait » ou « non qualifié », jamais une raison de santé. L'admin ne la saisit pas,
  elle est déduite : sans tour précédent, forfait ; avec des tours, forfait si l'athlète a devancé au
  dernier tour quelqu'un qui est encore en finale, sinon non qualifié. Le dernier qualifié qui
  renonce est donc dit « non qualifié ».
- **Notification** (`podium_gap`, `private.podium_gap_due()`) : une par joueur et par finale, même si un
  autre athlète part ensuite ; seulement si la finale prend encore des pronos ; réglage « Pronos
  oubliés » ; comptée dans la limite de 3 par jour, jamais garantie ; rien pour un joueur suspendu.
- **Marche vide** : `keepListed` (`src/domain/podium-draft.ts`) vide la marche au chargement et quand la
  liste est relue page ouverte (#3064) ; le premier athlète touché la remplit.
  Un podium refusé parce qu'un athlète n'est plus proposé fait relire la liste, et le message nomme
  l'athlète parti (#3170).
- **Après le verrou** : le podium garde l'athlète et son nom.

### Premiers pas et soirées (v0.64)

- **Course d'essai** (#2101) : sur l'accueil du visiteur, un 100 m de cinq couloirs joué sur le
  téléphone seul (`src/domain/trial-race.ts`, `src/components/home/trial-race.tsx`). Le visiteur
  touche trois couloirs, l'arrivée est tirée au hasard, le podium est compté par le vrai barème
  (`scorePrediction`) sans cotes, flair ni joker. Rien n'est envoyé ni stocké.
- **Carte de la soirée** (#1353, #805) : `src/domain/evening-card.ts` calcule les points du joueur
  sur une soirée, sa place avant et après dans la ligue montrée, son meilleur coup (rien n'est
  stocké). Sans ligue qui compte la soirée, la place est celle au Général de la saison de la
  soirée, lue sur la seule ligne du joueur de `ranking_page` (#2319). Elle sert la carte « Hier soir » de l'accueil le lendemain
  (`src/components/home/morning-recap.tsx`) et l'image partagée (`/profil/soiree`), qui montre aussi
  l'athlète du joueur en tenue (#2587), comme la carte de saison. Le bouton de
  partage d'une image (`src/components/share/share-button.tsx`) et les polices des images
  (`src/app/card-fonts.ts`) sont communs à cette carte, à la carte de saison et aux stories ;
  `share-image-button.tsx` charge au toucher l'image des deux premières.
- **Photo-finish** (#1839) : après le verrouillage de la dernière finale d'une soirée, « Il me
  faut quoi pour gagner ? » compare le joueur au joueur juste devant lui dans la ligue
  (`src/domain/photo-finish.ts`, `src/application/photo-finish.ts`, bloc de `/epreuves/[slug]`).
  Calculé sur tous les résultats encore possibles, jamais écrit.

### Dater une épreuve de nuit (#3054)

Décision du propriétaire du 29 déc. 2026. Une date écrite à l'écran est **le vrai jour à Paris** (`parisDay`) :
une finale du jeudi 7 à 5 h s'écrit « jeudi 7, 5 h », chez le joueur comme au back-office, et aucun
jour n'apparaît avant le début de la compétition. Les programmes (onglet « Compétitions », fiche de
compétition du back-office) se rangent donc au vrai jour ; avant midi, nuit comprise, c'est « Matin ».
**Une soirée** (`competitionDay`, la nuit jusqu'à 6 h avec la veille) sert à regrouper et à calculer :
classement « Ce soir », « Soirées », « À jouer », stories, carte « Ma soirée », grands moments. Une soirée
prend la date de sa première épreuve (`eveningDates`), et une épreuve de nuit y porte son jour,
« jeu. 7 05:00 » (`eveningHour`) ; « Demain » ne se dit que si cette date est demain (`eveningWhen`,
`src/domain/evening-date.ts`). Deux exceptions : le jour écrit par le classement « Ce soir » et par les
grands moments de la communauté reste celui de la soirée. Les dates d'une compétition sont celles
saisies par l'admin.

### Jeux du championnat : ce qu'ils partagent (v0.68)

Le pentathlon et Ma sélection se jouent sur toute une compétition. L'admin les règle en brouillon
puis les publie une fois (état `src/domain/championship-game.ts`, la base refuse ensuite tout
changement) ; le joueur joue jusqu'au verrou (`isLocked` pour l'écran, la base décide). Chacun a
son classement, hors de `score_events` : ni le général ni les ligues ne bougent. Les écrans communs
(cadre, en-tête, liste du classement, bandeau des points, partage) sont dans
`src/components/championship/`.

La page d'une compétition (#2103) montre leurs cartes sous « Pour tout le championnat », Ma
sélection d'abord. L'accueil (#2345) a une seule carte, pour le championnat qui ferme le premier,
et seulement s'il reste à jouer ou si un résultat est frais (`src/domain/championship-home.ts`,
une lecture : `home_championship_games`).

### Pentathlon : questions et réponses (#2339, #1833)

L'admin écrit cinq questions de six types (bornes dans `src/domain/pentathlon.ts`, valeurs
proposées avant le premier enregistrement). Le verrou n'est pas réglé : c'est le départ de la
première épreuve, gardé une fois passé même si elle est déplacée ou supprimée
(`pentathlons.locked_at`). Le joueur répond sur `/competitions/[slug]/pentathlon`, une question à la
fois, chaque réponse enregistrée seule (`use-saved-answers.ts`) ; seule `answer_pentathlon` écrit.

### Bonnes réponses du pentathlon (#2340)

Dès le départ de la première épreuve, la ligne « Pentathlon » de la fiche de compétition ouvre
« Les réponses ». `src/domain/pentathlon-result.ts` propose ce que les résultats disent et calcule
les points (décision B) : juste ou faux, ou points perdus par écart pour un nombre, jamais sous
zéro. Le texte d'une question est libre : l'app ne propose que si le type et les mots
(« médaille », « France ») correspondent à une question proposée d'office, et une fois toutes les
finales pourvues d'un résultat (celles d'avant suffisent pour la première médaille française).
Pays : l'or d'abord, puis l'argent, puis le bronze. Athlète : nombre de podiums, sans les relais,
dont les coureurs ne sont pas connus. Records du monde, choix et oui ou non : saisis par l'admin.
Les points d'une question sont donnés dès sa validation ; « Calculer le classement final » recalcule
les cinq et date le classement (`pentathlons.ranked_at`), qui est la somme des points.

### Suivi, classement et trophée du pentathlon (#2341)

Dès le verrou, la page du pentathlon montre où en est chaque question
(`src/components/pentathlon/pentathlon-follow.tsx`) : juste ou faux avec ses points une fois la
réponse validée, sinon ce que les résultats disent pour l'instant (`currentLead`,
`src/domain/pentathlon-result.ts`). Le classement (`pentathlon_ranking`, somme de
`points_awarded`) est à part : rien n'est écrit dans `score_events`. Il apparaît avec la première
réponse validée, provisoire jusqu'au calcul final ; ex æquo partagés, liste complète par pages de 50
(`/competitions/[slug]/pentathlon/classement`). Le trophée suit le tirage de la saison
(`docs/decisions/badges-et-trophees.md`).

### Ma sélection : réglages (#2342)

Avant un grand championnat, chaque joueur compose son équipe de France (#2098). L'admin règle le jeu
depuis la ligne « Ma sélection » de la fiche de compétition : ouverture, verrou, nombre d'athlètes,
minimum par sexe, points et bonus à l'annonce, barème des finales. Les valeurs proposées et les
bornes vivent dans `src/domain/national-team.ts` ; les contraintes nommées de `national_team_games`
les répètent, et l'adaptateur lit le nom de la contrainte pour donner la bonne erreur. Le verrou
n'est pas proposé : il précède l'annonce officielle, dont l'app ne connaît pas la date. « Publier Ma
sélection » fige tout (trigger `national_team_frozen`), sauf le verrou, qui ne passe jamais après le
début du championnat (#2506) : si les dates ou une épreuve sont avancées, `lock_at` avance au premier
jour (minuit, heure de Paris) ou au départ de la première épreuve, au premier des deux. Corrigées
avant ce verrou, elles rendent celui de l'admin (`chosen_lock_at`) ; une fois passé, il ne bouge plus.
La publication et ces changements passent l'un après l'autre (#2525) : tous verrouillent d'abord la
ligne de la compétition (`for update` pour publier, `for key share` pour une date ou un horaire).
Tout le jeu lit `lock_at`.

### Ma sélection : composer son équipe (#2098)

De l'ouverture au verrou, le joueur choisit ses athlètes sur `/competitions/[slug]/selection`, depuis
la carte de la page de compétition. Chaque choix part seul, dans l'ordre des gestes
(`use-saved-picks.ts`) : retirer un athlète libère la place du suivant ; un choix refusé est annulé à
l'écran. Les limites (taille de l'équipe, places gardées pour l'autre sexe) sont dans
`teamStanding` (`src/domain/national-team-picks.ts`) pour l'écran et dans `set_national_team_pick`
pour la base, qui décide. La liste des Français arrive entière et se filtre à l'écran. Après le
verrou, la page se lit seulement et une sélection incomplète compte telle quelle.

### Ma sélection : la vraie sélection et l'annonce (#2343)

Une fois le verrou passé, la même page du back-office devient « La vraie sélection »
(`src/components/national-team/real-selection-form.tsx`). Les noms collés sont liés aux Français de
l'app comme dans les autres imports (`linkMeetingRows`) : un nom exact est reconnu ; un nom proche,
ou porté par deux athlètes, se confirme (un homme et une femme du même nom se distinguent par « Nom, femmes » et
« Nom, hommes », #3343) ; un absent se crée (femme ou homme à choisir), sinon la
publication l'ignore. Tant qu'un nom est à vérifier, rien ne se publie, à l'écran comme sur le
serveur. Une vague de plus ou une correction, c'est la liste entière publiée à nouveau : elle est
déjà dans le champ, et les noms retirés sont annoncés avant l'envoi.

Les points sont calculés dans `src/domain/national-selection.ts` : un nombre par athlète
sélectionné (`national_team_selected`), le même pour tous ceux qui l'ont choisi. Rare : strictement
moins de `rare_below_percent` % des joueurs, à partir de `rare_min_players`. « Le grand absent » est
le non retenu le plus choisi (à égalité, le premier par ordre alphabétique) ; il n'est pas donné à
moins de 4 joueurs, où son pourcentage trahirait les choix des autres.

Faux comptes : un joueur suspendu sans fin ne compte ni parmi les joueurs ni dans les pourcentages. Après avoir
suspendu sans fin des comptes, ou fusionné un athlète, « Publier à nouveau » recalcule tout. Risque restant :
des faux comptes pas encore repérés peuvent rendre un choix rare ou désigner le grand absent.

### Ma sélection : finales, classement et bilan (#2344)

Les points des finales sont calculés à la lecture, depuis les feuilles de résultats
(`event_performances`, qui vont au-delà du podium) et le barème du jeu : un résultat saisi ou corrigé
change tout aussitôt, rien n'est à relancer. La règle vit dans `src/domain/national-team-finals.ts` ;
`private.national_team_totals` la répète pour additionner tous les joueurs (comme Manager express),
et le test de contrat compare les deux. Finales individuelles seulement ; des ex æquo ont chacun les
points de leur place ; un athlète sur deux épreuves les additionne.

Du premier Français placé en finale (ou de la fin du championnat) date le bilan
(`national-team-summary.tsx`) : part des points de la France, détail, points oubliés. Il est
provisoire jusqu'au lendemain du dernier jour, comme les trophées. Le classement
(`/competitions/[slug]/selection/classement`) apparaît avec l'annonce ou ce premier finaliste ; il est
à part (rien dans `score_events`). `?ligue=` le limite à une ligue du joueur, places recomptées entre
membres présents ; « Voir plus » (`?voir=`) ajoute 50 lignes, 1 000 au plus, la sienne toujours là.
Les choix d'un membre s'ouvrent depuis le classement d'une ligue seulement (`national_team_of`).

## Modèle de données

Le schéma complet est dans `supabase/migrations/20261106000000_init.sql`.

| Groupe | Tables |
|---|---|
| Joueurs et ligues | `profiles`, `leagues` (`closed_at` : ligue clôturée, #1200), `league_members`, `league_competitions`, `league_families`, `league_predictions` (#1068), `league_season_rankings` (classement figé par ligue et saison, #1200) |
| Référentiel | `competitions`, `events` (dont `kind` et `sub_disciplines` des épreuves combinées), `athletes`, `entries` (liste de départ), `entry_withdrawals` (partis de la liste après un prono, #3049, ou de celle d'un tour suivant, #3169), `results`, `athlete_records` (PR, SB, WR, WB), `race_history_meetings` et `race_history_entries` (présences des meetings passés, sans marques), `athlete_race_adjustments`, `athlete_record_proposals` (RP/SB lus dans un PDF, à valider), `athlete_race_counts()` (fonction : courses par saison et niveau) ; niveau d'une compétition : `competitions.race_level` (v0.55, #1264 ; prix et règles : `docs/decisions/french-track-manager.md`) ; fiche d'une discipline pour un néophyte : `disciplines.description` et `disciplines.tip` (texte brut, 400 et 300 caractères au plus), `discipline_records` (records du monde et de France par sexe, avec leur date de mise à jour), écrits par un admin seulement (`admin_set_discipline_sheet`, `admin_set_discipline_record`) ; le schéma de l'épreuve est dessiné dans le code (`diagramOf`, `src/domain/discipline-sheet.ts`, v0.64, #1352) |
| Jeu | `predictions`, `score_events`, `scoring_rules`, `scale_versions` (chaque valeur du barème enregistrée, #1309), `joker_cuts` (jokers coupés, #2378), `ranking_exclusions` et `podium_flag_dismissals` (#1316), `reactions`, `badges`, `user_badges` (niveau de badge gagné, #821), `trophies` et `trophy_settings` (trophées de saison et compte FrenchTrack du Témoin d'or, #822), `season_settings` (bascule de la saison d'athlé, lue par `season_of()`, #1225), `fun_facts` et `fun_fact_settings` (« Le saviez-vous ? », #766) |
| Communauté (v0.19) | `league_moments`, `game_moments` (#1992), `manager_moments`, `moment_reactions`, `moment_reaction_reports`, `frenchtrack_picks`, `announcements`, `polls`, `poll_votes` |
| Modération (v0.71) | `player_sanctions` (avertissements et suspensions), `league_reports`, `moment_reaction_reports`, `pseudo_reports`, `private.handled_league_reports` (signalements de ligue traités : « Annuler », répétitions et limite de 20 par 24 h) ; règles : `docs/decisions/profils.md` |
| Notifications | `push_subscriptions`, `reminder_settings`, `reminder_log`, `program_alerts`, `admin_pushes`, `admin_push_tokens` et `push_open_misses` (#2106) |
| Manager (v0.12 à v0.16) | `manager_rules`, `manager_leagues`, `manager_members`, `manager_competitions`, `manager_bids`, `manager_drafts`, `manager_rounds`, `manager_round_done`, `manager_awards`, `manager_round_bids`, `manager_lineups`, `manager_lineup_entries`, `manager_lineup_carry_overs`, `event_performances`, `manager_scores`, `manager_matchdays`, `manager_fixtures`, `manager_honours` (détail : `docs/decisions/french-track-manager.md`) |
| Fonctions | `create_league()`, `add_league_family()`, `join_league()`, `leave_league()`, `remove_league_member()`, `rejoin_league()`, `regenerate_league_code()`, `transfer_league()`, `close_league()`, `reopen_league()`, `league_season_ranking()` (#1200, `docs/decisions/saison-athle.md`), `enforce_prediction_lock()` (trigger), `can_react()`, `delete_my_account()`, `raise_my_badge_levels()`, `event_consensus()`, `save_reminder_settings()`, `admin_replace_trophies()`, `set_prediction_leagues()`, `play_league_joker()`, `remove_league_joker()`, `league_spy_trend()`, `set_joker_active()`, `admin_cut_joker()`, `admin_cancel_joker_cut()`, `admin_finish_joker_cut()`, `admin_restore_joker()`, `admin_joker_cuts()`, `play_manager_joker()`, `remove_manager_joker()`, `coach_manager_lineup()`, `manager_joker_duel()` |
| Pentathlon du championnat (v0.68) | `pentathlons` (ouverture, publication, verrou passé, classement calculé), `bonus_questions` (`correct_answers` : les bonnes réponses, plusieurs à égalité), `bonus_answers` (`points_awarded`) |
| Ma sélection (v0.68) | `national_team_games` (une ligne par compétition : ouverture, verrou, règles, publication), `national_team_picks` (un athlète choisi par ligne), `national_team_selections` (dates de l'annonce, grand absent) et `national_team_selected` (un athlète vraiment sélectionné par ligne, ses points) |

Garanties portées par la base : pronostic impossible après `lock_at`, pronos des autres
illisibles avant verrouillage, chaque joker de ligue joué une fois par ligue et un par épreuve, un pronostic
par joueur et par épreuve, seuls les athlètes engagés sont pronostiquables, un joueur suspendu
ne peut rien jouer ni écrire aux autres (FT014, #2380).

Ligues (v0.5, décisions du propriétaire dans l'issue #112) : code d'invitation de 6 caractères sans
caractères ambigus (ni 0/O, ni 1/I/L), 50 membres au plus, le créateur passe la main à un membre
avant de partir (seul, partir supprime la ligue). Depuis la v0.9 (#267), une ligue compte une ou
plusieurs compétitions choisies par son créateur (`create_league(nom, slugs[])`) et son classement
additionne leurs points. Depuis la v0.17 (#614, décision du propriétaire du 12 nov. 2026), une
ligue, privée ou publique, naît avec au moins une compétition active, à venir ou en cours (code
FT030 sans compétition, FT009 pour une compétition terminée, jour lu à l'heure de Paris :
`isOpenToLeagues`) ; son créateur en ajoute ensuite d'autres, avec la même règle
(`add_league_competition`). La date d'entrée de chaque compétition est enregistrée
(`league_competitions.added_at`) et le classement de la ligue ne compte que ses épreuves verrouillées
après (`countsSinceEntry`) ; elles comptent toujours au classement général et dans les autres ligues.
Une compétition sans date d'entrée (ligues d'avant #614, Ligue FrenchTrack) compte toutes ses
épreuves. Ligues publiques (v0.7, #277) : tout joueur en crée une (case « Ligue
publique »), elle se rejoint d'un appui sans code (`join_public_league`), 200 membres au plus
(50 en privé ; `enter_league` verrouille la ligue avant de compter, donc deux entrées simultanées ne
dépassent pas la limite, #2967), et son nom ne doit contenir aucun mot interdit
(`isBannedLeagueName` / `is_banned_league_name`, code FT010) ; un joueur peut la signaler (`report_league`) et l'admin la renomme ou la supprime
depuis le back-office (Ligues, action journalisée `moderate_league`, #321). Depuis la v0.11 (#383),
le back-office liste toutes les ligues (`admin_list_leagues()`), efface des signalements infondés
(`admin_dismiss_league_reports()`), lit les membres avec leurs points et leur rang (`getLeagueFile`,
calculés par l'app avec le code de la page de la ligue, sur la saison qu'elle ouvre, depuis
`admin_league_counting()`, #1311) et retire un membre (`admin_remove_league_member()`, jamais l'admin de la ligue).
Fiche d'une ligue (`/admin/ligues/[id]`, #1326, `admin_league_file()`) : ses membres avec leur dernière
activité, renommer, clôturer, supprimer. Quand l'admin de la ligue n'a rien fait depuis 30 jours
(`private.is_idle()`, d'après `private.last_activity()` ; puce « Admin inactif » de la liste), la fiche propose
le membre présent le plus actif (`leagueHeirs`, `src/domain/league-heir.ts` : pronos des 30 derniers jours, puis
dernière activité), jamais un suspendu ni un inactif. `admin_set_league_admin()` le désigne : l'ancien admin
reste membre, une ligne d'Historique s'annule (`private.undo_league_admin()`, FT070 si la ligue a changé de mains
ou si l'ancien admin est parti). Jamais la ligue officielle ni une ligue dont l'admin est actif (FT135).
Ligue officielle (#1327) : un interrupteur sur la fiche d'une ligue publique et non clôturée (FT137 sinon).
`admin_set_official_league()` la rend officielle et retire le statut à l'ancienne, ou l'enlève ; une ligne
d'Historique s'annule (`private.undo_official_league()`, FT070 si le statut a bougé depuis ou si l'ancienne ligue
est supprimée ou clôturée). La ligue qui perd le statut garde tous ses membres ; la limite de 200 vaut de nouveau
pour les arrivées. Son créateur, s'il n'est pas admin de l'app, ne la clôture ni ne la rouvre tant qu'elle est officielle.
Il ne retire non plus personne, ne la confie pas et ne la quitte pas (#2673, `private.runs_league()` : 42501, et
FT138 pour quitter) ; l'écran le lui dit à la place des boutons. Un admin de l'app qui la possède garde ces droits
(second facteur passé), et le créateur les retrouve quand la ligue perd le statut. Annuler la désignation d'un admin
sur une ligue devenue officielle : FT070. Si le créateur supprime son compte, la ligue officielle passe au plus ancien
membre présent, comme les autres ligues ; sans autre membre, au premier compte admin, au lieu d'être supprimée
(`private.delete_account()`).
Depuis #1213, la page Ligues a deux onglets dans l'URL (🎯 Pronos, 🏃 Manager : `?jeu=manager`).
L'onglet Manager liste les ligues Manager avec leur état (mercato : tour en cours et clôture ;
saison ; terminée : `admin_list_manager_leagues()`), leurs participants (taille d'équipe, budget
restant : `admin_manager_league_members()`) ; l'admin renomme (`admin_rename_manager_league()`),
retire un participant (`admin_remove_manager_member()`, jamais le créateur) ou supprime la ligue
(`admin_delete_manager_league()`, tout part en cascade), journalisé `moderate_league` avec
`game = 'manager'`.
Si le créateur d'une ligue Manager supprime son compte, ou si un admin ou la purge des comptes inactifs le
supprime (#2953), la ligue passe au plus ancien participant ni suspendu ni inactif (`private.is_idle()`), à
défaut au plus ancien ; seul, elle est supprimée (`private.hand_manager_leagues_over()`).
Un participant qui part pendant la saison (compte supprimé, ou retiré par un admin) laisse une équipe vide,
« Joueur parti » (#2954) : sa place prend un identifiant tiré au hasard dans `manager_fixtures`, `manager_scores`
et `manager_honours` (déclencheur `private.follow_manager_member()` sur `manager_members`), donc ces colonnes n'ont
plus de clé étrangère vers le joueur. Le même déclencheur compte les départs depuis l'ouverture du mercato
(`manager_leagues.empty_teams`, #2955) : le calendrier est tiré avec ces équipes vides. Règle du jeu : `docs/decisions/french-track-manager.md`, section 5.
Les signalements (ligues, réactions et messages des fils, pseudos) se traitent un par un sur
`/admin/signalements` (#1925, `docs/decisions/profils.md`, « File des signalements ») ; la pastille
« Joueurs » du menu les compte (`getAdminTodo`). Dans la fiche d'un joueur, l'admin remplace un pseudo
choquant ou trompeur par « Joueur_ » suivi de chiffres, avec un avertissement
(`admin_replace_pseudo()`, #2388, `docs/decisions/profils.md`, « Signaler un pseudo »).
Ligues thématiques (v0.17, #613) : à la création, une ligue compte « Toutes les épreuves » (par
défaut) ou une ou plusieurs familles parmi huit (sprint, haies, demi-fond, fond, sauts, lancers,
épreuves combinées, relais ; les sauts réunissent les deux familles de sauts de `disciplines`),
rangées dans `league_families` (`create_league(nom, slugs[], publique, familles[])`) ; pas de
famille = toutes les épreuves, comme toutes les ligues d'avant. Seul le classement de la ligue
change : il ne compte que les épreuves de ses familles (`countsForFamilies`,
`src/domain/league-families.ts`, appliqué par `getLeagueRanking` avec la famille de la discipline
lue sur chaque ligne de points) ; les pronos, le classement général et ceux des compétitions ne
changent pas. Le créateur ajoute une famille plus tard (`add_league_family`, page
`/ligues/[id]/familles` avec l'aperçu « compte / ne compte pas »), jamais à une ligue sur toutes les
épreuves (FT029), et n'en retire jamais (décision du propriétaire du 13 nov. 2026) : une famille
ajoutée garde sa date (`added_at`) et ne compte que les épreuves qui commencent après. Badge
« Sprint · Haies » sur la carte et la page de la ligue ; dans la ligue, les épreuves des autres
familles sont grisées « Hors ligue » et restent pronostiquables ; les membres voient l'ajout d'une
famille sur la page de la ligue. Ligue officielle (#553) : une seule ligue publique `is_official` (index unique partiel), « Ligue
FrenchTrack », sur les Championnats d'Europe, sans plafond de membres. Elle appartient au premier
compte admin ; la migration la crée par `private.create_official_league()` (idempotente, rien sans
compte admin : la relancer à la main si l'admin arrive après) ; depuis #1327, l'admin choisit la ligue officielle
dans le back-office. On la rejoint sur choix, et seul
l'admin la renomme ou la supprime, depuis le back-office. La v0.7 (#311) exigeait une ligue
de la compétition pour pronostiquer (FT011) ; la règle est retirée le 9 novembre 2026 (#375) : on
pronostique sans ligue, et les pages suggèrent seulement d'en créer ou d'en rejoindre une ; le classement général compte tous les points, toutes
compétitions confondues (#319), et l'onglet Classement donne aussi celui de chaque compétition
(#376). L'évolution de rang de l'onglet Classement (#661) est recalculée, sans table : le rang
précédent est celui du classement arrêté à la fin de l'avant-dernière compétition terminée de la
portée (`previousCompetitionSlugs`, `movesSinceCompetitions` dans `src/domain/ranking.ts`) ; un
nouveau joueur n'a pas de flèche. « Ce soir » (#1132) se lit par ligue (puce par ligue du joueur,
puis « Tous ») : points des épreuves du jour (`competitionDay`, nuit jusqu'à 6 h), pronos versés
dans la ligue et jokers de ligue compris ; sa flèche est le mouvement de la soirée au classement de
la ligue (ou au général pour « Tous », `movesOverEvening`). Un jour sans finale, il montre la
dernière soirée avec des points (`lastEvening`). Les autres pages (ligues, accueil)
gardent l'évolution depuis la veille. Pour « Toi et tes potes » (accueil) et « Pour toi » (Ma
communauté), `getMyLeagueEvenings` rend pour chaque ligue du joueur, en une seule lecture des
compétitions, sa place avant et après la dernière soirée avec des points, au plus trois joueurs qui
l'ont dépassé, ses deux voisins du dessus et l'écart avec celui juste au-dessus (`eveningRecap`,
#1450). Le calcul est en TypeScript, pas en SQL (décision de Prince du 12 déc. 2026) : il reprend
les lignes et le `rankPlayers` du classement de ligue affiché (jokers, périodes de membre,
familles, égalités R9, joueurs suspendus sans fin exclus par la RLS), donc même ordre et mêmes égalités. La page
d'une finale une fois le résultat saisi (#1453) suit la même méthode : `getMyEventStandings` lit les
lignes des compétitions une fois pour toutes les ligues du joueur et rend sa place sur cette finale
dans chaque ligue où son podium compte (jokers compris) et parmi tous les joueurs ; la feuille d'une
ligue (`leagueSheet`, favori de la 1re place s'il est seul en tête, podiums parfaits, pronos du
meilleur au moins bon) n'est lue qu'à son ouverture, par une action serveur, avec la session du
joueur (RLS : membres seulement, après le verrou). « Tous les joueurs » ne montre que des agrégats
(`consensus`) ; la répartition des points s'affiche à partir de 20 pronos (`DISTRIBUTION_MIN`). Les tours précédents restent, repliés ; pas de réactions dans la feuille, qui suit la maquette sans emoji (décisions de Prince du 12 déc. 2026). On entre dans une ligue de pronos tant qu'il y reste une épreuve à pronostiquer
(#1202, décisions du propriétaire des 23 et 29 nov. 2026, qui remplacent la fermeture au premier
verrou de #780) : une épreuve pas encore verrouillée, ou une compétition sans épreuve annoncée
(`private.league_has_event_to_predict`). Le nouveau ne compte que les épreuves verrouillées après
son arrivée (#376). Plus rien à pronostiquer : `join_league` et `join_public_league` refusent
(code FT032, `LEAGUE_NOTHING_LEFT`), « Découvrir » ne liste plus la ligue et la page d'invitation
le dit avant tout bouton (`league_invite_status`, qui compte un code inconnu comme un code erroné,
#155). Une ligue publique déjà lancée reste dans « Découvrir » avec « 🔥 Déjà lancée » et ses
épreuves jouées (`locked_events`). Un membre qui part, ou que le créateur retire
(`remove_league_member`, ou l'admin par `admin_remove_league_member`), garde sa ligne : la table
est `league_memberships` (`left_at`, `removed`) et `league_members` est la vue des membres
présents, si bien que le plafond, les notifications, les défis et le chambrage ne comptent que
les présents. Au classement de la ligue, un membre parti garde sa place et les points des
épreuves verrouillées avant son départ, avec la mention « a quitté la ligue » ou « retiré de la
ligue » (`countsForMember`, `src/domain/league.ts`) ; il reste dans le classement final de la
saison (trophées). Revenir reprend la même ligne : l'absence est gardée dans
`league_member_absences` et ses épreuves ne comptent pas ; un membre parti de lui-même revient en
un appui (`rejoin_league`), un membre retiré revient avec le code, que le créateur peut changer
(`regenerate_league_code`). Un départ est un moment 🚪 du fil, sans notification push. La Ligue
FrenchTrack reste ouverte à tous, même sans épreuve à venir ;
un prono fait avant d'y entrer reste au général et à la compétition. L'accueil du joueur connecté
part de sa prochaine action (#526) : `nextAction` et `leagueStanding` (`src/domain/home.ts`)
choisissent la finale ouverte la plus proche du verrouillage, sinon la prochaine compétition, et la
ligue où il est le mieux classé. Un profil incomplet (ni club ni discipline) y voit la carte
« Complète ton profil » (#540) : la règle, les six familles et les 30 jours de « Plus tard » vivent
dans `src/domain/profile-reminder.ts`, la date dans `player_details.reminder_hidden_until` ; les compétitions d'une ligue se cochent sur `/ligues/creer` dans le sélecteur de saison du Manager (#721 ; l'ancienne page `/ligues/creer/competitions` y redirige), et
les pages suivent la prochaine compétition par date (`src/app/competition.ts`). Ligues et adhésions ne s'écrivent que par les fonctions ci-dessus. Le classement est
calculé en TypeScript à partir des lignes de points (pas de vue SQL).

Saison et clôture d'une ligue de pronos (#1200, #1201 ; règles dans `docs/decisions/saison-athle.md`) :
une ligue survit d'une saison d'athlé à l'autre et son classement repart à zéro chaque saison
(`league_season_ranking(ligue, saison)`, `src/domain/league-season.ts`). La tâche quotidienne
`league-seasons` fige le classement d'une saison finie dans `league_season_rankings`. L'admin de la
ligue (ou de l'app) la clôture (`close_league`, lecture seule : FT062, FT063) et la rouvre ou la
relance (`reopen_league`). Les trophées se tirent par saison de ligue. Plus aucun calcul « année
civile » côté jeu : les défis FrenchTrack se lisent par saison (`challengeSeasonOf`), seul le SB
des athlètes garde l'année civile.

Ligues d'un prono (#1068, décision du propriétaire du 22 nov. 2026) : un podium compte toujours au
classement général et à celui de sa compétition ; dans une ligue, seulement si le joueur l'y a
ajouté (`league_predictions`, une ligne par ligue, joueur et épreuve). Après le premier
enregistrement d'un podium, un joueur membre d'au moins une ligue qui compte la compétition voit
la feuille « Ajouter ce prono à mes ligues » (rien de coché, « Plus tard » la ferme) ; sous son
podium, le bloc « Ce prono compte dans » ajoute ou retire une ligue jusqu'au verrou, puis dit
« Compte » ou « Ne compte pas ». L'écriture passe par `set_prediction_leagues(épreuve, ligues[])`
sous la sécurité par ligne : son propre prono seulement, avant le verrou (code FT043 après), dans
une ligue dont il est membre et qui compte la compétition. Quitter une ligue ou oublier un prono
retire ses lignes. Chaque membre lu porte ses épreuves ajoutées (`LeagueMember.countedEvents`) :
`leagueLines` (classement, fil, trophées), « les pronos des autres » filtrés sur une ligue et
le back-office (`admin_league_counting()`) ne comptent que celles-là, en plus des règles de date d'arrivée, d'entrée
de la compétition et de familles. La migration a repris tous les pronos déjà posés dans les ligues
de leur joueur qui comptaient leur compétition.

Depuis v0.30 (#1147) : venu d'une ligue (`?ligue=`), le prono y compte par défaut, sans question ;
la feuille propose seulement les autres ligues (« Ajouter à « X » » pour une seule, une liste
sinon), puis mène aux jokers de la ligue d'origine. Hors ligue, la feuille ne vient que tant que
le prono ne compte nulle part. La règle vit dans `leagueOffer()` (`src/domain/prediction-league-offer.ts`).
La carte « Ta prochaine action » de l'accueil (#1149) regarde toutes les compétitions, pas
seulement celles des ligues du joueur, et nomme le jour des autres finales (« ce soir »,
« demain », jour de la semaine ; `src/domain/home.ts`). Une finale qui attend ses tours
(`awaitsRounds`, voir « Tours ») n'y est jamais proposée ni comptée, pas plus que dans « Mes pronos »
et le rappel « pronos oubliés » (#3145). S'il ne reste que de telles finales, la carte annonce la
première, ou la prochaine compétition si elle commence avant.

Ajouts nécessaires au schéma (à faire dans la version indiquée) :

- `profiles.age_confirmed_at` : case « 15 ans ou plus » (v0.2, fait : obligatoire en base). Le pseudo est unique sans tenir compte de la casse, ni des accents et séparateurs (#3031).
- `profiles.is_admin` : accès au back-office (v0.4) ; depuis la v0.40 il ne suffit plus, voir « Sécurité du back-office » ci-dessous. `profiles.is_owner` : le propriétaire, un seul compte.
- Suppression de compte : fonction SQL `delete_my_account()` (v0.7). L'export des données (RGPD) n'existe pas
  encore : #1325, jalon « Sécurité avant lancement ».
- Les tables de questions bonus ne sont pas utilisées avant leur version. Les badges sont calculés ; `user_badges` garde seulement le niveau le plus haut gagné et montré (#821).

Back-office (v0.8) : la liste de départ, le résultat et le calcul des points passent par les
fonctions `set_start_list()`, `set_results()` et `set_event_scores()`, avec la session de l'admin.
Chacune écrit une ligne dans `admin_actions` (journal lisible par les admins seulement, écrit par
la base elle-même via `private.log_admin_action()`, hors de l'API).

Retirer un athlète déjà pronostiqué (#3049, décision du propriétaire du 29 déc. 2026) : l'admin le peut
tant que l'épreuve n'est pas verrouillée, après avoir vu son nom et le nombre de joueurs concernés
(`FT141` sans confirmation) ; un athlète classé reste. Sa cote part avec lui. Le prono garde l'athlète
(un vide voudrait dire « autre athlète ») : la clé étrangère des pronos va vers `athletes`, et le
déclencheur `trg_prediction_picks_entered` refuse un nouveau choix hors de la liste. `entry_withdrawals`,
lisible par tous, garde son nom pour les podiums ; elle contient tous les partis, choisis ou non, pour ne
rien dire des pronos avant le verrou. Une seule règle décide qui y entre (`private.keep_withdrawals()`), pour la
liste de départ comme pour le PDF du programme ; annuler un import rend les retraits qu'il avait effacés et
lève ceux qu'il avait faits (#3191).

Lecture du PDF du programme (v0.79, `src/domain/program-pdf.ts`) : un titre jeune, masters, para ou de marche,
ou l'épreuve d'un combiné (« Pentathlon Shot Put »), n'est jamais l'épreuve ordinaire (#2982, #3341) ; une épreuve connue suivie de mots inconnus est laissée de côté et signalée.
Le pays d'un athlète est le premier code d'une nation que ne suit aucun autre mot du nom (#3082) ; sans code
connu, l'admin choisit le pays ou laisse la ligne de côté, comme pour une équipe de relais. Les jours imprimés
dans le PDF placent les épreuves quand ils sont tous des jours de la compétition, dans l'ordre ; sinon l'app coupe
là où les heures repartent en arrière (`startingCuts`, #3056). Un PDF d'un autre jour ou d'une autre ville que la
compétition demande confirmation (`printedElsewhere`). Comparé au programme déjà créé, l'aperçu liste les
finales à créer, que l'admin peut refuser une par une (#2983) ; les athlètes qu'il annonce à créer sont ceux que
l'import écrit (`athletesToCreate`).

Marques du PDF du programme (#2921, remplace le choix de #2057 de les laisser de côté) : le PB et le SB sont lus
sous leur colonne (`src/domain/start-list-marks.ts` ; dans un texte collé, sans colonnes, une case vide ne se
voit pas : la ligne reste alors sans marque). Une marque illisible, hors des bornes de la discipline, ou un SB
meilleur que le PB, reste vide. L'import les écrit sur la fiche de l'athlète qu'il crée ; pour un athlète connu,
l'aperçu montre l'ancienne et la nouvelle (`markUpdates`) et l'admin répond une fois pour toutes. La base ne
remplace une marque que par une meilleure (ou un SB d'une année passée), source `start_list` ; « Tout annuler »
rend les fiches, sauf une marque corrigée depuis. La marque va en salle ou en plein air selon
`competitions.venue`, comme un résultat ; un SB est daté du jour de la lecture (ou de la finale, si elle est
passée) pour périmer avec son année, et la fiche ne montre pas ce jour (#3342). Les cotes suggérées d'une
compétition en salle lisent les marques en salle, et celles en plein air d'un athlète qui n'en a pas. Les noms créés s'écrivent « Prénom Nom »
(`src/domain/athlete-name.ts`) : seules les majuscules disent où est le nom, sinon l'aperçu prévient.

Historique immuable (v0.40, #1299) : `admin_actions` est en ajout seul. Un déclencheur refuse
UPDATE, DELETE et TRUNCATE (FT067), même au propriétaire de la base et aux fonctions
`security definer` ; seule exception, un compte ou une épreuve supprimé vide son lien
(`admin_id`, `event_id` à null), la ligne reste. Une ligne peut porter `before` et `after` (JSON)
et un motif (`reason`), écrits par `private.log_admin_change()` : le barème, les règles Manager et
les jokers le font. Types sécurité : `admin_sign_in`, `add_admin`, `remove_admin`,
`search_email`, `export_personal_data`, `sign_out_player` (catégories dans `src/domain/admin-log.ts`) ; l'app écrit
ceux que la base ne voit pas par `admin_log_security_event()`. Annulation générique :
`admin_undo_action()` remet la valeur d'avant d'une ligne `reversible`, une seule fois (FT069),
si personne ne l'a changée depuis (FT070), sinon FT068 ; l'annulation est une ligne à part
(`undoes`). Réversibles aujourd'hui : `set_rule` et `set_joker` ; les autres actions arrivent dans
les versions suivantes, en ajoutant leur cas à `admin_undo_action()`.

Feuille de résultats (v0.15, issue #429, puis #665) : place, marque, statut (DNS, DNF, DQ) et
indicateurs de records de chaque athlète d'une épreuve, dans `event_performances`. Écriture par
`admin_set_performances()` (journalisée), qui remplace aussi `results` par les arrivés classés 1
à 3 (même règle que `podiumFromPerformances` dans `src/domain/performance.ts`) ; lecture publique ;
`admin_manager_lined_up()` signale à l'admin les athlètes alignés (titulaires et remplaçants du
banc, #1053). Les places à saisir après le podium viennent de `src/domain/result-places.ts` (#3027).
Détail :
`docs/decisions/french-track-manager.md`, section 4.

Points Manager (v0.15, issue #431) : les tables World Athletics vivent en TypeScript, donc le calcul
se fait côté serveur avec la session de l'admin. `admin_manager_scoring_sheet()` lui donne les
alignements (privés), les performances et les points de pronos de la compétition ;
`src/domain/manager-score.ts` calcule ; `admin_set_manager_scores()` remplace d'un bloc les lignes
de `manager_scores` (journalisée `run_manager_scoring`). Les participants d'une ligue en lisent
les scores ; `my_manager_score()` rend celui du joueur avec le nom de ses athlètes. Depuis #665, le
calcul suit chaque feuille de résultats : tant qu'une épreuve de la compétition n'a pas de
résultat, les scores sont provisoires (`manager_scores.complete` faux, décidé par la base) ; la
confrontation s'affiche, mais ne compte au classement et ne clôt la saison qu'une fois complète.
Depuis #1307, `admin_manager_score_runs()` donne à l'admin le dernier calcul de chaque compétition
(date, nombre d'équipes) et le nombre d'épreuves dont le résultat a été envoyé après (journal
`set_performances`) : fiche compétition et Manager › Points (« À jour » ou « Recalculer »).

Calendrier Manager (v0.16, issue #432) : à la clôture du mercato, un déclencheur sur
`manager_leagues.mercato_closed_at` tire une fois le calendrier, aller-retour ou aller simple
selon `season_legs`, figé au lancement du mercato (#2100)
(`private.schedule_manager_season()`, même règle que `src/domain/manager-schedule.ts`) :
`manager_matchdays` (journée, compétition, bonus) et `manager_fixtures` (confrontations). Les
compétitions de la ligue dont la première épreuve commence au moins 1 h après la clôture, dans
l'ordre des dates : une par journée ; celles au-delà des 2 × (n − 1) journées (n − 1 en aller simple) sont des journées
bonus. Lecture par les participants de la ligue, aucune écriture. Détail :
`docs/decisions/french-track-manager.md`, section 5.

Championnat Manager (v0.16, issue #433) : pas de table de plus. Les participants lisent
`manager_matchdays`, `manager_fixtures` et `manager_scores` de leur ligue
(`ManagerSeasonRepository`) ; `src/domain/manager-championship.ts` en tire les résultats (le plus
haut score Manager gagne, égalité = nul ; 3/1/0) et le classement (points, victoires, différence,
points marqués ; rang partagé sur une égalité complète). Une confrontation compte dès que sa
compétition a des scores Manager (un score absent vaut 0) ; une journée bonus n'en a aucune et ne
donne aucun point de classement. Pages `/manager/[id]/journee/[n]` et `/manager/[id]/classement`.

Confrontation Manager (v0.16, issue #605) : un alignement reste secret jusqu'au verrouillage de sa
compétition (`manager_lineups`, chacun lit les siens) ; ensuite la RPC `manager_duel_lineups`
donne à tout participant de la ligue tous les alignements de cette compétition (`locked` faux et
aucun alignement avant ; 42501 hors ligue). Les points par athlète viennent de
`manager_scores.athletes`. Port `ManagerDuelRepository`, cas d'usage `getManagerDuel` : les deux
alignements placés comme dans le stade (`placeLineup`), le stade de l'adversaire en haut, celui
du joueur en bas, avec les mêmes places (#775)
(pour un membre hors confrontation : l'extérieur en haut). Page
`/manager/[id]/confrontation/[n]/[domicile]`, ouverte depuis chaque carte de la journée.

Fin de saison Manager (v0.16, issue #434) : la saison se termine après la dernière journée du
calendrier, **journées bonus comprises** (décision du propriétaire, 13 nov. 2026), c'est-à-dire
quand chaque journée qui a une compétition a des scores Manager ; une journée sans compétition
ne la retient pas (`seasonOver`, `src/domain/manager-honours.ts`). Un déclencheur sur
`manager_scores` appelle alors `private.close_manager_season()`, qui fige une fois pour toutes
`manager_honours` : champion (le premier du classement ; sur une égalité complète, le premier
arrivé dans la ligue), classement final, confrontations directes et, par joueur, points Manager
marqués (journées bonus comprises) et meilleur athlète. Un calcul refait ensuite ne change rien ;
seule la correction officielle d'un résultat refait le palmarès (#3012) : `admin_set_performances()`
note la compétition dans `manager_honours.corrected` quand la feuille diffère de la précédente, puis
les scores Manager recalculés et complets appellent `private.correct_manager_honours()`, qui
remplace les scores de cette journée dans `manager_honours.scores` (les autres restent ceux figés),
refait le palmarès (`private.manager_palmares()`) et les trophées Manager déjà tirés. Une fois la
saison finie, `loadSeason` (`src/application/manager-championship.ts`) lit confrontations et
classement dans le palmarès : ligue, classement, accueil et fin de saison disent la même chose.
Lecture par les participants (`ManagerHonoursRepository`). Page `/manager/[id]/fin-de-saison`
(rang final, « Ma saison », bilan face au rival : le joueur juste devant, le 2e pour le
champion) ; le palmarès est rappelé dans le profil.

Accueil et tutoriel Manager (v0.16, issues #606 et #616 ; liste des ligues, #774) : pas de table
ni de port de plus. Les cas d'usage `listMySeasons` et `getManagerSeason`
(`src/application/manager-home.ts`) réutilisent les ports de la ligue, de la saison et des
alignements : `/manager` liste une carte par ligue (phase, tour de mercato ouvert et sa fin, arrêtée
à la date limite, tirés de `mercatoStatus`, rang, verrou d'alignement), `/manager/[id]`
montre « Ma saison » de cette ligue (journée, rang, prochaine confrontation, action du moment ;
pas de rang avant la 1re journée notée, #936) et l'état du mercato (`mercatoStatus`,
`mercatoCalendar` et `mercatoDeadline`, `src/domain/manager-league.ts`, #925, #1166 : tour N en
cours, tours sans limite jusqu'à la date limite, le début de la saison, puis « Mercato terminé »
une fois clos ; un tour clos en avance, tout le monde ayant fini, décale les suivants, #1084) ;
l'étape du déroulé vient de
`currentSeasonStep` (`src/domain/manager-home.ts`). Le tutoriel est un composant client
(`ManagerTutorial`) : ouvert seul à la première visite (mémorisé sur l'appareil, rien en base),
sauf pour un joueur déjà dans une ligue Manager (`hasLeague`, #988), puis par `/manager?tutoriel=1` ; trois écrans sans chiffre depuis #802 (les chiffres sont dans
« Règles de la ligue »). Détail :
`docs/decisions/french-track-manager.md`, section 6.

Records (v0.8, issue #196) : le trigger `update_records_from_result` met à jour le PB (`kind = 'pr'` en base) et le SB
à chaque marque de la feuille de résultats, quelle que soit la place (`event_performances` et
`results`, réunis par la vue `private.event_marks`, #2396), sur la surface de la compétition
(`competitions.venue`) ; un brouillon n'écrit rien avant sa publication. Les cases « PB » et « SB »
n'écrivent rien : cochées avec une marque moins bonne que le record connu, elles sont signalées à
l'admin avant l'envoi (`src/domain/record-gap.ts`). Les marques texte sont lues par `parse_mark()` (secondes, mètres ou
points) et comparées par `is_better_mark()` : temps plus bas pour les courses (discipline avec une
distance en mètres, haies, steeple, marche, relais), valeur plus haute sinon. Le SB repart à zéro
avec la première course d'une nouvelle année civile (règle de l'athlé : il ne suit pas la saison du jeu, #1225). Une marque corrigée
ou retirée rend le PB et le SB qu'elle avait remplacés (#2304) : le record garde son épreuve
(`result_event_id`) et ce qui existait avant nos résultats (`before_results`), puis les autres
résultats saisis ou corrigés depuis comptent à nouveau. Une marque de World Athletics lue pendant
qu'un de nos résultats tient le record attend dans `before_results` et revient si ce résultat est
corrigé (#2765). Retirer le lien World Athletics ou Wikidata d'un athlète, le changer ou dire
« absent » oublie aussi la marque de cette source qui attendait (#2786). Une marque lue garde ce
qu'elle a remplacé (`before_read`) : au retrait du lien, le record de nos résultats ou celui tapé par
l'admin revient, puis les résultats entrés depuis la lecture comptent ; un résultat écarté à la main
reste écarté (#2798). La lecture verrouille l'athlète (`for share`) avant de vérifier le lien : une
lecture et un retrait simultanés s'attendent, et rien de la page ne reste (#2799). Fusionner un
doublon garde tout cela : corriger son résultat après la fusion corrige encore le record, un record
vérifié gagne et revient si le résultat au-dessus est corrigé, et une page que la fusion abandonne
(la fiche gardée a déjà la sienne) reprend ses marques (#2800). « Rouvrir » un écart pris remet le record remplacé, sauf une marque que son
résultat ne porte plus : c'est alors le record d'avant qui revient (#2766). Un meilleur résultat
entré depuis la prise compte à nouveau, pas celui que l'admin avait écarté à la main avant (#2788). Un record écrit depuis
par une autre source ne bouge pas, ni un record tiré d'un résultat avant #2304. WR et WB se saisissent à la main.

Fiche athlète (v0.18, #679) : `/athletes/[slug]`, ouverte depuis le podium d'une épreuve, le
catalogue du mercato ou une équipe Manager, montre **seulement les records** (décision du
propriétaire : l'app n'a pas l'historique des courses, donc ni résultats récents ni face-à-face).
En tête : initiales (jamais de photo), pays, disciplines ; prix Manager ; puis un bloc par
discipline avec son PB et son SB de la saison en cours (`disciplineRecords` dans
`src/domain/athlete.ts` ; un SB daté d'une année passée est écarté, un SB égal au PB n'est pas
répété). Chaque marque s'affiche une seule fois (#938), avec sa source et jamais « à vérifier »
(décision du propriétaire du 25 déc. 2026, #2500) : `athlete_records.verified`, vraie pour une
saisie de l'admin, sert seulement à la protéger des imports. Le niveau de l'athlète se lit sur le PB
plein air de sa discipline principale (`mainOutdoorPb`, #2499). « Retour » ramène d'où l'on vient (`?from=`, #699 : au podium en cours
depuis une épreuve). Cas d'usage `getAthlete`, port `AthleteReader`. Enrichissement depuis
Wikidata (identité, date de naissance, lien Wikipédia, PB quand Wikidata les connaît, jamais les
médailles) : étudié en v0.20 (#895), décision et découpage dans
`docs/decisions/athletes-wikidata.md`. Base posée (#1191) : `athletes.wikidata_id`,
`birth_date` (non affichée), `wikipedia_url`, `wikidata_status` (`unknown`, `linked`,
`to_review`, `absent`), table `athlete_wikidata_candidates` (lue par l'admin seul) et
`athlete_records.source` (`admin`, `results`, `wikidata`, `start_list` pour le PDF d'un programme, ou
`null` pour une ligne d'origine inconnue, conservée). L'admin relie, défait ou marque absent (`admin_link_athlete_wikidata`,
`admin_unlink_athlete_wikidata`, `admin_mark_athlete_absent_from_wikidata`) ; le script
hebdomadaire écrit par les fonctions `admin_wikidata_save_*` avec la clé `service_role`. Un PB de
Wikidata remplace un PR non vérifié (sauf un PR de nos résultats ou d'une liste de départ meilleur que lui), jamais un PR
vérifié. Lecture de Wikidata (#1192) : port `WikidataSource` (fake en mémoire ; adaptateur réel
`src/infra/wikidata/` : requêtes en série, une par seconde au plus, `maxlag=5`), cas d'usage
`findWikidataMatch`, règle de correspondance `src/domain/wikidata-match.ts` et lecture d'un
élément `src/domain/wikidata-athlete.ts` (table des disciplines Wikidata → les nôtres). Mise à
jour hebdomadaire (#1193) : cas d'usage `updateFromWikidata`, port `WikidataAthleteStore` (fake
en mémoire, adaptateur Supabase sur les fonctions `admin_wikidata_save_*`), script
`scripts/wikidata/update.mjs`, workflow « Wikidata » (`docs/SETUP.md`, « Import Wikidata »). PB et
SB de World Athletics (#1392, `docs/decisions/athletes-world-athletics.md`) : `athlete_records` et
`athlete_record_gaps` ont une `surface` (`outdoor` par défaut, `indoor`) dans leur clé ; la page
publique d'un athlète est lue par `src/domain/world-athletics.ts`, port `WorldAthleticsSource`
(fake ; adaptateur `src/infra/world-athletics/` : une requête toutes les 2 s, `robots.txt`, 2 nouveaux
essais sur une coupure réseau, arrêt sur 429/403), cas d'usage `updateFromWorldAthletics`, port `WorldAthleticsAthleteStore` (fonctions
`admin_wa_save_*`, `service_role` seul), script `scripts/world-athletics/update.mjs`, workflow
« World Athletics » à la main (`docs/SETUP.md`). World Athletics passe avant Wikidata ; le reste de
l'app lit les records plein air. L'admin tranche les liens World Athletics dans
`/admin/athletes` (liste « À relier à World Athletics ») et sur la fiche admin (adresse collée,
lien défait, « Pas de fiche World Athletics » : le script ne relit plus l'athlète). Back-office
(#1196, liste « À relier » de `/admin/athletes`) et fiche athlète (#1197, PB « Source : Wikidata »,
lien Wikipédia ; la date de naissance n'est jamais affichée) sont construits. La base non plus ne
la donne pas (#1915) : `anon` et `authenticated` ne lisent de `athletes` que les colonnes publiques
(`id`, `slug`, `name`, `country_code`, `gender`, `kind`, `photo_url`, `manager_price`,
`wikipedia_url`, droits par colonne) ; le back-office et les scripts lisent les autres (date de
naissance, état Wikidata et World Athletics, forme) par la vue `admin_athletes`, vide hors admin.
Une colonne ajoutée à `athletes` est cachée tant qu'on ne l'accorde pas. `athlete_race_counts`
(avec la correction de l'admin) est réservée à l'admin.

Disciplines (v0.9, issue #257) : la table `disciplines` porte, pour chaque discipline, sa famille,
son unité (`time`, `distance`, `points`), le sens du classement et la tolérance du prono de
performance, la marge du joker Chrono et les marques plausibles, réglées par l'admin
(`/admin/disciplines`, #1320, #2379).
`events`, `athlete_disciplines` et `athlete_records` y renvoient par le nom. `lower_is_better()` lit
la table. Le domaine lit et écrit les marques (`parseMark`, `formatMark` dans
`src/domain/discipline.ts`).

Compétitions (v0.9, issue #266) : l'admin crée une compétition (`scope` internationale ou
française), ses épreuves (slug unique sur toutes les compétitions) et ses engagés
(`competition_athletes`, remplie aussi par chaque ligne de liste de départ). Les candidats d'une
liste de départ sont les engagés de la compétition (tout le monde tant que personne n'est engagé).
La compétition mise en avant est la prochaine par date (`nextCompetition`).

Salle ou plein air (issue #642) : une compétition a un lieu `venue`, `indoor` (en salle) ou
`outdoor` (en plein air, par défaut), car records de saison et épreuves diffèrent (60 m, 3000 m en
salle). L'admin le choisit à la création et à la modification ; une compétition en salle porte
l'étiquette « Salle » (`VenueChip`), rien ne change pour le plein air. La reprise a mis en salle
les slugs `world-indoor-tour-%` et `european-indoor-championships-%`
(`private.competition_venue`).

Heure de Paris (décision du propriétaire du 11/11/2026, issue #501) : un seul fuseau pour toute
l'appli, `Europe/Paris`, défini une seule fois (`TIME_ZONE` dans `src/domain/competition.ts`).
L'admin saisit les horaires des épreuves en heure de Paris, quel que soit le pays de la
compétition (`parisToUtc`, `utcToParis`) ; le joueur les lit en heure de Paris, et les épreuves se
regroupent par jour de Paris (`groupEventsByDay`). La base garde des instants UTC ; une compétition
n'a plus de fuseau (colonne `competitions.time_zone` retirée).

Cotes (v0.9, issues #259 et #260) : sur une compétition créée dans le back-office
(`competitions.odds_enabled`), l'admin propose des athlètes de la liste de départ (au moins un, autant qu'il veut ; décision du 08/11/2026) avec une cote positive
chacun, plus une cote « Autre athlète » (`event_odds`, `athlete_id` nul). La finale n'ouvre aux
pronos qu'une fois les cotes saisies (`is_predictable()`). Cotes suggérées (#1212, #2545,
`src/domain/odds-suggestion.ts`) : SB de chaque engagé (à défaut PB dégradé de 2 %), points World
Athletics, chance de podium par une logistique (échelle 25) dont le seuil est réglé pour chaque
finale afin que les chances fassent trois places au total (trois engagés cotés ou moins : tous à
1,3), cote = 1,3 ÷ chance, arrondie au dixième, bornée entre 1,3 et 8 (décision du 25 déc. 2026,
après comparaison sur 237 finales passées ; elle remplace celle du 24 nov. 2026, qui mettait toujours
le favori à 1,3) ; « Autre athlète » = la plus grosse cote + 2. Elles préremplissent la
page Cotes vide (jamais une cote enregistrée) ; « Appliquer les cotes suggérées » sur la page d'une
compétition cote les finales ouvertes avec liste de départ et sans cotes, chaque enregistrement
journalisé (`set_odds`). L'admin garde le dernier mot. Le joueur choisit parmi les athlètes
proposés ou « Autre athlète » (stocké nul dans `predictions.p1..p3`, une place au plus, FT006
sinon). Perfs (#261) : `predictions.m1..m3`, dans l'unité de la discipline, verrouillées comme le
podium. Depuis #702, une perf doit être plausible pour la discipline (3:20 à 5:30 pour un 1500 m,
11 à 19 m pour un triple saut) : bornes en base, dans `disciplines` (#2379, voir « Les marques
plausibles d'une discipline ») ; le formulaire le dit à côté du champ, la base refuse (FT031, et
`predictions_marks_bounded` : positive, finie, sous 100 000). Le joueur peut écrire « 4'02 » ou « 3'35"20 », et « 4,02 » se lit 4:02 quand seule cette
lecture est plausible ; le format attendu (« m:ss.cc », « m.cc »…) s'affiche sous le champ. Sur la feuille de résultats (saisie
ou collage World Athletics), une marque hors bornes n'est qu'un avertissement que l'admin confirme.
Saisies bornées (#712) : chaque champ joueur a une longueur maximale, reprise par le cas d'usage
(recherches à `SEARCH_MAX_LENGTH`, 60 caractères, dans `src/domain/list-view.ts` ; e-mail à 254 ;
nom de ligue à `LEAGUE_NAME_MAX` ; enchère Manager à `MAX_BID_DIGITS` chiffres, sinon
`MANAGER_BID_INVALID` ; perf à `MARK_MAX_LENGTH`). Points : voir « Cas de test du cœur », S14 à S18 ; le barème est éditable dans
`/admin/bareme` (`admin_set_scoring_rule()`, journalisée).

Profils (v0.10, décisions dans `docs/decisions/profils.md`) : une seule liste de mots interdits
(`src/domain/banned-names.ts` et `is_banned_name()`, FT013) pour les ligues publiques, les pseudos
et les clubs saisis. Un nom illisible compte comme interdit (#1762) : seuls l'ASCII imprimable, le
Latin-1 et le Latin étendu A (sans espace insécable ni trait d'union conditionnel), l'apostrophe
courbe et les émojis passent, donc ni caractère invisible ou de contrôle, ni inversion de sens, ni
lettre sosie d'un autre alphabet. Un pseudo et un nom de ligue n'ont que des lettres latines
(accents compris) ; tout nom de ligue, quel que soit l'écrivain (création, renommage admin, appel
direct), suit `validateLeagueName` en base aussi (déclencheur `refuse_invalid_league_name()`,
FT076). Clubs : table `clubs` (SIREN unique, `source` import ou joueur, `validated`),
remplie chaque mois par le workflow « Clubs import » (API Recherche d'entreprises) ; recherche
`search_clubs()` sans accents ni casse ; un club saisi par un joueur (`propose_club()`) reste
« à valider » et invisible des autres. Dans le back-office (v0.11, #381), la liste signale un
doublon probable (`likelyDuplicate()` dans `src/domain/club.ts` : même département ou même ville,
mots distinctifs communs) et l'admin le fusionne (`admin_merge_club()`) : ses joueurs passent sur
le bon club et reçoivent une notice « merged ». `profiles.club_id` est public (fiche minimale ouverte depuis
un classement) ; sexe et disciplines vivent dans `player_details`, lisible par son seul
propriétaire. L'e-mail de connexion se change avec un code envoyé sur l'ancienne adresse et un autre sur la
nouvelle ; l'ancienne est prévenue une fois le changement fait (`EmailChangeService`, #1278). Après la connexion, tout le monde, admin compris, arrive sur l'accueil
ou sur la page demandée (`next`, même une page `/admin`) : décision du 11 novembre 2026 (#477),
qui remplace celle du 8 novembre (l'admin arrivait sur le back-office). Le back-office a un
tableau de bord (`/admin/tableau-de-bord`, v0.11 #379, lien « Back-office » de l'en-tête : pouls du jeu, préparation de la prochaine
compétition via `ReadinessReader`, dernières actions). Depuis #1292, son haut d'écran vient de `getAdminAgenda`, toutes
compétitions : « Prochaines 48 h » (les épreuves dont le verrou tombe dans les 48 h, lues par
`ResultBacklogReader.listLockingBetween` avec leurs tours précédents, départs et cotes lus pour ces seules épreuves par `ReadinessReader.readinessOf`, rangées « Ce soir » / « Demain » par
`competitionDay`, pastilles Départ, Cotes, FrenchTrack et le lien vers ce qui manque ; étiquette rouge sous 3 h) et
« À faire », une seule liste triée par urgence (`sortTodo`, `src/domain/admin-agenda.ts`), sans les lignes à zéro :
résultats à saisir, cotes manquantes, passage au tour suivant, défis à poser, signalements, athlètes à relier,
clubs, idées. Une lecture en échec retire son bloc ou sa ligne, et la liste le dit.
Le pouls du jeu (#1293) est compté en base par `admin_game_pulse()` (admin seulement, des comptes,
jamais une ligne de joueur ; port `GamePulseReader`, tendances dans `gamePulse`,
`src/domain/admin-dashboard.ts`) : part des joueurs actifs qui ont joué la dernière soirée, actifs
et nouveaux sur 7 jours face aux 7 jours d'avant, ligues créées, équipes Manager et mercatos en
cours, pronos et finales de la dernière soirée. Le tableau de bord ne charge plus la liste des joueurs.
Les chiffres des « Stories » (#2619) : `admin_evening_story(compétition, jour)` (admin seulement, second facteur
compris) compte en base les pronos des finales d'une soirée ; ni pseudo, ni e-mail, ni identifiant de joueur, rien
sur une finale encore ouverte (même pour un admin), annulée ou en brouillon. Les comptes bloqués et les comptes de
démo ou de test (`@example.test`) ne comptent pas : en préprod et dans les tests, un joueur fictif qui doit compter
porte donc une autre adresse inventée (`@players.example`). Port `EveningStoryReader`, cas d'usage `getEveningStory`,
règles dans `src/domain/evening-story.ts` : aucun pourcentage sous le minimum de pronos
(`STORY_MIN_PREDICTIONS`, écrit là seulement), ni aucun chiffre du bilan sous ce minimum sur toute la
soirée (#2904), et chaque visuel qui attend donne une raison énumérée (`StoryGap`). « Surprise » : le vainqueur mis
premier par moins de 15 % des joueurs, le seuil du coup de flair. Sur une finale à cotes, un athlète sans cote compte
les joueurs qui avaient « Autre athlète » à sa place (#2896), comme le barème. Finale la mieux devinée : le plus de
places exactes par prono.
Les quatre images (#2620, `src/app/admin/stories/`, 1080 × 1920) : `/admin/stories/<pronos|podium|defi|bilan>`
avec `?competition=…&jour=AAAA-MM-JJ` et, au choix, `&finale=<id>` (sinon la finale proposée). Réservées à un admin
au second facteur passé, `private, no-store` ; une image pas prête, comme un appelant refusé, répond 404 sans corps.
La page « Stories » (#2618, `/admin/stories?competition=…&jour=…`, puis `&visuel=…&finale=…`) s'ouvre depuis une
soirée de « Soirées », sans entrée de menu ; `storyTiles` (domaine) dit quel visuel est prêt, sur quelle finale, et
sinon pourquoi il attend. Le navigateur charge chaque image une fois avant « Partager » : le partage natif n'est
permis que juste après le toucher ; sans partage natif, les fichiers se téléchargent (`shareFiles`). Les trois images
partagées (« Ma soirée », carte de saison, stories) ont le même chargement des polices (`src/app/card-fonts.ts`) et
le même bouton (`src/components/share/share-button.tsx`).
La santé de l'app (#1294) : chaque tâche planifiée écrit son passage dans `job_runs` (lecture admin
seulement, écriture par la clé `service_role`, l'Edge Function ou `private.cron_run`) — les scripts des
workflows (`scripts/job-run.mjs`), l'Edge Function `push-notifications` (ses envois et échecs) et les
tâches `pg_cron` (une ligne quand elles ont fait quelque chose ou ont échoué, sinon une par heure au
plus ; purge à 60 jours). `admin_job_runs()` donne le dernier passage de chaque tâche et ses sommes sur
7 jours (port `JobRunReader`) ; `jobsHealth` (`src/domain/app-health.ts`, catalogue `JOBS` et retard
admis par tâche) dit « OK », « À voir » (en retard ou jamais lancée) ou « En échec ». Les erreurs Sentry
des 24 h viennent du port `ErrorCounter` (jeton en lecture seule, `docs/sentry.md`) ; sans jeton, un
lien vers Sentry. Une ligne qui n'est pas « OK » mène à GitHub Actions, Supabase ou Sentry.
Les résultats à saisir comptent toutes les compétitions, même finies (#1208) : `ResultBacklogReader`
lit en une requête les épreuves verrouillées sans résultat (`status <> 'finished'`, tenu par le
trigger `results_sync_event_status`) ; après une feuille envoyée l'épreuve dit combien de joueurs sont
notés et propose la suivante dans l'ordre de « Saisir la soirée » (celle qui suit dans la soirée, par heure de
départ, toutes compétitions, #1303) ; avant l'envoi, son en-tête la situe dans ce même ordre
(« Épreuve 1 sur 2 à saisir », `placeToEnter`). La page « 🌙 Soirées » (`/admin`, #1301, `listAdminEvenings`) range toutes les
compétitions par soirée (`competitionDay`) puis par compétition, sur 7 jours en arrière et 7 en avant
(plus tout résultat restant à saisir) ; chaque épreuve a quatre étapes (`eventSteps`,
`src/domain/admin-evenings.ts`) : départ, cotes et FrenchTrack (finales seules, possibles une fois le
départ posé et avant le verrou), résultat. Onglets (`eveningTab`) : « À traiter » (résultat à saisir,
étape manquante d'une épreuve des 48 h, qualifiés d'une série à passer au tour suivant), « À venir »,
« Terminées ». Le bouton « Saisir la soirée » ouvre la plus ancienne épreuve à saisir. Page d'une épreuve (#1302, `/admin/<slug>`) : une liste de contrôle avant le verrou (départ, cotes, FrenchTrack, résultat), chaque étape ouvrant sa page ; les réglages (`event-settings.tsx`) se bloquent au verrou, et « Corriger une erreur » les rouvre avec un motif de 200 caractères au plus, noté au journal admin (FT074, R16). Compétition en brouillon (#1305, `competitions.is_draft`) : une compétition créée au back-office naît cachée des joueurs et des visiteurs (RLS : compétition, épreuves, engagés, cotes, résultats, performances, éligibilité au Manager ; défis FrenchTrack ; un record ne vient d'un résultat qu'à la publication, #1644) et de la création de ligue, des alertes et du Manager (R17, R18) ; l'admin la lit avec sa session et la publie par `admin_publish_competition` (ligne `publish_competition` au journal). Programme collé
(#1209) : sur la page d'une compétition, l'admin colle son programme (une épreuve par ligne : heure, discipline,
sexe, tour) ; `parseTimetable` et `timetableReport` (`src/domain/timetable-import.ts`) le lisent et signalent chaque ligne
(discipline inconnue, heure invalide, sexe inconnu, doublon) avant tout ajout ; `addCompetitionEvents`
vérifie toutes les lignes (200 au plus) puis ajoute les épreuves avec le même délai de verrouillage,
et une ligne invalide n'ajoute rien (`EVENT_INVALID`). Équipes de relais (#2919) : un pays a une équipe hommes,
une femmes et une mixte, du même nom ; `admin_create_athletes` refuse une deuxième équipe du même sexe
pour ce pays ou ce nom. Un import de programme crée 1 000 athlètes au plus (`MAX_PROGRAM_ATHLETES`), les autres imports 100 ;
et prend 100 finales (`MAX_PROGRAM_FINALS`) de 200 engagés (`MAX_START_LIST`, la même borne que la liste de départ saisie ou collée, #3354) au plus : au-delà,
l'aperçu le dit avant la confirmation (`programLimits`, #3081, #3346) ; l'index `athletes_name_key` trouve un nom déjà pris. Homonymes (#2945) : un homme et une femme du même nom sont deux athlètes ;
tout le reste (même sexe, sexe inconnu, athlète et équipe) se compare par nom, sans accents ni ponctuation, mots dans
l'ordre (`isSameAthlete`, `src/domain/same-athlete.ts`, la même règle que la base, tenue par le test de contrat). Un nom
relié à un seul athlète de l'autre sexe est une question pour l'admin, jamais un lien. Tous les imports suivent cette
règle (#3343) : meeting (le titre de l'épreuve dit le sexe), liste de départ CSV (`listImportCandidates` donne les deux
sexes), liste d'athlètes, sélection nationale ; le sexe est écrit à côté du nom quand il départage (`sexToTell`). Dans le
PDF du programme, un nouveau nom d'une finale mixte est l'athlète de ce nom dans une finale femmes ou hommes, et l'ordre
des mots compte quand les capitales disent le nom de famille (« LI Wei » n'est pas « WEI Li »). Une seule liste de pays (`NATIONS`,
`src/domain/nation.ts`) sert aux relais du PDF et au pentathlon (#3080). Lectures groupées (#1210) : la page lit les
pseudos en une requête (`ProfileRepository`) et cherche les athlètes dans la base (`search_athletes()`,
`searchAthletesPage`, une page à la fois) au lieu de tout charger ; `listAthletes` ne sert plus qu'aux
traitements en lot. Athlètes en bloc (v0.36, #1214) : `parseAthletesCsv` et `athleteImportReport`
(`src/domain/athlete-import.ts`, 500 lignes au plus) lisent une liste collée et rangent chaque ligne (à créer, déjà
connu, à confirmer, invalide) ; `previewAthleteImport` ne crée rien, `importAthletes` relit le collage contre les
athlètes du moment et crée les lignes retenues en un enregistrement (`importMany`, disciplines et marques non
vérifiées). `mergeAthlete` (`admin_merge_athlete()`) fait passer un doublon sur l'athlète gardé, refusé s'ils sont dans
la même épreuve ou la même équipe Manager (`mergeConflicts`, `ATHLETE_MERGE_CONFLICT`) ; `admin_delete_athlete()` ne
supprime qu'une fiche utilisée nulle part. Recalcul d'une compétition (v0.36, #1215) : changer le barème ne
recalcule rien ; les compétitions en cours gardent le leur (#1309), et
« Recalculer tous les points » (`recomputeCompetition`) rejoue `computeEventPoints` finale par finale dans l'ordre du
programme, puis les scores Manager et les moments une fois ; relancer ne change rien. Annonces et sondages (v0.36,
#1216) : « Prévenir les joueurs » (décoché par défaut) envoie une seule notification push, famille « FrenchTrack »
(`reminder_settings.frenchtrack`, active par défaut), par annonce ou sondage, via le cron ; l'admin lit les
résultats de chaque sondage (`listPollResults`, ouverts puis les 10 derniers terminés). Il voit la liste des joueurs (v0.11, #382 ;
lue en base par pages de 30 depuis #1323 : `admin_list_players()` cherche dans le pseudo, filtre et donne points,
rang, pronos, ligues, dernière activité, signalements en attente, jamais l'e-mail ; `admin_player_counts()` compte
chaque filtre avec la même vue `private.player_filters` ; `admin_player_leagues()` donne le rang dans chaque ligue), ouvre la fiche de chacun
(`/admin/joueurs/[id]`, #1324, `admin_player_file()`, `docs/decisions/profils.md`, « Fiche joueur »),
retrouve un joueur par son adresse e-mail complète (`admin_find_player_by_email()` : correspondance exacte sans tenir
compte de la casse, 10 recherches par minute et par admin, FT129 ; la fonction écrit elle-même la ligne `search_email`
de l'Historique, avec le joueur trouvé et jamais l'adresse, et `admin_log_security_event()` refuse cette action),
avertit ou suspend (7 jours, 30 jours ou sans fin, avec un motif : `docs/decisions/profils.md`,
« Avertir et suspendre », #2380), déconnecte de partout un joueur dont le compte est volé
(`admin_sign_out_player()`, #2381, `docs/decisions/profils.md`, « Compte volé ») ou supprime un joueur, avec un motif
(`private.delete_account()`, partagé avec « Supprimer mon compte »), et crée une discipline
(`create_discipline()`). Un compte sans activité depuis 24 mois est supprimé après un e-mail de
prévenance (workflow « Inactive accounts »). Épreuves et accueil suivent d'abord les compétitions
des ligues du joueur (`competitionsForPlayer`).

Profil vivant (v0.11) : tout est calculé en TypeScript à partir des pronos et des points, rien
n'est stocké en plus. La saison et les badges du profil lisent la saison en un seul appel, quel
que soit le nombre de compétitions (#1853, port `MySeasonReader`,
`src/application/my-season-data.ts`) : la fonction SQL `my_season` (security invoker, le joueur
connecté seul, `auth.uid()`) rend son rang au général, ses lignes de score, ses pronos (les
épreuves, jamais un podium), la somme des points de chaque épreuve calculée et les finales, sauf les annulées (#2767). Badges et progression vers chacun (`badgeProgress`, `src/domain/badges.ts`,
#385 ; niveaux bronze, argent, or sur la saison et badges de famille, #821, seul le niveau gagné
est gardé, voir `docs/decisions/badges-et-trophees.md`) ; la bande (#768) : l'animal du joueur,
famille où il a marqué le plus de points de la saison (`src/domain/band.ts` ; l'animal porté se
gagne et se choisit, et un animal nouveau est fêté une fois, `my_new_animals`, #2586), et les badges en
dossards ; la vitrine des trophées de saison (#822 : statuettes des classements finaux de ligue,
de ligue Manager et du général, plus Chrono figé, Record de ligue et Témoin d'or), tirés en
TypeScript (`src/domain/trophies.ts`, décision B), chaque matin (#1134) ou à la demande depuis
`/admin/trophees`, et stockés dans `trophies`, lisibles par le joueur et les membres de ses ligues
(`getTrophyShowcase`, port `TrophyRepository`) ; classement des clubs (`rankClubs`, `src/domain/club-ranking.ts`, #386 : moyenne des points
des joueurs du club, 3 joueurs au moins ; affiché dans l'onglet Classement, « Général › 🏟️ Clubs »,
#1132, le profil n'y fait qu'un lien ; les puces de compétition du général n'offrent que les compétitions avec des finales, `rankingCompetitions`, `src/domain/ranking.ts`, #1339 : une saison faite pour le Manager seul, comme les « Saison Manager N » des tests e2e, n'a pas de puce) ; un lien « 🎯 Voir tous mes pronos » vers
l'espace « Mes pronos » (#1347, voir plus bas) ; courbe « Ma saison » du profil (#1279, `src/components/profile/season-curve.tsx` : points cumulés,
un palier par épreuve calculée, axes, détail au toucher d'un point ; `averageCurve` et `mainReason`
dans `src/domain/player-season.ts`) ; carte « Ma saison »
(`/profil/carte`, image 1080×1920 via `next/og`, #388) qui ne reprend que des données publiques
(`seasonCardOf`, `src/domain/season-card.ts` : pseudo, animal, chiffres de la saison, club validé ;
l'athlète en tenue avec son dossard (#2587), aux couleurs de
l'animal porté)
et se partage par le partage natif du téléphone, ou se télécharge à défaut.

« Le saviez-vous ? » (v0.19, #766) : une carte dorée sur l'accueil du joueur (#1451), un fait d'athlé,
son étiquette (« Pour tes pronos », « Insolite », « Pour briller au bar »), « Un autre » et × qui la
ferme jusqu'au lendemain (jour de Paris, retenu sur l'appareil). La banque vit dans `fun_facts`
(48 faits de départ chargés par la migration, chacun avec sa source, lue par l'admin seul) ;
l'admin ajoute, modifie, désactive, supprime les faits et affiche ou masque la carte depuis
`/admin/le-saviez-vous`, sans déploiement. Un fait lié à une compétition, une discipline ou des
dates passe en premier ces jours-là, puis la banque tourne d'un fait par jour (`factsOfTheDay`,
`src/domain/fun-facts.ts`). Les faits sur le jeu (podium parfait, joker, perf) ne sont pas dans
la banque : leurs chiffres viennent de `scorePrediction` appliqué au barème en cours
(`gameFigures`), jamais tapés à la main.

Fil de ligue (v0.19, #671) : l'app raconte les moments de chaque ligue de pronos, personne n'y
écrit (pas de texte libre, non-objectif 6). Les moments se déduisent en TypeScript des lignes de
points comptées par la ligue (`leagueMoments`, `src/domain/league-moments.ts`, décision B) :
podium parfait, nouveau leader (seul en tête après une épreuve), série de pronos qui rapportent
(paliers 5, 7, 10). Chaque fait a une clé stable (`perfect_podium:<épreuve>:<joueur>`…) : le
calcul des points de la feuille de résultats (`recomputeResultSheet`) publie ensuite les moments
de toutes les ligues de la compétition par `admin_publish_league_moments()`, qui garde une clé une
seule fois ; relancer le calcul ne publie rien de nouveau. Table `league_moments` : un membre lit
celles de ses ligues, aucune écriture hors des fonctions ; aucun texte stocké, les phrases et les
étiquettes sont dans `messages.fr.ts`. Onglet « Fil » de la page d'une ligue, groupé « Ce soir ·
<compétition> », « Hier », puis par jour (`feedGroups`, heure de Paris).

Communauté (v0.19, #673, décision `docs/decisions/communaute.md` ; page `/communaute` refaite en
v0.43, #1452 : une carte par soirée de ligue, « Pour toi » d'abord, filtres) : `/communaute`
rassemble les derniers moments de toutes mes ligues (`getCommunity` fusionne les
fils de chaque ligue, du plus récent au plus ancien, avec le nom de la ligue :
`communityMoments`, `src/domain/community.ts`), les annonces FrenchTrack et les sondages ; « Tout
voir » de l'accueil l'ouvre. Port `CommunityRepository` (Supabase + fake). Annonces et sondages
viennent de l'admin seul (`/admin/communaute`, fonctions `admin_publish_announcement()`,
`admin_create_poll()`, `admin_remove_…()`) : une annonce a un type énuméré (nouvel épisode, avec
lien d'écoute obligatoire ; compétition qui ouvre ; programme publié), un titre (60 caractères) et
un sous-titre (120) ; un sondage a une question (120), 2 à 4 réponses distinctes (40) et une
clôture à venir. Les joueurs n'écrivent aucun texte : ils votent une fois par `vote_poll()`
(`poll_votes`, clé joueur + sondage) ; `community_polls()` ne donne les votes qu'après le vote du
joueur ou la clôture (l'admin les voit toujours). Les parts s'affichent en pourcentages entiers
qui font 100 (`pollResults`, plus fort reste).

Archivage (#2045, #2046, #2047, `docs/decisions/archivage.md`) : rien n'est effacé, les listes sont
rangées. `FinishedLeagues` (`src/components/leagues/finished-leagues.tsx`) replie les ligues finies
sous « Terminées (n) » (5, puis « Voir plus ») ; `SeasonPaging` (`src/components/events/season-paging.tsx`)
et `competition-search` montrent les compétitions terminées une saison à la fois dans la feuille de
compétition, le classement, Mes pronos et le sélecteur de ligue. « Une idée pour l'app ? » (#2097)
suit la direction « Jeu » : `suggestion-page.ts` (étapes), `suggestion-form`, `suggestion-list`.

Grands moments du jeu (#1992, maquette `boards/1992/`) : section « Dans tout le jeu » de
`/communaute`, pour tout joueur connecté, ligue ou non, sans réactions. Une fois les points d'une
finale calculés (`recomputeResultSheet`, `recomputeCompetition`), `publishGameMoments` lit chaque
soirée de sa compétition (jour de compétition, heure de Paris, à partir de 6 h) additionnée par la
base sur la saison (`admin_game_evenings()` : les deux premiers du général, de chaque famille et
des clubs à la fin de la soirée d'avant et de celle-ci, les podiums parfaits de ses finales) ;
`gameMoments` (`src/domain/game-moments.ts`) décide : nouveau n° 1 du général, d'une famille
affichée ou des clubs (seul en tête, avec des points ; jamais le premier soir de la saison), podium
parfait rare (moins de 2 % des pronos, au moins 50 pronos, au moins un trouveur). Un n° 1 a pour clé
sa soirée (et sa famille) : `admin_publish_game_moments()` remplace les moments des soirées
recalculées, donc une soirée garde un seul n° 1, celui de la fin ; relancer le calcul ne change rien.
Table `game_moments` sans lecture directe ; `game_moments()` donne pseudo, tenue, points, club,
le slug de la finale, jamais un identifiant, et « c'est toi » pour le seul lecteur ; un joueur
suspendu sans fin ou supprimé disparaît des moments déjà publiés. Écran de stade (toujours sombre) pour le plus
grand moment de la dernière soirée (podium de la saison, n° 1, podium rare, club de la saison,
club, famille), puis 3 lignes et « Voir plus » (10 de plus) ; les familles d'une soirée sur une
ligne. Fin de saison : une fois la saison finie, le tirage des trophées (bouton du back-office et
tirage quotidien, `awardSeasonTrophies`) lance `publishSeasonMoments` : `admin_game_season()`
additionne le général de la saison (ses trois premières lignes, ses deux premiers clubs),
`seasonMoments` publie le podium de la saison (joueurs avec des points) et le club de la saison (seul
en tête), datés du dernier jour de la saison, clés `season_podium:<saison>` et
`season_club:<saison>` (`admin_publish_season_moments()`) ; le calcul d'une soirée ne les retire
jamais. Le podium garde les identifiants dans la table ; `game_moments()` le rend en pseudos,
tenues et points, sans joueur suspendu sans fin ou supprimé.

Programmation des annonces (v0.59, #1328, `announcement_schedule.sql`) : une annonce a une date de
publication (`published_at`, future = programmée) et une date de retrait facultative (`remove_at`,
après la publication). Rien ne tourne à l'heure dite : la visibilité est un filtre de la politique de
lecture (`published_at <= now()` et pas encore retirée), et le cron de notification attend
`published_at` puis prévient les joueurs dans les 24 h. Vues et clics sont deux compteurs agrégés,
sans cookie : un joueur compte au plus une vue et un clic par annonce (#2115, table
`announcement_counted`, sans politique ni droit, lue seulement par les deux fonctions de comptage :
personne, l'admin compris, ne voit qui a vu quoi). Le lien est vérifié en base : https ou page de l'app, jamais `//hôte`.

Notification libre (v0.59, #1330, `admin_push.sql`) : l'onglet Push du back-office programme une
notification (titre, message, cible, annulable pendant 10 s) ; **une seule envoyée par jour** (jour de
Paris, hors tests et envois annulés), contrôlée en base (`53400`, verrou consultatif contre deux
demandes simultanées). L'envoi passe par la fonction Edge `push-notifications` (cron chaque minute) ;
le workflow `push-notifications.yml` ne sert plus qu'à l'envoi à la main et au test vers les
appareils du propriétaire : il reste, car la fonction Edge porte aussi les rappels et les points.

Ouvertures d'un envoi libre (v0.71, #2106, `push_opens.sql`) : « Derniers envois » montre combien
d'appareils ont ouvert la notification, un total par envoi, jamais qui. Chaque appareil reçoit un
jeton tiré au hasard ; la base n'en garde que l'empreinte et le numéro de l'envoi
(`admin_push_tokens`, sans joueur, appareil ni date), effacée dès qu'elle a servi ou 7 jours après
l'envoi (tâche `cron-history-purge`). Au toucher, le service worker envoie le jeton à
`/api/push-open`, dans le corps et sans le cookie de session, sans retarder l'ouverture de la page.
`record_push_open()` est la seule fonction d'écriture ouverte à `anon` ; elle ne dit jamais si le
jeton valait quelque chose. Limite de débit : après 300 appels refusés dans la minute, tous
appelants confondus (aucune adresse gardée), plus rien n'est lu ni compté jusqu'à la suivante.

Accueil en quatre blocs (v0.43, #1451) : après « Salut », « À jouer » (`NextActionCard`),
« Toi et tes potes » (ma place dans une de mes ligues, la meilleure d'abord : `mainLeague` ; les
autres au sélecteur ; ce qui a bougé à la dernière soirée : `eveningNews`, `src/domain/home.ts`,
d'après `getMyLeagueEvenings` ; mes deux voisins du dessus et moi ; une ligne « Battez
FrenchTrack »), « Le saviez-vous ? » et « Ma communauté » (« Plus pour toi » est retiré, #1845). « Ma communauté » n'y montre qu'une carte, la plus utile du moment
(`homeCommunityCard`, `src/domain/community.ts`) : un sondage où voter, sinon le dernier épisode
du podcast, sinon la dernière annonce, sinon la dernière fin de saison d'une de mes ligues ;
« Tout voir (n) » ouvre `/communaute`, qui garde tout. Plus de carte podcast, de défi ni de
tendance séparés : les comptes FrenchTrack restent dans le pied de page.

Réactions au fil (v0.19, #672) : les membres d'une ligue réagissent à ses moments sans texte libre.
Les six réactions de la révélation (#1728, mêmes clés `REACTIONS`, ex-emojis 🔥 👏 😮 😂 convertis
en `record`, `clap`, `photo_finish`, `hurdle_down` ; une de chaque sorte par joueur, retirable,
avec compteurs) et
cinq messages prédéfinis (« Bien joué ! », « Quel flair ! », « Revanche ? », « Pas de chance »,
« Je te rattrape » ; un par joueur et par moment, le second remplace le premier), stockés comme des
codes (`src/domain/moment-reactions.ts`, même liste vérifiée en base) ; les noms et les phrases
sont dans `messages.fr.ts`, les dessins dans `src/components/game/reaction-picto.tsx`. Table `moment_reactions` : écritures par `add_moment_reaction()`,
`remove_moment_reaction()`, `send_moment_message()` (membre seulement, en son nom), lecture par
`league_feed_reactions()` sous la sécurité par ligne. Modération (décision du 14 nov. 2026) :
« Signaler » un message (un signalement par joueur et par élément, `moment_reaction_reports`) ;
l'admin le traite dans la file des signalements (`admin_decide_report()`, #1925) : masqué, il
disparaît pour tous, avec une sanction pour son auteur ; ou classé. Plafond (#913) : 20 signalements (ligues, fil et pseudos confondus) par joueur et par
24 h, au-delà `FT035` (`REPORT_LIMIT`) ; resignaler le même élément ne compte pas. Le joueur concerné par un moment reçoit une notification push regroupée quand
d'autres y réagissent (`private.moment_reaction_due()`, famille `league` de `reminder_settings`,
interrupteur « Ma ligue » de « Mes rappels », #903 ; au plus une par heure).

Fil d'une ligue Manager et badges (v0.19, #875) : l'onglet « Fil » de la page d'une ligue Manager
(`?onglet=fil`, à côté de « Saison ») raconte les athlètes gagnés à la révélation de chaque tour
du mercato (`mercato_win`, depuis `manager_round_bids`) et le résultat de chaque confrontation
dès que sa journée a ses scores Manager (`duel_result`, vainqueur d'abord, score manquant = 0 ;
pas de duel les journées bonus). Ces faits sont déjà stockés : `manager_feed()` les lit (sécurité
par ligne, un non-participant ne lit rien) et `managerMoments` (`src/domain/manager-moments.ts`)
les raconte avec une clé stable (`mercato_win:<tour>:<joueur>`, `duel_result:<journée>:<domicile>`).
Les gains d'un tour sont regroupés par joueur (#979) : une carte « X remporte 4 athlètes au tour 1 ·
40 crédits », dépliable pour les noms et les prix ; duels et badges restent à part. Le fil montre
ses 10 dernières cartes, puis « Voir plus » en ajoute 10.
Un niveau de badge, lui, n'a pas de trace datée : quand le joueur a vu la célébration
(`markBadgesSeen`), `publish_my_badge_moments()` le publie une fois (`badge:<joueur>:<badge>:<niveau>`)
dans chacune de ses ligues de pronos (`league_moments`) et Manager (table jumelle
`manager_moments`), seulement s'il détient ce niveau.

Notifications push (#203) : le joueur les active par appareil depuis son profil (opt-in
explicite, désactivation en un geste). Les abonnements (`push_subscriptions`) ne s'écrivent que
par `save_push_subscription()` et `delete_push_subscription()` ; au plus 10 appareils par joueur,
le plus ancien est remplacé (#913). Chaque minute, l'Edge Function
`push-notifications` lit `private.reminder_due()` et envoie, avec la bibliothèque `web-push` et
les clés VAPID, des rappels groupés (#681, règles de référence dans `src/domain/reminders.ts`) :

- « Pronos oubliés » : un seul message pour toutes les finales de la soirée (date de Paris du
  verrou) qui verrouillent dans le délai choisi (30 min, 1 h ou 3 h ; 1 h par défaut) sans podium
  du joueur, seulement dans une compétition où il a déjà fait un prono ou qu'une de ses ligues
  compte (#1151) ; au plus un par soirée ;
- un athlète du podium parti d'une finale ouverte (#3050, `podium_gap`) : voir « Podium à compléter » ;
- « Résultats du soir » : un récap quand toutes les finales pronostiquées de la soirée ont leurs
  points (points de la soirée, place dans la compétition, lien vers l'accueil, où se trouve
  « Partager ma soirée », #2319). Avec une
  ligue principale (#1156) — celle qui compte la compétition, où il a ajouté un prono de la
  soirée, avec le plus de membres, la plus ancienne à égalité — la place dans la ligue sur la
  soirée (parmi les membres qui y ont marqué, points comptés comme son classement) remplace celle
  de la compétition ;
- « Ligues », nouvel admin d'une ligue (#1326, `league_admin`, `private.league_admin_due()`) : au membre désigné
  et à l'ancien admin, une fois, dans les 24 h ; rien si la désignation est annulée avant l'envoi ;
- « Manager » (#836, règles dans `src/domain/manager-reminders.ts`) : fin du tour de mercato
  dans 2 h (aux participants qui peuvent encore recruter et n'ont fini ni le tour, #1084, ni leur
  mercato, #1166) ; alignement non validé quand le verrou
  de la journée tombe dans le délai avant verrou ; duel terminé (toutes les épreuves de la
  compétition finies et les scores Manager calculés depuis moins de 24 h), aux deux joueurs ;
  ouverture du mercato (#1437, `mercato_open`) : une fois à chaque membre de la ligue, avec la fin
  du tour 1 et le lien du catalogue (tag par ligue, sans doublon) ;
  reprise d'une équipe (#2271, `private.manager_replacement_due()`) : à l'invité, une fois par
  invitation encore en cours (`replacement_invite` : qui part, la ligue, le délai, rien de
  l'équipe ; ouvre l'invitation), au joueur que le créateur veut faire remplacer (#2263,
  `replacement_notice`), puis, la reprise faite, à celui qui a invité et au remplacé
  (`replacement_done`) ; au plus une invitation (ou un avis) par jour du même expéditeur, même
  après une annulation ; comptés dans la limite de 3 par jour, jamais garantis (l'invitation reste
  visible sur l'accueil) ;
  titre changé par un résultat corrigé (#3012, `title_change`, `private.manager_title_due()`) : au nouveau
  et à l'ancien champion, une fois, dans les 48 h ; rien si le titre est revenu avant l'envoi ; compté
  dans la limite de 3 par jour (la raison reste écrite sur la ligue et la fin de saison) ;
  révélation d'un tour de mercato (#1093, `mercato_reveal`) : à chaque participant qui n'a pas
  encore vu la révélation, une fois par tour, y compris quand le tour se clôt plus tôt (#1084) ou
  quand le dernier joueur clôt son mercato (le tour en cours se clôt alors même sans offre, #1166) ;
  combien de ses enchères il a gagnées, qui lui a soufflé l'athlète le plus cher et de combien,
  ou la fin du mercato (elle remplace le chambrage « Enchère soufflée ») ;
- « Chambrage » (#1093, `private.trash_talk_due()`, active par défaut) : une fois la soirée d'une
  ligue terminée (toutes ses épreuves finies, les derniers points calculés depuis moins de 24 h),
  dans une ligue où le joueur a au moins un adversaire, au plus un message par soirée, le plus fort
  gagnant : doublé par un membre, a doublé un membre, lanterne rouge (dernier avec 0 pt sur ses
  finales de la ligue alors que tous les autres ont marqué), seul à rater le vainqueur d'une
  finale, seul à le trouver (deux autres au moins dans les deux cas). Les points de ligue se
  comptent sur les pronos ajoutés à la ligue, avec les jokers de ligne (sans Chrono, Miroir ni
  Sabotage) ; le message ne nomme qu'un membre de la ligue, jamais un joueur suspendu sans fin. Il parle de la
  ligue, jamais du classement général : il ne répète pas « Résultats du soir ».

Boîte à idées (v0.39, #1349) : « 💡 Une idée pour l'app ? » (`/profil/idee`, depuis Réglages › Appli,
le pied de page et la fin de la visite de bienvenue ; `?depuis=` remplit « Page concernée » et
règle « Retour ») envoie une idée, un bug ou autre chose (`send_suggestion()`, 10 à 1 000
caractères, page de 200 au plus, 5 par jour de Paris : le 6e est refusé, FT065). « Mes suggestions »
(`/profil/suggestions`) les liste avec leur statut (Reçue, À l'étude, Prévue, Faite, Pas pour
l'instant) et la réponse de l'équipe (280 caractères au plus). Table `suggestions` : le joueur ne lit
que les siennes, l'admin toutes (`admin_suggestions()`), personne n'écrit en direct ; supprimées
avec le compte (cascade depuis `auth.users`). Au back-office, « 📬 Boîte à idées » (`/admin/idees`)
filtre par type et statut, compte les reçues dans « À faire » (`getAdminTodo`) et change le statut
(`admin_set_suggestion_status()`, tracé dans l'Historique sous `review_suggestion`). Le premier
passage en « Faite » prévient l'auteur une fois (famille « FrenchTrack », `suggestion_done_due()`,
dans les 24 h). Texte toujours affiché en texte brut, aucun lien cliquable, pas de pièce jointe.
L'export des données du joueur (#1325) devra les inclure.

« Mes rappels » (`/profil/rappels`) : un interrupteur par famille (Pronos oubliés, Résultats du
soir, Manager, Ma ligue — les réactions d'autres joueurs à mes moments du fil, #903 —, Chambrage,
#1093 ; « FrenchTrack »
est stockée mais masquée tant qu'aucune notification ne l'utilise ; une famille masquée garde sa
valeur à l'enregistrement), le
délai avant verrou. Pas d'heures calmes pour les joueurs (supprimées par #1982) : un push part à toute heure. Réglages dans `reminder_settings` (sans ligne :
valeurs par défaut), écrite seulement par `save_reminder_settings()` ; ce qui est parti est noté
dans `reminder_log` (joueur, type, soirée, et pour le Manager la ligue et son tour ou sa
compétition), jamais deux fois. Rien pour un joueur suspendu sans fin.

Limite quotidienne (#1982) : 3 push au plus par joueur et par jour de Paris, appliquée en un seul
endroit (`private.push_due()`, lu par `private.reminder_due()` et `private.program_due()`). Passent
toujours, et comptent : pronos oubliés, résultats du soir, fin de tour du mercato, alignement à
valider ; une grosse journée peut donc dépasser 3, mais rien d'autre ne s'ajoute ensuite. Les autres
(programme publié, annonces, push manuel du back-office compris) sont abandonnés une fois la limite
atteinte : notés `dropped` dans `reminder_log` ou `program_alerts`, ils ne repartent jamais, pas même
le lendemain. Au même passage, les garantis passent d'abord, puis les autres dans un ordre fixe.
L'alerte admin et le push de test de l'admin ne sont ni limités ni comptés. Le nombre de joueurs
touchés affiché avant un push manuel ne compte pas ceux qui ont atteint leur limite.

Alerte admin (#1284) : quand une finale se verrouille dans les 24 h sans liste de départ, ou sans
cote si sa compétition joue avec des cotes, les appareils des admins reçoivent une notification
qui ouvre `/admin/<épreuve>/depart` (ou `/cotes`). Une seule par épreuve
(`private.admin_alert_due()`, notée dans `reminder_log` sous `admin_alert`, réf. l'épreuve), même
pour un admin abonné après coup ; hors de la limite quotidienne. Coupée en préprod
(`private.push_settings.admin_alerts`, mis à faux par `supabase/preprod/demo.sql`) ; le mode test
(#977) en montre un exemple.

Travail en attente au back-office (#2301, `private.admin_work_due()`, même type `admin_alert`, même
interrupteur, hors limite) : un message groupé, une fois par admin, avec seulement un nombre (il
s'affiche sur un écran verrouillé). Résultats à saisir : à partir de 8 h le lendemain de la soirée,
un message pour tout ce qui manque (réf. `results:<soirée>`, ouvre `/admin`) ; pas d'autre avant une
soirée plus récente. Signalements : dès le premier, puis un message par jour au plus tant qu'il en
reste (réf. `reports:<jour>`, ouvre `/admin/signalements`). Heures calmes propres à ces deux messages :
rien entre 23 h et 8 h, heure de Paris. Le tableau de bord prévient l'admin dont aucun appareil ne
reçoit les notifications.

« Me prévenir à la publication » (#659) : sur une compétition sans programme, le joueur connecté
s'abonne (`program_alerts`, écrite seulement par `turn_on_program_alert()` et
`turn_off_program_alert()`, chacun ne lit que ses lignes). Dès que la compétition a sa première
épreuve, l'Edge Function `push-notifications` lit `private.program_due()` et envoie une seule
notification par joueur et par compétition (« 📣 Le programme de … est en ligne », lien vers
l'onglet), notée par `private.program_mark_sent()` ; rien pour un joueur suspendu sans fin ou sans appareil.

Textes des notifications (#1982, remplace le ton « chambrage » de #1093 ;
`supabase/functions/_shared/push.mjs`) : chaque type de notification est un moment d'un meeting
(chambre d'appel, affichage des résultats, cloche, engagements, speaker…). Le jargon est expliqué :
un sigle (DNS, NM) a toujours son sens dans le titre ou le message. Titre de 35 caractères au plus,
corps de 80 au plus ; aucun emoji (#1851, vérifié par `src/components/game/no-emoji.test.ts` et les
tests de `push.mjs`) ; jamais accordé selon le genre d'un joueur. « · » et le nom de la ligue
finissent le message seulement quand le joueur est dans plus d'une ligue du même jeu (pronos ou
Manager ; `private.reminder_due()` donne `prediction_leagues` et `manager_leagues`), sinon rien.
Plusieurs variantes par cas, choisies par un hash du joueur et de ce dont parle la notification (le
même message relu donne le même texte) ; un nom trop long pour la ligne (pseudo, ligue, athlète,
épreuve) est raccourci avec « … ». Exemples : « Chambre d'appel : 100 m F » / « Verrou dans 1 h.
Sans podium, tu restes au vestiaire » ; « NM : aucune marque » / « 0 pt sur 3 finales, aucun essai
mesuré » ; « DNS : ton équipe n'est pas alignée » / « Sans alignement, pas de départ. Verrou dans
1 h ». Un test vérifie toutes les variantes avec un pseudo de 20 caractères et une ligue de 30
(`push-texts.test.ts`). Le service worker passe `badge`
(`public/icons/badge-96.png`, silhouette blanche du lapin) et tient la pastille de l'icône de l'app à jour
(`setAppBadge` = notifications affichées, effacée à l'ouverture de l'app ; sans l'API, rien). Le test du
workflow envoie un exemple de chaque (`testNotifications`, un `tag` chacun).

Tours (v0.8, issue #198) : une série, un quart ou une demi-finale pointe vers le tour qu'il
alimente (`events.parent_id`). On ne pronostique que les finales, et une finale seulement quand
tous ses tours précédents sont terminés (`is_predictable()`, vérifié par le trigger de
verrouillage, code FT001). `promote_to_next_round()` qualifie les N premiers d'un tour (ex æquo
compris), sauf un athlète retiré de la liste de départ du tour suivant (`entry_withdrawals`, même avant le
premier prono, #3169 ; par le PDF du programme aussi, #3191) : l'admin le remet à la main depuis cette
liste, ou par un PDF du programme qui le nomme. Elle verrouille d'abord l'épreuve du tour suivant, pour voir
un retrait fait au même moment. Un tour pointe tout seul vers le suivant de sa course (même compétition, discipline et
catégorie) quand il n'y en a qu'un, quel que soit l'ordre de saisie (`private.link_rounds()`, par
trigger, #3048) ; quand il y en a plusieurs (deux demies), l'admin choisit sur la page du tour
(`admin_set_next_round()`). Une finale attend tous les tours qui la précèdent, de proche en proche,
et ceux de sa course qui ne mènent encore nulle part (`private.rounds_before()`, même règle dans
`roundsBefore` et `awaitsRounds`, `src/domain/rounds.ts`). Pas de colonne `is_predictable` stockée : la règle est calculée, elle ne peut pas
diverger du statut des tours. Les joueurs ne voient que les finales dans la liste.

Fonctions SQL (#457) : règle pour toute nouvelle fonction, vérifiée par
`supabase/tests/function_rights.test.sql` (le test lit `pg_proc`, il vaut donc pour les fonctions
à venir) :

- `set search_path = public` (ou `public, extensions`) dans sa déclaration ;
- une fonction de trigger : `revoke execute … from public, anon, authenticated` (le trigger
  l'exécute quand même) ;
- une fonction appelée par l'application : `revoke execute … from public, anon` puis
  `grant execute … to authenticated`. Depuis #457, une nouvelle fonction n'est plus exécutable par
  `anon` par défaut ; l'ouvrir à `anon` demande de l'ajouter, avec sa raison, à la liste du test
  (aujourd'hui `search_clubs()`, `club_search_key()` et `club_key_matches()`, pour le choix du
  club avant l'inscription). Une fonction appelée par une policy mais qu'aucun
  visiteur ni joueur ne doit appeler par l'API vit dans `private` (non exposé) : la policy l'appelle
  par son oid, le nom ne se résout pas (`private.is_blocked()`, #1357 ; plus aucune policy ouverte à
  `anon` ne l'appelle) ;
- une fonction `admin_*` commence par `if not is_admin() then raise … using errcode = '42501'` ;
  `is_admin()` n'est vrai que pour une session passée par la double vérification (claim `aal` du
  JWT à `aal2`, #1296) : le drapeau `profiles.is_admin` ne suffit plus, un appel direct à l'API
  avec le seul code e-mail est refusé comme la page (`adminOnly()`, `src/app/admin/guard.ts`) ;
  une fonction `security definer` qui écrit refuse d'abord un appelant sans identité
  (`auth.uid() is null`, 42501) puis vérifie ses droits (créateur, membre…) ;
- une fonction réservée aux workflows (base de données en tant que propriétaire) vit dans le
  schéma `private`, hors de l'API, avec `revoke execute … from public, anon, authenticated`.

## Versions

Chaque version livre quelque chose d'utilisable et devient un milestone GitHub.

| Version | Contenu | It works when… |
|---|---|---|
| v0.1 Socle et lecture | Dépôt, app Next.js, Supabase local, thème, **F2** | …on ouvre sur téléphone la liste des 28 épreuves de l'Ultimate Championship 2026 et la fiche d'une épreuve avec son podium officiel, lus dans la base locale |
| v0.2 Comptes | **F1** | …un nouvel utilisateur reçoit un code et un lien de connexion (boîte de test locale), coche « 15 ans ou plus », choisit son pseudo et retrouve son profil après déconnexion |
| v0.3 Pronostiquer | **F3**, **F8** (joker) | …un joueur compose un podium en moins de 20 secondes avec compte à rebours, et la base refuse toute modification après `lock_at` (vérifié par test) |
| v0.4 Back-office et points | **F6**, **F7** | …l'admin saisit un podium, lance le calcul, et les points de joueurs de test correspondent aux cas chiffrés (podium parfait = 12, avec joker = 24) |
| v0.5 Ligues et classements | **F4**, **F5** | …deux comptes dans la même ligue voient le même classement, départagé par podiums parfaits puis vainqueurs trouvés |
| v0.6 Suspense | **F9** (coup de flair), **F10** (révélation + réactions emoji) | …avant verrouillage les pronos des autres sont illisibles (test), après verrouillage ils s'affichent et on peut réagir en emoji |
| v0.7 Mise en ligne | **F13**, **F17**, déploiement Vercel + Supabase cloud, domaine, e-mails Resend, pages légales, ligue obligatoire pour pronostiquer, classement général toutes compétitions, test de la prod | …un ami s'inscrit depuis son téléphone sur l'adresse publique, fait un prono et peut supprimer son compte |
| v0.8 Jeu vivant, admin, athlètes, appli | Aperçu du calcul, listes de départ, journal admin, épreuves combinées, appli installable, records, fiche athlète, tours | …l'admin prépare une finale (tours, liste de départ, résultat, calcul) sans toucher à la base, et l'appli s'installe sur le téléphone |
| v0.9 Cotes et performances | **F14**, **F15**, **F16** | …un joueur choisit des compétitions françaises sur l'accueil, crée sa ligue dessus, pronostique un podium avec cotes et perfs, et ses points comptent cotes et perfs selon le barème réglé par l'admin |
| v0.10 Profils et inscription | **F18**, inscription enrichie (club, sexe, disciplines), captcha, installation sur iPhone | …un joueur s'inscrit avec son club et ses disciplines, et gère son profil |
| v0.11 Back-office et profil | Tableau de bord admin, listes filtrables (clubs, joueurs, ligues), **F11**, **F12** (carte « Ma saison »), classement des clubs, historique des pronos | …un admin traite tout ce qui est à faire depuis un tableau de bord, trouve en deux gestes un club, un joueur ou une ligue grâce aux filtres, et un joueur ouvre un profil vivant (stats, courbe, badges, club) |
| v0.12 Manager : ligues et règles | **F19** : règles fixées par l'admin, ligue publique ou privée de 4 à 10 joueurs, en nombre pair déduit des compétitions choisies (#619, #644) | …un joueur crée une ligue Manager, ses amis la rejoignent, et les règles de la saison sont figées |
| v0.13 Manager : mercato | Enchères secrètes par tours, réservation du budget, attribution, clôture et complément des équipes | …chaque participant d'une ligue finit le mercato avec une équipe validée, sans avoir vu les offres des autres |
| v0.13.1 Refonte des écrans | Accueil qui explique le jeu, profil express, onglets Épreuves (progression, filtres) et Classement (ma ligue, ce soir, général, visiteurs), invitations depuis une ligue, Ligue FrenchTrack officielle | …un nouveau joueur comprend le jeu dès l'accueil, s'inscrit avec un profil express, voit ce qu'il lui reste à faire dans Épreuves, se situe face à ses amis dans Classement, invite ses amis depuis une ligue et peut rejoindre la Ligue FrenchTrack |
| v0.14 Manager : équipe et alignement | Équipe fixe, alignement verrouillé au départ de chaque compétition | …un participant aligne sa sélection et ne peut plus la changer une fois la compétition commencée |
| v0.15 Manager : points | Barème hongrois, bonus sportifs, pronos obligatoires | …le score d'un participant sur une compétition correspond au barème, aux bonus et à ses pronos |
| v0.16 Manager : championnat | Calendrier aller-retour, confrontations, classement, palmarès | …une saison complète désigne un champion et garde son palmarès |
| v0.17 Ligues thématiques | **F20**, onglets Compétitions (programme par jour), Classement (une portée, ma place, évolution depuis la dernière compétition) et Ligues (Mes ligues, Découvrir), sélecteur de compétitions de la saison, ligue créée avec au moins une compétition active, feuille de résultats unique qui calcule pronos et Manager, collage du tableau World Athletics, filtres des compétitions du back-office, cache des données publiques | …un joueur crée une ligue (privée ou publique) limitée à une ou plusieurs familles d'épreuves (sprint, haies, lancers…) ; seuls les pronos sur ces épreuves comptent dans le classement de la ligue ; le classement général et le jeu sans ligue ne changent pas |
| v0.17.1 Préprod en ligne | Site de préprod à adresse fixe déployé à chaque fusion dans `main` (projets Supabase et Vercel séparés, jeu de démo fictif), tests e2e après chaque déploiement et chaque matin, connexion en tant qu'un joueur démo, tag posé sans feu vert humain, bloqué par une préprod rouge | …chaque PR fusionnée dans main est visible quelques minutes plus tard sur un site de préprod à adresse fixe, branché sur sa propre base Supabase avec des données fictives, sans toucher à la prod |
| v0.18 Fiche athlète, consensus et rappels | Fiche athlète (records seulement), consensus des pronos après verrouillage, rappels groupés et « Mes rappels », rappels Manager, bande d'animaux, badges en bronze, argent, or et badges de famille, trophées de saison, icône du lièvre | …depuis une épreuve, le mercato ou une équipe Manager, un joueur ouvre la fiche d'un athlète et voit ses records par discipline ; après le verrouillage d'une épreuve, il voit ce qu'ont pronostiqué tous les joueurs et sa ligue ; il reçoit au plus un rappel groupé avant un verrou s'il lui manque des podiums, et règle ses rappels dans son profil ; il voit aussi sa bande, ses dossards et la vitrine de ses trophées |
| v0.18.1 Premiers pas du joueur | Profil sans épreuve calculée réduit à un encart (prochain badge, prochaine finale), cartes d'épreuve avec l'animal de la famille, le temps restant, mon podium et le vainqueur, « Complète ton profil » en carte compacte qui ouvre une feuille, présentation du Manager en trois écrans, squelettes de chargement, cache du navigateur et lignes de classement en cache | …un nouveau joueur, sur son téléphone, voit d'abord sa prochaine épreuve à pronostiquer, comprend la liste des épreuves d'un coup d'œil (à faire, terminée et ce qu'elle lui a rapporté), trouve un profil qui ne montre pas de cases vides mais lui dit quoi faire pour le remplir, et découvre le Manager en trois écrans |
| v0.19 Communauté | **F21** : fil de ligue (pronos et Manager : podium parfait, nouveau leader, série, enchère gagnée, confrontation, badge), réactions par emojis et messages prédéfinis avec signalement et masquage par l'admin, « Battez FrenchTrack » et son classement de saison, bloc « Dans ma communauté » et page `/communaute` (moments, annonces, sondages), dernier épisode dans la carte du podcast, « Le saviez-vous ? », « Complète ton profil » en deux étapes, carte de saison aux couleurs de l'animal | …dans chaque ligue, un fil raconte tout seul les moments marquants (pronos et Manager) et les joueurs y réagissent par emojis et messages prédéfinis, sans texte libre ; sur les grandes finales, chacun voit s'il a battu le prono de FrenchTrack et un classement de saison le suit ; l'accueil rassemble ces moments, les annonces et les sondages FrenchTrack |
| v0.20 Finitions | Statuettes dessinées dans la vitrine des trophées (animal de la ligue, laurier du général, formes des exploits), classement général lu par lots de quatre compétitions, e2e du profil stabilisés, un seul job e2e de préprod (avant le tag et chaque matin), étude Wikidata pour les fiches athlètes (`docs/decisions/athletes-wikidata.md`), correctifs des audits du 15 nov. 2026 (colonnes d'un prono modifiables par le joueur, colonnes publiques des profils, plafonds de signalements et d'appareils, aucune lecture Supabase au build) | …la vitrine du profil montre les statuettes dessinées de la bande, la feuille « Compléter mon profil » imprime le club sur le dossard puis allume les animaux choisis, le classement général se calcule sans multiplier les lectures en parallèle, les tests de bout en bout du profil ne sont plus instables, et la préprod n'a plus qu'un seul job de tests de bout en bout partagé par le déploiement et le test quotidien |
| v0.20.1 Recette du 15 nov. | Correctifs de la recette utilisateur en préprod : prochaine action avant « Le saviez-vous ? », perfs au format affiché, écritures françaises et bornes par discipline, exemple de marque de la discipline, noms accessibles (perfs, joker, menu du back-office), drapeau de chaque pays CIO, mercato et tour en cours, écrans Manager en liens, stade d'alignement dans l'ovale et feuille réduite aux athlètes possibles, aperçu des onglets Ligues et Manager pour un visiteur, pronos hors de mes ligues repliés, fiche athlète sans doublon, aide « L'animal et les badges », libellés clarifiés, comptes de recette en préprod, restes e2e supprimés, notification de test | …un joueur qui découvre l'app en préprod comprend chaque écran sans explication : il voit d'abord sa prochaine action, saisit une perf dans le format affiché, lit l'état du mercato juste, trouve sur la page de résultat les pronos de ses amis d'abord, et le testeur dispose d'un compte dans chaque état utile |
| v0.20.2 Recette des joueurs de démo | Correctifs de la recette du 15 nov. au soir : joker déjà joué annoncé sur l'épreuve (lien, interrupteur inactif), fil Manager groupé par tour et par joueur avec « Voir plus », barre des compétitions en fin de liste, « À égalité de points », page introuvable en français, boutons d'enchère et réactions nommés, retour du catalogue au nom de la ligue, révélation ouverte sur ma première ligue et repliée après 20 podiums, bandeau de verrouillage neutre jusqu'à la dernière heure, tutoriel Manager sauté pour un joueur déjà en ligue, deux colonnes sur ordinateur (accueil, épreuve) | …en parcourant l'app avec les joueurs de démo, sur mobile en clair et en sombre puis sur ordinateur, aucun point de la recette du 15 nov. au soir ne se reproduit |
| v0.20.3 Performance | Préprod en Francfort (`fra1`), une nouvelle tentative sur les lectures qui échouent en réseau, une seule vérification auth par page (en-tête `x-ftp-session` du proxy), Épreuve et Classement chargés en parallèle, squelette sur `/profil` | …l'app se sent plus rapide en préprod, et une panne réseau passagère ne laisse ni bloc vide ni page d'erreur |
| v0.21 Feuille de match | Quatre familles Manager (deux places chacune), score = points des tables ÷ 10 plus bonus sans pronos, feuille de match (8 titulaires, 4 remplaçants rangés, discipline choisie, remplaçant désigné et seuil tactique), remplacement des DNS, DNF, DQ et des titulaires sous leur seuil, dernier alignement reporté, tables indoor, prix proposé sur la fiche athlète, premiers pas guidés (mercato et alignement) | …dans une ligue Manager, un joueur aligne 8 titulaires et 4 remplaçants rangés, choisit la discipline de chacun et son remplaçant désigné ; son score vaut les points des tables ÷ 10 plus les bonus, sans pronos, avec les remplacements montrés dans la confrontation et « Mes points » |
| v0.22 Retours de recette | Résultat saisi avant le verrouillage = épreuve verrouillée (#1063), choix des ligues où compte un prono (#1068), bloc « Pronostiquer » en tête d'une ligue de pronos (#1069), changements du back-office visibles sur les pages publiques (#1070), carte tendance de la communauté sur l'accueil (#1080) | …un joueur choisit les ligues où son prono compte, trouve le bouton Pronostiquer dans sa ligue et voit la tendance du dernier verrouillage sur l'accueil |
| v0.23 Retours de recette (2) | Tour du mercato terminé en avance par chaque joueur (#1084), prix Manager suggéré appliqué à tous les athlètes depuis le back-office (#1086), catalogue trié par prix avec des filtres simplifiés (#1087), récap des enchères par famille et enchères comptées dans l'équipe en construction (#1088), mercato terminé relu tour par tour (#1089), code d'invitation des ligues publiques masqué, lien seul partagé (#1098) | …un joueur finit son tour de mercato sans attendre, relit le mercato terminé et partage une ligue publique par son lien |
| v0.24 Jokers de ligue | Jokers de ligue en pronos (Double, Tout ou rien, Filet, Espion, Outsider, #1090) et jokers Manager (#1091), catalogue réglable au back-office, jokers comptés dans les classements de ligue, les moments et les trophées (#1114), ton chambrage des notifications (#1093) | …un joueur joue chacun de ses jokers une fois dans sa ligue, et seul le classement de cette ligue change |
| v0.25 Chambrage | Ton chambrage sur toutes les notifications push, famille « Chambrage » dans « Mes rappels » (active par défaut, une fois par soirée et par ligue), révélation de chaque tour de mercato et « raclée » Manager (#1093) | …un joueur reçoit des notifications qui le chambrent entre amis, et peut couper la famille dans ses rappels |
| v0.26 Jokers en cartes | Une main de jokers en cartes (`JokerHand`, #1121) pour les pronos et le Manager : toucher une carte pour la poser, encore pour la reprendre ; un seul bloc « Sors tes jokers » sur l'épreuve, extinction d'une ligue avec confirmation | …un joueur pose et reprend ses jokers en touchant des cartes, sans menu déroulant |
| v0.27 Classement | Onglet Classement refait (carte de ma place, pastilles de ligues, marches du podium), « ce soir » par ligue avec repli sur la dernière soirée, onglet des clubs (#1131 à #1133), tours du Manager lancés par pg_cron (#1158) | …un joueur lit sa place et celle de ses ligues d'un coup d'œil, et les tours du mercato se closent sans workflow |
| v0.28 Profil et trophées | Trophées attribués chaque jour et annoncés dans le fil et par notification, célébration plein écran une fois, profil en dossard modifiable en direct, page des réglages (#1134 à #1139) | …un nouveau trophée est annoncé et fêté une fois, le profil se modifie sur le dossard, et les réglages ont leur page |
| v0.29 Vitrine du profil | Profil en vitrine (carte athlète, saison, badges), résultats de ligue avec le détail des points de chaque membre, résultats du soir avec la place dans la ligue principale, ligue d'origine par défaut, fiche athlète liée à Wikidata (#1138, #1147, #1187, #1189, #1191) | …le profil se lit comme une vitrine et un prono compte d'abord dans la ligue d'où le joueur vient |
| v0.30 Ligue d'origine | Correctifs de l'accueil (prochaine action sur toutes les compétitions, jour de la finale) et ligue d'origine par défaut (#1147, #1149) ; même contenu que v0.29 pour le tag | …l'accueil mène à la bonne épreuve et le prono compte dans la ligue d'origine sans question |
| v0.31 Recette Manager | Mercato en tours sans limite jusqu'au début de la saison, chaque joueur clôturant le sien (#1166), complément qui rend toute équipe conforme (#1165), brouillon d'enchères avant l'ouverture (#1167), guide par famille et sexe et qui a fini le tour (#1168), bon bloc de la page de ligue à chaque étape de la saison et en direct (#1169, #1170) | …un joueur prépare ses enchères avant l'ouverture, suit le mercato tour après tour jusqu'à avoir fini le sien, et la page de sa ligue montre toujours l'étape de la saison |
| v0.33 Départs de ligue | Un membre qui part ou que le créateur ou l'admin retire garde sa ligne et les points des épreuves verrouillées avant son départ (#1257), « Découvrir » montre les épreuves jouées et la prochaine d'une ligue lancée, avec un accueil à l'arrivée (#1256) | …un joueur quitte une ligue sans perdre sa place au classement, y revient, et le créateur peut retirer un membre |
| v0.34 Nouveaux jokers | Jokers de ligue Sabotage, Miroir, Chrono et Cocorico (#1247, #1248), jokers Manager Record perso, Scout et Transfert express (#1249, #1250), Sabotage et Miroir racontés par une notification Chambrage, le fil et les moments (#1262, #1271) ; ordre de calcul : jokers, Sabotages, puis Miroirs | …un joueur pose un Sabotage, un Miroir, un Chrono ou un Cocorico sur une épreuve, un manager joue Record perso, Scout ou Transfert express, et chaque effet est compté et raconté dans la ligue |
| v0.35 Back-office | Résultats à saisir sur toutes les compétitions, par soirée, saisie enchaînée (#1208), programme collé qui crée toutes les épreuves (#1209), épreuve modifiée qui reste verrouillée (#1207), lectures groupées des pseudos et recherche d'athlètes en base (#1210), cotes suggérées bornées de 1,3 à 8 (#1212) | …l'admin voit tout ce qui est à saisir, enchaîne les résultats d'une soirée, crée une compétition en collant son programme, corrige un horaire sans rouvrir les pronos et applique des cotes suggérées |
| v0.36 Modération et données | Ligues Manager modérées par l'admin (renommer, retirer un participant, supprimer), signalements du fil comptés dans le menu, pseudo choquant remplacé (#1213) ; athlètes collés en bloc, fusion des doublons, suppression d'une fiche inutilisée (#1214) ; recalcul d'une compétition après un changement de barème (#1215) ; notification d'une annonce ou d'un sondage et résultats des sondages (#1216) | …l'admin modère les ligues Manager et les pseudos, charge des athlètes en les collant, fusionne un doublon, recalcule les points d'une compétition après un nouveau barème et prévient les joueurs d'une annonce |
| v0.40 Back-office : sécurité | Double vérification TOTP du back-office (#1296), équipe admin et rôle propriétaire (#1297), appareils connus (#1298), historique en ajout seul avec annulation (#1299) | …aucun admin n'ouvre le back-office ni une fonction SQL d'admin sans son code d'appli, seul le propriétaire ajoute ou retire un admin, et l'Historique ne s'efface ni ne se modifie |
| v0.55 Prix Manager et Athlètes | Niveau de chaque compétition et courses par athlète (meetings passés déposés en PDF, HTML ou texte, #1264), prix Manager proposé = courbe du niveau × participation, plus de `france_presence` ni de grille à paliers (#1265), écran Manager › Cotes, onglet Athlètes (#1266) | …l'admin dépose un meeting passé, voit le prix suggéré de chaque athlète et l'applique d'un geste ; le catalogue Manager montre les courses de la saison |
| v0.68 Grand championnat | **F22**, page de compétition en direction « Jeu », carte de l'accueil | …l'admin publie cinq questions et ouvre Ma sélection ; un joueur répond et compose ses 15 avant le verrou, puis la base refuse tout changement ; les réponses, la vraie sélection et les résultats saisis, il voit ses points et sa place dans deux classements à part, sans effet sur le général ni sur les ligues |
| Plus tard | Carte « Mon podium du 100 m », questions bonus, connexion Google / Apple | à planifier |

## Sécurité du back-office (v0.40)

Résumé des quatre protections, posées par #1296, #1297, #1298 et #1299 :

- **Double vérification (TOTP, #1296).** Le code e-mail ne suffit plus : l'admin ajoute son compte
  dans une appli d'authentification et tape son code à chaque connexion. La page `/admin/securite`
  l'enrôle ou demande le code ; le réglage Supabase « Multi-Factor → TOTP » doit être activé en
  préprod et en prod (`docs/SETUP.md`, « Réglages Auth de la prod »). Deux gardes, une seule règle :
  côté page, `adminOnly()` (`src/app/admin/guard.ts`, règle pure `adminAccess` dans
  `src/domain/admin-second-factor.ts`) ; côté base, `is_admin()` n'est vrai que si le claim `aal`
  du JWT vaut `aal2`. Un appel direct à l'API avec le seul code e-mail est donc refusé comme la page.
  `adminSignedIn()` (admin, quel que soit son facteur) ne sert qu'à la page de double vérification.
  Le visiteur ou le joueur qui ouvre `/admin` reçoit la page introuvable, jamais une redirection.
- **Rôle propriétaire (#1297).** `profiles.is_owner` (un seul compte, changé en SQL seulement) est
  seul à ajouter ou retirer un admin (`admin_add_admin()`, `admin_remove_admin()`, page
  `/admin/equipe`), avec un code frais de moins de quelques minutes (`adminOnly({ freshCode: true })`).
  Le propriétaire ne peut pas être retiré ; personne ne se donne ces droits depuis l'API.
- **Appareils connus (#1298).** `admin_devices` garde une empreinte non réversible (navigateur et
  plateforme, jamais l'adresse IP) ; un appareil jamais vu pour cet admin écrit une ligne
  `admin_sign_in` marquée `new_device` dans l'Historique.
- **Historique en ajout seul (#1299).** `admin_actions` refuse UPDATE, DELETE et TRUNCATE (FT067),
  porte les valeurs avant et après et permet l'annulation (section « Back-office (v0.8) » plus haut).

Tests : cas R15 (historique) et les tests pgTAP de droits des fonctions `admin_*` ; côté e2e, les
comptes admin de test passent la double vérification comme une personne (`passSecondFactor`,
`e2e/admin.ts`), sans clé gardée (`docs/SETUP.md`, « Préproduction »).

## Cas de test du cœur

Listes de cas chiffrés, référence des tests. Barème : 3 par athlète bien placé, 1 par athlète sur
le podium mal placé, +3 podium parfait, +2 coup de flair. Plus de joker au général (#1090) : les
jokers de ligue sont plus bas (J1 à J6).
Le schéma et le seed ont été exécutés sur Supabase local et sont couverts par des tests pgTAP. S1 à S11 sont des tests Vitest purs, S12 et S13 se testent au niveau du cas d'usage.

**Calcul des points (`src/domain/scoring.ts`, tests Vitest)**

| # | Situation | Points attendus |
|---|---|---|
| S1 | Podium parfait dans l'ordre | 12 |
| S2 | Vainqueur trouvé, les deux autres hors podium | 3 |
| S3 | Vainqueur trouvé, 2e et 3e inversés | 5 |
| S4 | Trois bons athlètes, tous mal placés (rotation) | 3 |
| S5 | Aucun athlète sur le podium | 0 |
| S6 | Podium parfait, Double joué dans une ligue | 12 au général, 24 dans la ligue (J1) |
| S7 | Vainqueur trouvé, choisi par 1 joueur sur 20, autres hors podium | 5 (3 + flair 2) |
| S8 | Même cas que S7 avec seulement 9 pronos sur l'épreuve | 3 (pas de flair sous 10 pronos) |
| S9 | Vainqueur choisi par exactement 15 % des joueurs | pas de flair (seuil strict) |
| S10 | Podium parfait + flair | 14 (maximum sans cotes ni perfs) |
| S11 | Ex æquo à la 3e place : le prono place l'un ou l'autre des deux en 3e | 3 points de place pour les deux cas : les ex æquo partagent la place (décision du 07/11/2026, #112) |
| S12 | Enregistrer deux fois le même calcul | mêmes points, aucune ligne en double |
| S13 | Calculer une épreuve sans résultat saisi | erreur explicite |
| S23 | Un seul classé, A (#2382) : A, B, C ; B, C, A | 3 ; 1 |
| S24 | Deux classés, A et B : A, B, C ; A, C, B ; B, A, C | 6 (sans bonus podium parfait) ; 4 ; 2 |
| S25 | Deux premiers ex aequo, A et B, pas de 3e : A, B, C ; B, C, A | 4 ; 4 |
| S26 | Deux classés, cotes A 2 et B 3, perfs 10.81 et 10.95, flair : A, B, C ou A, B, autre athlète | 30 (3 + 3, cotes 6 + 9, perfs 5 + 2, flair 2) |

**Barème d'une compétition (#1309, `src/domain/scale.ts`, tests Vitest ; `competition_scale()`, pgTAP).**

| # | Situation | Barème de la compétition |
|---|---|---|
| S19 | Changement pendant la compétition, ou à l'instant de son premier verrou | l'ancien ; la suivante prend le nouveau |
| S20 | Changement avant le premier verrou | le nouveau, tout de suite |
| S20 bis | Première épreuve déplacée, supprimée, ou épreuve plus ancienne ajoutée après le premier verrou (#2548) | celui du premier verrou passé, inchangé ; avant ce verrou, il suit les épreuves. Un verrou écrit après son heure (date erronée, puis corrigée ou supprimée) n'est pas gardé (#2565) : le premier verrou saisi à temps et passé compte alors. Laissé en place, il compte jusqu'au bout, sauf s'il a été écrit après ce premier verrou (#2604) |
| S21 | « Corriger une erreur » pendant la compétition | le corrigé, points recalculés ; un changement ultérieur n'y touche pas |
| S22 | Recalcul après n'importe quels changements | mêmes points |

**Cotes et perfs (v0.9, #262), en plus du barème ci-dessus.** Sur une épreuve à cotes, chaque athlète
proposé (ou « Autre athlète ») sur le podium rapporte sa cote × 3 à la bonne place, × 2 à une place
d'écart, × 1 à deux places, arrondi au point. « Autre athlète » est juste quand un athlète non
proposé finit à cette place. Une perf rapporte 5 dans la tolérance de la discipline, 2 dans le
double, seulement pour un athlète sur le podium (décision du propriétaire du 29 déc. 2026, #2987) :
les marques des places 4 et suivantes de la feuille ne comptent pas. Ces valeurs sont des lignes de
`scoring_rules`, modifiables dans `/admin/bareme`. Cas : cotes A 2, B 3, C 1,5, autre 8 ; résultat
A 1er (10.79), B 2e (10.87), X 3e non proposé, C 4e ; tolérance 0,05.

| # | Situation | Points attendus |
|---|---|---|
| S14 | A, B, C | 21 (3 + 3, cotes 6 + 9) |
| S15 | C, A, autre athlète | 32 (1 + 3, cotes 2 × 2 + 8 × 3) |
| S16 | B, C, A avec A seul proposé à 1,8 | 4 (1 + 1, cote 1,8 × 1 = 2) |
| S17 | A, B, C avec perfs 10.81 et 10.95 | 28 (21 + 5 + 2) |
| S18 | A, B, C, perf 10.81, Double joué dans une ligue | 26 au général, 52 dans la ligue ((21 + 5) × 2) |

**Jokers de ligue (v0.24, #1090, `src/domain/league-jokers.ts`, tests Vitest).** Ce que chaque joker
fait des points d'une épreuve, dans le classement de sa ligue seulement. Résultat A, B, C, D ; pour
J4 et J5, le cas des cotes ci-dessus (A 2, B 3, C 1,5, autre 8 ; X non proposé 3e, C 4e).

| # | Situation | Points dans la ligue |
|---|---|---|
| J1 | Podium parfait, Double | 24 |
| J2 | Tout ou rien : podium parfait ; A, C, B | 36 ; 0 |
| J3 | Filet : A, C, B ; B, C, A ; podium parfait | 9 ; 9 (sans bonus podium parfait) ; 12 |
| J4 | Filet : C, A, autre athlète | 36 (A 3 + 2 × 3, autre 3 + 8 × 3) |
| J5 | Outsider : C, A, autre athlète ; A, B, C | 56 (1 + 3 + 4 + 24 × 2) ; 21 (rien ne change) |
| J6 | Espion : A, C, B | 5 (sans effet) |
| J7 | Sabotage sur un membre à 42 ; à 7 | 21 ; 4 |
| J8 | Deux Sabotages sur le même membre | le premier posé divise par 2, le second est raté et revient dans la main |
| J9 | Sabotage sur un membre parti avant le verrou ; sur soi-même | raté |
| J24 | Sabotage d'un auteur parti avant le verrou (quitté, retiré, suspendu sans fin, compte supprimé), même revenu depuis ; parti après (pgTAP, #3099) | retiré, la cible garde ses points et le Sabotage suivant compte ; rien ne change |
| J10 | Miroir, leader au verrou à 21 sur l'épreuve | 26 (21 + 5) |
| J11 | Miroir, leader à 21 saboté ; leader à 21 avec le Double | 16 (11 + 5) ; 47 (42 + 5) |
| J12 | Miroir dans le top 3 (égalités comprises) | refusé |
| J13 | Chrono sur un 100 m gagné en 9,85 : 9,80 ; 9,95 | + 15 ; + 15 (le bord compte) |
| J14 | Chrono à 9,96 | rien de plus, rien de perdu |
| J15 | Chrono sans marque du vainqueur saisie | rien de plus, la carte revient dans la main |
| J16 | Marges du Chrono au départ, par famille (pgTAP) | 0,10 s ; 1 s ; 3 s ; 5 cm ; 30 cm ; 50 points |
| J17 | Cocorico : A, C, B avec 0 Français bien placé ; A français ; A, B, D avec A et B français | 5 ; 8 ; 12 |
| J18 | Cocorico à une compétition nationale ; sans Français engagé | grisé et refusé |
| J19 | Valeurs réglées (#1311) : Double ×2,5 sur 5 points ; Tout ou rien ×3,5 sur un podium parfait | 13 (12,5 arrondi) ; 42 |
| J20 | Outsider ×1,5 sur le cas J5 ; Cocorico ×1,5 sur A, C, B avec A français | 44 ; 7 (6,5 arrondi) |
| J21 | Sabotage 25 %, Miroir + 8, Chrono + 20 pour une compétition, valeurs de départ pour celle d'avant | chaque épreuve compte les valeurs de sa compétition |
| J22 | Marge du 100 m à 0,20 s pour une compétition, 0,10 s pour celle d'avant ; Chrono à 0,20 s du vainqueur | + 15 ; rien |
| J23 | Deux classés, A et B (#2382) : A, B, C avec Double, Tout ou rien, Filet, Outsider ; A, C, B avec Filet | 12 ; 0 ; 6 ; 6 ; 6 |

**Points Manager (v0.15, tests Vitest).** Tables World Athletics, édition 2025
(`src/domain/world-athletics-points.ts`, #428) ; bonus (`src/domain/manager-bonus.ts`, #430) et
score d'une compétition (`src/domain/manager-score.ts`, #431) avec le barème de test 1re 50,
2e 30, 3e 20, RP 20, MPS 10, RN 40, RC 60, RM 100. Dans le score, les points des tables d'un
athlète sont divisés par `tablesDivisor` (10), à l'entier inférieur, athlète par athlète ; les
pronos ne comptent plus (#1031). M1 à M5 donnent les points bruts des tables.

| # | Situation | Attendu |
|---|---|---|
| M1 | 100 m hommes en 9.58 | 1356 points |
| M2 | 100 m femmes en 10.49 | 1314 points |
| M3 | Saut en hauteur hommes à 2,00 m | 914 points |
| M4 | Décathlon hommes, total officiel 8000 | 1126 points |
| M5 | 100 m hommes en 17.5 (plus lent que le zéro de la table) | 0 point |
| M6 | Relais mixte 4 × 100 m, 110 m haies femmes, discipline inconnue | pas de table : 0 point de table, les bonus comptent |
| M7 | 1re place en finale, RP et MPS | 80 de bonus (50 + 20 + 10) |
| M8 | 4e place, ou DNS, DNF, DQ | pas de bonus de place ; DNS, DNF, DQ : 0 point |
| M9 | Pas d'alignement ; ou des points de pronos sur la compétition | 0 pour la compétition ; les pronos ne changent jamais le score Manager |
| M10 | Même athlète en série (11.20) puis en finale (11.05) de sa discipline choisie ; un 200 m meilleur hors de sa discipline | la meilleure ligne de la discipline (11.05), sans cumul ; le 200 m ne compte pas |
| M11 | 1re place en série avec un RP | RP seul : la place ne compte qu'en finale |
| M12 | Relancer le calcul, ou les performances dans un autre ordre | même score ; le total est la somme des parties, jamais négative |
| M13 | 1 109 points des tables, diviseur 10 ; 0 (DNS) | 110 ; 0 |
| M14 | Équipe A, tables 8 956 au total, 15 de bonus ; équipe B, 8 687 et 66 (cas de référence, #1017) | A 892 + 15 = 907, B 865 + 66 = 931 : B gagne |
| M15 | Seuil 10"50, titulaire en 10"58, remplaçant désigné en 10"70 ; titulaire en 10"42 ou 10"50 (#1033) | le remplaçant compte (`tactical`), même plus lent ; le titulaire compte |
| M16 | Seuil 8,00 m en longueur, titulaire à 7,90 m | le remplaçant compte : moins loin que le seuil |
| M17 | Titulaire DNF, remplaçant désigné DNS ; banc : un sauteur, puis deux sprinteurs | le premier sprinteur du banc qui a une marque (`bench`) |
| M18 | Titulaire DNS, DNF, DQ ou sans performance, remplaçant désigné avec une marque | le remplaçant désigné (`forfeit`) |
| M19 | Titulaire sans marque, personne de sa famille sur le banc | 0 pour la place |
| M20 | Le remplaçant désigné de la place 2 est déjà entré à la place 1 | il n'entre pas deux fois : le suivant du banc, sinon 0 |
| M21 | Seuil franchi, remplaçant désigné sans marque | le titulaire garde sa place |

**Jokers Manager (v0.24, #1091, `src/domain/manager-jokers.ts`, tests Vitest).** Sur une
confrontation ; équipe du joueur : A 120, B 200, C 180 (500) ; adversaire : X 95, Y 305 (400).

| # | Situation | Attendu |
|---|---|---|
| M22 | Capitaine sur A | 620 (A compte 240) |
| M23 | Capitaine sur un titulaire remplacé | sans effet : le remplaçant n'est pas doublé |
| M24 | Faux départ sur X ; sur un athlète qui ne marque pas | adversaire 352 (X 95 → 47) ; joker perdu |
| M25 | Faux départ sur un remplaçant entré chez l'adversaire (61) | il perd 31 |
| M26 | Faux départ sur le capitaine adverse (60, doublé à 120) | 120 → 60 |
| M27 | Banc élargi | un 9e titulaire, sans remplaçant ni seuil, compte |
| M28 | Coaching | l'athlète entre à la place du titulaire, dans sa discipline, le remplaçant désigné gardé |
| M29 | Avantage terrain, 907 à domicile ; à l'extérieur | 952 (+45) ; sans effet |
| M30 | Avantage terrain et Faux départ subi sur B | 500 − 100 = 400, + 20 = 420 |
| M31 | Record perso sur A (record figé 11,02 s), A court en 11,00 | 620 (A compte 240) |
| M32 | Record perso, record égalé (11,00) | sans effet |
| M33 | Record perso sans record connu, dans une autre discipline, sur un titulaire remplacé ou sans marque ; en concours, plus loin que le record | sans effet ; doublé |
| M34 | Faux départ sur l'adverse qui bat son record (60, doublé à 120) | 120 → 60 |
| M35 | Scout posé | sans effet sur les points ; titulaires adverses comptés par famille, capitaine posé ou non |
| M36 | Transfert express : libère A (30) contre B libre (40), budget 100, dépensé 100 ; contre C (10) ; contre un athlète d'une autre famille | refusé (hors budget) ; budget après 80 ; refusé si l'équipe n'est plus conforme |
| M37 | Capitaine sur un titulaire à 121, valeur ×1,5 ; ×3 | + 60 (181,5 → 181) ; + 242 |
| M38 | Record perso ×2,5, record battu, A à 120 | + 180, quelle que soit la valeur du Capitaine |
| M39 | Faux départ sur X (95), 25 % ; 75 % | 95 → 71 ; 95 → 23 |
| M40 | Avantage terrain, 907 à domicile, 15 % ; 1 % | + 136 ; + 9 |

**Championnat Manager (v0.16, tests Vitest).** Calendrier (`src/domain/manager-schedule.ts`,
#432), résultats et classement (`src/domain/manager-championship.ts`, #433), fin de saison

**Premiers pas Manager (v0.21, #1037).** « Mon équipe en construction » (familles à compléter,
crédits par athlète manquant) et les étapes de « Ton premier alignement » sont des règles pures
dans `src/domain/manager-build.ts`. `teamBuild()` donne aussi, par famille, chaque sexe face à
son minimum (#1168) : la carte, la barre « Mes enchères » collée en haut du catalogue et les puces
Famille en tirent les mêmes mots (`src/components/manager/family-gap.ts`). Le guide du premier mercato est mémorisé sur l'appareil
(`ftp:manager-first-mercato-seen`) ; `?guide=1` le rouvre depuis « Comment ça marche ? ».
(`src/domain/manager-honours.ts`, #434), étape de l'accueil (`src/domain/manager-home.ts`, #606).

| # | Situation | Attendu |
|---|---|---|
| C1 | Calendrier de n joueurs (4 à 10, pair) | 2 × (n − 1) journées, un adversaire par journée, chaque paire deux fois (une fois à domicile chacun), aller complet puis retour |
| C2 | Suite des journées d'un joueur | jamais trois fois de suite à domicile ou à l'extérieur, jamais le même adversaire deux journées de suite |
| C3 | Nombre impair de joueurs | aucun calendrier |
| C4 | Compétition dont la première épreuve commence moins de 1 h après la fin du mercato | hors saison ; les autres, dans l'ordre des dates puis des noms, une par journée |
| C5 | Plus de compétitions que de journées de confrontation | les dernières sont des journées bonus : pas de confrontation, pas de point de classement |
| C6 | Confrontation 900 contre 700, puis 650 contre 650 | victoire 3, nul 1, défaite 0 : 4 points contre 1, différence + 200 et − 200 |
| C7 | Égalité de points au classement | victoires, puis différence de points Manager, puis points marqués ; égalité complète : même rang, le suivant sauté |
| C8 | Résultats lus dans un autre ordre | même classement (property test) |
| C9 | Compétition calculée, score d'un participant absent | la confrontation est jouée, le score absent vaut 0 |
| C10 | Journée bonus pas encore calculée, ou journée sans compétition | la saison n'est pas finie tant que la bonus manque ; une journée sans compétition ne la retient pas |
| C11 | Rival à la fin de la saison | le joueur juste devant au classement final, le 2e pour le champion |
| C12 | Étape de l'accueil | ligue tant que le mercato attend, mercato ouvert, alignement à faire, points en attente, confrontations, champion à la fin |

**Ligues thématiques et écrans (v0.17, tests Vitest).** Familles (`src/domain/league-families.ts`,
#613), entrée d'une compétition dans une ligue (`isOpenToLeagues`, `countsSinceEntry`,
`src/domain/league.ts`, #614), évolution de rang (`src/domain/ranking.ts`, #661), collage des
résultats (`src/domain/result-import.ts`, #666).

| # | Situation | Attendu |
|---|---|---|
| L1 | Ligue sans famille | toutes les épreuves comptent, comme avant la v0.17 |
| L2 | Ligue « Sprint · Haies », pronos sur un 100 m et un lancer du poids | seul le 100 m compte au classement de la ligue ; les deux comptent au classement général |
| L3 | Hauteur et triple saut | même famille « Sauts » |
| L4 | Épreuve de famille inconnue dans une ligue limitée | ne compte pas |
| L5 | Famille ajoutée le 1er mars | ne compte que les épreuves qui commencent après ; aucune famille ajoutée à une ligue sur toutes les épreuves |
| L6 | Compétition terminée la veille, heure de Paris | refusée à la création d'une ligue ; à venir ou en cours jusqu'à son dernier jour : acceptée |
| L7 | Épreuve verrouillée juste avant l'entrée de sa compétition dans la ligue | ne compte pas au classement de la ligue ; juste après, elle compte ; sans date d'entrée, tout compte |
| L8 | Évolution de rang dans l'onglet Classement | comparée au classement à la fin de l'avant-dernière compétition terminée ; aucune flèche avec moins de deux compétitions terminées, ni pour un nouveau joueur |
| L9 | Tableau World Athletics collé (tabulations ou espaces, ex æquo, DNS / DNF / DQ, NM) | une ligne par athlète, ex æquo à la même place ; rapproché par nom sans accents et pays, un homonyme d'un autre pays n'est pas pris, les lignes inconnues sont listées à part |

**Règles de la base (tests pgTAP)**

| # | Situation | Attendu |
|---|---|---|
| R1 | Créer ou modifier un prono avant `lock_at` | accepté |
| R2 | Créer ou modifier un prono après `lock_at` | refusé |
| R3 | Lire le prono d'un autre joueur avant verrouillage | invisible |
| R4 | Lire le prono d'un autre joueur après verrouillage | visible |
| R5 | Pronostiquer un athlète non engagé dans l'épreuve | refusé |
| R6 | Même athlète à deux places du podium | refusé |
| R7 | Le même joker de ligue joué deux fois dans la ligue | refusé (FT045) ; un autre joker sur la même épreuve remplace le premier, l'Espion ne se retire pas (FT046) ; l'Espion est refusé, et reste en main, tant que moins de 3 autres membres ont pronostiqué (FT075), et sa tendance ne change plus ensuite (#1518) |
| R8 | Rejoindre une ligue avec un code inconnu | erreur |
| R9 | Départage : égalité de points | podiums parfaits, puis vainqueurs trouvés |
| R10 | Résultat enregistré (`set_results` ou feuille de résultats) avant `lock_at` | l'épreuve se verrouille tout de suite (`lock_at = now()`, ligne `lock_event` au journal admin) : plus aucun prono, ceux des autres visibles ; un résultat effacé ne verrouille rien (#1063) |
| R11 | Joker Manager joué deux fois dans la saison, sur une journée bonus, Avantage terrain à l'extérieur, cible hors de l'équipe, après le verrou ; Coaching deux fois ou sur une épreuve commencée (#1091) | refusés (FT045, FT048, FT049, FT050, FT023, FT051) ; un autre joker sur la même journée remplace le premier |
| R12 | Record perso sur un non-titulaire, un athlète de l'adversaire ou un titulaire sans record connu ; deux fois dans la saison ; fiche athlète modifiée après la pose (#1250) | refusés (FT050, FT045) ; le record de la carte ne bouge pas |
| R13 | Scout : lire l'alignement adverse sans la carte ; reprendre ou remplacer le Scout ; Transfert express hors budget, deuxième fois, athlète déjà pris, équipe plus conforme, pendant une confrontation en cours (#1249) | refusés (FT045, FT057, FT059, FT045, FT060, FT053, FT058) ; l'adversaire du Scout est prévenu |
| R14 | L'admin corrige l'horaire d'une épreuve déjà verrouillée (`admin_update_event`) ; avec un résultat (podium ou feuille), il demande un verrou après `now()` (#1207) | le verrou reste où il était, sauf « Rouvrir les pronos » (`p_reopen`, ligne `reopen_event` au journal admin) ; avec un résultat, refusé (FT061) |
| R15 | Modifier, effacer ou vider `admin_actions`, en admin ou en propriétaire de la base ; annuler deux fois, annuler une ligne non réversible ou changée depuis (#1299) | refusés (42501, FT067, FT069, FT068, FT070) ; un compte ou une épreuve supprimé laisse ses lignes |
| R16 | Après le verrou, l'admin change l'horaire, le tour ou rouvre une épreuve sans motif, ou avec un motif vide ou de plus de 200 caractères, même par un appel direct (#1302) | refusé (FT074) ; avec « Corriger une erreur » et un motif, accepté, le motif noté au journal admin ; une épreuve ouverte change sans motif |
| R17 | Un joueur ou un visiteur lit une compétition en brouillon, ses épreuves, engagés, listes de départ ou cotes, ou la pronostique, même par un appel direct ; un joueur la publie (#1305) | rien n'est lu ; prono refusé (FT001) ; publication refusée (42501). L'admin la voit et la publie (`admin_publish_competition`, ligne `publish_competition` au journal admin) ; une compétition créée au back-office naît en brouillon. Ni résultat, ni performance, ni record tiré d'un résultat, ni défi FrenchTrack, ni éligibilité au Manager d'un brouillon ne se lit avant sa publication (#1644) |
| R18 | Un joueur crée une ligue, ajoute une compétition à sa ligue ou pose une alerte de programme sur le slug d'un brouillon ; un brouillon rendu éligible au Manager (#1637) | « compétition inconnue » (P0002), comme un slug inconnu ; le brouillon n'est pas proposé au Manager. Une compétition publiée se comporte comme avant |
| R19 | Un joueur crée une ligue (ou une ligue Manager) dont le nom cache un mot interdit ou se rend invisible par un appel direct : espace de largeur nulle, nom invisible, retour à la ligne, U+202E, lettre cyrillique sosie (#1762) | refusé (FT076, ou FT010 pour un nom public) ; un pseudo du même genre est refusé (FT013) |
| R20 | Pentathlon du championnat (#2339) : un joueur, ou un admin sans second facteur, lit un brouillon ou la bonne réponse, enregistre ou publie ; l'admin enregistre plus ou moins de cinq questions, 1 ou 9 choix, un choix en double, des points hors de 1 à 10 000 ; il publie sans épreuve, après le départ de la première épreuve, ou avec une ouverture qui ne la précède pas ; il change une question publiée, même en propriétaire de la base | refusés (42501, FT104, FT105, 23514, FT106, FT103) ; un joueur ne lit qu'un pentathlon publié d'une compétition publiée (#2505), sans `correct_answer` ; seule la bonne réponse s'écrit encore après la publication ; le verrou (`pentathlon_lock_at`) suit le départ de la première épreuve tant qu'elle n'est pas partie ; ensuite, repousser ou supprimer cette épreuve ne rouvre rien (`locked_at`) |
| R21 | Réponses au pentathlon (#1833) : un joueur répond avant l'ouverture, à un brouillon, dès le départ de la première épreuve (même si elle est repoussée ensuite), avec une réponse qui ne va pas avec la question (nombre hors de 0 à 999, choix non proposé, athlète non engagé), ou en écrivant dans `bonus_answers` ; il lit les réponses d'un autre ; un joueur suspendu répond | refusés (FT108, FT109, FT110, 42501, FT014) ; seule `answer_pentathlon` écrit, jamais `points_awarded` ; chacun ne lit que ses réponses, la bonne réponse n'est jamais donnée. Une réponse s'écrit d'une seule façon (en-tête de la migration `20261225020000_pentathlon_answers.sql`) : la correction (#2340) compare avec la même |
| R22 | Bonnes réponses du pentathlon (#2340) : un joueur, ou un admin sans second facteur, lit la page des réponses, valide ou calcule ; un joueur écrit `points_awarded`, `correct_answers` ou `ranked_at` ; l'admin valide avant le départ de la première épreuve, sans réponse, avec deux nombres, un athlète non engagé, des points manquants ou hors de 0 aux points de la question ; il calcule le classement final avant les cinq réponses | refusés (42501, FT111, FT110, 22023, FT112) ; `admin_validate_pentathlon_answer` écrit d'un coup les bonnes réponses (plusieurs à égalité) et les points de tous ; une correction change les points et laisse une ligne d'Historique, avant et après ; la même réponse, ou un calcul relancé, ne change rien |
| R23 | Suivi et classement du pentathlon (#2341) : un joueur lit la bonne réponse ou les podiums avant le verrou, une bonne réponse pas encore validée, les réponses ou le compte d'un autre, ou le classement avant la première réponse validée ; un visiteur lit le classement ; un joueur suspendu sans fin ou supprimé y figure ; les points du pentathlon changent le général ou une ligue | rien n'est donné avant le verrou ni avant la validation ; `pentathlon_ranking` ne donne que pseudo, dossard, points et place, 100 lignes au plus et la sienne ; un suspendu sans fin, ou un exclu du général de la saison (#2504), n'y est pas, même pour lui-même, ni parmi les gagnants du trophée ; le général et les ligues ne bougent pas ; une correction déplace le classement et le gagnant |
| R24 | Réglages de Ma sélection (#2342) : un visiteur, un joueur, ou un admin sans second facteur, lit un brouillon, enregistre ou publie ; l'admin met le verrou avant l'ouverture, un minimum par sexe au-delà de la moitié de l'équipe, des points négatifs ; il publie avec un verrou passé ou après le début du championnat, ou avec moins de Français dans l'app que d'athlètes à choisir (en tout, ou d'un sexe) ; il change un jeu publié, même en propriétaire de la base ; il avance les dates ou une épreuve après la publication, puis les repousse (#2506), ou à la même seconde qu'elle, depuis une autre connexion (#2525) | refusés (42501, 23514, FT115, FT116, FT117, FT113) ; un joueur ne lit qu'un jeu publié d'une compétition publiée ; les relais ne comptent pas parmi les athlètes français ; le verrou avance avec le championnat (choix refusé, FT119, dès son début ou sa première épreuve) et, une fois passé, ne rouvre pas ; à la même seconde, la seconde action attend la première, et la publication est refusée (FT115) si le championnat a été avancé |
| R25 | Choix de Ma sélection (#2098) : un joueur choisit ou retire un athlète avant l'ouverture, sur un brouillon ou dès le verrou ; il prend un étranger, un relais, un athlète de trop, ou un de trop du même sexe, même avec deux onglets à la fois ; il écrit dans `national_team_picks`, ou lit les choix d'un autre ; un joueur suspendu choisit ; l'admin supprime ou fusionne un athlète choisi | refusés (FT118, FT119, FT120, FT121, FT122, 42501, FT014) ; seule `set_national_team_pick` écrit ; chacun ne lit que ses choix, avant comme après le verrou, et aucun pourcentage n'est donné ; la liste des athlètes ne donne pas la date de naissance ; un athlète choisi ne se supprime pas, une fusion déplace les choix sans doublon |
| R26 | Vraie sélection (#2343) : un visiteur, un joueur, ou un admin sans second facteur, ouvre la page, publie ou crée un athlète ; l'admin publie avant le verrou, une liste vide, un athlète deux fois, un étranger, un relais, des points qui ne suivent pas les règles, un grand absent sélectionné ou que personne n'a choisi, une date avant le verrou ou à venir ; un joueur lit les tables ou un pourcentage avant le verrou ; des faux comptes gonflent les choix | refusés (42501, FT123, FT125, 22023, FT124) ; avant le verrou, même l'admin ne lit aucun pourcentage ; après, un joueur ne lit que les points de ses athlètes et le grand absent ; un joueur suspendu sans fin ne compte pas ; une vague ou une correction laisse une ligne d'Historique, la même publication ne change rien |
| R27 | Classement de Ma sélection (#2344) : un visiteur lit le classement ; un joueur lit, par appel direct, le classement d'une ligue où il n'est pas (ou n'est plus), ou les choix d'un de ses membres ; il lit les choix d'un ami avant le verrou, ou d'un joueur hors de la ligue ; un joueur suspendu sans fin ou supprimé y figure ; un relais ou une série donne des points ; les points changent le général ou une ligue | refusés (42501) ou rien n'est donné ; le classement de tous ne donne ni compte ni athlète ; un suspendu sans fin, ou un exclu du général de la saison (#2504), n'y est pas, même pour lui-même, ni parmi les gagnants du trophée ; un exclu d'une ligue ne sort que du classement de cette ligue ; le général et les ligues ne bougent pas ; un résultat corrigé déplace le classement et le gagnant |
| R28 | Carte des jeux du championnat sur l'accueil (#2345) : un visiteur ou un joueur suspendu sans fin la lit ; un joueur en tire les choix, les réponses ou la place d'un autre | rien pour le visiteur ni le suspendu sans fin ; `home_championship_games` ne donne que les données du joueur connecté |
| R29 | Joueur suspendu (#2380) : il pronostique, joue un joker, crée ou rejoint une ligue, enchérit, aligne, invite, réagit, envoie une idée, signale, par l'écran ou par appel direct ; un joueur ou un visiteur suspend, lève, lit le motif d'un autre ou demande qui est suspendu ; l'admin suspend deux fois, sans motif, sans durée, ou suspend un admin | FT014 pour tout ce qui se joue (`private.refuse_suspended_player`), même juste avant la fin ; 42501 pour les droits ; FT130, 22023, P0002 pour l'admin ; à l'heure de fin, tout rouvre sans tâche |
| R30 | Pseudo signalé (#2388) : un visiteur ou un joueur suspendu signale ; un joueur se signale lui-même, signale deux fois, envoie un motif libre, dépasse 20 signalements par jour, cherche qui l'a signalé ; des amis signalent ensemble un joueur ; le joueur renommé reprend son ancien pseudo (majuscules, accents ou séparateurs changés) ; l'admin renomme deux fois | 42501, FT014, P0002, sans effet, 22023, FT035 ; la table ne se lit pas, l'admin ne voit qu'un nombre ; aucune sanction automatique ; FT132 ; FT133, un seul avertissement |
| R31 | File des signalements (#1925) : un visiteur ou un joueur lit la file, classe ou sanctionne ; l'admin tape deux fois, sanctionne sans motif, sans signalement, deux fois avec une suspension en cours, ou sanctionne un admin ; il annule alors que la ligue a été renommée, la suspension levée ou le message renvoyé | 42501 ; FT134 (une seule sanction) ; 22023, FT134, FT130, P0002, sans rien changer à moitié ; FT070, rien n'est annulé à moitié ; la file donne un nombre de joueurs, jamais qui |
| R32 | Nouvel admin d'une ligue (#1326) : un visiteur, un membre, ou un admin sans second facteur, lit la fiche ou désigne ; l'admin désigne un joueur hors de la ligue ou parti, un suspendu, un inactif, tape deux fois, ou change l'admin actif d'une ligue ou celui de la ligue officielle ; il annule deux fois, ou après le départ de l'ancien admin | 42501 ; P0002 ; FT136 ; FT135 ; FT069, FT070 ; un refus ne change rien ; une notification à chacun des deux, une fois, aucune si c'est annulé avant l'envoi |
| R33 | Ligue officielle (#1327) : un visiteur, un joueur (sa propre ligue, par la fonction ou en écrivant dans la table) ou un admin sans second facteur change le statut ; l'admin choisit une ligue privée, clôturée ou inconnue, tape deux fois ; il annule après un autre changement ou une clôture ; le créateur clôture la ligue officielle ou change son code, retire un membre, la confie ou la quitte (#2673) ; un joueur rejoint une ligue de plus de 200 membres qui a perdu le statut | 42501, aucune ligne touchée ; FT137, P0002 ; un seul changement, une seule ligne ; FT070, rien n'est annulé à moitié ; 42501, FT138 pour quitter ; 54000, sans exclure personne |
| R34 | L'admin annule une finale pronostiquée (`admin_cancel_event`, #2302), puis la rétablit | second facteur et motif obligatoires, refusé avec un résultat (FT061) ; pronos gardés, 0 point, jokers rendus ; pronos, jokers, feuille et calcul des points, ceux de FrenchTrack compris (#2784), refusés tant qu'elle est annulée (FT139) ; rétablie, un joker rejoué ailleurs y reste, sans jamais deux Sabotages actifs pour un joueur (#2768), même s'il la rejoue au même instant (#2784), et le verrou passé ne se rouvre pas |
| R35 | L'admin annule le reste d'une compétition (`admin_cancel_competition_rest`, #2383) | second facteur et motif obligatoires ; seules les finales sans résultat, tout ou rien, un motif et une ligne d'Historique chacune ; renvoyée, elle ne change rien ; une finale rétablie laisse les autres annulées |
| R36 | Tenue (#2579) : un joueur prend, par appel direct ou dès l'inscription, un animal ou un laurier qu'il n'a pas gagné ; il s'invente un motif, une couleur, un accessoire, ou un motif de la couleur du maillot ; il change la tenue d'un autre, se donne le point ou le trophée qui débloque ; un visiteur lit une tenue ou ce qui est gagné ; un joueur ou un visiteur envoie un profil avec l'identifiant d'un autre pour déduire de l'erreur ce que l'autre a gagné | FT140, 23514, sans effet, 42501 ; `my_outfit_unlocks` ne parle que du joueur connecté ; même 42501, que l'autre ait gagné ou non (`supabase/tests/player_outfit.test.sql`) ; la colonne `outfit` ne s'écrit pas (428C9) et un visiteur ne la lit que dans le classement général (`supabase/tests/outfit_reads.test.sql`, #2583) |

**Domaine TypeScript** : aperçu des points possibles (mêmes cas que S1 à S5), état d'une épreuve
selon l'heure (ouverte, verrouillée, terminée), compte à rebours (limites : 1 s avant, pile
au verrouillage, après).

### Manager express : ligne d'accueil et signal de réussite (#2042)

L'accueil montre l'unique soirée ouverte (publiée, pas encore verrouillée, la première à se
verrouiller) comme une ligne du bloc « Manager », aux joueurs avec ou sans ligue Manager ; son texte
lit les réglages de la soirée. « Partager le lien » vise `/manager/express/<id>` (aucune donnée
personnelle) ; la connexion y revient par `?next=`, que `/connexion` n'accepte que pour une adresse
interne. Signal de réussite, mesuré depuis la base (pas d'outil de mesure d'audience) : les joueurs
qui ont une équipe dans deux soirées de suite :

```sql
select count(*) from (
  select t.user_id from express_teams t
  join express_evenings e on e.id = t.evening_id
  group by t.user_id
  having count(*) >= 2
) joueurs;
```
