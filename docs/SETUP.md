# Installation et outils

Objectif : tout faire tourner **en local** sur ton ordinateur, avec le code sur GitHub.

## 1. Outils à télécharger

| Outil | À quoi il sert | Où le prendre |
|---|---|---|
| **Git** | Versionner le code | git-scm.com |
| **Node.js** (version LTS) | Faire tourner l'app Next.js, inclut `npm` | nodejs.org |
| **Docker Desktop** | Fait tourner Supabase en local (obligatoire) | docker.com/products/docker-desktop |
| **Supabase CLI** | Lance la base de données locale | supabase.com/docs/guides/local-development |
| **GitHub CLI (`gh`)** | Se connecter à GitHub et créer le dépôt | cli.github.com |
| **VS Code** | Éditeur de code | code.visualstudio.com |
| **Compte GitHub** | Héberger le dépôt | github.com |

Extensions VS Code utiles : ESLint, Prettier, Tailwind CSS IntelliSense, PostgreSQL (ou SQLTools).

### Installation sur Mac (la plus rapide : Homebrew)

Ouvre l'app **Terminal**, puis :

```bash
# 1. Homebrew (gestionnaire de paquets), si tu ne l'as pas
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
# Suis les 2 lignes "Next steps" affichées à la fin pour l'ajouter au PATH

# 2. Les outils
brew install git node gh supabase/tap/supabase
brew install --cask docker visual-studio-code
```

Puis ouvre **Docker** (Applications > Docker) une première fois et accepte les autorisations.
Mac Apple Silicon (M1 à M4) : tout est compatible.

Vérification (dans un terminal, chaque commande doit afficher une version) :

```bash
git --version
node --version
npm --version
docker --version
supabase --version
gh --version
```

> Docker Desktop doit être **ouvert et démarré** avant de lancer Supabase.
> Sur Mac, Docker Desktop doit rester ouvert tant que tu travailles.

## 2. Connexion à GitHub

```bash
# 1. Te connecter (suit les étapes dans le navigateur)
gh auth login

# 2. Dans le dossier du projet
cd french-track-prono
git init -b main
git add .
git commit -m "chore: conception initiale et schéma de base de données"

# 3. Créer le dépôt GitHub (privé au début) et pousser
gh repo create french-track-prono --private --source=. --remote=origin --push
```

Configurer ton identité Git une seule fois :

```bash
git config --global user.name "Prince"
git config --global user.email "ton-email-github"
```

### Méthode de travail Git (simple)
- `main` : toujours propre, ce qui marche.
- Une branche par issue : `feat/<n>-nom-court`, `fix/<n>-…`, `chore/<n>-…`, `docs/<n>-…`.
- Messages de commit courts, en anglais : `feat:`, `fix:`, `docs:`, `chore:`.
- Jamais de push sur `main` : une pull request par issue, fusionnée par toi (règles complètes dans `AGENTS.md`).

## 3. Lancer la base de données en local

```bash
cd french-track-prono
supabase start         # démarre la base (premier lancement : plusieurs minutes)
supabase db reset      # applique migrations + seed.sql
```

La configuration (`supabase/config.toml`) est déjà dans le dépôt : pas de `supabase init`.

### Rouvrir des épreuves pour tester les pronostics

Le tournoi de test est terminé : après un `supabase db reset`, toutes les épreuves sont
verrouillées. Pour pouvoir pronostiquer en local :

```bash
npm run db:open-events
```

Le script (`supabase/dev/open_events.sql`) décale tout le programme à partir de maintenant, dans le
même ordre : la première épreuve est déjà verrouillée, les 27 autres sont ouvertes sur trois
jours, et les résultats officiels sont retirés. Relance-le pour repartir de « maintenant ».
`supabase db reset` remet le vrai programme (en préprod : `ci/preprod/restore-ultimate.sql` puis
`supabase/seed.sql`, voir « Préproduction »). Ce script sert aux tests (en local, dans la CI des
PR et avant chaque passage e2e en préprod) : il n'est ni dans les migrations ni dans `seed.sql`.

Une fois démarré, `supabase start` affiche les adresses utiles :

| Service | Adresse habituelle |
|---|---|
| Studio (interface de la base) | http://localhost:54323 |
| API | http://127.0.0.1:54321 |
| Mailbox de test (liens magiques) | http://localhost:54324 |

La clé « Publishable » (ancienne clé `anon`) s'affiche aussi : elle va dans `.env.local`, jamais dans `.env.example`.

Contrôle rapide dans Studio : la table `events` doit contenir 28 lignes, `results` 91.

### Joueurs de démo pour vérifier les points

Après `npm run db:open-events`, la commande suivante crée douze joueurs inventés
(`demo-1@example.test` à `demo-12@example.test`, pseudos « Démo … ») avec des pronos sur les deux
premières épreuves ouvertes :

```
npm run db:demo-players
```

Elle peut être relancée : elle repart de zéro. Le haut du fichier `supabase/dev/demo_players.sql`
donne les points attendus si l'admin saisit le résultat a, b, c (l'ordre de la liste de départ) :
un podium parfait avec coup de flair (14 points), un podium parfait simple (12), un vainqueur et
deux mal placés (5), etc. `supabase db reset` efface ces joueurs.

Pour vérifier les points en une seule commande (après `npm run db:open-events`) :

```
npm run db:test-points
```

Elle crée les joueurs de démo, affiche les athlètes des deux épreuves sous les lettres a, b, c,
puis verrouille ces deux épreuves. Il ne reste qu'à te mettre admin (« Devenir admin en local »),
à saisir a 1er, b 2e, c 3e dans `/admin` et à calculer les points.

### Voir l'app vivante en une commande (`db:demo-full`)

Pour explorer l'interface sans tout scripter à la main, après un `supabase db reset` :

```
npm run db:demo-full
```

Un seul coup et tu obtiens :

- le championnat Ultimate décalé pour straddle « maintenant » : **~12 épreuves terminées** (avec
  résultats et classement) et **~16 à venir** (prêtes à pronostiquer) ;
