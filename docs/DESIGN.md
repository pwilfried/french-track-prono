# Design et expérience

## Principes

1. **Mobile d'abord.** On pronostique dans le métro, pas devant un écran 27".
2. **3 taps pour un prono.** Choisir ses 3 athlètes doit prendre moins de 20 secondes.
3. **Le suspense avant tout.** Compte à rebours avant verrouillage, pronos des autres cachés
   puis révélés d'un coup.
4. **Le chambrage est une fonctionnalité.** Réactions dessinées (la tribune), phrases drôles, classement qui bouge.
5. **Récompenser l'audace**, pas seulement les favoris.
6. **Jamais de page vide.** Chaque état vide a un message amusant et une action claire.

## Identité visuelle

Charte tirée du logo FrenchTrack : un bleu profond en dégradé, un rouge vif, du blanc.

**Direction « Jeu »** (validée par le propriétaire le 12 déc. 2026, maquettes dans `boards/<issue>/jeu/`) :
l'app se lit comme un jeu d'athlétisme, inspirée des jeux de fantasy foot pour le rythme, mais avec
ses propres objets : la piste, le dossard, le débardeur, la ligne d'arrivée. Elle remplace le look
« Officiel » écran par écran, à mesure que les issues de refonte sont codées ; la palette FrenchTrack
reste la même.

