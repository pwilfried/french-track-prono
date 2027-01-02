# Agents sur GitHub (`agents.yml`, `agents-merge.yml`)

Claude Code travaille sur les issues et les PR depuis GitHub Actions, sur les runners hébergés par
GitHub (le dépôt est public : minutes gratuites). Les règles de travail des agents sont dans
`AGENTS.md`, « Agents on GitHub ».

## Comment ça tourne

1. Un propriétaire range une issue dans un milestone `vX.Y …`. Le label `agent:ready` n'est plus
   nécessaire (décision du propriétaire du 13 nov. 2026, #655).
2. `agents-merge.yml` (après chaque CI, chaque run d'agent, dès qu'une issue est fermée ou qu'on
   retire un label qui la retenait — `after-ui`, `agent:blocked`, `needs-human`… —, et toutes les
   heures) prend les issues ouvertes du milestone en cours, deux à la fois, et leur met
   `agent:claude`. Ordre : `milestone-plan`, puis les features (`p1` d'abord) une fois
   `milestone-plan` fermée, puis `refactor-check`, puis `break-check` (répétition courte, défauts des relectures, puis contrôle adversarial),
   puis `docs-check`. Le milestone
   en cours est le plus petit `vX.Y` qui a encore une issue sans PR ouverte : une version dont
   toutes les issues attendent leur fusion ne bloque pas la suivante. Mais la chaîne ne travaille
   pas à plus d'une version d'avance sur la version à taguer (le plus petit milestone ouvert,
   #1062). Une seule issue `zone:db` à la fois : une autre attend tant que la première est chez
   Claude ou dans une PR ouverte (deux migrations en parallèle se marchaient dessus, #1095). Une PR
   `agent:held` d'une version suivante ne compte pas ; celle de la version à taguer, pas encore
   débloquée après le tag précédent, ou sans milestone, compte (#3137). Un
   commentaire `@claude` sur une issue `zone:db` ne contourne pas cette règle (#1654) : Claude ne
   démarre pas, et la chaîne reprend l'issue, commentaire compris, quand la base est libre. Pour
   transmettre une décision sans lancer Claude, écris-la dans le corps de l'issue, sans `@claude`.
3. `agents.yml` lance Claude Code : il travaille sur une branche `claude/…`, la pousse, et le
   workflow ouvre la PR (`Closes #n`, labels et milestone de l'issue). Si GitHub échoue, `open-pr.sh`
   réessaie 3 fois, puis cherche la PR une dernière fois (#2724) ; en dernier recours, les propriétaires reçoivent le lien pour ouvrir la PR à la
   main, la branche restant poussée (#2261). Le jeton de Claude ne vaut qu'une
   heure : après chaque run, issue ou PR, `push-left.sh` pousse avec `AGENTS_PAT` les commits restés
   sur le runner (jamais sur `main`, jamais en force) ; si GitHub refuse, les propriétaires sont
   prévenus (#2735). Le commentaire de Claude reste alors inachevé : `after-agent.sh` publie son
   message final sur l'issue ou la PR, avec le lien du run (#3113). Le modèle suit les labels
   (`model_for`, `lib.sh`, #1012) : Opus pour `p1`, `p2`, `zone:db`, `c:scoring`,
   `milestone-plan`, `break-check` ou `model:opus`, Sonnet pour le reste. Pour forcer Opus sur une issue `p3`,
   mets-lui le label `model:opus`.
4. CI verte : la PR est fusionnée (squash), après y avoir fusionné `main` si elle était en retard,
   à deux conditions. Elle est de la version à taguer (ou sans milestone) : une PR d'une version
   suivante prend `agent:held` et attend le tag, pour qu'une version n'embarque que son milestone
   (#1062). Ses nouvelles migrations ont un numéro à elles et viennent après la dernière de
   `main` : sinon elle repart à Claude pour les renuméroter, avant même d'y fusionner `main`
   (2 essais, puis le propriétaire, #1654). Dans la CI de la PR, `tools/migrations.test.ts`
   refuse aussi deux migrations au même numéro.
   CI rouge : si les logs montrent une panne de l'outil (GitHub en 5xx, réseau npm, runner perdu,
   ou 504 du serveur d'authentification Supabase local, cherché dans tout le log, #3380),
   les jobs en échec sont relancés une fois, sans Claude ; sinon la PR repart à Claude avec les
   logs (2 essais, puis le propriétaire, #1012). Conflit : la PR repart à Claude (3 essais).
   Un check annulé (`CANCELLED`, sans log d'échec) n'est jamais envoyé à Claude : ses jobs sont
   relancés une fois, puis, s'il est encore annulé sur le même commit, le propriétaire est
   prévenu une fois ; une PR dans ce cas n'arrête plus le passage des autres (#1536).
   Un conflit avec `main` repart à Claude même quand la PR n'a pas de CI (GitHub n'en lance pas
   sur une branche en conflit) ou que sa CI tourne encore (#713).
   `main` rouge (#1515) : une PR rouge dont tous les tests en échec échouent aussi sur la
   dernière CI de `main` (Vitest, y compris une suite qui échoue hors test (#3359), Playwright,
   pgTAP, lus dans les logs : `failed_tests`, `lib.sh`) ne repart pas à Claude ; elle reçoit un
   commentaire qui nomme les tests et le run de
   `main`, puis attend. Quand `main` repasse au vert, `main` est fusionnée dans sa branche et sa CI
   repart, sans Claude. Seule la prochaine PR à fusionner est mise à jour avec `main` : les autres
   attendent leur tour au lieu de refaire leur CI après chaque fusion. Elle garde son tour tant que
   sa CI tourne sur ce commit de fusion (#2747) ; rouge, en conflit, sans CI ou sans relecture
   sécurité passée, elle ne retient plus les suivantes. Passe en premier une PR qui
   ferme une issue « Flaky… », ou qui ne touche que `e2e/` quand `main` est rouge.
   Chaque renvoi à Claude (checks rouges, conflit, migrations) prend un créneau
   `AGENTS_CLAUDE_SLOTS`, comme une issue ; tant qu'ils sont tous pris, la PR attend le passage
   suivant.
   Relecture sécurité (#1360, `security-review.sh`) : une PR verte qui porte `zone:db` ou `c:auth`,
   ou touche `supabase/migrations/`, `supabase/functions/`, `supabase/config.toml`,
   `src/infra/supabase*`, `src/proxy.ts`, `src/app/auth/`, une action serveur, une route
   (`route.ts`, `route.tsx` sous `src/app/`) ou `ci/agents/` (#2720), est relue avant sa
   fusion par une session qui n'a pas écrit le code. La chaîne la demande par un commentaire `@claude 🔐 Relecture sécurité …` (un créneau `AGENTS_CLAUDE_SLOTS`,
   Sonnet, Opus pour `p1`, sans base locale) qui liste les `grant … to anon` ajoutés ; les autres
   PR continuent d'être fusionnées pendant ce temps. Le relecteur finit son commentaire par
   `SECURITY-REVIEW: OK diff=…` ou `SECURITY-REVIEW: FLAW diff=…`. Seul compte le commentaire de
   l'app Claude qui répond à cette demande. La relecture vaut pour le diff, pas pour le commit :
   fusionner `main` dans la branche n'en demande pas une autre, changer le code si. Les lignes
   de contexte des fichiers sous `docs/` ne comptent pas (#2832) ; ailleurs, elles comptent.
   Faille : `agent:needs-answer`, et la PR repart à Claude avec les constats (2 essais, puis le
   propriétaire ; tout de suite le propriétaire si Claude répond sans changer le code). Pas de
   verdict (relecture finie sans, ou jamais partie au bout de 3 h) : le propriétaire est prévenu, un
   `@claude` en redemande une. Constat faux : le propriétaire fusionne la PR à la main.
   Défauts vus hors sécurité (#2869) : le relecteur les écrit sous une ligne `OTHER-DEFECTS:`, avant
   la fin de son commentaire, et n'ouvre pas d'issue lui-même. Au verdict (« OK » ou « FLAW »), la
   chaîne ouvre une issue `bug`, sans milestone, qui les cite, une seule fois par diff. La fusion
   ne l'attend pas : si GitHub refuse l'issue après 4 essais, le run le dit (`::warning::`).
   Avant le tag, le `break-check` de la version rejoue ceux que ses PR ont introduits (#3138,
   `AGENTS.md`, « Closing a milestone ») ; l'issue « Go prod » liste ceux que son bilan ne cite pas,
   souvent vus après sa clôture (#3206).
5. Chaque fusion dans `main` met à jour la base de préprod (`preprod.yml`), correctifs `vX.Y.Z`
   compris : migrations, seed et jeu de démo, sans la suite e2e (#743, `docs/SETUP.md`,
   « Préproduction »). Le site https://french-track-preprod.vercel.app est déployé une fois par
   version, après la passe e2e verte de l'étape 6 (test de fumée, retour arrière automatique s'il
   échoue) : un déploiement par fusion coûtait trop (22 déc. 2026) ; l'équipe est passée
   depuis sur le plan Pro, la règle reste pour limiter la dépense.
   Le statut « Vercel » d'une PR ne compte pas dans ses checks (`merge-sweep.sh`), et aucun tag
   n'est posé tant que l'équipe Vercel est en pause (`release.sh`). Une PR fusionnée
   n'ouvre pas d'issue de vérification : c'est la version qui en ouvre une (étape 6).
6. Quand le milestone qui suit le dernier tag n'a plus d'issue ouverte et que tous les
   runs du dernier commit de `main` sont verts (CI et préprod), `release.sh` lance les parcours e2e
   critiques (`ci/preprod/critical-specs.txt`, #1591) contre la préprod sur ce commit (`preprod.yml` avec `e2e=true`, run « Pre-production
   e2e », une seule fois, #743) ; quand elle est verte, il pose le tag annoté sur le commit de ce
   passage, même si `main` a avancé depuis (#967), une fois que le propriétaire a donné le go :
   `vX.Y.0` pour un milestone `vX.Y …`, `vX.Y.Z` pour un milestone correctif `vX.Y.Z …`. Il le pose
   avec `AGENTS_PAT`, ce qui lance la mise en prod (`migrations.yml`). Le go (décision du
   propriétaire du 22 nov. 2026, remplace celle du 13 nov.) : après le passage vert, l'issue
   « Go prod vX.Y.Z » (`needs-human`, `release-go`, hors milestone) liste le critère et une case
   par PR qui touche l'interface, à regarder en préprod. La fermer comme terminée = go : tag tout
   de suite (la fermeture relance agents-merge). Seule compte une fermeture faite par un compte de
   `AGENTS_OWNER` lui-même (#2722) : fermée par un agent, par la fusion d'une PR (`Closes #n`) ou par
   un commit, l'issue ne vaut pas go, aucun tag n'est posé et un commentaire prévient le propriétaire,
   qui la rouvre puis la ferme. Go donné d'avance : une ligne « Go prod : donné »
   dans la description du milestone ferme l'issue dès le passage e2e vert, et le tag suit, sauf si un fichier de `src/`, `supabase/`,
   `public/`, `next.config.ts`, `package.json`, `package-lock.json`, `tsconfig.json`, `vercel.json` ou `.nvmrc` a changé depuis le dernier tag (#2294, #2721, #2737) : l'issue reste alors ouverte, un commentaire dit
   pourquoi et liste les PR. Pour donner d'avance le go d'une version qui change l'app, le
   propriétaire écrit « Go prod : donné par le propriétaire » (un agent n'écrit jamais cette forme). Laissée ouverte, la version attend ; fermée comme
   « not planned », elle ne part pas. Après le tag, une release GitHub liste les PR (sa
   notification prévient les propriétaires) et le milestone est fermé. Seul garde-fou : si le
   déploiement en préprod de ce commit a échoué, pas de tag, un avertissement dans le run, nouvel
   essai à la vérification suivante (au plus une heure). « Échoué » couvre tout le run
   « Pre-production » : migrations, déploiement, test de fumée, ou la suite e2e d'avant tag. Une
   suite rouge n'est pas relancée : le correctif fusionné fait un nouveau commit, donc un nouveau
   passage. Même chose si la CI de `main` est rouge : une issue `needs-human` « main rouge sur … : vX.Y.Z
   attend » (hors milestone, une seule par commit, #3360) donne alors les runs et les tests en échec.
   Rien n'est relancé : « Re-run failed jobs » à la main, ou un correctif. Elle se ferme seule quand
   `main` repasse au vert, ou comme dépassée si un commit plus récent est rouge à son tour.

### Parcours e2e critiques contre la préprod avant le tag (#636, #743, #1591)

Une fois par version, avant le tag, `release.sh` lance les parcours de
`ci/preprod/critical-specs.txt` contre la préprod (`.github/workflows/preprod-e2e.yml`), sans relance d'un test qui échoue. Plus de passage
quotidien depuis le 22 nov. 2026 (décision du propriétaire).

- **Rouge** : `ci/preprod/regression-report.sh` ouvre une issue `bug` dans le milestone en cours,
  avec les tests en échec, le lien du run et du rapport Playwright (captures et traces), et une
  mention du propriétaire (notification GitHub sur le téléphone). Si une issue ouverte suit déjà
  ce test, elle reçoit un commentaire au lieu d'une nouvelle issue. Cette issue ne retient pas le
  passage suivant : quand elle est seule ouverte dans le milestone, `release.sh` relance le passage
  (partiel ou complet) dès que `main` est vert ; elle retient seulement l'issue « Go prod » et le tag
  jusqu'à ce que le passage vert la ferme (#1684).
- **Vert** : aucune issue ; une issue ouverte dont les tests repassent reçoit une seule fois
  « De nouveau vert » et se ferme seule, pour ne plus retenir le tag de son milestone (v0.39, v0.42).
- Les comptes `e2e-…@example.test`, ligues « E2E … » et compétitions de test du passage sont
  supprimés à la fin, même en échec (`ci/preprod/cleanup-e2e.sql`, aussi lancé après chaque
  déploiement, #695).

Une issue n'est jamais prise si elle a `needs-human`, `agent:blocked`, `after-ui` ou `agent:local`,
si elle est assignée à quelqu'un (une personne la traite : Yannis s'assigne ses issues), ou si une
issue qui la bloque est encore ouverte (lien GitHub « blocked by » ou ligne `Blocked by #n`).
`agent:local` (#583) : une session Claude Code locale a pris l'issue. Elle le pose avant d'écrire
la moindre ligne et le retire si elle abandonne ; sa PR `Closes #n` ferme l'issue comme d'habitude.
Ce label ne prend pas de place à la chaîne.
Le label `agent:claude` ne lance rien sur une issue qu'une PR ouverte ferme déjà (`Closes #n`)
ou qui est assignée à quelqu'un, même quand la relance horaire d'une issue `agent:waiting-quota`
le remet. Sur une issue assignée, le label est retiré (il ne garde pas de place de la chaîne) et
un commentaire le dit. Un commentaire `@claude …` lance toujours Claude.

## Depuis le téléphone (app GitHub)

- Lancer : rien à faire pour une issue du milestone en cours (la chaîne la prendra), sinon
  `agent:claude` (tout de suite) ou un commentaire `@claude …` sur une issue ou une PR.
- Retenir une issue : `agent:blocked` ou `needs-human` (la chaîne la saute).
- Répondre : Claude mentionne les propriétaires et met `agent:needs-answer` ; répondre par un
  commentaire `@claude …`. La question, comme l'ouverture d'une issue « Go prod », est aussi copiée sur la PR brouillon de la branche
  `chore/agents-doorbell` (« sonnette », jamais fusionnée) : la conversation Claude qui suit la
  version y est abonnée, car GitHub la réveille pour une PR, pas pour une issue. Sans cette PR
  ouverte, rien n'est copié. On répond sur l'issue d'origine.
- Tout arrêter : désactiver le workflow `agents-merge` (Actions, agents-merge, « … », Disable
  workflow). `@claude` marche toujours à la main.

Seuls les logins de la variable `AGENTS_OWNER` déclenchent quelque chose : un commentaire
`@claude` d'un autre compte est ignoré. Les PR de forks ne sont jamais fusionnées
automatiquement, seules les branches `claude/…` de ce dépôt.

## Mise en place (une fois, par le propriétaire du dépôt)

1. **Installer l'app Claude GitHub** sur le dépôt : https://github.com/apps/claude (choisir
   « Only select repositories », `french-track-prono`).
2. **Jeton Claude** : sur un Mac connecté à Claude Code avec un abonnement Pro ou Max,
   ```bash
   claude setup-token
   gh secret set CLAUDE_CODE_OAUTH_TOKEN -R pwilfried/french-track-prono
   ```
   Les agents consomment le quota de cet abonnement. À défaut, `ANTHROPIC_API_KEY` (facturé à
   l'usage sur l'API).
3. **`AGENTS_PAT`** : le jeton du workflow ne peut pas lancer d'autres workflows ; sans ce PAT,
   les PR des agents n'ont pas de CI et la chaîne ne démarre pas l'issue suivante. Créer un
   fine-grained token (Settings, Developer settings, Fine-grained tokens) : propriétaire
   `pwilfried`, seul dépôt `french-track-prono`, durée un an, permissions Contents, Pull requests,
   Issues et Actions en lecture et écriture (pas Workflows). Puis
   ```bash
   gh secret set AGENTS_PAT -R pwilfried/french-track-prono
   ```
4. **Propriétaires** : la variable `AGENTS_OWNER`, logins séparés par des espaces. Le login du
   PAT doit en faire partie.
   ```bash
   gh variable set AGENTS_OWNER -R pwilfried/french-track-prono --body "pwilfried ydiarra"
   ```
5. Facultatif : `AGENTS_CLAUDE_SLOTS` (2 par défaut), le nombre de sessions Claude en même temps,
   issues et corrections de PR comprises (#1515).
6. **Réglages du dépôt** (Settings) :
   - Actions, General, « Fork pull request workflows from outside collaborators » : garder
     « Require approval for all external contributors ».
   - Branches : si `main` est protégée, autoriser le squash merge par le login du PAT.

La chaîne se sert des labels `agent:claude`, `agent:working-claude`, `agent:needs-answer`,
`agent:waiting-quota` et `agent:held`.

Une tâche `agent:waiting-quota` est relancée par un passage planifié d'agents-merge, ou par un
lancement manuel (Actions → agents-merge → Run workflow) : le cron horaire de GitHub saute souvent
des heures (#736).

Une machine figée ou en échec avant le démarrage de Claude (checkout, Node, `npm ci`) est arrêtée en
10 min au plus par étape ; `not-started.sh` libère alors l'issue ou la PR et la relance, une fois. Un
deuxième arrêt de suite prévient le propriétaire (#2497). Un passage annulé à la main n'est pas relancé.

## Ce qui n'est pas automatique

- La vérification des écrans : `ui-shots` capture les pages touchées par chaque PR (390 px, clair et
  sombre), mais un humain les regarde en préprod avant de donner le go (issue « Go prod vX.Y.Z »).
- La suite de bout en bout : la CI de la PR la lance. Claude lance seulement les fichiers e2e
  qu'il ajoute ou modifie (`npm run test:e2e:local -- e2e/x.spec.ts`, #2514), quand la base locale
  est là. `agents.yml` la démarre (Supabase, environ 1 min) pour une issue ou une PR `zone:db`,
  `break-check`, `feature` ou `zone:app`, et pour une PR qui touche `supabase/migrations/`,
  `supabase/tests/` ou `e2e/` (`route.sh`, #2221, #2635) ; les autres runs n'en ont pas. Si le
  travail touche la base, Claude lance aussi `npm run test:db` (pgTAP et adaptateurs) avant de
  pousser.
- Un tag de correctif sans milestone : à la main, comme avant. Avec un milestone `vX.Y.Z …`, il est
  posé automatiquement.
