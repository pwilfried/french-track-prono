# Sentry : être prévenu d'une erreur en prod (#195)

Sentry reçoit les erreurs du site (serveur et navigateur) et les pannes de service
(`…_UNAVAILABLE` : base ou service qui ne répond pas, que le joueur ne voit que comme un message,
groupées par code grâce à l'étiquette `code`). Pas de replay.

**Mesurer le temps des pages (#824).** Avec la variable Vercel `SENTRY_TRACES_SAMPLE_RATE`
(production ou préprod, par exemple `1` le temps d'une mesure, puis `0.1` ou rien), le serveur
envoie une trace par page (part de `0` à `1`). Le navigateur ne trace jamais (la variable n'a pas
de préfixe `NEXT_PUBLIC_`). Une trace garde les chemins et les durées, jamais de query string, de
cookie ni d'e-mail (`scrubTransaction`, `src/infra/sentry.ts`). Dans Sentry → Explore → Traces,
filtrer sur la page (`GET /classement`…) : la durée de la transaction est le temps serveur ; les
spans `http.client` vers `…supabase.co` sont les lectures en base (`/rest/v1/…`) et à l'auth
(`/auth/v1/user`).

**Environnement.** `NEXT_PUBLIC_SENTRY_ENVIRONMENT` (pas un secret, lue à la construction) donne
l'environnement Sentry ; absente, c'est `production`. La préprod est un projet Vercel à part
déployé en « production » : on y met `preprod` pour la distinguer de la prod.

**Bruit ignoré.** `ignoreErrors` (`IGNORED_ERRORS`, `src/infra/sentry.ts`) écarte deux bruits
réseau d'iPhone que l'appli ne peut pas corriger : `Load failed` (connexion tombée) et
`sw.js load failed` (service worker, retenté au chargement suivant). Les autres échecs de
`register()` restent signalés.

Sans DSN, rien n'est envoyé ; en local et en mode fake (`FTP_FAKE_DB=1`) non plus.

## Données personnelles

- Région UE (`de.sentry.io`), cohérent avec le RGPD.
- Un événement ne contient jamais l'e-mail ni le pseudo : seulement l'identifiant Supabase du
  joueur (uuid). Le corps des requêtes et les cookies sont retirés (`scrub`, `src/infra/sentry.ts`).
- Les envois passent par `/monitoring` sur notre propre domaine : pas de changement de la CSP,
  et les bloqueurs de publicité ne les coupent pas.

## Mise en route (propriétaire, une fois)

1. Créer un compte Sentry en choisissant la région **EU**, puis un projet « Next.js ».
2. Copier le **DSN** du projet (Settings → Client Keys), de la forme
   `https://…@o….ingest.de.sentry.io/…`.
3. Vercel, variables de production : `NEXT_PUBLIC_SENTRY_DSN` = le DSN.
4. Sentry → Settings → Auth Tokens : un jeton d'organisation (portée « project:releases »).
5. GitHub, environnement « production » : secrets `SENTRY_AUTH_TOKEN` (le jeton), `SENTRY_ORG` et
   `SENTRY_PROJECT` (les identifiants courts de l'organisation et du projet).
6. Poser un tag : le déploiement envoie les source maps (piles d'appels lisibles), jamais depuis
   un poste local.

Le DSN n'est pas un secret (il finit dans le navigateur) ; le jeton, si.

## Être prévenu

- Sentry envoie un e-mail à chaque nouveau problème (règle d'alerte par défaut du projet : à
  garder active). Les erreurs avalées par un `catch` pour garder la page debout (tableau de bord,
  menu admin, listes admin, partage, notifications, service worker) passent par `reportError`
  (`src/lib/report-error.ts`) ; une erreur de rendu, par `src/app/global-error.tsx`.
- Les notifications push (#527) : l'Edge Function `push-notifications`, appelée chaque minute
  par `pg_cron`, envoie un événement à Sentry quand un passage échoue (exception, ou envois
  refusés autrement que par 404/410, qui ne sont que des abonnements expirés). L'événement donne
  le nombre d'échecs, le type de notification et le code HTTP ; jamais d'endpoint, de clé ni de
  joueur (`supabase/functions/_shared/sentry.mjs`, un simple appel HTTP, sans SDK). Le DSN est le
  secret `SENTRY_DSN` de la fonction : à poser dans GitHub, environnement « production », secret
  `SENTRY_DSN` ; le workflow « Database migrations » le donne à la fonction à chaque tag. Sans
  lui, rien n'est signalé.
- Les jobs planifiés de GitHub (comptes inactifs, import des clubs) échouent en cas de
  problème : GitHub prévient le propriétaire par e-mail.
- Le tableau de bord du back-office (#1294, bloc « 🩺 Santé de l'app ») montre le nombre
  d'erreurs de la prod sur 24 h, lu côté serveur (`src/infra/sentry/error-counter.ts`). Il lui
  faut, dans Vercel (production) : `SENTRY_READ_TOKEN`, un jeton personnel Sentry (Settings →
  Personal Tokens) avec **la seule portée `org:read`** (lecture, rien d'autre), et `SENTRY_ORG`
  (l'identifiant court de l'organisation ; `SENTRY_PROJECT` en plus pour ne compter qu'un projet).
  Le jeton ne va jamais dans le dépôt ni dans un message. Sans lui, la ligne renvoie vers Sentry au
  lieu d'un chiffre.

## Vérifier

Après le déploiement, une erreur volontaire (par exemple dans la console du navigateur sur le
site : `setTimeout(() => { throw new Error("test sentry") })`) doit apparaître dans Sentry en moins
d'une minute.
