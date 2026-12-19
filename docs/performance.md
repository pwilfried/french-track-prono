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

Si le point de contrôle réapparaît malgré la règle (Vercel le sert aussi à une rafale de visites
venues d'une seule machine), la visite attend une minute et recommence, 5 essais au plus.

**Sinon, le secret de contournement de Vercel est indispensable** : sans lui, Vercel répond à un
navigateur sans écran par sa page « Vercel Security Checkpoint » (403), puis bloque aussi `curl`
au bout de quelques requêtes. Le script s'arrête alors avec ce message au lieu de mesurer la page
de Vercel.

Depuis l'onglet Actions : workflow « Pre-production speed » (`.github/workflows/perf.yml`,
lancé à la main seulement). Le tableau sort dans le résumé du passage et dans l'artefact
`perf-results`.

## Mesures

### 19 déc. 2026 : pas de mesure exploitable

Tentée depuis le runner de l'agent, qui n'a aucun secret de préprod : pas de joueur possible, et
Vercel a servi sa page « Security Checkpoint » au navigateur, puis à `curl`. Les temps obtenus
(environ 110 ms) sont ceux de cette page de Vercel, pas de l'app : ils ne sont pas recopiés ici.
Le tableau attend le premier passage avec les secrets.

| Page | TTFB | Contenu | Interactive | TTFB lent | Contenu lent | Interactive lent | Requêtes |
|---|---:|---:|---:|---:|---:|---:|---:|
| Accueil | | | | | | | |
| Compétitions | | | | | | | |
| Épreuve | | | | | | | |
| Ligues | | | | | | | |
| Une ligue | | | | | | | |
| Classement | | | | | | | |
| Mes pronos | | | | | | | |
| Profil | | | | | | | |
| Communauté | | | | | | | |
| Manager | | | | | | | |
| Une ligue Manager | | | | | | | |

Les trois pages les plus lentes et les requêtes à corriger : à écrire après ce passage (le
rapport du script les nomme).

## Décision (provisoire, à confirmer par la mesure)

Tant que la mesure manque, rien n'est corrigé « au jugé » au-delà de ce que le code montre déjà :

- **Gardées dans v0.56, sans attendre** : #1853 (Profil : six lectures par compétition, page déjà
  repérée par #763 et #966) et #1854 (Classement général : coupure silencieuse au-delà de
  20 000 lignes, un défaut de justesse autant que de vitesse).
- **Attendent le tableau** : #1859 (index demandés par le rapport des requêtes lentes) et #1860
  (les deux pages les plus lentes restantes). Elles prennent les noms donnés par le premier
  passage du script ; si aucune autre page ne dépasse nettement les autres sur téléphone lent,
  #1860 se ferme sans correction.