- les **12 joueurs de démo** (`demo-1@example.test` à `demo-12@example.test`) avec e-mail confirmé,
  prêts à se connecter par lien magique (tape l'e-mail sur `/connexion`, clique le lien dans
  Mailpit à http://127.0.0.1:54324) ;
- un prono par joueur et par épreuve (336 au total) ;
- des **points réels** sur les épreuves terminées (`score_events` et `predictions.points_awarded`
  remplis) — le classement, les stats de profil et la grille de badges s'allument ;
- la ligue de démo **« Démo Prono »** (publique, 12 membres, Démo Gazelle propriétaire) qui couvre
  le championnat ;
- la ligue Manager **« Démo Manager »** (mercato ouvert, 4 participants) et 8 athlètes déjà prisés
  dans le catalogue, pour tester le flux Manager de bout en bout.

Le script (`supabase/dev/demo_state.sql`) est idempotent : relance-le pour repartir d'un état
propre sur « maintenant ». Comme `db:open-events` et `db:demo-players`, il ne sert qu'en local.

## 4. Lancer l'application

```bash
npm install
cp .env.example .env.local     # puis remplir les deux variables ci-dessous
npm run dev                    # http://localhost:3000 ; la liste des épreuves est sur /competitions
```

Dans `.env.local` :

```
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321      # en http, pas https
NEXT_PUBLIC_SUPABASE_ANON_KEY=<la clé « Publishable » affichée par supabase start>
```

Après toute modification de `.env.local`, redémarre `npm run dev`.

Pour les composants : `npm run storybook` (http://localhost:6006). Pour leurs tests :
`npm run test:storybook`, ou un seul fichier avec `-- src/components/ui/x.stories.tsx`. Chromium
s'installe tout seul s'il manque ; si c'est impossible, la commande dit « NOT RUN » (#2831).

## Devenir admin en local

L'admin saisit les résultats et lance le calcul des points avec sa propre session : pas de clé
secrète dans l'application. On devient admin uniquement en SQL (un joueur ne peut pas se donner
ce droit depuis l'application).

1. Connecte-toi une fois sur `http://localhost:3000` et crée ton profil.
2. Dans le terminal (remplace le pseudo par le tien) :

```
docker exec -i supabase_db_french-track-prono psql -U postgres -c "update profiles set is_admin = true where lower(pseudo) = lower('MonPseudo')"
```

3. Recharge la page. `supabase db reset` efface ce droit : refais l'étape 2 après un reset.
4. Ouvre `/admin` : la page « Double vérification » (#1296) demande d'ajouter le compte dans une
   appli d'authentification (Google Authenticator, Microsoft Authenticator, 1Password…) avec le
   QR code ou le code de secours affiché dessous, puis de taper son code à 6 chiffres. Ensuite,
   chaque connexion demande le code e-mail puis celui de l'appli : sans lui, ni le back-office ni
   les fonctions SQL d'admin (`is_admin()`, claim `aal` = `aal2`) ne répondent.

Équipe admin (#1297) : le **propriétaire** (un seul compte, `profiles.is_owner`) ajoute ou retire
les autres admins depuis `/admin/equipe`, après un code frais de son appli ; chaque changement est
une ligne « sécurité » de l'Historique, et le propriétaire ne peut pas être retiré. Personne ne se
donne ces droits depuis l'API. À la migration, le premier admin devient propriétaire ; en préprod,
c'est le compte du propriétaire (`ci/preprod/owner.sql`). Changer de propriétaire, en SQL seulement :
`update profiles set is_owner = false where is_owner; update profiles set is_admin = true, is_owner = true where lower(pseudo) = lower('MonPseudo');`
En local, l'étape 2 ci-dessus peut ajouter `, is_owner = true` pour ouvrir la page en propriétaire.

Appli perdue (local, préprod ou prod) : on retire la double vérification du compte, qui la
reconfigure à la connexion suivante. Dans Supabase, Authentication → Users → le compte → « Remove
MFA factors », ou en SQL :
`delete from auth.mfa_factors where user_id = (select id from auth.users where email = '…');`

Le back-office (`/admin/competitions`) regroupe : Compétitions (créer une compétition, ses épreuves
et ses engagés, puis les cotes de chaque épreuve), Athlètes, Disciplines (tolérances), Barème
(points du jeu, cotes et perfs compris), Ligues (ligues publiques signalées) et Historique. À la connexion, un admin arrive sur le
back-office ; « Voir le site » (bandeau rouge) ouvre le côté joueur, et « Back-office » (en-tête)
y ramène.

### Compétition de lancement : Championnats d'Europe (Birmingham)

Les Championnats d'Europe de Birmingham (10-16 août 2026) sont rejoués comme s'ils avaient lieu
du lundi 23 au dimanche 29 novembre 2026 (mêmes jours de la semaine, mêmes heures locales) :
46 finales, les finalistes comme liste de départ (les trois médaillés pour les concours et les
épreuves combinées), sans résultat.

```
npm run db:load-euro
```

Puis `COMPETITION_SLUG=european-championships-2026` dans `.env.local` et relance `npm run dev`.
Pour simuler la fin des épreuves, `npm run db:euro-results` charge les résultats officiels (ou
saisis-les dans `/admin`). Les sources sont citées en tête des fichiers `supabase/data/`.
Ce fichier SQL sert à la préprod de démo. En production, les athlètes ne se chargent plus par un
fichier collé dans l'éditeur SQL de Supabase (#1214) : dans le back-office, « Athlètes » →
« Coller des athlètes » lit une liste (nom, pays, sexe, discipline principale, autres disciplines
séparées par « | », PB, SB ; en-tête facultatif ; virgule, point-virgule ou tabulation ; 500
lignes au plus), montre l'aperçu (à créer, déjà connu, à confirmer, ligne invalide) et crée en un
seul enregistrement les lignes retenues, avec leurs disciplines et leurs marques (non vérifiées).
Sur la fiche d'un athlète, « Fusionner avec… » fait passer un doublon sur l'athlète gardé (refusé
s'ils sont dans la même épreuve ou la même équipe Manager), et « Supprimer l'athlète » n'est
proposé que pour une fiche utilisée nulle part.

Import d'un meeting passé (#1264, #1914) : « Meetings » → importer le PDF des résultats, la page
World Athletics enregistrée en `.html` ou un texte collé. L'aperçu classe chaque nom : lié à un
athlète du catalogue, inconnu (à lier à la main, à laisser de côté ou à créer, un par un ou
« Tout créer » ; 100 au plus, pays et catégorie lus dans le fichier) ou en doublon (plusieurs lignes
comptées une fois). Règle du nom presque reconnu : un inconnu dont le pays est le même qu'un
athlète du catalogue, au nom proche (trois lettres de différence au plus, mots dans le désordre
compris) ou de même nom de famille et de même sexe sous un autre prénom (#2924 : « DUPLANTIS Armand »
et « Mondo Duplantis »), et à l'année de naissance compatible, n'est pas créé d'office : une carte demande « C'est
lui ? ». « Oui » le lie à l'athlète connu et garde le nom lu comme variante ; « Non » le remet parmi
les inconnus. « Tout créer » ne crée pas un nom resté sans réponse. Le fichier est relu à
l'enregistrement : le serveur ne croit rien de l'aperçu.

Liste de départ collée (`/admin/<compétition>/import`) : même lecture de tableau que « Coller des
athlètes » (virgule, point-virgule ou tabulation ; en-tête facultatif). Chaque nom est lié à un
athlète connu, à choisir parmi des proches, ou créé avec son pays. Même nom de famille, même pays et
même sexe sous un autre prénom (#2924) : toujours une question (« À confirmer », ou « Nom presque
reconnu » pour le PDF du programme), jamais un lien ni une création en silence. Si l'admin relie le
nom, l'écriture lue est gardée (`athlete_name_variants`) et le prochain import la reconnaît ;
« Tout annuler » d'un programme retire celles que cet import avait ajoutées. Une écriture reliée au
mauvais athlète se retire sur sa fiche (`/admin/athletes/<athlète>`, « Autres écritures du nom ») :
l'import suivant repose la question. Une fusion donne les écritures du doublon à l'athlète gardé.
« Tout annuler » suit cette fusion : il retire aussi à l'athlète gardé les écritures et les marques que
l'import avait données au doublon, sauf celles que l'athlète gardé avait déjà (#3371 ; fusions faites
avant cette version : à retirer à la main).
Un athlète créé par l'import reste si un autre, que l'import n'avait pas créé, a été fusionné dedans
depuis ; l'import d'un meeting, lui, ne s'annule plus après une telle fusion (#3393).

### Choisir la compétition affichée

L'accueil liste les compétitions de la base (internationales et françaises). Les pages
« Compétitions », « Classement », « Mes points » et le back-office suivent la **prochaine compétition
par date** (celle en cours, sinon la prochaine à commencer ; toutes finies : la plus récente).
Une compétition se choisit aussi par son lien (`/competitions/<slug>`, `/competitions?competition=<slug>`, l'ancien `/epreuves?…` y redirige).
La variable `COMPETITION_SLUG` (côté serveur, `.env.local`) force une compétition : la CI s'en sert
pour épingler les tests de bout en bout sur l'Ultimate Championship. Le nom, la ville et les dates
viennent de la table `competitions` (back-office « Compétitions ») ; les horaires s'affichent
toujours en heure de Paris.

## 4 bis. Connexion : lien du message et téléphone

Le message de connexion contient un code à 6 chiffres et un lien. Le lien pointe vers
`site_url` (`supabase/config.toml`, `http://localhost:3000`, la même adresse que `npm run dev`) puis `/auth/callback`.
Il fonctionne dans n'importe quel navigateur (pas de cookie préalable nécessaire).
Redirections acceptées : `http://localhost:3000` et `http://127.0.0.1:3000`.
Ouvre toujours l'application sur `localhost` : les cookies de connexion sont propres à chaque
adresse, et un lien qui s'ouvre sur `127.0.0.1` te connecterait là, pas dans ton onglet `localhost`.

Pour tester l'application sur un téléphone (même Wi-Fi que le Mac) :

1. Trouve l'adresse locale du Mac : `ipconfig getifaddr en0` (exemple : `192.168.1.20`).
2. Lance `npm run dev -- -H 0.0.0.0` et ouvre `http://192.168.1.20:3000` sur le téléphone.
3. Connecte-toi avec le code à 6 chiffres (lu dans la boîte de test sur le Mac).

`next.config.ts` autorise les adresses du réseau local (192.168.x.x, 10.x.x.x, 172.x.x.x,
*.local) en développement : sans cela, Next.js bloque ses scripts pour toute autre adresse que
`localhost`, la page s'affiche mais rien ne réagit au toucher. Pour une autre adresse (tunnel,
nom de machine), ajoute-la dans `DEV_ALLOWED_ORIGINS` (séparées par des virgules) dans `.env.local`.

Pour tester le lien depuis un téléphone sur le même réseau :

1. Dans `supabase/config.toml`, mets l'adresse locale de ton Mac dans `site_url`
   (exemple : `http://192.168.1.20:3000`) et ajoute la même adresse à `additional_redirect_urls`.
2. `supabase stop` puis `supabase start` pour recharger la configuration (un `supabase db reset` ne la recharge pas).
3. Ne committe pas cette adresse : remets `http://localhost:3000` avant de créer ta PR.

Le code à 6 chiffres marche toujours, sans rien changer.

## 4 ter. Test de bout en bout (Playwright)

Les parcours sont testés avec Playwright (un fichier par parcours dans `e2e/`), dont « connexion →
profil → prono → épreuve verrouillée → résultat saisi par l'admin → points », « deux amis dans la
même ligue voient le même classement », « accueil → compétitions françaises → ligue sur deux
compétitions », le prono avec cotes et « Autre athlète », les perfs, et les écrans d'admin.
En CI, `COMPETITION_SLUG=ultimate-championship-2026` épingle les pages sur la compétition du seed :
les tests créent leurs propres compétitions et les suppriment ensuite.
Ils tournent sur le build de production, contre Supabase local. Les comptes de test sont créés
et connectés sans e-mail (#793, `e2e/players.ts`) : compte déjà confirmé par l'API admin, puis
lien de connexion fabriqué par `generateLink` (qui n'envoie rien) et ouvert sur `/auth/callback`,
comme le lien de l'e-mail. La clé `service_role` reste dans l'environnement du lanceur de tests,
jamais dans le navigateur. Deux tests passent vraiment par « Recevoir mon code » (le premier de
`e2e/sign-up.spec.ts`, et celui du code dans `e2e/install-attacks.spec.ts`, sauté en préprod) et
lisent leur code dans la boîte de test (Mailpit). Les tests préparent la
base avec `psql` (verrouillage, droit admin, points).

```
supabase start
npm run db:open-events
npx playwright install chromium
npm run build
npm run test:e2e
```

Un seul fichier, avec les étapes de la CI (base remise à zéro, jeu de démo, build) :
`npm run test:e2e:local -- e2e/x.spec.ts` (`ci/e2e-local.sh`). Sans base locale ou sans navigateur,
la commande écrit « NOT RUN » et sort sans erreur.

- En CI, la suite tourne en 3 jobs parallèles « End-to-end shard N » (#1678), réunis dans le check
  « End-to-end tests » ; une poussée qui ne change que des fichiers `e2e/**/*.spec.ts` ne relance
  que ceux-là (voir `ci/e2e-scope.sh`).
- Pas de relance automatique : un test qui échoue est corrigé ou supprimé.
- En cas d'échec en CI, le rapport (traces, captures) est joint au run sous le nom
  `playwright-report-N` (N : le numéro du job).
- Le test crée un joueur `e2e-…@example.test` à chaque passage ; `supabase db reset` remet tout à
  zéro.

Pour jouer l'app comme en vrai, à plusieurs rôles et sur un meeting inventé : `npm run rehearsal`
(`docs/repetition/README.md`).

## 4 quater. Migrations de la base en production

Le schéma de production suit le dépôt, jamais de modification à la main
(`.github/workflows/migrations.yml`) :

- **Tag `vX.Y.Z` poussé** : les migrations de `supabase/migrations` sont appliquées au projet
  Supabase de production (`supabase db push`), dans l'environnement GitHub `production`.
- **À la main** (onglet Actions > « Database migrations » > **Run workflow**) : applique les
  migrations de `main` sans nouveau tag, puis déploie `main`, par exemple après avoir corrigé un
  secret. Seuls `main` et les tags `v*` sont acceptés : une branche de travail est refusée.
- **PR qui touche `supabase/migrations`** : un essai à blanc (`--dry-run`) liste ce qui serait
  appliqué, sans rien changer.
- **Secrets** (GitHub > Settings > Secrets and variables > Actions) : `SUPABASE_ACCESS_TOKEN`,
  `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF`. Sans eux, la mise en prod échoue et rien
  n'est déployé : le code ne part jamais sans son schéma.
- **Une mise en prod à la fois**, dans l'ordre de lancement : deux tags poussés à la suite
  s'attendent.

**Migrations rétrocompatibles.** Les migrations sont appliquées une à deux minutes avant que le
nouveau code soit en ligne, et le code en prod reste l'ancien si le déploiement échoue. Une
migration doit donc marcher avec la version déjà en prod :

- ajouter (table, colonne avec valeur par défaut ou nullable, fonction) : sans risque ;
- renommer ou supprimer une colonne, une table, une fonction, ou changer sa signature : en deux
  versions. D'abord ajouter le nouveau et faire passer le code dessus (tag), puis retirer l'ancien
  dans une version suivante.

**Retour arrière.** Une migration appliquée n'est jamais modifiée ni supprimée : on écrit une
nouvelle migration qui défait la précédente, on la fait passer par une PR, puis on pose un tag de
correctif (`vX.Y.Z+1`). En cas de casse grave, la restauration se fait depuis la sauvegarde
quotidienne du projet Supabase (tableau de bord > Database > Backups), puis on réapplique les
migrations voulues avec un tag.

## Dépendances : les « overrides » de package.json

`package.json` force deux versions de dépendances indirectes : `minimatch` sous
`@typescript-eslint/typescript-estree` et `glob` sous
`@joshwooding/vite-plugin-react-docgen-typescript`. Elles corrigent des failles signalées par
`npm audit` dans des versions anciennes de ces paquets. On peut les retirer quand `npm audit` ne
signale plus rien sans elles (test : les supprimer, `npm install`, `npm audit`).

## Déploiements Vercel

La production suit les **tags de version**, pas `main` (#405) : pousser un tag `vX.Y.Z` lance le
workflow « Database migrations » (`.github/workflows/migrations.yml`), qui applique d'abord les
migrations au projet Supabase de prod, puis construit et déploie ce commit sur Vercel en
production (`vercel pull`, `vercel build --prod`, `vercel deploy --prebuilt --prod`), et enfin
lance le test de fumée. Le code ne tourne donc jamais en prod avant son schéma.

- Régions des fonctions, chacune à côté de sa base (sans réglage, Vercel les place à Washington,
  `iad1`, et chaque lecture en base traverse l'Atlantique) :

  | Environnement | Région Vercel | Base Supabase |
  |---|---|---|
  | Production | `lhr1` (Londres, `vercel.json`, #825) | `eu-west-2` (Londres) |
  | Préproduction | `fra1` (Francfort, #1019) | `eu-central-1` (Francfort) |

  `ci/vercel-deploy.sh` reconnaît la préprod à son adresse (`https://french-track-preprod.vercel.app`)
  et écrit `fra1` dans `vercel.json` avant `vercel build` : le déploiement prébuilt garde la région
  du build. Vérifier : Vercel → Deployments → le déploiement → champ « Regions ».
- Aucun push ne déploie (`vercel.json`, `git.deploymentEnabled: false`) : ni `main`, ni les
  branches de travail (`feat/`, `fix/`, `claude/`…), ni la branche `boards`. L'ancien plan
  gratuit limitait le nombre de déploiements par jour : le 9 novembre 2026, les prévisualisations de
  chaque PR l'ont épuisé et la mise en prod de #373 a été refusée (« Deployment rate limited »).
- En prod, l'adresse Vercel du projet (`french-track-prono.vercel.app`) redirige (308) vers la même
  page sur `NEXT_PUBLIC_SITE_URL` (`src/app/canonical-host.ts`, #1145) : le widget Turnstile n'y est
  pas autorisé (erreur 110200), personne ne pourrait s'y connecter. La préprod, dont
  `NEXT_PUBLIC_SITE_URL` est sa propre adresse `.vercel.app`, et les prévisualisations
  (`VERCEL_ENV=preview`) ne sont pas redirigées.
- **Page ouverte pendant une mise en ligne** (#2652) : ses actions portent les identifiants de
  l'ancien build ; le nouveau serveur les refuse sans rien exécuter. Le joueur voit « Une nouvelle
  version est en ligne », apprend que sa dernière action n'est pas enregistrée et recharge la page
  (`src/lib/new-version.ts`, `src/components/shell/new-version-notice.tsx`,
  `src/app/global-error.tsx`). Rien n'est rejoué tout seul. Un `catch` côté navigateur autour d'une
  action passe par `reportError` ou `noticeNewVersion`, sinon il cache ce message. La **Skew
  Protection** de Vercel n'est pas utilisée : elle enverrait l'action à l'ancien déploiement, donc à
  du code d'avant la migration sur une base déjà migrée (12 h par défaut en Pro). Avec notre
  `vercel deploy --prebuilt`, elle demanderait aussi un `deploymentId` unique par déploiement dans
  `next.config.ts` ([doc Vercel](https://vercel.com/docs/skew-protection#custom-deployment-id)).
- Redéployer `main` à la main : onglet Actions → « Database migrations » → Run workflow.
- Secrets de l'environnement GitHub `production` (Settings → Environments → production), en plus
  de ceux de Supabase :

| Secret | Où le trouver |
|---|---|
| `VERCEL_TOKEN` | Vercel → Account Settings → Tokens, portée limitée à l'équipe du projet |
| `VERCEL_ORG_ID` | Vercel → Team Settings → General → Team ID (`orgId` dans `.vercel/project.json` après `vercel link`) |
| `VERCEL_PROJECT_ID` | Vercel → Project Settings → General → Project ID |

Sans ces trois secrets, le job de déploiement échoue (exprès : la prod ne doit pas rester figée
sans qu'on le voie). Les variables d'environnement de l'application restent dans Vercel ;
`vercel pull` les récupère pour le build.

Le déploiement passe par `ci/vercel-deploy.sh <adresse>` (#720), appelé par le job « Deploy to
Vercel production » de `migrations.yml` et par le job de déploiement de `preprod.yml` (#634), qui
y ajoute `NEXT_PUBLIC_SITE_NOINDEX=1` avec `VERCEL_EXTRA_ENV`. Le build est envoyé en une seule
archive (`--archive=tgz`, #789) : le plan gratuit (Hobby) de Vercel n'acceptait que 5000 fichiers envoyés par
jour pour tout le compte, et les déploiements de la préprod (un par fusion) les avaient épuisés le
14 novembre 2026, ce qui bloquait aussi la prod.

1. **Vérification avant le build** : après `vercel pull`, l'environnement de production du projet
   Vercel doit contenir `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_ANON_KEY`, non vides.
   Sinon le job s'arrête en rouge avant le build, sans rien déployer, et donne le **nom** des
   variables manquantes (jamais leur valeur). Le 13 novembre 2026 (v0.17.0), elles avaient disparu
   du projet Vercel avec l'intégration Supabase du Marketplace : le build passait et toutes les
   pages répondaient 500. Correctif : les remettre (Vercel → Settings → Environment Variables,
   environnement Production), puis relancer le job.
2. **Déploiement direct** : `vercel deploy --prebuilt --prod` branche le déploiement sur les
   domaines. Pas de `vercel promote` : avec le jeton du projet, il répond « User not found »
   (#731, premier déploiement préprod du 13 novembre 2026).
3. **Retour arrière automatique** : si le test de fumée échoue, le script remet le déploiement
   précédent par l'API REST de Vercel (`curl` avec `VERCEL_TOKEN`, toujours avec
   `teamId=$VERCEL_ORG_ID`) : il prend le dernier déploiement de production `READY` autre que
   celui qui vient d'être fait (`GET /v6/deployments?projectId=…&target=production&state=READY`),
   puis `POST /v9/projects/<projet>/rollback/<id>`. Pas de `vercel rollback` : comme `promote`,
   il répond « User not found » avec le jeton du projet (#735). Une erreur HTTP de l'API donne
   une ligne `::error::` (sans le jeton) et l'issue dit « Retour au déploiement précédent : non… »
   (à faire à la main : Deployments → Instant Rollback). Dans tous les cas, le job reste rouge et
   une issue `bug` + `needs-human` « Déploiement annulé… » mentionne les propriétaires
   (`AGENTS_OWNER`) avec le lien du job. Après correction, relancer le workflow (ou fusionner le
   correctif) : après un retour arrière, Vercel ne branche plus les nouveaux déploiements sur les
   domaines, alors le script vérifie le domaine par l'API et remet lui-même le nouveau déploiement
   en avant (#827). S'il n'y arrive pas, le job échoue avant le test de fumée ; il faut alors
   « Promote » à la main dans Vercel. Le 14 novembre 2026, faute de cette vérification, la préprod
   a servi pendant neuf heures la version d'avant un retour arrière.

## Consommation Vercel (plan Pro)

L'équipe Vercel est passée du plan gratuit Hobby au plan payant Pro (accord du propriétaire,
vérifié par l'API Vercel le 22 déc. 2026). Les règles de sobriété restent (un déploiement de
préprod par version, passes e2e sur le runner) : leur raison est maintenant de limiter la dépense.

Ce que le plan inclut par période de facturation (lu le 27 déc. 2026 sur
https://vercel.com/docs/plans/pro-plan et https://vercel.com/docs/pricing/flat-rate-cdn) :

| Inclus | Par période | Au-delà |
|---|---|---|
| Frais de plateforme, une place qui déploie | 20 $ | 20 $ par place en plus, options payantes |
| Crédit d'usage (perdu s'il n'est pas utilisé) | 20 $ | usage facturé à la demande |
| Flat Rate CDN, premier palier : requêtes CDN | 1 000 000 | palier à 20 $ à la période suivante |
| Flat Rate CDN, premier palier : transfert de données | 1 To | idem |

Le Flat Rate CDN s'active dans Vercel → Settings → Billing → Flat Rate CDN ; sans lui, les
requêtes et le transfert sont payés par le crédit, puis à la demande.

### Plafond de dépense

Le propriétaire (rôle Owner ou Billing) le règle dans Vercel : tableau de bord de l'équipe →
**Settings** → **Billing** → **Spend Management** → **Add Budget** → **Team**, puis un montant en
dollars (https://vercel.com/docs/spend-management, lu le 27 déc. 2026).

- Un budget d'équipe ne compte que l'usage **au-delà** du crédit de 20 $ ; les places et les
  options n'y entrent pas.
- Seul, un budget prévient (à 50, 75 et 100 %) mais n'arrête rien. Pour arrêter la dépense, activer
  **Pause production deployments** : au plafond, **la prod est coupée** (503 `DEPLOYMENT_PAUSED`)
  jusqu'à ce que chaque projet soit relancé à la main. La vérification a lieu toutes les quelques
  minutes : le montant peut être un peu dépassé.

### Contrôle hebdomadaire

`ci/vercel-usage.sh` (#2033, #2137) lit chaque lundi les charges de l'équipe sur les 70 derniers
jours (`GET /v1/billing/charges?teamId=$VERCEL_ORG_ID`, une ligne par produit et par jour). Sur la
période de facturation en cours, il compare le coût de l'usage au crédit, et les requêtes et le
transfert à la capacité du Flat Rate CDN (variables `platform_fee`, `monthly_credit` et
`resources` du script : à changer avec le tableau ci-dessus si Vercel change son plan). Il
additionne aussi la dépense facturée au-delà du plan (usage non couvert par le crédit,
abonnements au-delà de 20 $), y compris pour une période close depuis moins de 8 jours.

- **Lecture seule** : une seule requête `GET`, avec le secret `VERCEL_TOKEN` de l'environnement
  `production`, dans un en-tête, jamais affiché.
- **Sous 60 %** partout et rien au-delà du plan : rien sur GitHub, les chiffres dans le journal
  du job.
- **Dépense au-delà du plan** : une issue « Vercel : dépense au-delà du plan Pro (X $) ».
- **À 60 % ou plus** du crédit ou de la capacité CDN : une issue « Vercel : consommation à X % »
  (X : la plus forte part).
- Dans les deux cas : labels `chore`, `zone:ci`, `p1`, `needs-human`, qui mentionne les propriétaires
  (`AGENTS_OWNER`) et donne le tableau des chiffres. Tant qu'elle est ouverte, les passages
  suivants la commentent (marqueur `<!-- vercel-usage -->`) au lieu d'en ouvrir une autre.
- **Refus ou réponse illisible** : le job finit en rouge avec un code, et l'issue (« Vercel :
  consommation illisible », ou un commentaire de celle qui est ouverte) le donne :

  | Code | Cause |
  |---|---|
  | `vercel_usage_missing_env` | `VERCEL_TOKEN` ou `VERCEL_ORG_ID` absent (pas d'issue) |
  | `vercel_usage_unauthorized` | HTTP 401 : jeton refusé |
  | `vercel_usage_forbidden` | HTTP 403 : le jeton n'a pas accès à la facturation de l'équipe |
  | `vercel_usage_not_found` | HTTP 404 ou 410 : équipe ou API inconnue |
  | `vercel_usage_bad_request` | HTTP 400 |
  | `vercel_usage_unavailable` | HTTP 429, 5xx ou réseau : relancer plus tard |
  | `vercel_usage_empty` | aucune ligne en 70 jours (mauvaise équipe ?) |
  | `vercel_usage_unreadable` | ligne qui n'est pas du JSON, sans coût ou sans période, ou unité inconnue |

  Avec un de ces codes, regarder la consommation à la main : Vercel → Usage.

Le workflow « Vercel usage » (`.github/workflows/vercel-usage.yml`) le lance chaque lundi à
7 h 17 UTC, hors de 6 h-9 h heure du Pacifique, et à la main (Actions → « Vercel usage » → Run
workflow). **À ajouter à la main** s'il n'est pas dans `.github/workflows/` (l'app GitHub des agents
ne peut pas pousser de workflow) : tant qu'il manque, rien ne surveille la consommation. Contenu :

```yaml
# #2033: weekly check of the Vercel team's usage and spend against the Pro plan
# (ci/vercel-usage.sh, docs/SETUP.md, « Consommation Vercel »). Read only; at 60 % of what the
# plan includes, or on a spend beyond it, it opens (or comments) one issue for the owners.
# Secrets of the "production" environment:
# VERCEL_TOKEN, VERCEL_ORG_ID.
name: Vercel usage

on:
  schedule:
    # Monday 07:17 UTC: Sunday night in California, outside 06:00-09:00 Pacific.
    - cron: "17 7 * * 1"
  workflow_dispatch:

permissions:
  contents: read

jobs:
  usage:
    name: Check the Vercel usage
    runs-on: ubuntu-latest
    timeout-minutes: 5
    environment: production
    permissions:
      contents: read
      issues: write
    concurrency:
      group: vercel-usage
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
      - name: Compare the usage with the Pro plan
        env:
          VERCEL_TOKEN: ${{ secrets.VERCEL_TOKEN }}
          VERCEL_ORG_ID: ${{ secrets.VERCEL_ORG_ID }}
          GH_TOKEN: ${{ github.token }}
          AGENTS_OWNER: ${{ vars.AGENTS_OWNER }}
        run: ci/vercel-usage.sh
```

## Préproduction

Chaque version est en ligne en préprod avant la prod (#634, décision du propriétaire du 13 nov. 2026).

- **Adresse** : https://french-track-preprod.vercel.app, cachée aux moteurs de recherche
  (`NEXT_PUBLIC_SITE_NOINDEX=1` au build : balise `noindex` et `robots.txt` qui interdit tout),
  réservée au propriétaire et aux invités (#692, voir « Ouvrir et partager la préprod » plus bas).
- **Projets séparés** : projet Supabase `french-track-preprod`, projet Vercel
  `french-track-preprod` (équipe `frenchtrackprono`), environnement GitHub `preprod`. Aucun
  secret ni aucune donnée de prod : la base de préprod ne contient que des données fictives.
- **Déploiement continu** : chaque fusion dans `main` lance « Pre-production »
  (`.github/workflows/preprod.yml`) : migrations sur la base de préprod (`supabase db push` par `ci/preprod/db-push.sh` : un seul nouvel essai après 2 min sur une erreur de connexion, jamais sur une erreur de migration, #1993 ; puis les tâches `pg_cron` ralenties en préprod, `ci/preprod/cron-preprod.sql`, #2084), puis
  les notifications push (#1150, plus bas), puis `supabase/seed.sql` et le jeu de démo `supabase/preprod/demo.sql` (idempotents, voir plus bas ; rechargés seulement s'ils ont changé, #1993),
  et rien sur Vercel.
- **Advisors de sécurité Supabase** (#1360) : `ci/preprod/advisors.sh` lit, après chaque fusion, les
  avertissements de sécurité de Supabase sur la préprod et ouvre une issue (`supabase-advisors`,
  sans milestone) pour les `WARN` et `ERROR` qu'aucune issue de ce label ne liste déjà ; la première
  liste donc tous ceux qui existent. Fermer l'issue vaut acceptation. Les
  fonctions ouvertes aux joueurs connectés n'y sont pas (325 des 335 avertissements au 27 déc. 2026) :
  l'app écrit par elles, et la relecture sécurité de chaque PR contrôle leurs droits. C'est la
  dernière étape du job `database` de `preprod.yml` ; son échec ne retient rien.
- **Mise en ligne du site** : une fois par version, après sa passe e2e verte, ou à la main (Actions →
  « Pre-production » → Run workflow, sans cocher `e2e`) : build et déploiement Vercel, puis test de
  fumée sur l'adresse de préprod (`ci/preprod/deploy.sh`). Un déploiement par fusion épuisait le plan
  gratuit ; la règle reste sur le plan Pro, pour limiter la dépense (décision du propriétaire du 22 déc. 2026) : entre deux versions, le site montre la
  précédente sur une base déjà à jour. Équipe Vercel en pause (`503 DEPLOYMENT_PAUSED`,
  plafond de dépense atteint, par exemple ; #2032) : rien n'est déployé, une ligne le dit dans le résumé du run, et le
  run reste vert ; dès que Vercel répond, déploiement et test de fumée redeviennent des contrôles
  normaux. Une version testée pendant la pause n'est donc pas en ligne : lancer la mise en ligne à
  la main ensuite. Aucun tag tant que Vercel est en pause (`release.sh` le refuse et garde le go ; ne
  pas en poser à la main) : le tag appliquerait les migrations de prod, puis le déploiement de prod
  échouerait. Une migration qui échoue arrête tout : le site de préprod n'est pas
  déployé, la prod n'est jamais touchée. À la main : Actions → « Pre-production » → Run workflow
  (seulement `main`). Toute version passe par là, correctifs `vX.Y.Z` compris : la préprod
  montre `main` avant que le tag ne le mette en prod.
- **Garde-fous** : le workflow refuse une autre branche que `main` et un `SUPABASE_PROJECT_REF`
  qui n'est pas celui de la préprod (un secret de prod collé par erreur). Le déploiement passe par
  le même `ci/vercel-deploy.sh` que la prod (voir « Déploiements Vercel ») : variables Supabase
  du projet Vercel de préprod vérifiées avant le build, déploiement direct sur l'adresse de préprod.
- **Retour arrière automatique** : si le test de fumée de la préprod échoue, le script remet le
  déploiement de préprod précédent par l'API Vercel et ouvre l'issue `bug` + `needs-human`
  « Déploiement annulé… » ; le run « Pre-production » reste rouge, ce qui fait attendre le tag.
  Après correction, le déploiement suivant reprend le domaine de lui-même (#827).
- **Pas de remise à zéro** : ce que le propriétaire crée à la main en préprod reste d'un
  déploiement à l'autre.
- **Historique inventé** (#1400) : `supabase/preprod/history.sql`, chargé juste après `demo.sql`
  (`ci/preprod/load-sql.sh supabase/seed.sql supabase/preprod/demo.sql supabase/preprod/history.sql`),
  pour que la préprod ressemble à la prod après un an de jeu. Même règles que `demo.sql` : tout est
  inventé (`@example.test`), idempotent (clés fixes, écrit seulement si absent, un 2e chargement
  n'ajoute rien), ensembliste et déterministe (`hashtext`, pas de `random()`). Contenu : 300 joueurs
  `hist-001…300` et 12 clubs fictifs ; les **deux saisons athlé précédentes** (`season_of`, N-1 et
  N-2), chacune avec 4 compétitions finies « historique » de 6 finales, leurs résultats, les pronos
  d'environ 60 % des joueurs et leurs points (même barème que `demo.sql`) ; 30 ligues de 3 à 200
  joueurs dont 6 clôturées sur N-1 (classements gelés). Rien dans la saison en cours ; trophées et
  badges laissés à l'attribution quotidienne. Le test `src/infra/preprod-demo.test.ts` le charge
  deux fois et mesure durée et taille. La CI e2e le charge aussi (`ci.yml`,
  `ci/e2e-load-history.sh`).
- **Jeu de démo** (#694) : `supabase/preprod/demo.sql`, versionné dans le dépôt, entièrement
  inventé, sans aucune lecture de la prod. `preprod.yml` le charge juste après
  `seed.sql` (`ci/preprod/load-sql.sh supabase/seed.sql supabase/preprod/demo.sql`, #743), mais seulement
  s'il a changé (#1993, décision du propriétaire du 20 déc. 2026 : chaque rechargement vidait le budget
  d'E/S disque de la base gratuite) : `ci/preprod/demo-changed.sh` compare le commit déployé à celui du
  dernier run « Pre-production » réussi sur `main` (les passes e2e ne comptent pas), sur `supabase/seed.sql`,
  `supabase/preprod/`, `ci/e2e-history-on` et les scripts de chargement
  (`ci/preprod/load-sql.sh`, `owner.sh`, `owner.sql`) ; une migration seule ne le recharge plus
  (#2084 : le 21 déc. 2026, presque chaque fusion en avait une). Rien de changé : l'étape est sautée, avec une ligne
  dans le journal. Au moindre doute (GitHub muet, aucun déploiement trouvé, commit introuvable) et à
  chaque lancement à la main : rechargement. Il contient :
  - 6 compétitions, « démo » dans le nom : une terminée avec résultats (Diamond League, il y a
    2 jours), une en cours (championnat international : les épreuves d'hier ont leurs résultats),
    quatre à venir (championnats de France, un meeting en salle, deux Diamond League) ;
  - 60 athlètes inventés (30 F, 30 H) sur 7 disciplines par sexe, chacun avec PB et SB, et un prix
    Manager ;
  - 20 joueurs fictifs `demo-1…20@example.test` (Démo Gazelle, Démo Perche…), sans mot de passe,
    leurs pronos et leurs points sur les épreuves terminées ;
  - 40 joueurs fictifs `demo-101…140@players.example` (« Démo Tribune 1 » à « Démo Tribune 40 », #2894),
    avec un prono sur les 12 finales de la compétition terminée, et un défi FrenchTrack calculé sur son
    100 m femmes : les chiffres des « Stories » écartent `@example.test`, en préprod comme en prod, et
    demandent le minimum de pronos `STORY_MIN_PREDICTIONS` (`src/domain/evening-story.ts`). Cette soirée a donc ses quatre visuels prêts. Le back-office liste les soirées
    des 7 derniers jours : plus de 5 jours après le dernier chargement, relancer `preprod.yml` à la main
    pour la retrouver. Domaine réservé (RFC 2606), qui ne reçoit aucun e-mail ; ces comptes ne sont pas
    proposés par « Se connecter en tant que » ;
  - 3 ligues de pronos (dont une publique et une limitée aux sauts et lancers) et 3 ligues
    Manager : « Démo Manager » (4 joueurs, mercato fermé, équipes de 12, 6 journées tirées,
    compositions, scores de la 1re journée, donc un classement), « Démo Direct » et « Démo
    Mercato » (ci-dessous) ;
  - dans la compétition en cours, une épreuve (1500 m hommes) partie 20 minutes avant le
    chargement : verrouillée, sans résultat ;
  - 4 comptes de recette (#944), à incarner par « Se connecter en tant que » (#637, plus bas),
    jamais admins, chacun gardé dans son état à chaque chargement :

    | Compte | État | Ce qu'il permet de tester |
    |---|---|---|
    | Démo Nouveau (`demo-21@example.test`) | profil seul : aucun prono, aucune ligue, ni club | premier passage : accueil, écrans vides et leur action suivante, premier prono, rejoindre ou créer une ligue |
    | Démo Mercato (`demo-22@example.test`) | dans la ligue Manager « Démo Mercato » (4 joueurs), mercato ouvert : le tour en cours finit un jour après le chargement, le suivant est à venir | catalogue, enchères, budget, tour en cours et compte à rebours |
    | Démo Direct (`demo-23@example.test`) | dans « Démo Direct » (saison commencée sur la compétition en cours : 1re journée en cours, points d'hier déjà tombés, épreuves à venir) et dans « Démo Club du jeudi », pronos sur toute la compétition en cours | confrontation Manager en direct ; épreuve verrouillée en cours avec les pronos des amis de la ligue |
    | Démo Joker (`demo-24@example.test`) | pronos sur la compétition finie et la compétition en cours, des points, le badge « Chasseur », son Double déjà joué dans « Démo Les Sprinteurs » sur la compétition en cours | points et classements, badges, « Mes jokers » d'une ligue (Double joué, quatre à jouer) |

    Pour garder ces états : les épreuves des compétitions finie et en cours sont rouvertes le
    temps du chargement (pronos et compositions de ces comptes), puis reprennent leurs dates ; le
    mercato de « Démo Mercato » est rouvert s'il a été fermé à la main (son calendrier retiré) et
    son tour en cours, quel qu'il soit, est recalé pour finir un jour après le chargement.

  Les dates sont relatives au jour du chargement (heure de Paris) et recalées à chaque
  déploiement : il y a toujours une compétition finie, une en cours et des compétitions à venir.
  Relancé, il ne crée aucun doublon (clés fixes, écrit seulement ce qui manque) et ne supprime rien
  de ce que le propriétaire a créé à la main ; seuls les dates des lignes de démo et les points des
  joueurs de démo sont réécrits. Vérifié en CI : deux chargements de suite sur Supabase local
  donnent les mêmes comptes et gardent les quatre comptes de recette dans leur état
  (`src/infra/preprod-demo.test.ts`). À la main en local :
  `docker exec -i supabase_db_french-track-prono psql -U postgres -v ON_ERROR_STOP=1 -q < supabase/preprod/demo.sql`.
- **Tests e2e contre la préprod** (#695, #743) : pas à chaque fusion (la suite épuisait la base
  gratuite de préprod, décision du propriétaire du 15 nov. 2026) mais une fois par version, avant
  le tag (`release.sh` lance `preprod.yml` avec `e2e=true` : run « Pre-production e2e », sans
  migrations ni déploiement), et seulement les **parcours critiques** de
  `ci/preprod/critical-specs.txt` (décision du 14 déc. 2026, #1591 ; réduits de 18 à 4 fichiers le
  22 déc. : ce que les réglages ou les comptes de la base hébergée peuvent casser ; toute la suite tourne déjà dans
  la CI de chaque PR ; `full=true` relance toute la suite en préprod). Plus de passage quotidien
  depuis le 22 nov. 2026 (décision du propriétaire). **Passe hebdomadaire** (#1592) :
  `preprod-weekly.yml` rejoue toute la suite le dimanche vers 2 h (heure de Paris, 01 h 17 UTC), en
  quatre lots séparés de 20 min pour ménager le budget d'E/S disque de la base gratuite
  (`docs/e2e-preprod-cost.md`) ; dans le groupe `preprod` (jamais pendant une passe de release ni un
  déploiement). Elle ne retient jamais une version (#1993) : avant chaque lot, et chaque minute de la
  pause, `ci/preprod/weekly-gate.sh` l'arrête (run vert, sans tester, une ligne dans le journal) si
  elle tourne hors de 01 h-05 h UTC (GitHub retarde les tâches programmées ; un lancement à la main
  passe à toute heure) ou si un run de `preprod.yml` (déploiement, passe de release) attend : le lot
  en cours finit, le suivant ne part pas. Un échec ouvre une issue
  « Préprod (passe hebdomadaire) » **sans milestone** : elle ne retient aucun tag. Une issue d'échec
  ne se ferme « de nouveau vert » que si tous ses tests ont tourné dans la passe et sont verts. **Passage partiel** (décision du 6 déc. 2026, #1396) : après un passage complet rouge,
  si tous les fichiers changés depuis son commit sont sous `e2e/` (`ci/agents/e2e-rerun-mode.sh`),
  `release.sh` lance `preprod.yml` avec `e2e=true` et `failed_run=<id du run rouge>` : run
  « Pre-production e2e partiel (n tests) », qui ne relance que les tests ratés (`.last-run.json` du
  run rouge, gardé en artefact avec le SHA). Un autre fichier changé : suite complète. Un passage
  partiel vert sur le commit même du passage rouge (aucun commit depuis) = test instable : pas de
  tag. L'issue « Go prod » liste le passage complet et le passage partiel. L'issue d'échec que le
  passage rouge ouvre dans le milestone ne compte pas comme « dernière issue fermée » : la fermer
  avec son correctif ne fait pas oublier le passage rouge (#1527). Les tests réussis du run rouge
  se lisent dans ses journaux (`ci/preprod/passed-tests.sh`), qui échoue avec l'erreur de GitHub
  plutôt que de relancer en silence toute la suite. Le run appelle le job `.github/workflows/preprod-e2e.yml`. **Où tournent les passes** (#2032) :
  pas sur la préprod Vercel. `ci/preprod/e2e-local.sh` construit l'app sur le runner GitHub
  (`npm run build`), la sert avec `next start` sur `localhost` seulement, branchée sur le projet
  Supabase de préprod (mêmes variables que le projet Vercel de préprod ; clé anon par le secret
  `SUPABASE_ANON_KEY`, ou à défaut lue par l'API de gestion), puis lance Playwright avec
  `E2E_BASE_URL=http://localhost:3000`. Pourquoi : la prod et la préprod de l'équipe Vercel
  partagent le même crédit mensuel (plan Pro depuis le 22 déc. 2026 : on limite la dépense) ; sur
  l'ancien plan gratuit Hobby, le dépassement mettait l'équipe en pause jusqu'à 30 jours (arrivé le
  21 déc. 2026, prod comprise). Une passe envoie des milliers de requêtes : elles restent sur le
  runner. Mêmes specs, mêmes lots, mêmes issues d'échec, mêmes relances partielles (`tests`,
  `failed_run`) ; un déploiement Vercel en échec ou sauté ne saute aucun test. Garde-fous du
  script : projet Supabase de préprod seulement, clé `service_role` refusée dans toute variable
  `NEXT_PUBLIC_` (elle reste côté serveur), aucune clé affichée, ni secret de contournement Vercel
  ni vidage de cache envoyé ailleurs qu'au serveur local. Le SQL des tests passe par l'API de gestion Supabase (renvoyé jusqu'à 6 fois, une trentaine de secondes, sur une erreur de
  passerelle 502, 503 ou 504, #871, ou quand l'API n'arrive plus un moment à vérifier le jeton :
  500 « Failed to check user auth status », 401 « Invalid access token », #888), la connexion des
  comptes de test par l'API admin (création déjà confirmée et `generateLink`, clé `service_role`
  de la préprod, #793) : aucun e-mail envoyé, sauf pour le seul test qui passe par « Recevoir mon
  code », dont le code vient aussi de `generateLink`. Un passage complet n'envoie donc plus qu'un
  e-mail (à vérifier dans les journaux Auth : pas de `user_confirmation_requested` en série). Avant la suite, `e2e/preprod-events.ts` lance `supabase/dev/open_events.sql` sur la
  préprod, comme `db:open-events` en local (#776) : l'Ultimate Championship y est déplacé à partir
  de « maintenant », ses résultats officiels retirés. À la fin du passage, réussi ou non,
  `e2e/teardown.ts` le remet dans son état réel (#1218) : `ci/preprod/restore-ultimate.sql` retire
  ce que les tests y ont laissé (résultats, feuilles de résultats, points tirés de ces résultats),
  puis `supabase/seed.sql`, rechargé, réécrit les dates du 11 au 13 sept. 2026, les statuts
  « terminé » de la compétition et de ses épreuves (le seed les met à jour, il ne fait pas que les
  créer) et les résultats officiels. Les données restent dans le seed seul ; les pronos ne sont pas
  touchés (ceux des comptes de test partent avec eux, ceux des joueurs de démo restent). Les deux
  scripts relancés donnent le même état (`src/infra/preprod-restore-ultimate.test.ts`). Un passage
  coupé avant le teardown (délai du job dépassé) laisse la compétition ouverte jusqu'au passage
  suivant ; le déploiement suivant remet déjà ses dates et statuts (seed). Les trois clubs inventés du seed sont écrits
  seulement s'ils manquent (le seed est rechargé à chaque déploiement) ; les copies des anciens
  chargements sont fusionnées dans la plus ancienne (`src/infra/seed-clubs.test.ts`).
  Les comptes admin de test sont des joueurs `e2e-…` passés admin en SQL, puis passés par la
  double vérification comme une personne (#1296, `passSecondFactor` dans `e2e/admin.ts`) : le test
  lit la clé affichée sous le QR code et calcule le code de l'appli (`src/infra/contract/totp.ts`).
  Aucune clé n'est donc gardée, ni dans le dépôt ni dans les secrets, et rien de propre aux tests
  n'existe en prod. Les joueurs de démo ne sont jamais admins : ils ne voient jamais la double
  vérification. Le compte du propriétaire (ci-dessous) la configure avec sa propre appli au
  premier passage dans le back-office de préprod. À la fin
  de chaque passage, réussi ou non, `ci/preprod/cleanup-e2e.sql` supprime les comptes
  `e2e-…@example.test` (avec leurs ligues, pronos et points, donc hors de tout classement ; sauf le
  joueur `e2e-perf-…` d'une mesure de vitesse commencée depuis moins de 5 h, #2528), les
  ligues « E2E … », les compétitions `test-…` / `e2e-…` et celles des tests Manager et feuille de
  résultats (`mduel-…`, `align-…`, `align-bare-…` « Meeting Vide », `feed-…`, `sheet-…`… suivies
  du numéro du passage, #788, #947), les ligues Manager des comptes de test (« Sprinteurs … »), les
  athlètes, clubs, disciplines, sondages, épisodes et faits inventés par les tests (#947) ; le jeu
  de démo et le seed n'utilisent jamais ces noms. En local et dans la CI de chaque PR, le teardown
  vérifie ensuite qu'aucun compte, compétition, ligue, ligue Manager, athlète, club, discipline,
  sondage, épisode ou fait créé pendant le passage ne reste (`e2e/leftovers.ts`) : un test qui
  invente un nouveau nom l'ajoute au script, sinon la CI est rouge. Un athlète de test a toujours un
  slug `e2e-…`, ou `inventee-…` quand le back-office le tire d'un nom sans chiffre
  (« Inventée … ») : le teardown refuse tout autre athlète créé pendant le passage, même supprimé
  par son test (`e2e/test-athletes.ts`, #2400). Le nettoyage enlève aussi les pronos des joueurs
  inventés (`@example.test`, `@players.example`) qui citent un athlète de test, sinon l'athlète resterait. Le même script tourne aussi
  au début de chaque passage sur la préprod (`e2e/fresh-start.ts`, #1361) : un passage coupé avant
  son teardown ne gêne pas le suivant. Les passages se suivent (groupe de concurrence `preprod`),
  donc rien de ce qui reste au début n'appartient à un passage en cours. Aucun test ne dépend d'un
  réglage global du back-office, et aucun ne le change : un joker coupé par l'admin reste coupé,
  chaque test donne lui-même toutes les cartes à sa ligue (`giveEveryJoker`,
  `src/infra/contract/database.ts` ; un joker coupé sur la préprod avait fait échouer #1334). Le
  réglage lui-même (un joker coupé n'est pas donné aux nouvelles ligues) est couvert par pgTAP. Le SQL des tests refuse tout autre projet que celui de la préprod
  (`preprodProjectRef`, `src/infra/contract/database.ts`) : jamais la prod. Chaque test Manager
  crée sa propre saison de 10 compétitions dans le futur (« Saison Manager <tag> 1…10 »,
  `e2e/manager-season.ts`) et la supprime à la fin, réussi ou non, avec les ligues Manager créées
  dessus : plus de compétition partagée d'un test ou d'un passage à l'autre. Pendant un passage
  (40 min environ), les objets d'un test en cours restent visibles des joueurs de préprod (les
  cacher : #1339). Un test en échec ouvre une issue `bug` qui mentionne le propriétaire
  (`ci/preprod/regression-report.sh`, décision du propriétaire pour #695 : une issue seulement
  quand c'est rouge) ; rien n'est signalé quand tout passe. Une suite d'avant tag rouge fait
  attendre le tag jusqu'au commit suivant. Tant que les secrets e2e ci-dessous
  manquent, les tests sont sautés avec un avertissement, sans bloquer la chaîne (#741). Le changement
  d'e-mail (`profile-edit.spec.ts`) est sauté en préprod : aucune API ne donne son code. Un agent ne peut pas pousser de workflow : il décrit dans sa PR le changement, que le
  propriétaire (ou une session locale) applique dans `.github/workflows/`.
- **Compte du propriétaire** (#769) : `ci/preprod/owner.sh` (SQL dans `ci/preprod/owner.sql`)
  crée ou retrouve le compte de l'e-mail `PREPROD_OWNER_EMAIL` (secret de l'environnement
  `preprod`, jamais écrit dans le dépôt ni dans les journaux), pseudo `admin` (gardé si un autre
  compte l'a déjà), rôle admin, sans mot de passe : connexion par le code reçu par e-mail. Il le
  rend membre de chaque ligue qu'un joueur pourrait encore rejoindre (#784), jamais d'une ligue
  que les règles d'entrée refuseraient : la Ligue FrenchTrack officielle, les ligues de pronos
  où il reste une épreuve à pronostiquer et qui ont de la place (#1202), les ligues Manager au
  mercato pas ouvert et sous le nombre de joueurs prévu par leurs compétitions (#781). Il retire
  le compte des ligues Manager qu'un passage précédent avait fait déborder.
  `ci/preprod/load-sql.sh` le lance après le seed et le jeu de démo,
  et après le nettoyage des comptes e2e (déploiement et suite e2e d'avant tag) : idempotent, sans
  doublon. Les ligues créées par les tests pendant un passage le sont après lui et supprimées à la
  fin : le compte n'entre ni dans leurs membres ni dans leurs classements. Sans le secret, l'étape
  est sautée avec un avertissement ; un `SUPABASE_PROJECT_REF` autre que celui de la préprod est
  refusé. Une équipe Manager appartient toujours à une ligue : le compte ne voit les compositions
  que des ligues Manager où il est entré avant le mercato. Attention : dans une ligue Manager
  dont le mercato n'est pas encore fermé, ce compte compte comme un participant (nombre pair pour
  lancer la saison, équipe complétée à la fermeture), à garder en tête quand on teste une ligue
  Manager à la main.
- **Pas de captcha** en préprod (pas de clé Turnstile) ; **notifications push** seulement si les clés VAPID y sont posées (#977, « Tester une notification »).
- **Rappels push en préprod** (#1150) : avec `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY` dans
  l'environnement GitHub `preprod` (et `SENTRY_DSN`, facultatif), « Pre-production » fait après
  les migrations la même étape que la prod (`ci/push-deploy.sh`, « Notifications push ») : Edge
  Function `push-notifications` déployée sur le projet de préprod, ses secrets posés, son adresse
  et un nouveau `PUSH_CRON_SECRET` écrits dans le Vault de préprod (`push_notifications_url`,
  `push_notifications_secret`) ; `pg_cron` l'appelle chaque minute. Les joueurs de démo n'ont
  aucun appareil abonné : seuls les appareils abonnés en préprod reçoivent les rappels. Sans clés
  VAPID : un `::notice::`, rien d'autre. Un échec de cette étape n'arrête pas le déploiement.
- **Tests e2e contre la préprod** (#830) : la préprod n'épingle pas `COMPETITION_SLUG` et garde le
  jeu de démo et les restes des passages précédents. Un test vise donc sa compétition par son slug
  (ou la compétition par défaut, lue en SQL par `defaultCompetitionSlug` dans `e2e/competitions.ts`),
  donne des noms uniques à ce qu'il crée et ne suppose pas qu'il est seul sur une épreuve. Le test
  des notifications est sauté (pas de clé VAPID) ; un test a 2 minutes au lieu d'une, et une
  assertion attend 20 s au lieu de 5 (#880 : actions serveur et pages rafraîchies plus lentes).
- **Se connecter en tant qu'un joueur démo** (#637) : back-office → « Joueurs démo », bouton
  « Se connecter en tant que » ; un bandeau rappelle le joueur incarné et propose « Revenir à mon
  compte ». N'existe que si la variable serveur `PREPROD_DEMO_LOGIN=1` est posée dans le projet
  Vercel de préprod (jamais en prod : sans elle, la page répond « introuvable » et le menu n'a pas
  le lien). Réservé aux admins, limité aux comptes `@example.test` qui ne sont pas admins. Le jeton
  de connexion est fabriqué côté serveur avec `SUPABASE_SERVICE_ROLE_KEY` ; la session de l'admin
  est gardée dans un cookie httpOnly le temps de l'incarnation.
- **Ouvrir et partager la préprod** (#692, go du propriétaire du 14 nov. 2026) : Vercel
  Authentication (projet Vercel `french-track-preprod` → Settings → Deployment Protection) est
  allumée à la main par le propriétaire, jamais depuis le code. Sans être connecté à Vercel, on
  tombe sur la page de connexion Vercel ; le propriétaire ouvre la préprod connecté à son compte
  Vercel. Vérifier après l'activation que l'adresse `french-track-preprod.vercel.app` est bien
  protégée (selon le plan, la protection standard peut laisser passer le domaine de production
  du projet). Pour une personne hors de l'équipe Vercel (plan Pro : une place de plus coûte 20 $ par mois ; les places en lecture seule sont gratuites) :
  sur le déploiement, bouton « Share » → copier le lien partageable (`?_vercel_share=…`), qui
  ouvre la préprod sans compte Vercel ; le révoquer au même endroit quand le test est fini. Les
  automatismes passent par « Protection Bypass for Automation » (même page) : le secret généré
  là va dans le secret `VERCEL_AUTOMATION_BYPASS_SECRET` de l'environnement GitHub `preprod`,
  jamais dans le dépôt. Le test de fumée (`scripts/smoke.sh`, appelé par `ci/vercel-deploy.sh`)
  l'envoie dans l'en-tête `x-vercel-protection-bypass` ; les tests e2e (déploiement et test
  quotidien) l'envoient une fois au démarrage (`e2e/vercel-bypass.ts`) pour recevoir le cookie de
  contournement de Vercel, que chaque contexte du navigateur reprend : le secret ne part jamais
  vers Supabase. Le vidage du cache des tests (`/api/public-cache`) envoie le même en-tête. Sans le
  secret, rien ne change (prod, CI des PR, local). « Se connecter en tant que » (#637) marche
  derrière la protection : c'est le même site, une fois passé la page Vercel.
- **Mise en prod** : la prod suit toujours les tags, posés quand un milestone est fini, `main`
  vert, et que le propriétaire a fermé l'issue « Go prod vX.Y.Z » (décision du 22 nov. 2026,
  `ci/agents/README.md`, étape 6). Seul garde-fou : un run « Pre-production » en échec sur le
  commit de `main` (migrations, déploiement, test de fumée, ou la suite e2e lancée avant le tag)
  fait attendre le tag.

Secrets de l'environnement GitHub `preprod` (Settings → Environments → preprod), ceux du projet
de préprod, jamais ceux de la prod : `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`,
`SUPABASE_PROJECT_REF`, `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`,
`PREPROD_OWNER_EMAIL` (l'e-mail du compte du propriétaire, facultatif),
`VERCEL_AUTOMATION_BYPASS_SECRET` (le secret « Protection Bypass for Automation » du projet
Vercel de préprod, voir plus haut ; facultatif tant que Vercel Authentication est éteinte), et pour les tests
e2e `SUPABASE_URL` (`https://<ref>.supabase.co`), `SUPABASE_SERVICE_ROLE_KEY` et
`PUBLIC_CACHE_FLUSH_SECRET` (une valeur aléatoire, la même que dans le projet Vercel de préprod :
elle ouvre `/api/public-cache` aux tests ; après chaque `sql(...)`, le test attend que le cache
ait bien expiré, chaque tag à son tour (#840), et s'arrête avec la raison si le vidage est refusé, #814). Réglages Auth de la préprod pour les tests : un SMTP
personnalisé (le SMTP intégré de Supabase refuse les adresses hors équipe), une limite d'envoi
d'e-mails relevée (la suite inscrit une soixantaine de joueurs) et un délai minimal court entre deux
codes pour une même adresse. La limite d'envoi est relevée d'elle-même à 500 par heure avant chaque
passage (`e2e/preprod-auth.ts`, API de gestion Supabase, projet de préprod seulement, #787) : à
30 par heure (valeur par défaut avec un SMTP personnalisé), deux passages dans l'heure
l'épuisaient quand chaque inscription de test envoyait un e-mail, et toutes les inscriptions
tombaient en `AUTH_UNAVAILABLE` jusqu'à l'heure suivante. Depuis #793 les comptes de test
n'envoient plus d'e-mail ; ce relèvement reste en filet de sécurité.
Si le changement est refusé, le journal du test le dit par un avertissement. Les variables de
l'application (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`NEXT_PUBLIC_SITE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PUBLIC_CACHE_FLUSH_SECRET`,
`PREPROD_DEMO_LOGIN=1`) vivent dans le projet Vercel de préprod (`PUBLIC_CACHE_FLUSH_SECRET` et
`PREPROD_DEMO_LOGIN` jamais en prod).

## Test de la prod après déploiement

Le workflow « Production smoke test » (`.github/workflows/smoke.yml`, script `scripts/smoke.sh`)
ouvre l'accueil, les épreuves, une page d'épreuve (la première liée par `/epreuves` ; s'il n'y en a
pas ce jour-là, il suit quelques liens de jours et de compétitions de la page, #788), « Comment jouer », la connexion et les mentions
légales de www.frenchtrackprono.com : après chaque déploiement de production (lancé aussi en fin
de workflow de déploiement, #405), chaque jour à 6 h 17 (heure de Paris en hiver, ce qui repère aussi un projet Supabase en pause) et à la
demande (onglet Actions → Run workflow). Pas de relance : un échec est signalé par e-mail.
Pour l'essayer ailleurs : `scripts/smoke.sh http://localhost:3000`.

## Réglages Auth de la prod (Supabase, à la main)

Le fichier `supabase/config.toml` ne règle que le Supabase local. En prod **et en préprod** (Authentication, les mêmes réglages dans les deux projets) :

| Où | Réglage |
|---|---|
| Sign In / Providers → Email | « Confirm email » **activé** et « Secure email change » **activé** (un code à l'ancienne adresse et un à la nouvelle, #1278 ; sans « Confirm email », Supabase ignore le code de l'ancienne adresse et change l'adresse dès le premier code. Se connecter avec le code à 6 chiffres confirme l'adresse : rien ne change pour le joueur) ; OTP valable 600 s |
| Emails → Templates | les quatre modèles de « Modèles d'e-mails » ci-dessous |
| Attack Protection → Captcha | Turnstile activé avec la **clé secrète** du widget Cloudflare ; la clé publique va dans Vercel (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`, #331). Sans clé publique, la page de connexion n'affiche pas de captcha (local, CI). **Ordre** : clé publique dans Vercel et redéploiement d'abord, captcha Supabase ensuite (sinon plus personne ne reçoit de code) |
| Multi-Factor (Configuration) → TOTP (App Authenticator) | **Enabled** (inscription et vérification ; c'est le réglage par défaut de Supabase, à vérifier) (#1296 : le back-office exige la double vérification ; sans ce réglage, aucun admin n'ouvre plus le back-office). **Ordre** : préprod avant la fusion de #1296 (chaque fusion part en préprod), prod avant le tag de la version |

### Modèles d'e-mails

Les quatre fichiers sont écrits par `node scripts/email-templates.mjs` (#2598), qui sert aussi
à l'e-mail des comptes inactifs : on change le script, pas les fichiers. Dans Supabase, on colle
le sujet et tout le contenu du fichier :

| Modèle Supabase (Emails → Templates) | Fichier | Sujet |
|---|---|---|
| Magic Link | `supabase/templates/sign_in.html` | Ton code de connexion French Track Prono |
| Confirm signup | `supabase/templates/first_sign_in.html` | Bienvenue, ton dossard t'attend |
| Change Email Address (envoyé aux deux adresses) | `supabase/templates/email_change.html` | Confirme ton changement d'adresse French Track Prono |
| Security → Email address changed (notification **activée**, part à l'ancienne adresse, #1278) | `supabase/templates/email_changed_notification.html` | Ton adresse e-mail French Track Prono a changé |

Les images viennent du site (« Site URL » du projet Supabase) : on colle les modèles **après** la
mise en ligne de la version qui les sert (`/brand/email/`, `/installer`), en préprod d'abord,
puis en prod, et on se connecte une fois sur chacun. Le suivi des ouvertures et des clics reste
désactivé chez le service d'envoi (Resend) : ni pixel, ni lien réécrit.

## Comptes inactifs (2 ans)

Le workflow « Inactive accounts » (chaque nuit, ou à la main) prévient par e-mail les joueurs
sans activité (connexion, prono ou réaction) depuis 23 mois, puis supprime à 24 mois ceux qui
n'ont rien fait depuis l'e-mail (au moins 3 semaines après), comme « Supprimer mon compte ».
Règles : migration `20261109030000_inactive_accounts.sql` (testées en pgTAP). Secrets en plus de
ceux des migrations : `RESEND_API_KEY` et `RESEND_FROM` (environnement « production »). Sans eux,
personne n'est prévenu, donc personne n'est supprimé.

## Trophées (chaque matin)

Le workflow « Trophies » (`.github/workflows/trophies.yml`, script `scripts/award-trophies.mjs`,
#1134, activé par #1269) attribue chaque matin à 5 h 23 UTC les trophées de la saison en cours et, le mois qui suit la bascule de saison (octobre par défaut, #1225), ceux
de la saison qui vient de finir (top 10 du général), en prod puis en préprod (ou à la main, onglet
Actions → Run workflow, en choisissant le site). Il lance le même calcul que le bouton
« Attribuer les trophées » de `/admin/trophees`, qui reste pour une relance à la main. Les
nouveaux trophées sont annoncés dans le fil de leur ligue et par notification (famille « Ma
ligue ») ; relancer n'ajoute rien et n'annonce rien de plus. Secrets :
`SUPABASE_SERVICE_ROLE_KEY` et `SUPABASE_PROJECT_REF` dans les environnements « production » et
« preprod », comme pour Wikidata (#1269) ; sans eux, le workflow échoue.

## Tours d'enchères du Manager

Le job pg_cron `manager-rounds` (chaque minute, posé par la migration
`20261123100000_manager_rounds_cron.sql`, #1158 ; un passage à la fois, voir
`docs/decisions/taches-cron.md`) lance `private.close_manager_rounds()` : il ouvre
les mercatos dont la date de début est passée et la cible atteinte, clôt les tours d'enchères du
mercato French Track Manager dont l'heure est passée et attribue les athlètes (règles dans
`supabase/migrations/20261111170000_manager_awards.sql`), ouvre le tour suivant tant qu'un joueur
est encore dans le mercato, puis clôt les mercatos à leur date limite, le début de la saison
(`supabase/migrations/20261129110000_manager_open_ended_mercato.sql`, #1166). Il
rejoue sans double attribution. Aucun workflow ni secret : la migration suffit, en préprod comme
en prod. Pour le lancer à la main : `select private.close_manager_rounds();` dans l'éditeur SQL.

## Notifications push

Les joueurs qui les ont activées depuis leur profil reçoivent des rappels groupés, réglés dans
« Mes rappels » (#681) : « Pronos oubliés » avant le verrouillage des finales de la soirée sans
podium, « Résultats du soir » une fois tous leurs points calculés (règles dans
`supabase/migrations/20261114070000_reminder_settings.sql`, élargie aux compétitions que ses
ligues comptent par `20261123090000_remind_league_competitions.sql`), et les rappels Manager (#836) : fin
de tour de mercato, alignement non validé, duel terminé
(`supabase/migrations/20261114090000_manager_reminders.sql`).

L'envoi tourne dans Supabase (#502) : chaque minute, `pg_cron` appelle l'Edge Function
`push-notifications` (`supabase/functions/`), qui envoie ce qui est dû. La logique d'envoi est
dans `supabase/functions/_shared/push.mjs`, partagée avec le workflow « Push notifications »,
qui ne se lance plus qu'à la main (une tâche planifiée de GitHub part en retard, ou pas du tout).

Mise en route, une seule fois :

1. Générer une paire de clés : `npx web-push generate-vapid-keys`.
2. GitHub, environnement « production » : secrets `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY`.
3. Vercel, variables d'environnement de production : `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (la clé
   publique seulement).
4. Poser un tag (une version) : le workflow « Database migrations », après les migrations, déploie
   l'Edge Function, lui donne ses secrets (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` et un
   `PUSH_CRON_SECRET` tiré au hasard à chaque version), puis écrit dans Supabase Vault l'adresse
   de la fonction et ce même secret (`private.push_set_secrets`), par `ci/push-deploy.sh`. Sans
   les clés VAPID, rien n'est déployé (un `::notice::` sur le run) et `pg_cron` n'appelle rien. Sans `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, le bouton
   n'apparaît pas.
5. Facultatif (#527) : GitHub, environnement « production », secret `SENTRY_DSN` = le DSN du
   projet Sentry (le même que `NEXT_PUBLIC_SENTRY_DSN`, `docs/sentry.md`). Le workflow le donne à
   l'Edge Function avec ses autres secrets ; un passage en échec (exception, ou envois refusés
   autrement que par 404/410) arrive alors dans Sentry. Sans lui, la fonction marche pareil et ne
   signale rien.

Vérifier : Supabase > Integrations > Cron, tâche `push-notifications` (un passage par minute) ;
Edge Functions > `push-notifications` > Logs (« n notification(s) envoyée(s) »). Une réponse 401
veut dire que le secret de la fonction et celui de Vault diffèrent : reposer un tag les réaligne.

La clé privée ne va jamais dans Vercel ni dans le dépôt ; aucun secret dans une migration. Sur iPhone, les notifications ne
marchent qu'une fois l'appli ajoutée à l'écran d'accueil (iOS 16.4 ou plus).

**Tester une notification** (#977) : Actions > « Push notifications » > Run workflow, `test` coché,
`target` = production ou preprod. Le workflow envoie un exemple de chaque notification (24 au total, données fictives, chacune avec son `tag` : pronos oubliés, résultats du soir, Manager dont la raclée et chaque révélation de tour de mercato, chaque chambrage, réactions, programme, puis « 🔔✅ Test réussi ») à chaque appareil
abonné du compte dont l'e-mail est dans le secret `PUSH_TEST_EMAIL` de cet environnement (en
préprod, `PREPROD_OWNER_EMAIL` suffit). Aucun appareil abonné : avertissement « Aucun appareil
abonné pour ce compte ». En préprod, il faut d'abord les clés VAPID : `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
dans le projet Vercel de préprod, `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY` dans l'environnement
GitHub `preprod` (une paire à part ou celle de la prod), puis un déploiement de la préprod (qui
met aussi en route les rappels automatiques de la préprod, #1150, voir « Préproduction »).
## Sentry (erreurs en prod)

Optionnel : voir `docs/sentry.md` (compte UE, `NEXT_PUBLIC_SENTRY_DSN` dans Vercel, jeton pour
les source maps dans l'environnement GitHub « production »). Pour le bloc « Santé de l'app » du
tableau de bord (#1294), Vercel (production) a aussi `SENTRY_READ_TOKEN` (jeton personnel, portée
`org:read` seule) et `SENTRY_ORG` (`SENTRY_PROJECT` facultatif) ; sans eux, la ligne renvoie vers Sentry.

## Flux du podcast (annonce prête à chaque épisode)

#1329 : une tâche planifiée (`scripts/podcast-feed.mjs`) lit **une seule adresse de flux RSS** (https),
réglée par un admin dans « Annonces et sondages » (bloc « Flux du podcast »), et range chaque
nouvel épisode dans « Prêtes à publier » : titre, sous-titre et lien d'écoute remplis, un tap pour
publier. Un épisode déjà proposé ne revient pas, même ignoré. Le contenu du flux n'est pas fiable :
texte nettoyé (sans HTML), titre de 60 caractères, sous-titre de 120, lien https du même domaine que
le flux (`src/domain/podcast.ts`). Un épisode n'est jamais relié à une course. Chaque passage écrit
une ligne `podcast-feed` dans `job_runs`.

**Où trouver l'adresse du flux** : chez l'hébergeur du podcast, dans les réglages de l'émission,
rubrique « Flux RSS » (« RSS feed »), puis « Copier ». Elle commence par `https://`.

Le workflow (`.github/workflows/podcast-feed.yml`, à créer à la main : un agent n'a pas le droit
d'écrire dans ce dossier) : toutes les heures, `workflow_dispatch` avec le choix `production` /
`preprod`, `environment` du site, secrets `SUPABASE_SERVICE_ROLE_KEY` et `SUPABASE_PROJECT_REF`
comme `wikidata.yml`, puis `npm ci --ignore-scripts --no-audit --no-fund` et
`node scripts/podcast-feed.mjs`.

## Import des clubs d'athlétisme

Le workflow « Clubs import » (le 2 de chaque mois, ou à la main depuis l'onglet Actions) lit les
clubs sportifs actifs de l'API Recherche d'entreprises (`scripts/clubs/fetch.mjs`), écarte les
autres sports et remet les noms en forme (`scripts/clubs/import.mjs`, règles dans
`src/domain/club.ts`), puis les envoie à `import_clubs()` en prod par l'API de gestion Supabase
(mêmes secrets que les migrations). Un club = un SIREN : relancer ne crée pas de doublon.
Les fichiers produits restent en artefact « clubs » pour vérification.

## Import Wikidata

Le workflow « Wikidata » (`.github/workflows/wikidata.yml`, script `scripts/wikidata/update.mjs`,
#1193 ; ajouté à la main dans `.github/workflows/`, l'app GitHub des agents ne pouvant pas pousser
de workflow : le contenu est donné plus bas) met à jour les fiches athlètes depuis
Wikidata chaque lundi à 4 h 37 UTC, en prod (règles : `docs/decisions/athletes-wikidata.md`).

**Lancement manuel** : Actions → « Wikidata » → Run workflow, `target` = production ou preprod.
En local, contre une base : `SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/wikidata/update.mjs`.

**Secrets** (environnements GitHub « production » et « preprod », #1269) :
`SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API Keys → clé `service_role` ou
« secret » du projet ; GitHub → Settings → Environments → l'environnement → Add environment
secret) et `SUPABASE_PROJECT_REF` (celui des migrations). Le jeton de gestion n'est pas utilisé :
il ne peut pas lire les clés, et ne doit pas. Elle ne quitte pas le runner ; sans elle, le workflow
échoue (étape « Check the secrets »).

**Ce que fait un passage** (cas d'usage `updateFromWikidata`, `src/application/wikidata-update.ts`) :

- athlètes `unknown` : deux recherches (anglais puis français) ; un lien sûr est enregistré tout
  seul, sinon l'athlète passe en `to_review` avec ses candidats (nom, description, date de
  naissance, pays), à valider dans le back-office ;
- athlètes `linked` (et ceux reliés dans le passage) : élément relu par lots de 50, date de
  naissance, lien Wikipédia et PB mis à jour ;
- athlètes `absent` ou `to_review` : pas cherchés ; un lien posé ne change jamais de lui-même ;
- PB : un PB de Wikidata remplace un PR non vérifié de la même discipline (y compris les fiches
  non vérifiées de la prod, qui passent en `source = 'wikidata'`), sauf un PR de nos résultats
  meilleur que lui ; jamais un PR vérifié ; sans marque dans Wikidata, la ligne reste telle quelle ;
- Wikidata est lu en série, une requête par seconde au plus, avec `maxlag=5` : le premier passage
  sur toute la base peut durer plus d'une heure ;
- refus de Wikidata (`maxlag`, 429, 503) : on attend le `Retry-After`, sinon 5 s puis deux fois
  plus à chaque essai, 6 essais au plus ;
- échec (réseau, réponse inconnue) : rien n'est effacé, le run finit en rouge, et le log donne la
  cause après `WIKIDATA_UNAVAILABLE` (statut HTTP, code d'erreur de l'API, `Retry-After`, message
  réseau ; jamais de secret) ;
- résumé en fin de passage : reliés tout seuls, relus, à valider, absents, PB mis à jour.

Contenu du workflow :

```yaml
name: Wikidata

# #1193: the weekly update of the athletes from Wikidata (scripts/wikidata/update.mjs, step 3 of
# docs/decisions/athletes-wikidata.md): linked athletes read again (birth date, Wikipedia link,
# PB), unknown ones searched (sure link saved on its own, else sent to the admin). Every Monday in
# production, or by hand from the Actions tab, in production or in pre-production. A failure
# (network, unknown answer) erases nothing and turns the run red.
# Secrets of each environment ("production", "preprod"): SUPABASE_SERVICE_ROLE_KEY (the
# service_role key of the project) and SUPABASE_PROJECT_REF (as for the migrations). The
# management token is not used: it cannot read the keys, and should not (#1269).
on:
  schedule:
    - cron: "37 4 * * 1"
  workflow_dispatch:
    inputs:
      target:
        description: Site
        type: choice
        options: [production, preprod]
        default: production

permissions:
  contents: read

jobs:
  wikidata:
    name: Update the athletes from Wikidata (${{ inputs.target || 'production' }})
    runs-on: ubuntu-latest
    # One request a second at most: the first run searches every athlete (two searches each).
    timeout-minutes: 180
    environment: ${{ inputs.target || 'production' }}
    concurrency:
      group: wikidata-${{ inputs.target || 'production' }}
    env:
      SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}
      SUPABASE_PROJECT_REF: ${{ secrets.SUPABASE_PROJECT_REF }}
    steps:
      # Without the key the script would only say "nothing to do": a missing secret must fail.
      - name: Check the secrets
        run: |
          if [ -z "$SUPABASE_SERVICE_ROLE_KEY" ] || [ -z "$SUPABASE_PROJECT_REF" ]; then
            echo "::error::SUPABASE_SERVICE_ROLE_KEY or SUPABASE_PROJECT_REF is missing in this environment (docs/SETUP.md)."
            exit 1
          fi
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci --ignore-scripts --no-audit --no-fund
      - run: node scripts/wikidata/update.mjs
```

## Import World Athletics

Le workflow « World Athletics » (`.github/workflows/world-athletics.yml`, script
`scripts/world-athletics/update.mjs`, #1392) remplit le PB et la SB de chaque discipline, en salle
et en plein air, depuis les pages publiques des athlètes de worldathletics.org (accord écrit de
World Athletics, gardé par le propriétaire hors du dépôt ; règles :
`docs/decisions/athletes-world-athletics.md`). Ajouté à la main dans `.github/workflows/` (l'app
GitHub des agents ne peut pas pousser de workflow) : le contenu est donné plus bas. Pas de
planification : un premier remplissage, puis à la main quand on veut.

**Lancement** : Actions → « World Athletics » → Run workflow, `target` = production ou preprod.
En local, contre une base : `SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/world-athletics/update.mjs`.

**Secrets** : les mêmes que pour Wikidata (`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PROJECT_REF`,
environnements « production » et « preprod ») ; rien de nouveau.

**Ce que fait un passage** (cas d'usage `updateFromWorldAthletics`,
`src/application/world-athletics-update.ts`) :

- athlètes reliés (`world_athletics_id`) d'abord : leur page `…/athletes/_-<id>/bests` relue,
  chaque PB et la SB de l'année en cours écrits, salle et plein air à part ;
- autres athlètes : l'identifiant World Athletics de leur élément Wikidata (`P1146`) propose leur
  page ; même nom, même pays et une discipline en commun : lien posé seul ; sinon l'athlète part à
  l'admin (`world_athletics_status = 'to_review'`, page(s) dans
  `athlete_world_athletics_candidates`). Sans élément Wikidata ni identifiant, rien n'est lu (la
  recherche du site est interdite par son `robots.txt`) ;
- une requête toutes les 2 s au plus, `User-Agent` qui nomme le projet avec son adresse de contact,
  `robots.txt` lu en premier ; une coupure réseau ou un délai dépassé est réessayé 2 fois ; un
  refus (429, 403), une autre erreur, ou 10 pages de suite sans athlète (le site a changé) arrêtent
  le passage en rouge, avec le nombre de fiches lues, sans rien effacer ;
- résumé en fin de passage (aussi dans le résumé du run) : fiches lues, reliés tout seuls, liens à
  valider, sans fiche connue, fiches disparues, PB et SB écrits.

Contenu du workflow :

```yaml
name: World Athletics

# #1392: fills the PB and SB of every discipline, indoor and outdoor, from the public athlete pages
# of World Athletics (written agreement of the owner, kept outside the repository;
# docs/decisions/athletes-world-athletics.md): scripts/world-athletics/update.mjs. Only the
# athletes already in base; linked ones read again, the others linked through the World Athletics
# id of their Wikidata item (sure link saved on its own, else sent to the admin). By hand only,
# from the Actions tab, in production or in pre-production. One request every 2 s at most: a
# refusal (429, 403) or any other failure erases nothing and turns the run red.
# Secrets of each environment ("production", "preprod"): SUPABASE_SERVICE_ROLE_KEY and
# SUPABASE_PROJECT_REF, as for the Wikidata workflow.
on:
  workflow_dispatch:
    inputs:
      target:
        description: Site
        type: choice
        options: [production, preprod]
        default: production

permissions:
  contents: read

jobs:
  world-athletics:
    name: Fill the PB and SB from World Athletics (${{ inputs.target }})
    runs-on: ubuntu-latest
    # 2 s a page: about 10 minutes for 300 linked athletes, up to three pages each for the others.
    timeout-minutes: 240
    environment: ${{ inputs.target }}
    concurrency:
      group: world-athletics-${{ inputs.target }}
    env:
      SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}
      SUPABASE_PROJECT_REF: ${{ secrets.SUPABASE_PROJECT_REF }}
    steps:
      - name: Check the secrets
        run: |
          if [ -z "$SUPABASE_SERVICE_ROLE_KEY" ] || [ -z "$SUPABASE_PROJECT_REF" ]; then
            echo "::error::SUPABASE_SERVICE_ROLE_KEY or SUPABASE_PROJECT_REF is missing in this environment (docs/SETUP.md)."
            exit 1
          fi
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci --ignore-scripts --no-audit --no-fund
      - name: Read World Athletics
        run: node scripts/world-athletics/update.mjs | tee -a "$GITHUB_STEP_SUMMARY"
        shell: bash -o pipefail {0}
```

## 5. Sécurité : à ne jamais committer

- `.env.local` et tout fichier contenant des clés (déjà dans `.gitignore`)
- La clé `service_role` : uniquement côté serveur, jamais dans le navigateur

## 6. Plus tard (pas maintenant)

- Vercel (hébergement) et un projet Supabase cloud
- Nom de domaine
- Sauvegardes et suivi d'erreurs
