# Badges et trophées

Issue #807, validée par le propriétaire le 14 novembre 2026, avec la direction artistique de #768
(maquette « Badges et trophées »). Ce document fixe les règles ; le code suit.

## Principes

- **Un badge est un dossard.** Il récompense une façon de jouer. Il se gagne au fil de la saison
  en **bronze, argent puis or**, et ne se perd jamais. Pas encore gagné, il apparaît grisé avec ce
  qu'il manque (« encore 2 »).
- **Un trophée est une statuette.** Il récompense un classement final (une ligue de pronos, une
  ligue Manager, le classement général) ou un exploit. Il appartient à une saison et peut se
  regagner la saison suivante. Il est posé dans la vitrine, une étagère par saison.
- **Les animaux** : le lièvre, mascotte, porte les badges de jeu ; chaque famille d'épreuves a son
  animal et son badge de famille (familles de #613).
- **Les badges gagnés avant ces règles** deviennent bronze : rien ne se perd.
- **Le prochain badge** proposé au joueur est celui au plus petit effort restant (#768).
- **Avant la première épreuve calculée**, le profil ne montre pas la grille : un seul encart avec le prochain badge et un bouton vers la prochaine finale ouverte (#799).
- **Saison** : la saison d'athlé du jeu (octobre à septembre, `docs/decisions/saison-athle.md`, #1225), comme le classement général.

## Badges de jeu (lièvre)

| Badge | Compte | Bronze | Argent | Or |
|---|---|---|---|---|
| Nostradamus | Podiums parfaits (les trois dans l'ordre) | 1 | 3 | 10 |
| Chasseur | Vainqueurs trouvés | 3 | 10 | 30 |
| Flair | Coups de flair | 1 | 3 | 10 |
| Série | Meilleure suite d'épreuves calculées avec des points | 5 | 10 | 20 |
| Bleus | Vainqueurs français trouvés | 1 | 5 | 15 |
| Fidèle | Journées dont toutes les finales ont été pronostiquées, sauf les finales annulées | 1 | 5 | 15 |

**Fidèle et finales annulées** (#2767) : une finale annulée (#2302) ne compte pas dans la journée,
que le joueur l'ait pronostiquée ou non, car elle ne peut plus l'être. Une journée dont toutes les
finales sont annulées ne compte pas. `my_season` ne rend donc pas les finales annulées.

## Badges de famille

Points gagnés dans la famille sur la saison : **bronze 50, argent 150, or 400**.

| Badge | Famille | Animal |
|---|---|---|
| Foudre | Sprint | Guépard |
| Haies hautes | Haies | Impala |
| Train d'enfer | Demi-fond et fond | Lièvre |
| Grand bond | Longueur et triple saut | Kangourou |
| Envol | Perche et hauteur | Chat |
| Force tranquille | Lancers | Ours |
| Touche-à-tout | Épreuves combinées | Renard |

## Trophées

| Trophée | Condition | Forme |
|---|---|---|
| Ligue de pronos | 1er, 2e ou 3e au classement final d'une ligue d'au moins 4 joueurs | Statuette de l'animal de la famille la plus jouée dans la ligue, en or, argent ou bronze (« Guépard d'or ») |
| Manager | 1er, 2e ou 3e au classement final d'une ligue Manager | Lièvre d'or, d'argent ou de bronze |
| Pentathlon | 1er au classement final du pentathlon d'un championnat | Renard d'or, au nom du championnat |
| Ma sélection | 1er au classement final de Ma sélection d'un championnat | Lièvre d'or (la mascotte), au nom du championnat |
| Classement général | Top 10 de la saison | Laurier : or (1er), argent (2e et 3e), bronze (4e à 10e) |
| Chrono figé | Meilleure soirée de la saison dans une ligue (le plus de points en une soirée) | Chronomètre |
| Témoin d'or | Finir une compétition devant le compte FrenchTrack au classement général | Témoin de relais doré |
| Record de ligue | Battre le record de points en une compétition de sa ligue | Plaque gravée |

## Mise en œuvre (#821)

- Les compteurs couvrent toutes les compétitions de la saison. Le niveau affiché est le plus haut
  entre celui des compteurs et celui déjà gagné (`user_badges.level`) : un badge ne redescend
  jamais, même quand une nouvelle saison repart de zéro.
- Le niveau gagné est enregistré quand le joueur a vu la célébration du lièvre sur son profil
  (`raise_my_badge_levels()`, qui ne fait que monter) ; c'est ce qui la rend unique.
- Les badges gagnés avant les niveaux avaient les seuils du bronze d'aujourd'hui : ils sont bronze.
  Les codes de la première table (`outsider-hunter`, `flamme`, `fan-des-bleus`) deviennent
  `flair`, `serie` et `bleus`.
- Le plus petit effort restant se mesure en part du seuil suivant qui reste à faire : 10 points
  sur 50 (un cinquième) passent avant 1 vainqueur sur 3 (un tiers). À égalité, l'ordre d'affichage.
- Le relais n'a pas de badge de famille.

## Réglages par défaut, révisables

Le propriétaire a validé la proposition sans trancher ces points ; ils valent jusqu'à nouvel ordre :

- Les seuils ci-dessus sont ceux de la première saison ; ils seront revus avec les vrais chiffres.
- Le compte FrenchTrack du Témoin d'or est désigné dans le back-office (réglage de l'admin) ;
  sans compte désigné, le trophée n'est pas proposé.
- Badges et trophées s'affichent sur le profil du joueur et pour les membres de ses ligues, comme
  le reste de son profil.

## Mise en œuvre des trophées (#822)

- **Calcul** : en TypeScript, comme les points (décision B) : `src/domain/trophies.ts`. Les
  trophées s'attribuent seuls chaque matin (#1134, ci-dessous) ; l'admin peut relancer
  l'attribution d'une saison depuis le back-office (« Trophées », `/admin/trophees`) ;
  relancer remplace les trophées de la saison d'un coup (`admin_replace_trophies`), sans doublon
  (un trophée par joueur, saison, sorte et ligue). C'est aussi là qu'il désigne le compte
  FrenchTrack, par son pseudo.
- **Quand un trophée est acquis** : une ligue de pronos est finie le lendemain du dernier jour de
  sa dernière compétition, et sa saison est la saison d'athlé de ce jour ; une ligue Manager à la
  fin de sa saison (#434), la saison de cette fin ; le Témoin d'or à la fin de chaque compétition ;
  le top 10 du général une fois la saison finie (#1225).
- **Ex æquo** : les joueurs encore à égalité au classement (points, podiums parfaits, vainqueurs
  trouvés) partagent la place, donc le métal (1, 2, 2, 4 : or, argent, argent, rien). Un joueur
  sans point n'a jamais de trophée ; un membre sans point compte quand même dans les 4 joueurs.
- **Animal de la ligue** : la famille qui a le plus de lignes de points dans la ligue ; à égalité,
  l'ordre du tableau des badges de famille ; les relais, sans animal, vont au lièvre.
- **Chrono figé** : le plus de points d'une soirée (journée de compétition, heure de Paris) dans
  une ligue finie ; à égalité, tous les joueurs concernés.
- **Record de ligue** : battre (strictement) le meilleur total d'une compétition précédente de la
  ligue ; la première compétition pose le record, une fois par ligue.
- **Témoin d'or** : finir strictement devant le compte FrenchTrack au classement d'une compétition,
  une fois par saison ; si le compte n'a pas joué la compétition, personne ne le gagne.
- **Pentathlon du championnat** (#2341, sorte `pentathlon`) : l'or au premier du classement final, à
  tous les premiers en cas d'égalité, jamais sans point ni à un joueur suspendu sans fin. Il porte le nom du
  championnat (`league_id` et `league_name` tiennent la compétition : deux championnats d'une saison
  donnent deux trophées). « Calculer le classement final », ou une correction ensuite, relance le
  tirage de la saison aussitôt. Pas de moment dans un fil : ce n'est pas une ligue.
- **Ma sélection** (#2344, sorte `national_team`) : mêmes règles que le pentathlon (or partagé à égalité,
  jamais sans point ni à un joueur suspendu sans fin, au nom du championnat, pas de moment). Donné par le tirage
  du lendemain du dernier jour ; un résultat corrigé ensuite est repris au tirage suivant.
- **Qui voit** : le joueur et les membres de ses ligues (pronos et Manager), sécurité par ligne.

## Attribution automatique et annonces (#1134)

Décision du propriétaire du 22 novembre 2026 : les trophées s'attribuent seuls et se fêtent.

- **Chaque matin** (workflow « Trophies », `docs/SETUP.md`), la saison en cours est attribuée avec
  les règles ci-dessus ; le mois qui suit la bascule (octobre par défaut), la saison qui vient de finir aussi (son top 10 du général, #1225).
  C'est le même calcul que le bouton du back-office, qui reste pour relancer à la main. La tâche
  utilise la clé `service_role` du projet, comptée comme admin par `is_admin()` (elle contourne
  déjà la sécurité par ligne : cela ne lui donne rien de plus).
- **Ce qui s'annonce** : les trophées nouveaux après un passage, c'est-à-dire absents avant ou
  passés à un autre métal (`freshTrophies`). Un trophée déjà là ou retiré par le recalcul ne
  s'annonce pas. Un trophée gardé garde sa ligne (seuls ceux que le calcul ne donne plus sont
  effacés). Trophées et annonces sont écrits dans la même transaction ; une annonce faite deux
  fois est gardée une fois (clé du moment, trophée et métal de la nouvelle) : relancer n'annonce
  rien.
- **Fil de la ligue** : un moment `trophy` dans le fil de la ligue concernée, pronos ou Manager,
  lu par ses seuls membres (sécurité par ligne inchangée), donc aussi dans « Dans ma communauté ».
  Un seul moment par ligue pour son podium final (« Podium final : Prince 🥇 Léa 🥈 Max 🥉 »,
  puis la statuette du vainqueur), un par joueur pour un Chrono figé (⏱️, ses points d'une
  soirée) ou un Record de ligue (📜, son total). Le top 10 du général et le Témoin d'or n'ont pas
  de moment.
- **Notification** : chaque nouveau trophée est notifié à son gagnant une fois, famille « Ma
  ligue » (aussi pour le général et le Témoin d'or, faute de famille plus juste), dans les
  48 heures, hors heures calmes, s'il le détient encore. Textes au format de #1093
  (`supabase/functions/_shared/push.mjs`) ; toucher ouvre le profil.

## Célébration (#1135)

- **Quand** : à la première visite du profil après une attribution, plein écran, un trophée par
  écran (ordre de l'étagère). Sont concernés les trophées nouveaux, au sens de `freshTrophies`
  (absents avant ou passés à un autre métal : le métal changé le rend de nouveau à voir).
- **Une seule fois** : la colonne `seen_at` de `trophies` est vide tant que le joueur n'a pas
  fermé la célébration (« Suivant » jusqu'au bout, « Plus tard » ou Échap). Les trophées déjà
  présents à la migration sont marqués vus : pas de célébration rétroactive. Dans la vitrine, un
  trophée non vu porte « Nouveau ✨ ».
- **Pas de factorisation avec le lièvre** : la célébration des badges est un bandeau du profil
  marqué vu à l'affichage ; celle des trophées est un dialogue marqué vu à la fermeture. Revue du
  22 nov. 2026 (#1136) : aucune clé de messages inutilisée.

## Animal gagné (#2586)

- **Règle** : un animal se gagne et se choisit ; il ne change plus seul sur la tenue. Il vient avec
  le premier point dans sa famille et reste (`docs/decisions/profils.md`, « La tenue »). Il
  remplace l'annonce « Tu es passé Guépard ! » (#768). Les points par famille restent au profil.
- **Quand** : à la visite du profil, après la célébration des trophées s'il y en a une (un seul
  plein écran à la fois). L'épreuve citée est la première (heure de départ) qui a donné un point
  dans la famille. Le lièvre, à tous, ne s'annonce jamais.
- **Une seule fois** : `player_details.seen_animals` retient les animaux annoncés, sur tous les
  appareils. « Le porter », « Garder … » ou Échap les marquent ; un animal porté depuis « Ma
  tenue » aussi. Les animaux gagnés avant la migration comptent comme annoncés.
- **Plusieurs animaux** : un seul écran, on choisit celui à porter.

## Exclusion d'un tricheur d'un classement de saison (#1316)

Décision du propriétaire du 29 novembre 2026 : on ne retire jamais un trophée seul ; l'admin
exclut le joueur du classement de la saison, et l'attribution refait le podium.

- **Ce qu'on exclut** : un joueur (ou plusieurs comptes liés d'un coup, une seule ligne de
  l'Historique) d'un classement d'une saison sportive : celui d'une ligue, ou le classement
  général (`ranking_exclusions`, `admin_exclude_from_ranking`). Ses pronos et ses points restent :
  il ne sort que de ce classement (classement de la ligue, son classement gelé et ses trophées ;
  ou classements général, par famille et des clubs de la saison, et le top 10).
- **Jeux du championnat** (#2504) : l'exclusion du classement général vaut aussi pour le pentathlon
  et Ma sélection des championnats de la saison (classements, ligues de Ma sélection, carte de
  l'accueil, trophée d'or, qui va au suivant). L'exclusion d'une ligue ne retire le joueur que du
  classement de Ma sélection de cette ligue. Il garde ses réponses, ses choix et ses points.
- **Motif** : un code parmi des motifs tout prêts (multi-compte, pronos copiés, autre), noté dans
  l'Historique, jamais montré aux joueurs : la table n'est lue que par l'admin, les membres d'une
  ligue lisent seulement qui est exclu de quelles compétitions (`league_ranking_exclusions`).
- **Podium refait** : l'écran « Exclure » relance l'attribution de la saison tout de suite, et
  son « Annuler » aussi ; sinon, au passage suivant (quotidien ou bouton du back-office). Les
  suivants montent ; un joueur exclu ne compte plus non plus pour le minimum de 4 joueurs du
  podium. Les nouveaux du podium reçoivent la notification et la célébration habituelles ; le fil
  de la ligue reçoit un moment « Podium mis à jour », sans nom ni dossard, une fois par podium
  refait. Ce moment ne sert pas de carte « fin de saison » sur l'accueil.
- **Annulation** depuis l'Historique (`admin_undo_action`) : l'exclusion disparaît, le
  classement gelé est regelé tout de suite, et le passage suivant de l'attribution rend les
  trophées d'avant. Une exclusion disparue entre-temps (compte supprimé) bloque l'annulation
  (FT070).
- **Compte supprimé** : ses exclusions partent avec lui ; les saisons passées ne sont pas
  recalculées (l'attribution quotidienne ne reprend que la saison en cours, et la précédente le
  mois de la bascule).
- **Podium à vérifier** : en tête de la page Récompenses, l'app signale les groupes suspects
  calculés en base (`admin_podium_flags`), ligue par ligue, pour la saison en cours. Deux membres
  sont liés quand ils ont posé le même podium (mêmes trois places, même ordre) à la même minute sur
  au moins 3 épreuves, et sur au moins 2 de leurs épreuves communes sur 3 : deux joueurs qui
  prennent les favoris par hasard, ou un jeu de démo écrit d'un coup, ne sont pas signalés. La
  carte dit aussi si les comptes ont été créés le même jour. Les signaux ne lisent que les pronos
  (podium et minute de la dernière modification) et la date de création des comptes, jamais une
  adresse ni un appareil. « Voir et exclure » ouvre l'écran « Exclure » (comptes liés cochés) ;
  « Rien à reprocher » garde le podium (`podium_flag_dismissals`, une ligne de l'Historique,
  annulable) : ce groupe n'est plus signalé pour cette ligue et cette saison.
- **Écran « Exclure »** : signaux rappelés, classement choisi (chaque ligue du joueur et le
  général, avec son rang), case des comptes liés, motif en un tap, podium d'après dessiné avant de
  valider ; pas de confirmation, le résultat s'affiche avec « Annuler ».
