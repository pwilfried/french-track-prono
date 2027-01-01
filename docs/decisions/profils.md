# Profils et inscription (v0.10)

Décisions du propriétaire du 8 novembre 2026 (atelier #278, inscription #328, clubs #337).

## Ce que le joueur renseigne et modifie

- **À l'inscription** (`/bienvenue`, « profil express », #539, décision du 12 nov. 2026) :
  pseudo, dossard (numéro et couleur du maillot, tirés au hasard, modifiables, montrés sur son
  athlète) et 15 ans ou plus, rien d'autre. Le bouton « C'est parti : mon premier prono » mène à l'épreuve
  d'où vient le joueur (`next`), sinon à l'accueil. **Sexe**, **disciplines pratiquées** et
  **club** sont facultatifs et se renseignent plus tard, depuis « Modifier mon profil ».
- **Disciplines** : cases à cocher regroupées par famille (Sprint : 100 m, 200 m, 400 m ; Haies ;
  Demi-fond ; Fond ; Sauts ; Lancers ; Épreuves combinées ; Marche ; Route). Plusieurs choix,
  dans une ou plusieurs familles. Les familles et les disciplines sont celles de la table
  `disciplines`.
- **Dans son profil** (`/profil`), le joueur modifie lui-même : pseudo, tenue, sexe,
  disciplines, club, et son **e-mail de connexion** (un code est envoyé sur l'ancienne
  adresse et un sur la nouvelle, qui ne remplace l'ancienne qu'une fois les deux codes saisis ;
  l'ancienne reçoit ensuite une alerte, #1278).

## Club

- Le joueur **cherche son club** en tapant quelques lettres (sans accents ni casse) ; la ville
  est affichée pour départager les homonymes.
- **Source** : l'API publique « Recherche d'entreprises » de l'État : associations « clubs de
  sports » (code NAF 93.12Z) encore actives dont le nom évoque l'athlétisme. Le test du
  8 novembre 2026 en a trouvé 2 838 dans 107 départements (la FFA compte un peu plus de 2 000
  clubs). Les sections d'autres sports (handball, pétanque, cyclotourisme, haltérophilie…) sont
  écartées, les noms remis en forme. Import par un workflow GitHub, à la main puis chaque mois.
- La base des clubs de la FFA (athle.fr) interdit la collecte automatique : on ne l'utilise pas.
  Un export officiel (FFA ou ligue) pourra être importé par-dessus plus tard.
- **Club introuvable** : le joueur l'écrit lui-même ; il est enregistré « à valider » et l'admin
  le valide ou le fusionne avec un club existant.

## Ce que voient les autres joueurs

Toucher un pseudo dans un classement ouvre une **fiche minimale** : pseudo, athlète en tenue (avec
son dossard), club et rang. Jamais l'e-mail, ni le sexe, ni les disciplines.

L'animal porté est public ; ce que le joueur a gagné ne l'est pas.

## La tenue (#2579)

Règles validées par le propriétaire le 26 déc. 2026.

- Une tenue : animal (les 7 de `src/domain/band.ts`), motif (uni, bande, écharpe, côtés), couleur du
  maillot (celle du dossard), couleur du motif (les 6 couleurs du dossard), numéro, accessoire
  (rien, bandeau, lunettes, laurier). Les deux couleurs diffèrent, sauf en uni.
- **Gagner un animal** : le lièvre est à tous ; un autre vient avec le premier point dans sa famille
  (`score_events`, les relais n'ont pas d'animal), et reste les saisons suivantes.
  Un animal nouveau est fêté une fois sur le profil (#2586, `badges-et-trophees.md`).
- **Gagner le laurier** : le trophée d'or d'une ligue de pronos (4 joueurs au moins, comme tous les
  podiums de ligue). Une ligue Manager ne compte pas.
- La base ne vérifie que ce qui change : un animal ou un laurier porté reste, même si un résultat
  corrigé reprend le point ou le trophée. Une fois enlevé, il faut l'avoir gagné pour le remettre.
- **Lièvre par défaut**, même pour qui a marqué des points : l'app ne révèle pas à sa place la
  meilleure famille d'un joueur. `my_outfit_unlocks()` ne répond qu'au joueur lui-même.
- Joueurs d'avant la tenue : maillot uni de la couleur de leur dossard, même numéro, sans accessoire.
- Choisir pour le maillot la couleur du motif (ou l'inverse) échange les deux.
- **Page « Ma tenue »** (`/profil/tenue`, #2581) : le numéro et les couleurs ne se choisissent plus
  dans « Pseudo et club ». « Au hasard » ne tire que ce que le joueur possède et garde son numéro.
  Un choix pas enregistré est gardé dans l'onglet du navigateur (`sessionStorage`) : on peut partir
  par n'importe quel chemin, la page le reprend et le dit.

## Classement par famille (#1342)

Décision du 6 déc. 2026 : un classement par **famille de la bande** (les 7 animaux de
`src/domain/band.ts`, les relais n'en ont pas), sur la saison du classement Général, avec
**accord explicite**. L'interrupteur « Apparaître dans le classement de ma famille »
(`player_details.family_ranking`) est **désactivé par défaut** ; il est proposé sur la carte
« Complète ton profil » et dans « Modifier mon profil ». Les autres joueurs ne lisent jamais
`player_details` : deux fonctions (`family_ranking_members`, `family_ranking_counts`) ne rendent
que les identifiants des joueurs d'accord d'une famille et leur nombre par famille, ni le sexe ni
les disciplines exactes. Une famille est classée à partir de 5 joueurs d'accord
(`MIN_FAMILY_PLAYERS`, `src/domain/family-ranking.ts`).

## Mots interdits

Une seule liste (insultes, noms qui feraient officiels, liens) pour les noms de ligues
publiques, les pseudos (inscription et changement) et les clubs saisis à la main. Même règle
dans le code (`src/domain`) et en base.

## Ce que fait l'admin

- **Chercher** un joueur par pseudo ou par e-mail complet (back-office « Joueurs ») ; la recherche
  par e-mail est notée dans l'Historique.
- **Avertir et suspendre** un joueur : voir « Avertir et suspendre ». La suspension se donne depuis
  sa fiche, un joueur à la fois : la liste n'a plus d'action groupée, chaque sanction a son motif.
- **Supprimer** un compte, comme si le joueur le faisait lui-même, avec un motif gardé dans
  l'Historique (`admin_delete_player(joueur, motif)`).
- **Remplacer un pseudo** choquant ou trompeur, avec un avertissement : voir « Signaler un pseudo ».
- Chaque action est notée dans l'Historique.
- Un admin ne peut être ni averti, ni suspendu, ni supprimé depuis le back-office.
- **Demande d'accès RGPD** : l'export des données d'un joueur et la réponse type à lui envoyer
  arrivent avec #1325 (jalon « Sécurité avant lancement ») ; rien ne les fournit aujourd'hui.

### Fiche joueur (#1324)

- `/admin/joueurs/[id]`, trois onglets : Activité, Support, Modération. `admin_player_file()` donne
  ce que la liste n'a pas ; réservée à l'admin, elle ne rend jamais l'adresse e-mail, une adresse IP,
  un appareil, le contenu d'un podium, ni qui a signalé (seulement combien de joueurs).
- **Sans confirmation** pour ce qui s'annule (suspendre, lever) : un bandeau « Annuler » défait la
  ligne de l'Historique. Une fenêtre d'abord pour « Déconnecter partout » ; un motif à choisir, sans
  motif déjà prêt, pour supprimer.
- La recherche de la liste vit dans l'adresse (`?pseudo=`, `?filtre=`) pour la retrouver au retour ;
  une adresse e-mail n'y entre jamais.
- **Type d'appareil** de la dernière connexion : pas affiché (#2661). La connexion se fait côté serveur, donc
  `auth.sessions.user_agent` est celui du serveur, pas celui du joueur ; le garder serait une donnée
  de plus, à écrire dans la politique de confidentialité.
- Dans la liste, « Suspendu » vaut pour toute suspension en cours (`suspended`) ; `blocked` reste la
  suspension sans fin, qui sort des classements.

### Avertir et suspendre (#2380)

- La suspension remplace l'ancien blocage sans fin ni motif (#343) : les comptes bloqués alors sont
  devenus des suspensions sans fin, au motif « Compte bloqué par l'équipe ».
- `admin_warn_player` (motif seul), `admin_suspend_player` (`7_days`, `30_days`, `for_good`) et
  `admin_lift_suspension` ; motif de 1 à 200 caractères, choisi d'un tap parmi les motifs tout prêts
  de la feuille (`messages.adminPlayers.sanction`) ou tapé. Une seule suspension à la fois (FT130) :
  pour l'allonger, on la lève d'abord.
- **Un seul contrôle**, `private.is_suspended()`, qui compare la fin à l'heure de la base à chaque
  écriture : aucune tâche planifiée. Il refuse avec FT014 (`ACCOUNT_BLOCKED` dans l'app), par le
  déclencheur `private.refuse_suspended_player()` posé sur les tables où le joueur écrit. Une
  nouvelle table où un joueur joue, réagit ou signale reçoit ce déclencheur (`refuse_suspended`) ;
  une fonction qui a déjà ses propres contrôles appelle `private.is_suspended()`.
  Une fonction que l'app appelle toute seule ne refuse pas, elle n'écrit rien :
  `publish_my_badge_moments()` rend 0 (#2674), et le badge gagné n'est pas publié après coup. Pas de
  déclencheur sur `league_moments` : le départ d'une ligue, qui reste ouvert, y écrit aussi.
- **Refusé** : pronos et leur comptage en ligue, jokers, ligue créée, rejointe ou retrouvée ;
  Manager (ligue, enchère, brouillon, fin de tour, composition, joker, transfert express,
  invitation, équipe reprise) ; Manager express, pentathlon, Ma sélection ; réactions, idées,
  signalements.
- **Reste ouvert** : lire, se déconnecter, supprimer son compte, son profil et ses rappels, quitter
  une ligue, retirer une réaction, refuser une invitation, gérer une ligue qu'on a créée (les
  autres attendent son mercato), répondre à un sondage, proposer un club.
- **7 ou 30 jours** : points et places restent, les podiums posés avant comptent. **Sans fin** :
  `profiles.blocked_at` suit la suspension, et `private.hidden_from_ranking()` sort le joueur des
  classements de la saison en cours et des suivantes ; les saisons finies avant le gardent. Une
  page de ligue ne montre plus du tout ce joueur, comme avant, saisons finies comprises. Ses cartes
  qui visent un autre joueur sont annulées avant le verrou (#3099, `cartes-joueurs-partis.md`).
- **Motif** : dans `player_sanctions`, lue par le joueur et l'admin seulement (RLS), jamais dans
  `profiles`. Le joueur lit ses sanctions par `my_sanctions()` et ferme le message par
  `mark_my_sanction_read()` ; une suspension en cours reste « non lue », sa fin est à annoncer.
- **À l'écran** (#2387, maquette `boards/2380`) : une seule chose à la fois (`sanctionNotice`,
  `src/domain/sanction.ts`), la suspension en cours, sinon la dernière sanction pas encore fermée ;
  un avertissement plus ancien qu'une suspension n'est plus montré. Carton jaune, carte rouge et
  « Te revoilà en piste » sont sur l'accueil. Une page où l'on joue est enveloppée par
  `withSuspension` (`src/app/suspension.tsx`) : elle montre `SuspensionBanner`, et ce qui joue ou
  écrit aux autres va dans `PlayFieldset`, qui désactive tout. Une action serveur passe ses refus
  par `refusalCode`, qui recharge la page d'un joueur suspendu entre-temps.
- **Annuler** depuis l'Historique : un avertissement ou une suspension annulé est effacé de la
  table, une levée annulée remet la suspension jusqu'à sa fin. L'Historique, lui, ne s'efface pas :
  pas de donnée personnelle dans le motif.

### Signaler un pseudo (#2388)

- Depuis la carte d'un joueur ouverte dans un classement (`withPseudoReports`,
  `src/app/pseudo-reports.tsx`), jamais sur la sienne ni pour un visiteur. Trois motifs, pas de
  texte libre. Le signalement désigne le **pseudo**, pas un identifiant : les classements n'en
  donnent aucun au navigateur (#1544).
- `report_pseudo()` : un signalement par joueur et par pseudo (`pseudo_reports`) ; un pseudo changé
  peut être signalé de nouveau, et les signalements de l'ancien n'attendent plus. Personne ne lit la
  table : l'admin voit combien de joueurs ont signalé et le motif le plus donné, jamais qui.
- **Le même pseudo écrit autrement reste le même** (#2672) : majuscules, accents, espaces et
  séparateurs ne comptent pas (`private.pseudo_key()`). Changer une majuscule ne vide donc pas la
  file ; « Rien à reprocher », « Renommer et avertir » et « Annuler » valent pour toutes ces
  variantes, et un joueur qui en a signalé deux compte une fois. Un pseudo sans lettre ni chiffre
  n'est comparé qu'à lui-même, sans ses espaces.
- **Un pseudo ne se porte pas à deux** (#3031) : l'index unique de `profiles` suit cette même clé.
  « Methodique » est refusé (« déjà pris ») quand « Méthodique » existe, comme « Méthodique_ ». Un
  joueur peut toujours récrire le sien autrement.
- **Aucune sanction automatique**, quel que soit le nombre : des amis pourraient s'unir contre un
  joueur. L'admin les traite dans la file des signalements (ci-dessous).
- « Renommer et avertir » (`admin_replace_pseudo()`) donne « Joueur_ » suivi de chiffres et un
  avertissement avec son motif. L'ancien pseudo reste refusé à ce joueur (FT132), même avec d'autres
  majuscules, accents ou séparateurs ; un autre joueur peut le prendre. « Annuler » rend le pseudo et
  efface l'avertissement, sauf si le joueur en a choisi un autre depuis.

### File des signalements (#1925)

- `/admin/signalements` (maquette `boards/1323`) montre un signalement à la fois, le plus signalé
  d'abord : ligue publique, réaction ou message d'un fil, pseudo. `?joueur=` la limite à un joueur,
  depuis sa fiche. `admin_next_report()` donne combien de joueurs ont signalé, jamais lesquels.
- **Ce qui est proposé** (`reportDecisions`, `src/domain/report-queue.ts`) : jamais sanctionné,
  l'avertissement ; déjà averti ou suspendu, la suspension de 7 jours ; suspendu en ce moment,
  l'avertissement seul. Un pseudo est renommé avec un avertissement ou laissé, sans suspension. Un
  admin n'est jamais sanctionné : sa ligue est renommée, sa réaction masquée, c'est tout.
- `admin_decide_report()` fait tout d'un coup : la ligue devient « Ligue » suivi de quatre chiffres
  ou la réaction est masquée, l'auteur est sanctionné avec un motif tout prêt, les signalements sont
  traités, une seule ligne va dans l'Historique. Un deuxième tap est refusé (FT134) ; les boutons du
  signalement suivant attendent aussi une demi-seconde, sous le doigt.
- **Annuler** (dix secondes à l'écran, puis dans l'Historique) défait le nom ou le masquage, la
  sanction et le traitement ensemble, ou rien si quelque chose a changé depuis (FT070).
- Une ligue signalée peut l'être de nouveau sous son nouveau nom : ses signalements traités quittent
  `league_reports` pour `private.handled_league_reports`, d'où « Annuler » les reprend.
  Classée sans suite, elle ne revient pas dans la file par les mêmes joueurs tant qu'elle garde ce nom
  (`dismissed_name`, #2675) ; un autre joueur peut la signaler. Les signalements traités, depuis la
  file ou la liste des ligues, comptent dans la limite de 20 par 24 h.
- La sanction va à l'**admin actuel de la ligue** : la base ne garde pas qui a choisi le nom. Après
  un changement d'admin, regarder avant d'avertir.

### Compte volé : déconnecter partout (#2381)

- `admin_sign_out_player()` supprime les lignes du joueur dans `auth.sessions` (les jetons de
  renouvellement partent avec) et dans `push_subscriptions`, puis écrit la ligne `sign_out_player`
  de l'Historique : le pseudo, jamais l'adresse ni les appareils. `auth.admin.signOut()` de Supabase
  ne convient pas : elle attend le jeton du joueur. Refusé pour un compte admin (P0002). Ne
  s'annule pas ; le joueur se reconnecte avec un nouveau lien.
- **Ce qui reste ouvert** : un jeton d'accès déjà émis vaut jusqu'à son expiration (`jwt_expiry`,
  une heure au plus). L'app le refuse tout de suite (`getUser` interroge le serveur d'authentification),
  mais un appel direct à l'API peut encore lire et jouer. La fenêtre de confirmation le dit.
- **Ce qui est fermé tout de suite** : renouveler la session et changer d'adresse (le serveur
  d'authentification refuse une session supprimée), supprimer le compte et rallumer des notifications
  (`private.require_live_session()`, 42501 si le `session_id` du jeton n'existe plus). Une nouvelle
  fonction SQL sensible appelle ce contrôle ; son test pgTAP crée la ligne `auth.sessions` et met
  `session_id` dans les claims.
- Le navigateur du joueur garde son abonnement : l'interrupteur « Notifications » demande donc à la
  base si l'appareil y est encore, et s'affiche éteint après une déconnexion.

## Livraison

v0.10 : #344 (mots interdits), #339 (clubs), #340 (inscription), #341 (profil et e-mail),
#342 (fiche minimale), #343 (admin « Joueurs »).