**Manager** (v0.45, #1440, #1480 à #1485) : tout l'écran Manager suit la direction « Jeu » : accueil, ligue, mercato, alignement, duel, jokers en cartes à collectionner, classement et fin de saison ; v0.50 (#1626 à #1628) : la journée (tuiles de journée avec le résultat de mon duel, mes duels puis « Les autres duels »), mes points, la révélation du tour, la revue du mercato, Mon équipe et la fiche de match sur la surface du jeu. Aucune emoji, aucun « · » ni « → » dans `src/app/manager`, `src/components/manager` et les textes `manager*` (test `src/components/manager/no-emoji.test.ts`) ; couleurs par les jetons, jamais en dur. Les maquettes sont dans `boards/<issue>/` sur la branche `boards`.

- **Fonds** : nuit `#052B5C` pour la page, cartes `#0A3A7A`, barre de navigation `#041F45`, sections
  secondaires (banc, réserve, historique) en `#041F45` avec leur titre en gris bleu `#7E93B8`.
- **Piste** : tartan `#C24A33` à lignes de couloir blanches, ligne d'arrivée en damier blanc et
  `#111214`. Elle porte les moments forts (podium, course du classement, stade du Manager), pas le
  décor de chaque carte.
- **Couleurs à sens unique** : rouge `#E03020` pour l'action principale (ombre portée `#9E1F14`),
  or `#FFC857` pour les points, la moyenne et la sélection active, vert `#2BB673` seulement pour des
  points gagnés, médailles `#E9B949` / `#C9CDD3` / `#B9774A`. Le reste en blanc et bleus neutres
  (`#F8F8F8`, `#B7C6E0`, `#9DB0D0`).
- **Typo** : titres en Barlow Condensed 900 en capitales (titre de page et de section seulement) ;
  chiffres en Barlow Condensed à chiffres tabulaires ; texte et libellés en Inter, en minuscules
  (pas d'étiquettes en capitales).
- **Objets du jeu** : la tête du joueur (**PlayerHead**) pour le joueur, le dossard blanc à numéro noir pour les rangs, les codes et les badges ; les animaux de Ma
  bande pour les disciplines ; les jokers en cartes crème avec bandeau rouge « Joker n/5 » et un
  dessin d'objet d'athlé (témoins croisés, pistolet de départ, tapis de perche, jumelles,
  starting-blocks) ; au Manager, les athlètes en débardeur aux couleurs de leur pays, code pays
  devant le nom.
- **Pas d'emoji dans l'interface** (décision du 12 déc. 2026) : icônes au trait, dessins de Ma bande.
  Les réactions, longtemps l'exception, sont depuis #1728 (16 déc. 2026) six moments de meeting
  dessinés au trait, avec un mot dessous (« La tribune » : Clap, Faux départ, Photo-finish, Record,
  Haie à terre, Sur la ligne ; `ReactionPicto`, `src/components/game/reaction-picto.tsx`) : en
  tribune de deux rangées sous un prono révélé (choix sur un disque or, nuit en clair), sur un
  panneau d'affichage noir pour « tes réactions reçues », en pastilles rondes de 44 px dans le fil
  de la ligue ; le back-office les montre aussi. Maquette : `boards/1728`. Aucun emoji (pas de
  drapeau emoji, pas de 🃏, 👆, ✓ ni 🫠 dans un texte).
- **Briques communes** (#1456) : police Barlow Condensed hébergée dans le projet (graisses 700 à 900,
  paquet `@fontsource/barlow-condensed`, classe `font-game`) ; jetons `--game-*` dans
  `src/app/globals.css`, contrastes vérifiés par `src/app/game-tokens.test.ts` (le gris bleu des
  titres de section seulement sur `#041F45`, le vert des points gagnés en gros chiffres seulement
  sur une carte, un refus en `--game-alert-text`) ; composants de `src/components/game/` : `Bib` (dossard blanc à bande rouge, or pour
  les premiers, nuit cerclée d'or pour le joueur), `Singlet` (débardeur par code CIO, neutre gris
  bleu pour un code inconnu, table `singlet-kits.ts`), `PlayerFigure` (le joueur, #2580 : buste,
  tête ronde ou maillot seul ; têtes de `animal-drawings.tsx`, motifs du `Singlet` ; pas de numéro
  sous 60 px ; accessoires dans `figure-accessories.tsx`), `JokerCard` et ses dessins `JokerArt`
  (les 9 jokers de ligue, `JOKER_ARTS`, chacun le sien : relais, pistolet, tapis, jumelles, starting-blocks, haie cassée, dossard et son reflet, chrono, débardeur bleu blanc rouge, #1748 ; les 8 du Manager, `MANAGER_JOKER_ARTS`) (sous 60 px de large, le bandeau garde « n/5 » seul). Stories « Game/* ».
- **Variante claire** (maquette validée le 13 déc. 2026, `boards/1546`, #1546) : le mode sombre
  garde la nuit ; en mode clair, page crème `#FDFBF5` (comme Accueil), cartes blanches à filet
  `#E0D9C6` (`ring-1 ring-game-line`), tuiles `#F1EDE1`, texte nuit `#052B5C`, texte doux `#4A5A78`.
  Les objets du jeu ne changent pas (`--game-night`, tartan, damier, dossards, or, vert, médailles,
  bouton rouge) ; les surfaces et encres suivent le thème (`--game-page`, `--game-card`,
  `--game-nav`, `--game-inset`, `--game-ink*`…). L'or et le vert en texte passent par
  `--game-gold-text` (`#6E4A08`) et `--game-win-text` (`#0F6E42`) ; les points en or deviennent une
  pastille or à chiffre nuit (`GOLD_POINTS`) ; médailles en texte ou trait : `--game-medal-*-ink`
  (`#B07800`, `#7D848F`, `#A0603A`) ; la ligne du joueur sur `--game-highlight` (`#FFF4D6`).
  Sélecteur « game » : piste `--brand-soft`, vue choisie nuit à texte blanc. Barre du bas crème,
  onglet actif rouge avec un trait rouge. Finale, ligue et Mes pronos suivent aussi le thème
  (#1548) ; filets `--game-edge` / `--game-edge-strong` et tuiles `--game-tile` (blanc translucide en
  sombre), carte joker avec un filet `#E0D9C6` en clair et un anneau nuit autour de l'anneau or.
- Reste valable plus bas sauf contradiction : règles de contraste, points, unités, sélecteurs, icône
  de l'appli.

**Direction « Officiel »** (remplacée peu à peu par la direction « Jeu » ; adoptée par le propriétaire le 7 nov. 2026, proposée dans #185) :
le logo FrenchTrack (`public/brand/frenchtrack.png`, version contour pour les en-têtes bleus)
suivi de l'étiquette rouge « Prono » ; des étiquettes de statut (`ChipStatus`, six tons :
neutre, marque, or, ok, chaud, discret) sur des fonds doux (`--*-soft` / `--*-ink`, contrastes
AA dans les deux thèmes) ; une carte d'épreuve en grille « heure | discipline | statut » ; un
podium officiel en dégradés or, argent, bronze (`--medal-*`). Un visiteur ne voit pas
« À pronostiquer » : seulement le compte à rebours.

| Rôle | Couleur | Usage |
|---|---|---|
| Bleu FrenchTrack | `#084595` | Fond des écrans d'accueil, liens et éléments de marque en mode clair |
| Nuit | `#052B5C` | Départ du dégradé, texte en mode clair, fond du mode sombre |
| Rouge | `#E03020` | Actions principales (texte blanc dessus, contraste 4,55:1) |
| Blanc | `#F8F8F8` | Fond clair, texte sur bleu |
| Or (accent fonctionnel) | `#FFC857` | Victoires, joker, 1re place |
| Vert (accent fonctionnel) | `#2BB673` | Points gagnés, bons pronos |

Règles de contraste (AA) : le rouge `#E03020` n'atteint que 4,3:1 en texte sur blanc. En texte
on utilise `#C42818` (5,4:1) en mode clair et `#FF6B5B` (5:1) en mode sombre. Pas de texte rouge
sur le bleu : le rouge y sert de fond, comme le mot « TRACK » du logo.

- **Mode sombre** dès le départ (les soirs de meeting) : fond nuit `#052B5C`.
- **Typo** : titre sportif en capitales, Bricolage Grotesque (variable, hébergée dans le projet),
  Inter pour le texte. Chiffres tabulaires pour les chronos et classements. La police à chasse
  fixe est réservée aux chiffres (chronos, marques, scores, comptes à rebours) ; les sous-titres
  de page et toute phrase restent dans la police du texte (#706).
- **Points** (#706) : une seule écriture, par les fonctions de `messages.format`
  (`src/app/messages.fr.ts`). « 1 pt / 12 pts » dans les endroits serrés (pastilles, lignes,
  barre « Tu es 1er · 0 pt »), « 1 point / 12 points » dans les phrases (« À 3 points de… »),
  « +9 pts » pour des points gagnés. Jamais de chiffre seul sans unité, sauf dans la colonne des
  points du classement, sous son en-tête « Pts ». Un joueur sans points le voit une seule fois par
  écran : la ligne du classement dit « 0 », sans « Pas encore de points » en plus ; « Mes points »
  vide n'affiche que son message.
- **Unités** (#939) : un nombre et son unité ne se coupent jamais (« 4x100 m », « 12 pts »,
  « 7,05 m ») : espace insécable posé par `keepUnits` (`src/domain/event-label.ts`).
- **Sélecteurs** (#939) : un sélecteur segmenté à une seule option n'est pas affiché (« Général »
  seul pour un visiteur, « Toutes » seul).
- **Formes** : coins très arrondis, ombres douces, motif de couloirs de piste sur le dégradé bleu.
- **Fond piste** (accueil, v0.10, #346) : un virage de piste en traits fins, 8 couloirs numérotés
  (`TrackBackground`), décoratif (`aria-hidden`), sans animation ; opacité 0,14 en sombre, 0,08 en
  clair ; les numéros des couloirs sont encore estompés (opacité 0,4 de plus, #939), car ils passent
  sous le texte. Les cartes posées dessus gardent un fond presque opaque pour la lisibilité.
- **Titre** : « FRENCH TRACK » en blanc, « PRONO » dans une étiquette rouge légèrement inclinée,
  en écho au logo.
- **Icône de l'appli** (décision du propriétaire du 25 déc. 2026, #2601, qui remplace pour
  l'icône celle du 14 nov. 2026, #767) : sur l'écran d'accueil du téléphone, le lièvre en gros
  plan (sa moitié avant), sur un ciel de nuit `#052B5C` et la piste en tartan `#C24A33` à lignes
  blanches, sans texte : le téléphone écrit déjà « FrenchTrack » sous l'icône (`short_name` du
  manifeste, titre Apple ; nom complet « French Track Prono »). Les PNG sont des carrés pleins et
  opaques, le téléphone arrondit les coins. L'icône maskable est dessinée un peu plus petite pour
  garder les oreilles, le bandeau et l'œil dans le cercle central de 80 %. L'aperçu d'un lien
  partagé (`link-preview.png`) garde le lièvre au-dessus de « FRENCH TRACK » sur fond crème
  `#fdfbf5`. L'onglet du navigateur (favicon 32 et 16 px, `favicon.ico`) montre la tête du lièvre
  seule, en traits plus épais. Le lièvre est un dessin original, une seule source :
  `src/components/brand/hare-art.ts`, dessiné par le composant `Hare` (story « Brand/Hare »,
  grand et petit format, tête seule). Les PNG de `public/icons/` et `public/favicon.ico` se
  régénèrent par `node scripts/app-icons.mjs` (lièvre ; `public/brand/frenchtrack-light.png` pour
  l'aperçu). L'en-tête et la page d'accueil gardent le logo FrenchTrack. Une application déjà
  installée peut garder l'ancienne icône (sur iPhone : la supprimer puis l'ajouter à nouveau).

## Écrans de la V1

| Écran | Contenu clé |
|---|---|
| Accueil (joueur connecté, #526) | Salutation ; carte « Ta prochaine action » (finale à pronostiquer la plus proche du verrouillage, sinon ce qui commence d'abord : une finale qui attend ses tours, « Bientôt à pronostiquer » (#3145), ou la prochaine compétition ; premier bloc, #932) ; juste dessous, la carte d'installation tant que l'appli n'est pas installée (voir « Installer l'appli ») ; puis la carte « Le saviez-vous ? » (#766 : un fait, son étiquette, « Un autre », × jusqu'au lendemain ; absente si la banque est vide ou la carte masquée) ; dessous, « Complète ton profil » tant que le profil n'a ni club ni discipline (#540, #801 : une carte compacte, une ligne et « Compléter », qui ouvre par-dessus l'accueil une feuille en deux étapes, style « Jeu » (#1608 : boutons d'action 3D, mention « Visible par les autres joueurs » sous la recherche de club), #889 : « Mon club », la recherche de club et le club imprimé en direct sur le dossard du joueur, puis « Mes épreuves », six animaux de la bande à allumer d'un toucher (nom et famille écrits dessous, coche quand allumé) et « Préciser les épreuves » ; « Retour » et la fermeture gardent la saisie ; « Plus tard » sur les deux étapes ; la confirmation s'affiche dans la feuille ; × « Plus tard » pour 30 jours ; bandeau vert « Ton premier podium est posé ! » au-dessus après le premier prono) ; « Comment ça marche » avant le premier prono (refermable) ; ma ligue (place, écart ou « À égalité de points avec … », #985, trois lignes) ou l'invitation à en créer une ; dernier résultat noté ; « Dans ma communauté » (#673 : la dernière annonce FrenchTrack hors épisode, le dernier défi « Battez FrenchTrack » calculé (#877 : épreuve, part des joueurs qui l'ont battu, mon verdict ; la carte mène à l'épreuve), le sondage ouvert, les trois derniers moments de mes ligues avec le nom de la ligue, « Tout voir » vers `/communaute`) ; French Track Manager ; bloc FrenchTrack (podcast avec le dernier épisode annoncé par l'admin, #896, réseaux). Un bloc vide ne s'affiche pas. Dès 1024 px, deux colonnes (#990) : de la salutation à ma ligue à gauche, le reste à droite ; en dessous, la même suite sur une colonne |
| Connexion (`/connexion`, #1607) | Direction « Jeu » (`game-surface`). Étape e-mail : bande de piste (tartan, lignes de couloir, ligne d'arrivée, dossard « ??? » et « Ton dossard t'attend »), titre « Entre dans le jeu », champ e-mail de 52 px avec son indice, bouton d'action 3D, liste des atouts ; un rappel de l'épreuve d'origine au-dessus si le visiteur en vient. Étape code : « Étape 2 sur 2 », l'adresse en gras, le code à 6 chiffres saisi sur un grand dossard, puis « Me connecter » et l'astuce du lien ; plus de bouton « Coller le code » (supprimé en #1607, le champ garde `autocomplete="one-time-code"`). Mêmes champs, actions et erreurs qu'avant |
| Compétitions (onglet, #546, #659) | Rail « Compétitions · Mes pronos » (joueur connecté, pastille rouge des finales sans podium qui ferment dans les 24 h, #1347, #1445) ; Libellé « Compétition » puis bouton-carte (pavé date, nom en `h1`, ville, dates, nombre d'épreuves, « Changer ») qui ouvre la feuille « Choisir une compétition » (recherche, Toutes / Internationales / France, « Dans mes ligues » puis par mois, puis « Terminées ») ; barre des jours (`?jour=`, tuiles au style Jeu, jour affiché en or, « fini » en vert, pastille rouge pour aujourd'hui, #1614) ; trois tuiles (à pronostiquer ce jour, podiums posés « 9/14 », points gagnés en pastille or ; plus de police chasse fixe) ; sélecteur segmenté « À faire » (par défaut s'il reste à faire), « Posés », « Terminées » (si le jour a des épreuves finies), « Toutes » ; sessions Matin / Après-midi / Soir en Barlow Condensed avec leur nombre d'épreuves ; carte d'épreuve : « Jouer » et « Ferme dans … » (cerclée de rouge sous une heure), podium en pastilles 1-2-3 or / argent / bronze et « Posé » en vert, cadenas au trait, « Phare » en pastille or. Sans programme : « Le programme n'est pas encore publié », jours avant le début, « Me prévenir à la publication ». Un visiteur n'a ni le bandeau ni les filtres « À faire » et « Posés » |
| Footer, Transfert express, fil et « À jouer » sans ligue (v0.54) | Pied de page en direction « Jeu » (#1847) : damier d'arrivée, marque, bouton podcast, comptes FrenchTrack, « Une idée pour l'app ? » et liens légaux, bleu nuit en clair comme en sombre. Transfert express (#1844) : feuille à deux cases toujours en haut (« 1. tu libères », « 2. tu signes »), l'équipe puis les libres de la famille en lignes avec dossard et prix, barre fixe « Signer le transfert » ; les athlètes hors budget ou hors quota sont grisés. Fil de ligue (#1846, #1848) : badges regroupés par jour, « Voir les n badges » / « Réduire », mots de réaction sous chaque moment. « À jouer » hors ligue (#1842) : les pronos libres sont facultatifs (« Pronos libres », « Créer ma ligue »), sans compte à rebours de podiums à faire. Aucun emoji dans le back-office, les notifications et la base (#1851, `no-emoji.test.ts`) |
| Mes pronos (#1347, #1445) | Direction « Jeu », fond nuit. Même rail, sans titre visible ; puces légères « À jouer · n », « Posés · n », « Corrigés » (36 px, cible 44 px ; active : or, texte nuit ; sinon contour blanc 22 %). À jouer : carte de la prochaine soirée (dégradé bleu, coins 22 px, anneau or « posés / total », surtitre or « CE SOIR · COMPÉTITION », « n podiums à faire » ou « Tout est posé », « Première fermeture dans … », bouton rouge « Faire mes n podiums → », une ligne ≥ 52 px par finale : animal 40 px, épreuve, « Finale HH:MM · ferme dans … », étiquette « À faire » or, rouge sous 1 h, ou « Posé » vert) ; « Plus tard » : une carte repliable par compétition (dates, pastille or « n finales »), deux puis « n autres compétitions » ; pied « n finales ouvertes en tout ». Posés : par soirée, carte compacte (animal 32 px, épreuve, « Modifier »), trois pastilles or / argent / bronze, joker et « modifiable jusqu'à HH:MM ». Corrigés : liste « Compétition », par soirée avec le total en vert, une ligne par épreuve (animal 36 px, marques dessinées, raison, points en pastille verte ou grise) ; « Plus récents » / « Plus anciens ». Aucune emoji |
| Épreuve | Liste de départ (par meilleure marque de la saison, et c'est écrit, #939), **podium à composer** (glisser-déposer ou taps), verrou ; dès 1024 px, la liste de départ à côté du podium (#990) ; sous le podium, un seul bloc « 🃏 Sors tes jokers » (#1068, #1090, #1121) : le classement général (toujours, sans joker), puis une carte par ligue avec son interrupteur (💤 / 👟) ; ligue éteinte : aucune carte ; ligue allumée : sa main de jokers en cartes (**JokerHand**, toucher pour poser, toucher encore pour reprendre) ; éteindre une ligue où une carte est posée demande confirmation et rend la carte ; l'Espion demande confirmation, reste une fois joué et montre la tendance de la ligue ; sur un défi, la carte « Battez FrenchTrack » (#674 : « posé, dévoilé au verrouillage », puis les deux podiums, le verdict, la part des joueurs qui l'ont battu, « Partager ») |
| Page d'une compétition (#2103) | Direction « Jeu » : état, nom, grand compte à rebours vers la première finale sans podium, bouton d'action, « Pour tout le championnat » (cartes Ma sélection puis Pentathlon), prochaines finales, ma place ; terminée : ma place et mes points d'abord, puis les dernières finales. Maquette : `boards/2103` |
| Pentathlon (#1833, #2341) | Cinq couloirs en haut, une question à la fois en grandes tuiles, puis les cinq réponses ensemble ; après le verrou, l'état de chaque question, les points, les trois premiers et ma place. Maquette : `boards/1833` |
| Ma sélection (#2098, #2343, #2344) | Les maillots sur la piste, le compte et ce qui manque (collés en haut), la liste des Français ; puis l'annonce, puis le bilan (part des points de la France) et le classement, filtré par ligue. Maquette : `boards/2098` |
| Résultat d'épreuve | Podium officiel vs mon prono, points gagnés, confettis si podium parfait ; code pays de chaque athlète en pastille sur le podium officiel, comme partout (#948, #1754) ; podiums révélés ouverts sur ma première ligue (#984) ; une ligue montre tous ses podiums, classés par points une fois le résultat publié, chacun dépliable sur le détail de ses points (**ScoredPredictionCard**, #1155) ; « Tous les joueurs » ne montre que des stats : consensus, puis, après le résultat, « Ta place sur cette finale », la répartition des points (**PointsStats**) et les 3 meilleurs pronos (#1155) |
| Ligue | Onglets **Classement** · **Membres** · **Fil** (#671 : moments groupés « Ce soir · <compétition> », « Hier », puis par jour ; sous chaque moment, les six réactions dessinées de « La tribune » (#1728), cinq messages prédéfinis et « Signaler », #672 ; même onglet « Fil » sur une ligue Manager, #875) ; derniers pronos révélés, réactions dessinées ; tant que le joueur y est seul, **InviteBanner** à la place du classement ; un membre parti ou retiré garde sa place, ses points et une mention « a quitté la ligue » ou « retiré de la ligue » sous son pseudo (#1257) ; dans « Découvrir », une ligue déjà lancée porte « Déjà lancée » (sans emoji, #1751) avec ses épreuves jouées et la prochaine (#1256); l'onglet Classement résume les épreuves de la ligue (à jouer, à venir, terminées, prochaine finale) au lieu de les lister toutes (#1871) |
| Ligue, fil, membres et saison (#1624) | Direction « Jeu », sans emoji (réactions dessinées depuis #1728). Fil : titre « Les moments de la ligue », sections en capitales Barlow, cartes `game-card`, étiquette or, rouge ou verte, tête du joueur. Membres : carte « Inviter » (code sur un dossard blanc à bandeau rouge, « Copier le code » en contour, « Partager » rouge, « Changer le code » souligné), « Les joueurs » (tête, pseudo, étiquette or « Créateur », croix de retrait, membre parti grisé), « Actions ». Bas du classement : saison en pastilles or, « Compétitions de la ligue » en liste à chevrons, « Nouvelle saison », « Ligue terminée » au damier, « Clôturer la ligue » en contour d'alerte. Maquette : `boards/1624` |
| Accueil Manager (onglet, #606, #774) | Titre et accroche ; « Créer une ligue Manager » et « Rejoindre avec un code » côte à côte en haut ; « Mes ligues Manager », une carte compacte par ligue (nom, phase : mercato · tour N, saison · journée N sur M ou terminée, ma place, la prochaine échéance : fin du tour ou verrou d'alignement, et une pastille rouge « Enchères à faire » ou « Alignement à valider ») ; puis « Comment ça marche ? » et les ligues publiques. Une carte ouvre la page de la ligue, même avec une seule ligue. Sans ligue : la présentation en trois écrans par-dessus à la première visite (#802), puis le mode en une ligne, « Créer ou rejoindre une ligue » et « Le déroulé de la saison ». Un visiteur voit à la place ce que l'onglet contient (**VisitorTeaser**, #934) |
| Page d'une ligue Manager (#419, #774) | En-tête : « ‹ French Track Manager » (retour à la liste), nom, phase · participants · type ; bloc bleu nuit « Ma saison » (phase, place, points V · N · D, différence, prochaine confrontation avec les têtes, l'action du moment) ; état du mercato (« Tour N en cours jusqu'au … (heure de Paris). », puis « Mercato terminé. » après son dernier tour, #925) ; « Écrans de la ligue », une navigation de vrais liens vers ce qu'elle contient (catalogue, Mon équipe, Mon alignement, La journée, Classement, Mes derniers points, #926) ; calendrier (chaque tour « terminé », « en cours » ou à venir), participants, règles. Style « Jeu » (#1774) : « Écrans de la ligue » en tuiles de deux par ligne (pastille ronde avec une icône au trait, libellé sur deux lignes au plus, cible ≥ 56 px), tout en jetons `game-*` (plus de `bg-secondary` ni de `text-muted-foreground` sur cet écran) ; mon rang dans les participants : fond tuile, anneau or et tête cerclée d'or. Pas de place dans « Ma saison » avant que la 1re journée soit notée (#936). Le catalogue et les écrans de la ligue reviennent à elle par un lien à son nom (« ‹ <ligue> », #987) |
| Ligues (#662, #1616) | Titre « LIGUES » en Barlow Condensed ; « Créer une ligue » (rouge, relief 3D) et « J'ai un code » (contour) ; sélecteur **Mes ligues 6** / **Découvrir** (`?onglet=decouvrir`, style Jeu, chiffre en Barlow). Mes ligues : cartes résumées (**LeagueCard**) : nom en capitales, étiquette « Privée » (cadenas) / « Publique » (globe) en contour, animaux des familles, rang sur un dossard (bande or pour le 1er) et « sur N » ou « Pas encore classé », trois tuiles (mes points en pastille or, joueurs « 10/50 », épreuves jouées « 5/38 »), puis « En cours » (point rouge) ou « Prochaine : … » (sinon le résumé des compétitions). Découvrir : tant que le joueur n'en est pas membre, la ligue officielle (**OfficialLeague**, #553, #1327) en carte nuit cerclée d'or avec le logo FrenchTrack, « Officielle » (or), « Épinglée » (contour), le nombre de membres et « Rejoindre » ; puis « Autres ligues publiques » (**DiscoverLeagues**) : recherche par nom, puces de famille avec animal (**FilterChips**), tri, une **PublicLeagueRow** par ligue (animal, nom, familles, jauge or des places, « Rejoindre », drapeau « Signaler » de 44 px). Une fois membre, la ligue officielle rejoint Mes ligues avec l'étiquette « Officielle ». Un visiteur voit à la place ce que l'onglet contient (**VisitorTeaser**, #934) |
| Classement général | Top de la communauté, ma progression ; lien vers `/classement/frenchtrack` (#674 : « Qui bat FrenchTrack le plus souvent ? », victoires puis points, pseudo et tête du joueur) |
| Communauté (`/communaute`, #673) | Tout le bloc « Dans ma communauté » : annonces, défis « Battez FrenchTrack » calculés, sondages (vote puis parts en pourcentages), moments de mes ligues avec le nom de la ligue ; direction « Jeu » (#1808) : cartes `game-card`, sans emoji, réactions dessinées sous les moments |
| Profil (#1138) | Vitrine : célébrations (lièvre, badges, trophées, animal gagné, une fois), puis la **athlète sur la piste** (**TrackHero**, #2582 : buste devant les tribunes, titre et « Réglages » posés dessus), la **carte athlète** (**AthleteCard** : pseudo, famille, club validé, tuiles points et place de la saison, « Changer de tenue » et « Partager ma carte » ; pour un nouveau joueur, la règle du lièvre et « Changer de tenue » seul, puis **ProfileStart** avec le premier prono, #799), puis un rail de trois onglets dans l'URL (`?vue=`) : **Saison** (par défaut : tuiles, courbe cumulée avec axes, un point par épreuve dont le détail s'ouvre dessous, #1279, derniers pronos, classement des clubs), **Badges** (grille et progression, « C'est quoi ? » ouvre la feuille « L'animal et les badges », #940), **Vitrine** (trophées, une étagère par saison, et palmarès Manager) ; « Réglages » mène à `/profil/reglages` |
| Réglages (`/profil/reglages`, #1137) | Trois blocs : **Compte** (pseudo, tenue, club, e-mail privé, « Se déconnecter », « Supprimer mon compte »), **Notifications** (ce téléphone, « Mes rappels » avec son résumé), **Appli** (installer, règles du jeu). Chaque sous-page (`/profil/modifier`, `/profil/email`, `/profil/rappels`, `/profil/supprimer`) ramène ici avec « Retour » |
| Back-office (toi) | Tableau de bord (choses à faire, préparation), compétitions (filtres portée, lieu, niveau, statut, #647) et épreuves, une feuille de résultats par épreuve qui calcule tout (collage du tableau World Athletics, #665, #666), listes des clubs, joueurs et ligues et file des signalements (un à la fois, sanction proposée, « Annuler », #1925), « Communauté » (annonces et sondages, #673), « Le saviez-vous ? » (faits et carte, #766), défi FrenchTrack d'une épreuve (#674) |

## Installer l'appli (v0.75)

- **Page `/installer`** (#2596) : publique, plein écran, « Retour », l'image du téléphone, puis le
  contenu qui correspond à l'appareil : les trois gestes de Safari sur iPhone ; ailleurs, le bouton
  « Installer » du navigateur ou, s'il n'en propose pas, les gestes écrits ; depuis le navigateur
  d'une autre appli (Instagram…), comment l'ouvrir dans le sien et « Copier le lien » ; depuis
  l'écran d'accueil, « rien d'autre à faire ». Les gestes ne sont écrits que là
  (`messages.install.page`) : partout ailleurs, un bouton ou un lien y mène. Maquette :
  `boards/2596`.
- **Propositions** (#2597) : la carte de l'accueil, la feuille après un premier podium (une fois
  par appareil) et la carte de « Mes rappels » sur iPhone, où les rappels exigent l'appli. Une seule
  proposition par visite (onglet) ; aucune depuis l'écran d'accueil ni après « C'est déjà fait ».
  Après « Plus tard » ou la croix (carte ou feuille), la carte de l'accueil revient 14 jours plus
  tard, trois fois au plus. La ligne « Installer l'appli » des réglages reste tant que l'appli
  n'est pas ouverte depuis l'écran d'accueil.

## E-mails (#2598)

Direction « Jeu », dessinée par `scripts/email-templates.mjs` : les quatre modèles Supabase
(connexion, première connexion, changement d'adresse, adresse changée) et l'e-mail des comptes
inactifs. Tableaux et styles en ligne, images PNG servies par le site (`public/brand/email/`), ni
police web ni lien suivi ; fond sombre sur un téléphone en mode sombre quand la messagerie le
permet. Le code vient avant le bouton et n'apparaît ni dans le sujet ni dans l'aperçu. Seuls les
deux e-mails de connexion invitent à installer l'appli, vers `/installer`. Maquette : `boards/2596`.

## Composants clés

- **PodiumPicker** : trois marches (or, argent, bronze) au-dessus de la liste de départ ; on
  touche les athlètes dans l'ordre 1er, 2e, 3e, un appui sur un athlète placé le retire, un appui
  sur une marche la sélectionne (pas de glisser-déposer). Sert aussi à la saisie des résultats.
  Sélection lisible (#698) : la marche à remplir a un anneau plein de 3 px en `--accent-text`
  (≥ 3:1 sur la page et la carte, clair et sombre) ; un athlète placé a une bordure de 2 px
  `--accent-text`, un fond `--primary-soft` et son numéro de marche. Le focus clavier est un
  contour `--ring` (bleu en clair, or en sombre), distinct de la sélection. « Règles » ouvre les
  règles dans une feuille du bas par-dessus l'épreuve (#703), avec « Toutes les règles » vers
  `/regles` ; le lien reste une page sans JavaScript. Le podium en cours est gardé dans l'onglet
  (`sessionStorage`, #699) : après la fiche d'un athlète, « Retour » ramène au podium tel qu'il
  était ; il est oublié une fois enregistré ou l'épreuve verrouillée.
- **Bouton « Enregistrer mon podium »** (#700) : inactif tant que le podium n'est pas complet ;
  pendant l'envoi, inactif avec une roue (masquée si `prefers-reduced-motion`) et
  « Enregistrement… » ; une fois enregistré, fond `--success-soft`, texte `--success-ink`, anneau
  vert et « ✓ Podium enregistré », jusqu'au prochain changement du podium ou des perfs.
- **Bandeau au-dessus du podium** (#2964) : vert « Podium enregistré… » seulement si le podium et les
  perfs montrés sont ceux en base ; sinon or, « Changement pas encore enregistré », avec le bouton à
  toucher (et « Complète ton podium » s'il manque un athlète).
- **Notification en haut de l'écran** (#700) : après un enregistrement, une pastille fixe en haut,
  visible quelle que soit la position dans la page (sous la zone sûre du téléphone), disparaît
  après 5 s. Vert doux « ✓ Podium enregistré » (`role="status"`) ou rouge plein avec le message
  d'erreur, hors ligne compris (`role="alert"`). Rendue hors de `main` : l'erreur du podium reste
  la seule alerte du contenu.
- **Boutons d'envoi** (`SubmitButton`, #712) : tout formulaire joueur se verrouille pendant
  l'envoi ; le bouton touché se désactive et dit ce qu'il fait (« Enregistrement en cours… »,
  « Déconnexion en cours… »), les autres sont seulement inactifs ; un double tap n'envoie qu'une
  fois. Un formulaire qui mène à une autre page reste en attente jusqu'à son chargement.
- **Boutons** (`buttonVariants`, #701) : un libellé long passe à la ligne, centré, dans un bouton
  qui grandit (44 px au moins) ; jamais de texte qui déborde de 320 à 390 px. Deux boutons aux
  libellés longs s'empilent plutôt que de se serrer côte à côte.
- **CountdownBadge** : « Verrouillage dans 12 min », neutre, puis orange dès 1 h et rouge dès
  10 min (jetons `--countdown-*` dans `globals.css`, contrastes AA), « 🔒 Verrouillé » ensuite ;
  rien ne clignote.
- **LockBanner** (page d'une épreuve) : « Verrouillage dans 22:18:33 », neutre (`--muted`) au-delà
  d'une heure, rouge dans la dernière heure (#989, `lockAlert`), « 🔒 Verrouillé » ensuite.
- **EventCard** (#546, #800) : l'heure de Paris au-dessus de l'animal de la famille (petit,
  décoratif ; le lièvre pour un relais ou une famille inconnue, `animalOrHare`, le même en tête de
  la page de l'épreuve), le nom avec le genre (« 100 m femmes »), une ligne dessous, un statut à
  droite. À venir sans prono : le temps restant (`LockLine`, rouge dès 1 h ; au-delà de 24 h,
  « Verrouille le <jour> à <heure> ») et « + Prono » ; avec prono : mon podium en noms courts
  et « modifiable », « ✓ Posé » à droite. Terminée : fond atténué, le vainqueur, mon résultat
  (« 2 athlètes bien placées », « Podium parfait ! ») et mes points en pastille verte ; sans prono, « Pas joué » et rien à droite, jamais de tiret seul
  (#707). Le lien est nommé par l'épreuve puis par son statut (#517). Dates d'une compétition :
  mois et année écrits une fois (« 11–13 sept. 2026 », « 30 sept. – 2 oct. 2026 »).
- **DayProgress** (#659, #1614) : trois tuiles, les épreuves à pronostiquer du jour affiché, les podiums
  posés sur toute la compétition et les points gagnés.
- **Sélecteurs segmentés** (#708, style Jeu #1473) : vues (`ViewTabs`), filtres de l'onglet
  Compétitions (`EventFilters`, un segment par filtre avec son nombre) et portées des feuilles du
  bas partagent la même piste (`segmentedTrack`) et la même surface (`segmentSurface`,
  `src/components/ui/view-tabs.tsx`) : piste aux coins de 12 px, bleu carte la nuit
  (`--game-card`), bleu doux en clair (`--brand-soft`) ; segment choisi plein et en gras (blanc,
  texte nuit, la nuit ; nuit, texte blanc, en clair), les autres en encre douce ; 44 px de haut
  (les maquettes disent 40). Un onglet peut porter une pastille rouge de compte (« Pronos 2 »),
  chiffre en Barlow Condensed, lue « 2 à faire ». Contrastes vérifiés dans
  `src/components/ui/segmented-contrast.test.ts`.
- **FilterChips** (#1473, `src/components/ui/filter-chips.tsx`) : les puces de filtre partagées
  par l'app et le back-office. Active en or, texte nuit, en gras ; les autres en contour (blanc
  22 % la nuit) ; le nombre suit le libellé sans « · », en Barlow Condensed. Liens avec
  `aria-current` quand le filtre vit dans l'URL, sinon boutons avec `aria-pressed` ; la rangée
  défile de côté plutôt que de couper un libellé à 320 px. Aucune emoji.
- **AthleteChip** : code pays dans une pastille, nom, record de saison.
- **CountryFlag** (#948, #1754) : le pays d'un athlète s'écrit d'une seule façon partout (podium à
  composer, podium officiel, défi, catalogue, back-office) : son code CIO en capitales dans une
  petite pastille (`src/components/athletes/country-flag.tsx`), jamais un drapeau emoji (décision
  du 12 déc. 2026, #1472). Le nom du composant est resté ; il n'y a plus de table de drapeaux.
- **VisitorTeaser** (#934) : sur les onglets Ligues et Manager d'un visiteur, une phrase sur ce
  qu'il y trouve, un exemple marqué « Exemple » (un mini-classement de ligue, une confrontation
  Manager) et « Se connecter ».
- **AthleteSheet** (fiche athlète, #679) : initiales dans un rond (jamais de photo), pays,
  disciplines ; prix Manager ; un bloc par discipline avec PB et SB de la saison, lieu et date
  quand on les connaît ; chaque marque une seule fois (un SB égal au PB n'est pas répété, #938) ;
  la source sous la marque, jamais « à vérifier » (décision du propriétaire du 25 déc. 2026, #2500).
  Records seulement, pas de résultats.
- **ScoredPredictionCard** (#1155) : un prono révélé et noté : rang (🥇🥈🥉 puis « 4e »), tête du joueur,
  pseudo, joker joué, ses trois choix en pastilles (✅ bonne place, 🔄 sur le podium mal placé,
  ✖ hors podium), total et « Détail ▾ » ; la toucher déplie une ligne par raison, le sous-total et
  le joker s'il en change le compte, puis le total. Une seule ouverte à la fois, la mienne ouverte
  d'abord, fond jaune pâle et bordure dorée. **NoPredictionCard** : un membre sans prono, en bas,
  en pointillés gris, « 🦗 Pas de prono ».
- **PointsStats** (#1155) : retirée en v0.43 (#1453) ; la page du résultat d'une finale montre ces chiffres dans ses quatre blocs.
- **LatestResult** (#1155) : en haut d'une ligue, carte bleu nuit « Dernier résultat » sur sa
  dernière finale terminée : premier de la ligue, ma place (tuile jaune), podiums parfaits (icônes
  de `src/components/game/icons.tsx`, sans emoji, #1751), bouton « Voir les pronos de la ligue ».
- **ConsensusBlock** (#680) : « Ce qu'ont pronostiqué les joueurs », au-dessus des podiums révélés
  et filtré par les mêmes onglets ; par place, les athlètes choisis et leur pourcentage, mon choix
  surligné ; la part des joueurs qui ont mon podium, mon choix le plus original et, après le
  résultat, la part de podiums parfaits.
- **PointsToast** : « +9 pts, vainqueur du 100 m trouvé ! » avec petite animation.
- **Bib** (dossard, #537, `src/components/game/bib.tsx`) : un numéro seul sur papier blanc à bande
  rouge (or pour les premiers, nuit cerclée d'or pour soi), en trois tailles ; il ne porte qu'un
  rang, des points ou un tour, et le numéro d'un joueur au back-office, avec sa couleur en bandeau
  du haut. Il n'est plus l'avatar : à côté d'un pseudo (fils, pronos révélés, duels et équipes
  Manager, membres, photo-finish, relais, cartons), c'est la tête du joueur, **PlayerHead** (#2585),
  cerclée d'or pour soi ; un athlète garde le débardeur de son pays, sans tête
  (`bib-usage.test.ts` liste les dossards restants). Le numéro (0 à 999) s'imprime aussi sur le
  buste de **PlayerFigure** à partir de 60 px de large.
- **Couleurs d'un joueur** : six, fixes dans les deux thèmes (bleu, rouge, or, vert, blanc, nuit ;
  jetons `--game-*`), pour le maillot et pour son motif.
- **Ma tenue** (`/profil/tenue`, #2581, **OutfitEditor**) : l'athlète en grand, « Au hasard », quatre
  onglets (Maillot : motif et couleurs ; Animal ; Numéro ; Accessoire), ce qui reste à gagner
  verrouillé avec la façon de le gagner ; barre fixe avec la tête « Vu au classement » et
  « Enregistrer ».
- **La bande** (#768) : un composant `Animal` (`src/components/band/animal.tsx`) pour le lièvre,
  mascotte, et les six animaux de famille (guépard, impala, kangourou, chat, ours, renard), plus
  le « ? » gris de ce qui reste à gagner ; un médaillon rond aux couleurs fixes dans les deux
  thèmes, décoratif (le nom de l'animal est écrit à côté). Les dessins vivent seuls dans `animal-drawings.tsx` : les dessins définitifs y
  remplacent les croquis sans toucher au code. L'animal du joueur est la famille où il a marqué le
  plus de points de la saison (égalité : les points les plus récents, `src/domain/band.ts`) ; les
  relais ne comptent pour aucun animal. L'animal **porté**, lui, se gagne et se choisit (#2579) :
  au premier point dans une famille, l'écran **AnimalUnlock** (#2586, maquette
  `boards/2580/Debloque`) le fête une fois, en plein écran à la visite du profil : l'athlète avec
  le nouvel animal, « Le kangourou est à toi », l'épreuve qui l'a donné, « Le porter » ou
  « Garder » l'actuel ; plusieurs animaux gagnés tiennent sur ce seul écran, où l'on choisit
  lequel porter.
- **Carte de saison** (image à partager, `/profil/carte`, #900, #2587) : 1080 × 1920 ; de haut en
  bas : marque et saison, l'athlète du joueur en tenue (avec son dossard) dans un cadre aux couleurs
  de son animal, l'animal et sa famille (« GUÉPARD, SPRINT » ; « Mascotte » pour un lièvre sans
  points dans sa famille), le pseudo, les points en très grand et le rang, le meilleur coup, la
  phrase d'appel, une bande de piste. Cadres dans `SEASON_CARD_PALETTE`
  (`src/components/band/season-card-palette.ts`).
- **Athlète sur les cartes de partage** (#2587, `src/app/profil/share-figure.tsx`), saison et
  soirée (à droite du titre) : le buste de `PlayerFigure` en couleurs fixes, sur le bleu clair
  `#BCD0EE`, entouré d'un contour nuit (contraste AA testé) pour que chaque animal et chaque
  couleur de maillot se détache.
- **Dossard** (badge, #768) : carte blanche à deux épingles, bande du niveau en haut (dégradés or,
  argent, bronze), l'animal de la discipline en grand, le numéro et le nom en bas ; grisé avec le
  « ? » tant qu'il est à débloquer.
- **Statuette** (trophée, #768, dessinée en SVG depuis #856) : une forme coulée en or, argent ou
  bronze sur un socle en bois et sa plaque gravée (ligue, saison, place). La forme est l'animal de
  la ligue (le lièvre pour une ligue Manager sans animal), une couronne de laurier pour le
  classement général (« 1er », « Top 3 » ou « Top 10 » au centre), ou le dessin de l'exploit :
  chrono (Chrono figé), record (Record de ligue), témoin (Témoin d'or), toujours en or. Aucun
  emoji. Une place vide de la vitrine montre la même forme en gris et ce qu'il faut pour la
  gagner.
- **TrophyShowcase** (vitrine, #822) : une étagère par saison, la plus récente en haut, une
  statuette par trophée avec son nom (« Guépard d'or », « Chrono figé ») et où il a été gagné ;
  vide, elle dit comment gagner le premier. Un trophée nouveau y porte « Nouveau ✨ » jusqu'à ce
  qu'il soit vu.
- **TrophyCelebration** (#1135) : plein écran (dialogue, fond bleu nuit, confettis or, rouge et
  blanc qui s'arrêtent avec le mouvement réduit) à la première visite du profil après une
  attribution ; un trophée par écran, dans l'ordre de l'étagère : statuette qui apparaît, la
  raison (« 1er de Ma Ligue »), une phrase d'encouragement, compteur et pastilles d'étape ; « Suivant »,
  puis « Poser dans ma vitrine » ; « Plus tard » ou Échap ferment aussi. Fermer enregistre les
  trophées comme vus : elle ne revient pas. Distincte de **BadgeCelebration** (bandeau en haut
  du profil, un seul bloc pour tous les niveaux) : formes et durées de vie différentes, rien à
  factoriser.
- **Leaderboard** et **RankingRow** (#551, #661) : place, tête du joueur (#2584), pseudo, ▲ n vert / ▼ n rouge
  (« – » sinon ; lu « gagne n places »), points (chiffre seul sous l'en-tête « Pts », lu « 12 points ») ; dans l'onglet Classement, l'évolution compare au
  classement d'avant la dernière compétition terminée de la portée, ailleurs à la veille ; ex æquo signalés, ma ligne surlignée (cible `#moi` du lien « Autour de
  moi »), raison du départage sous le pseudo, pas de badge de série. Le classement général se lit
  par pages de 50 (#1854) : la page, « · · · N joueurs · · · », puis le joueur et deux voisins de
  chaque côté ; sous la liste, « Précédents » et « Voir plus » autour de « 1–50 sur 1 000 »
  (**RankingPages**). Le podium n'est que sur la première page.
- **Podium** (#551, #1131, #1488, direction « Jeu ») : les trois premiers sur des marches 2-1-3 de
  hauteurs différentes (or, argent, bronze), le buste du joueur dessus (#2584), rang, pseudo sur deux lignes au plus et points,
  sans emoji ; mon pseudo est marqué ; toucher un joueur ouvre sa fiche sous le podium ; lu dans l'ordre 1-2-3 ; absent tant que
  personne n'a de points. La liste (« Général ») ou la course (« Ligues ») commence au 4e.
- **Course du classement** (`RankingRace`, #1488) : dans « Ligues » et « Ce soir » (direction « Jeu »),
  une piste tartan avec un couloir par joueur : rang à gauche (or, argent, bronze pour le podium),
  la tête du joueur d'autant plus à droite qu'il a de points, les points à droite de la ligne d'arrivée en damier
  (« +24 » le soir), couloir bleu nuit et points or pour le joueur (#2584), « Lanterne rouge » sur le dernier d'une ligue ; au-delà de 15 joueurs,
  le podium, le joueur et ses voisins, le dernier, et un bouton « tout le monde ». Dans le HTML, `RankingItem`
  n'écrit jamais l'id du joueur (id React, #1487). Les onglets, la place (`MyPlaceCard`, dossard) et les cartes
  club et visiteur de « Général » suivent le même style. L'ancienne description de l'onglet
  ci-dessous garde ses emoji tant que l'écran n'a pas été revu : la direction « Jeu » n'en met aucun.
- **Onglet Classement** (#551, #661, #1131) : titre « 🏆 Classement » ; onglets en pastilles dans un
  rail (`ViewTabs`, l'actif plein) « 👥 Ligues » (ouvert par défaut), « 🌙 Ce soir »,
  « 🌍 Général » ; dessous,
  dans « Ligues » et « Ce soir », un seul bouton pleine largeur (`LeagueSelector`, #1385, #1435 : 🏆, nom, « n joueurs · Toute la saison », « Changer ▾ ») qui ouvre une feuille « Mes ligues · n » (une ligne par ligue avec ma place, la ligue affichée encadrée en bleu, dans « Ce soir » « 🌍 Tous les joueurs » en dernier, « ＋ Créer ou rejoindre une ligue » ; la ligue choisie est la même dans les deux vues et retenue sur l'appareil) ; sans ligue, la puce « ＋ Créer ou rejoindre » ; dans « Général », des puces qui passent à la ligne (`ScopeChips`) : « 🌍 Tous », mes familles cochées, « 🏟️ Clubs », « ＋ Autre famille » (feuille), puis « 🏟️ Une compétition ▾ » (`CompetitionSheet`, #1435) qui ouvre la feuille des compétitions de la saison, la plus récente en haut, et prend le nom de la compétition choisie (les années de la saison vont de la première compétition à la dernière déjà
  commencée, jamais une compétition lointaine « 2099 », #924). Une ligne de contexte dessous :
  « <ligue> · 8 joueurs », « 🌍 Tous les joueurs · toute la saison 2026 · 1 243 joueurs ». « Ce
  soir » se lit par ligue ou pour tous (le même sélecteur, #1132, #1435) et affiche « Points des
  finales de ce soir · <compétition>, <jour> » ; un jour sans finale, « 😴 Pas de finale ce soir ·
  dernière soirée : <jour> » et les points de la dernière soirée qui en a. « Général » ajoute la
  puce « 🏟️ Clubs » : **ClubRanking** (carte « Ton club » avec sa place, ce que le joueur apporte,
  puis une ligne **ClubRow** par club : moyenne des points, 3 joueurs au moins ; toucher un club
  montre ses joueurs). En tête, une seule
  carte **MyPlaceCard** « Ta place » (fond foreground : rang en grand, médaille 👑🥈🥉🔥💪, points,
  puis deux pavés : « 🚀 +2 places » / « 📉 -2 places » / « ➡️ Même place », et « 🎯 6 pts du 2e »
  ou « 😎 7 pts d'avance » si 1er), masquée pour un visiteur ou un joueur sans points. La liste
  montre rang, mouvement (▲ vert, ▼ rouge, – gris), pseudo, badges (« 🎯 2 podiums parfaits »,
  sinon « N vainqueurs trouvés »), points ; le dernier d'une ligue porte « 🏮 Lanterne rouge » ; la
  ligne du joueur est en or doux avec une bordure dorée ; au Général, la coupure affiche
  « · · · 36 joueurs · · · ». « 🎙️ Battez FrenchTrack » est une carte cliquable en bas (Général).
  Seul dans sa ligue, le joueur voit le bandeau « Tu es seul pour l'instant » (inviter ses amis) au
  lieu d'un classement à une ligne ; avant la première compétition, un
  bandeau bleu « Le classement démarre » remplace le classement vide. Un visiteur voit « Général » seul, sans barre fixe, avec « Se connecter » (#573).
- **LeagueCard** (#552, résumée en #662) : une de mes ligues ; nom sur deux lignes au plus,
  étiquette « Privée », « Publique » ou « Officielle », badge de familles (#613), « 12 compétitions ·
  déc. 2026 → avr. 2027 » (jamais leurs noms, qui restent sur la page de la ligue), « Prochaine :
  <compétition>, <date> », ou « En cours : <compétition> » pendant qu'elle se court (#928) ; à
  droite ma place en gros, « sur N » et ▲/▼ depuis la veille, « Tu n'as pas encore de points » sans
  points (#936).
- **PublicLeagueRow** (#662) : une ligue publique de « Découvrir » ; nom, badge de familles,
  « 12/200 joueurs · 3 compétitions · période », barre de remplissage, « Rejoindre » et « Signaler ».
- **LeagueFamilyPicker** (#613, style Jeu #1617) : « Épreuves de la ligue » à la création d'une
  ligue, en tuiles avec animal ; « Toutes les épreuves » en premier (par défaut), puis les familles
  à cocher (plusieurs à la fois) ; « Créer » reste inactif tant qu'aucune famille n'est cochée.
- **Créer une ligue, Ligue créée, Rejoindre** (#1617, direction « Jeu », maquette `boards/1617/`) :
  retour « Ligues », nom limité à 40 caractères, « Ligue publique » en interrupteur, jokers en cartes
  crème « Joker n/5 », sélecteur de compétitions partagé avec le Manager (`season-competition-picker` :
  puces or, recherche, liste par mois avec pavé date). Après création (`?nouvelle=1`, **LeagueCreated**) :
  bande de piste et damier, « Ligue créée » en vert, code sur un dossard, « Copier le code » et
  « Partager » (**ShareInvite**). Rejoindre : code sur un dossard (majuscules), « Rejoindre la ligue ».
  Le titre de page reste celui de `BackHeader` (pas les 42 px de la maquette).
- **FamilyBadge** (#613) : « Sprint · Haies », pastille bleu doux sur la carte et la page d'une
  ligue limitée ; rien pour une ligue sur toutes les épreuves.
- **Page d'une ligue de pronos** (#1447, direction « Jeu », `src/app/ligues/[id]/page.tsx`) : fond
  nuit dans les deux thèmes (classe `game-night` : les jetons du thème y prennent leurs valeurs
  sombres) ; en-tête « Ligue privée · 7 joueurs · créée par … », nom en Barlow Condensed capitales,
  trois tuiles (« Ta place » rouge, « Points », « À jouer » or qui ouvre « Pronos »). Onglets
  segmentés **Classement · Pronos · Jokers** (`ViewTabs` ton « game », pastille rouge des podiums à
  faire), dans l'URL (`?onglet=`) ; ouverture sur Pronos s'il reste un podium à faire, sinon sur
  Classement (`src/domain/league-pronos.ts`). Classement : `LeagueRanking` (lignes fines, rangs or /
  argent / bronze, tête du joueur, cible = podium parfait, médaille = vainqueur trouvé, légende ; flèches seulement
  s'il y a un mouvement) ; dessous, « Plus sur la ligue » (Fil, Membres, Inviter, en sous-vues
  `?onglet=fil|membres|inviter`), compétitions, saison, clôture. Pronos : `CompetitionPicker`
  (feuille « Choisir une compétition », recherche, En cours / À venir / Terminées, « Tout ce qui se
  joue maintenant » par défaut), « À pronostiquer » (`PredictCard`, partagée avec « Mes pronos » :
  la soirée la plus proche, 5 cartes au plus, puis « Voir les N autres » par compétition), « En
  cours · pronos fermés », « Terminées » repliées avec les points gagnés dans la ligue. Jokers :
  `LeagueJokerGrid` (cartes `JokerCard` avec leur dessin, 3 par ligne, la règle de la carte touchée dessous) et
  « Joués ». Écart avec la maquette du 8 déc. : pas d'emoji (décision du 12 déc.), cibles de
  44 px (l'icône « Back-office » aussi).
- **SeasonPicker** (#1201, `src/components/leagues/league-season.tsx`) : sur la page d'une ligue de pronos
  qui a plus d'une saison, des pastilles qui défilent de côté, la saison en cours d'abord, nommées
  « 2026-27 » ; la choisie est pleine, les autres cernées ; rien pour une seule saison. Autour :
  bandeau « Ligue terminée », carte « Nouvelle saison », bouton de clôture / réouverture / relance
  réservé à l'admin de la ligue (règles : `docs/decisions/saison-athle.md`).
- **SeasonCompetitionPicker** (#663, Manager ; ligue de pronos depuis #721, dès 1 compétition, sous le nom et les familles de la ligue) : sélections rapides avec leur nombre, recherche,
  filtres Portée, Lieu, Niveau, liste rangée par mois avec « Tout cocher », puis la barre « 15
  compétitions cochées » et le bouton, à la fin de la liste, jamais par-dessus (#980) ; vide : « Aucune compétition ne correspond à ces filtres » et
  « Réinitialiser les filtres ».
- **InviteBanner** (#552) : dans une ligue où le joueur est seul, style « Jeu » (carte à bord or,
  dossard « 1 », #1624) : « Tu es seul pour l'instant », un grand bouton « Inviter mes amis »
  (partage natif, sinon lien copié, `useInviteShare`) et le code lisible dessous pour le dire à voix
  haute (pas de code sur une ligue publique).
- **Carte « Ma saison »** (`/profil/carte`) : image verticale 1080×1920 prête pour les stories,
  partagée par le partage natif ou téléchargée ; « Mon podium du 100 m » viendra plus tard.
- **Stories d'une soirée** (`/admin/stories`, admin seulement, #2618) : quatre images 1080×1920 (le
  podium des joueurs, le vrai podium, Battez FrenchTrack, la soirée en chiffres), une seule version,
  direction « Jeu » sur fond nuit, ni pseudo ni photo. La page les montre en grille de deux (un visuel
  qui attend : cadre en pointillés, cadenas et raison), avec « Partager les n visuels » ; un visuel
  touché s'ouvre seul, avec le choix de la finale, « Partager » et « Télécharger ». Maquettes :
  `boards/2618`.
- **Liste du back-office** (clubs, joueurs, ligues) : recherche, puces de filtre avec leur
  nombre, tableau triable, actions groupées sur la sélection, panneau de détail ; même gabarit
  pour les trois listes.
- **Navigation** (#471) : sur mobile, barre du bas « Accueil, Compétitions, Classement, Ligues,
  Manager » ; sur desktop, menu du haut « Accueil, Compétitions, Classement, Ma ligue, Manager ». Le
  profil s'ouvre depuis le pseudo et la tête du joueur dans l'en-tête.
- **Menu admin** : entrées groupées par rubrique, le tableau de bord en tête ; chaque lien porte le
  nom de sa page, le compteur de choses à faire en est la description (#950).
- **BadgeGrid** : les 6 badges de jeu, puis les 7 badges de famille ; un badge gagné porte une
  médaille (bronze, argent, or) derrière son emoji et son niveau en étiquette, les autres sont
  grisés ; chacun dit ce qu'il compte et le seuil suivant (« 2 / 3 pour le bronze »). Dessous, le
  prochain badge et ce qu'il reste (« encore 10 pts » pour une famille). Chaque badge est un
  **Dossard** (#838) portant l'animal de sa famille, le lièvre pour un badge de jeu.
- **BadgeCelebration** (#821) : en haut du profil, le lièvre (qui sautille, sauf mouvement
  réduit) annonce les niveaux gagnés depuis la dernière visite, une seule fois ; « Super ! » ferme.
- **CompetitionChips** : puces d'une compétition à l'autre (classement, historique des pronos).
- **AthleteCard** (Manager, #426) : carte or d'un athlète de l'équipe ; code de famille, prix
  payé, initiales (jamais de photo), prénom et initiale du nom ; état « Absent·e » sur le banc de
  l'alignement. Sur le stade (#775), un athlète est une place (`PlacedSpot`), comme sur la maquette
  validée « Confrontation stade contre stade » : les courses sur fond or (`--game-gold`), les
  concours sur fond blanc (`--game-lane`), dans les deux thèmes ; la discipline en capitales
  (bleu nuit pour une course, rouge `--game-action-shadow` pour un concours), le prénom et l'initiale
  du nom, puis dans une confrontation les points (chasse fixe) ou « à venir ».
- **DuelStadium** (Manager, #605, #775) : stade contre stade. En haut « Stade de <pseudo> » et son
  score (bleu nuit), son stade ; un bandeau tartan avec les deux scores en grands chiffres Barlow
  (le plus haut en vert) séparés par une ligne d'arrivée en damier ; le stade du joueur, puis « Mon stade » et son score (rouge quand il
  mène) ; la légende « Mêmes places que l'alignement. ▲ : duel gagné à cette épreuve. ». Chaque
  titulaire est à la même place dans les deux stades ; « ▲ » après les points et un contour bleu
  nuit épais pour la carte qui bat celle de la même place en face. « … n'a pas validé d'alignement :
  0 point » à la place d'un stade vide. En tête de page : « ‹ <ligue> », « Journée N · en direct »
  (ou « terminée ») et « N épreuves à venir ».
- **LineupBoard** (Manager, #427, #775) : le stade vu du dessus (`StadiumMap` : un ovale, piste
  tartan `--game-tartan` avec un fin liseré clair autour d'une pelouse `--field`), une place par titulaire à son
  endroit, les mêmes que dans une confrontation (`stadium-spots.ts`) : sur la piste, sprint et haies
  en bas (« 100 m ») puis à gauche (« 400 m »), demi-fond et fond à droite (« 1500 m ») puis en
  haut ; sur la pelouse, sauts (combinées comprises) en haut (« hauteur ») puis à gauche
  (« longueur »), lancers à droite (« javelot ») puis au centre (« poids ») : deux places par
  famille, sans place « Libre » (#1030). Quatre cartes tiennent côte à
  côte sur la ligne du milieu, sans chevauchement et dans l'ovale de 320 à 390 px (#929). Une place montre l'athlète ou un
  « + » en pointillés. Toucher une
  place ouvre une feuille avec les seuls athlètes de l'équipe qui peuvent la prendre (engagés et
  de sa famille, #937), ou dit qu'aucun ne le peut ; en choisir un déjà placé ailleurs échange les
  deux s'il le peut ; « Retirer de cette place ». Dessous, les remplaçants. Compteur « N/M places » ; juste
  sous le stade, jamais par-dessus (#929), la barre « À remplir : … » et « Valider mon alignement » (« Validation en cours… »). Une place que
  l'équipe ne peut pas remplir reste grise (« Aucun athlète engagé », #936) et n'empêche pas de valider ; la barre
  dit combien restent vides et pourquoi (#839). Le compteur et la barre ne comptent que les places
  tenues par un athlète engagé (`lineupProgress`, `src/domain/manager-lineup.ts`). Aucun athlète
  engagé : la barre le dit (« Aucun de tes athlètes n'est inscrit… ») et ne propose pas de valider. Bandeaux
  « Alignement validé » et « Verrouillé ».
  Écart de la maquette 1440 (#1459) : à la place de l'anneau, un retour sur la journée aller affiche
  « Match aller » (Victoire, Nul ou Défaite, « contre <adversaire> : n – m ») une fois l'aller joué.
  Filtres (#2067) : les feuilles du catalogue et des athlètes partagent `FilterGroup` et `filterChipClass`
  (`src/components/ui/filter-group.tsx`).
- **ManagerTutorial** (Manager, #616, #802) : trois écrans plein écran sur le bleu nuit, dans
  les deux thèmes : le principe, la saison (mercato puis journées), l'action. Une idée par écran,
  avec un dessin en formes simples (stade, cartes, dossards ; jamais de photo), sans chiffre (ils
  sont dans « Règles de la ligue »). « Précédent » / « Suivant » (flèches du clavier aussi),
  « Passer » à tout écran ; le dernier propose « Créer une ligue Manager » et « Rejoindre avec un
  code ». S'ouvre seul à la première visite de `/manager` (mémorisé sur l'appareil), jamais pour
  un joueur déjà dans une ligue Manager (#988), puis par « Comment ça marche ? ».

- **ManagerHome** (Manager, #606, #774) : `MySeasonCard`, « Ma saison » sur le bleu nuit dans les
  deux thèmes (page de la ligue), et `ManagerStart`, l'onglet sans ligue avec « Le déroulé de la
  saison » ; l'étape en cours vient de `currentSeasonStep`
  (`src/domain/manager-home.ts`), tirée de l'état de la ligue, du mercato, du prochain alignement et
  de la saison. Elle revient à « Alignement » à chaque journée.
- **ManagerLeagueCard** (Manager, #774) : une ligue de « Mes ligues Manager », toute la carte est un
  lien ; phase (`managerPhase`), place, prochaine échéance, pastille de ce qui attend le joueur.
  Sans saison lisible, la carte garde le nom et les participants.
- **Épreuve ouverte, direction Jeu** (`/epreuves/[slug]`, #1613, maquette `boards/1613`) : en-tête
  (retour rond + compétition, « Lundi 14 déc., finale à 20:40 », titre en Barlow Condensed 900
  capitales, animal de la famille à droite), `LockBanner` en carte (chrono au trait, chiffres Barlow
  Condensed, rouge dans la dernière heure), `PodiumPicker` en trois marches blanches (filet or, argent,
  bronze) sur le tartan avec le nom et le code pays au-dessus, liste de départ avec le code pays dans
  une pastille (jamais le drapeau emoji) et la marque en Barlow Condensed ; l'athlète choisie est
  cerclée par `--game-pick` (or en sombre, nuit en clair) sur `--game-picked`. « Tes perfs » : un champ
  par athlète, une seule ligne de format. « Sors tes jokers » : une carte par ligue, interrupteur vert,
  ligue allumée cerclée d'or, main en cartes crème (`JokerCard`) avec les dessins `JokerArt`.

## Ton éditorial

Court, complice, sportif, un peu moqueur. Exemples :
- État vide : « Pas encore de prono ? Même Duplantis commence à 5 m. »
- Raté total : « 0 point. Le chrono ne ment pas. »
- Coup de flair : « Tu l'avais vu venir quand personne ne regardait. 🎯 »

Tout le texte en français, tutoiement.

## Accessibilité et qualité

Contrastes AA minimum, cibles tactiles de 44 px, glisser-déposer toujours doublé d'une
alternative au tap, animations réduites si `prefers-reduced-motion`.

Survol et tactile : un style de survol ne doit jamais rester collé après un tap. Tailwind v4 enveloppe
déjà chaque utilitaire `hover:` dans `@media (hover: hover)` ; on n'écrit donc pas de `:hover` à la
main, sauf dans la même requête média. Un état qu'un joueur doit voir sur téléphone (sélection,
appui) passe par `active:`, `aria-pressed` ou `aria-current`, jamais par le survol seul. Pas
d'info-bulle (`title`) comme seule source d'un libellé : un doigt ne survole pas.

Toute saisie du joueur est bornée (#712) : longueur maximale sur chaque champ (`maxLength`),
reprise côté serveur, et perfs plausibles pour la discipline (#702) avec le message à côté du
champ. Un champ de perf (#927, #931, #935) porte un nom lu par les lecteurs d'écran, montre en
grisé une marque typique de sa discipline (« 10.85 » sur un 100 m, « 7.45 » en longueur, jamais
un 100 m partout) et, dessous, son format : « Format ss.cc », « Format m:ss.cc »,
« Format h:mm:ss », « Format m.cc » ou « En points ». Les écritures françaises (« 4'02 »,
« 3'35"20 », virgule) sont acceptées. Chaque carte de joker (**JokerHand**, #1121) est un bouton `aria-pressed` nommé par son joker, l'interrupteur de chaque ligue a un nom accessible (« Compter ce prono dans <ligue> »). Chaque bouton qui se répète dans une liste dit à qui il s'applique : « Enchérir sur <athlète> » / « Modifier mon offre sur <athlète> » dans le catalogue (#983), « Réagir au prono de <pseudo> » sur chaque groupe de réactions (#986). Une adresse inconnue montre une page française « introuvable » avec « Retour à l'accueil », en gardant le code 404 (`src/app/not-found.tsx`, #982).
