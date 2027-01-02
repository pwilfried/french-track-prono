# Répétitions générales

Une répétition joue l'app comme en vrai : cinq personnes, chacune son navigateur, du PDF du meeting
au dernier classement. Outils : `rehearsal/` (#2928). Un journal par répétition :
`docs/repetition/<numéro de l'issue>.md`, d'après le modèle en bas de page.

Rien de tout cela ne tourne dans la CI d'une PR (elle vérifie seulement formatage, lint et types).

## Répétitions jouées

Un rejeu qui doit rester vrai devient un test de la CI ; les autres ne vivent que dans leur journal.

| Journal | Ce qui a été joué | Tests gardés |
|---|---|---|
| [`2367.md`](2367.md) | Le joueur chaotique | `e2e/chaotic-player.spec.ts`, cas « (#2367) » de `src/infra/contract/` |
| [`2368.md`](2368.md) | Départs et changements en pleine partie | `supabase/tests/chaotic_player.test.sql` |
| [`2369.md`](2369.md) | Une soirée pleine : 100 puis 500 joueurs à la fois, ligue de 50, mercato | `e2e/full-league.spec.ts` |
| [`2851.md`](2851.md) | Contrôle final de la v0.77 : écrans oubliés, scénarios croisés, étapes rejouées | |
| [`2852.md`](2852.md) | Une soirée de Diamond League entière | |
| [`2853.md`](2853.md) | Saison Manager, première visite, profil, back-office | |
| [`2929.md`](2929.md) | Un championnat de quatre jours | |
| [`2930.md`](2930.md) | Un petit meeting où tout va de travers | |
| [`2931.md`](2931.md) | Répétition courte de la v0.76 | |
| [`2932.md`](2932.md) | Une saison entière | |
| [`3086.md`](3086.md) | Répétition courte de la v0.77.1 | `supabase/tests/break_check_v0771.test.sql` |
| [`3087.md`](3087.md) | Répétition courte de la v0.77.2 : un championnat de deux jours | `supabase/tests/break_check_v0772.test.sql` |
| [`3171.md`](3171.md) | Répétition courte de la v0.77.5 | `supabase/tests/break_check_v0775.test.sql` |
| [`3193.md`](3193.md) | Répétition courte de la v0.77.7 | `supabase/tests/break_check_v0777.test.sql` |
| [`3222.md`](3222.md) | Répétition courte de la v0.79 : le PDF d'un championnat en salle de trois jours | `supabase/tests/break_check_v079.test.sql` |
| [`3347.md`](3347.md) | Répétition courte de la v0.79.1 : un championnat en salle donné par son PDF | `supabase/tests/break_check_v0791.test.sql` |
| [`3373.md`](3373.md) | Répétition courte de la v0.79.3 | `supabase/tests/break_check_v0793.test.sql` |
| [`3394.md`](3394.md) | Répétition courte de la v0.79.5 | `supabase/tests/break_check_v0795.test.sql` |

## Démarrer

Il faut Docker, la base locale (`supabase start`) et le navigateur des tests
(`npx playwright install chromium`).

```sh
npm run rehearsal -- base --reset      # vide la base locale, puis jeu de démo et catalogue
npm run rehearsal -- admin-serieux     # construit et sert l'app si besoin, inscrit le rôle, l'ouvre
npm run rehearsal -- admin-serieux 'await page.goto("/admin/competitions")'
npm run rehearsal -- meeting --day 2027-06-12
npm run rehearsal -- stop              # ferme les navigateurs et l'app
```

Sans `--reset`, `base` ajoute ce qui manque et n'efface rien. Une adresse qui n'est pas la base
locale ou l'app de cette machine arrête la commande (`rehearsal/local-only.ts`) ; une app déjà
lancée à la main sur le port 3000 aussi, car rien ne dit à quelle base elle est branchée. L'app est
reconstruite à chaque nouveau commit : commite un changement de `src/` avant de le jouer.

## Répétition courte

Avant chaque version, l'agent de `break-check` joue les écrans changés (`AGENTS.md`, « Closing a
milestone »). Premier essai : `2931.md`, 15 minutes, outils et installation compris.

1. Liste les écrans changés depuis le dernier tag (`git log --stat <tag>.. -- src/app supabase/migrations`)
   et cherche les anomalies déjà ouvertes.
2. Écris l'attendu, une ligne par geste, d'après le critère de la version et les textes de l'app. Ouvre
   les rôles utiles, puis commite l'attendu : l'app n'est alors pas reconstruite.
3. Joue l'admin sérieux, l'admin pressé, puis un joueur. Mets plusieurs gestes dans un fichier `.js`.
4. Mets le bilan dans le commentaire de clôture de `break-check`. Pas de journal dans le dépôt, sauf si
   l'issue en demande un.

Deux pièges vus au premier essai :

- une finale courue avant 6 h (Paris) appartient à la soirée de la veille. `advance` peut donc couper une
  soirée en deux : ce n'est pas une anomalie ;
- « Stories » ne compte pas les comptes `@example.test`, donc aucun des cinq rôles. Pour voir ses chiffres,
  il faut 30 joueurs en `@players.example`, inscrits par les écrans (31 inscriptions : 20 secondes à quatre
  navigateurs, avec un script gardé hors du dépôt).

## Les cinq rôles

| Rôle | Pseudo | Comment il joue |
|---|---|---|
| `admin-serieux` | Méthodique | Lit chaque écran, règle chaque point, contrôle avant de publier |
| `admin-presse` | Vitefait | Mauvais PDF, mauvaise ville, double appui, retour en arrière, puis il répare |
| `joueur-neophyte` | Premierpas | Découvre l'app et l'athlé ; reste sur la visite de bienvenue ; s'arrête dès qu'il hésite, et l'hésitation va dans le journal |
| `joueur-passionne` | Chronofan | Joue tout : cotes, perfs, jokers, ligues ; vérifie ses points |
| `joueur-nimporte-quoi` | Patatras | Touche partout, saisit n'importe quoi, joue après l'heure |

La saison (#2932) ajoute huit joueurs, `saison-…` (`rehearsal/roles.ts`) : régulier, distrait, arrivé en
cours d'année, parti en juin, premier, dernier, indécis, accro aux jokers.

La première commande d'un rôle l'inscrit par les écrans (code reçu par e-mail, page de bienvenue ;
double vérification pour un admin) et laisse son navigateur ouvert. Les suivantes y jouent un geste :
du JavaScript avec `page`, `context`, `expect` (Playwright) et `code()` (le code de l'appli de
l'admin), ou le chemin d'un fichier `.js` qui en contient. `return` affiche une valeur. Après chaque
geste : durée, erreurs du serveur ou de la page, réponses de plus de 2 s, une capture et le texte de
la page. Tout reste hors du dépôt, dans `french-track-rehearsal/` du dossier temporaire ;
`steps.log` y garde l'heure, le rôle et la durée de chaque geste, pour remplir le journal.

`--width 320` ouvre un rôle à 320 px (390 par défaut), `--show` montre la fenêtre : à donner à
l'ouverture du rôle.

## Ce qui a le droit d'écrire en base

Pour les cinq rôles, un seul fichier, `rehearsal/database.ts`, et trois écritures : donner le rôle admin, charger le jeu
de démo et le catalogue, faire avancer l'heure. Tout le reste passe par les écrans ; un geste
impossible par l'écran est une trouvaille.

### Faire avancer l'heure

```sh
npm run rehearsal -- advance <compétition> --minutes 45
npm run rehearsal -- advance <compétition> <autre compétition> --days 7
```

Tous les horaires de la compétition reculent ensemble (départs, verrous, premier verrou, jours,
Manager express, pentathlon, « Ma sélection ») : l'ordre, les écarts et les verrous restent justes.
La commande donne le prochain verrou. Une page déjà ouverte garde son ancien compte à rebours :
recharge-la (ou laisse-la, pour jouer celui qui envoie trop tard).

**Tout le jeu à la fois** (#2929), pour un championnat, une semaine ou une saison :

```sh
npm run rehearsal -- advance --all --days 1
```

Toutes les dates du jeu reculent du même écart, dans la même transaction : compétitions, pronos,
arrivées dans les ligues, comptes, Manager, messages. L'ordre et les intervalles restent vrais, donc
ce saut peut passer des verrous, des jours et des mois : les points gagnés et ce qui compte dans une
ligue ne changent pas. Trois choses à savoir :

- l'heure de la machine reste la vraie. Un saut en jours garde les horaires affichés ; un saut en
  minutes les change. Le plus simple : un programme dont les séances tombent à l'heure où l'on joue ;
- une saison déjà écrite (trophée, classement figé) garde son année. La commande dit si une
  compétition a changé de saison ;
- une journée du monde réel (naissance, record, anniversaire d'une anecdote) ne bouge pas. Une
  nouvelle colonne de type `date` se range dans `GAME_DAYS` ou `FACT_DAYS` (`rehearsal/database.ts`).

**Limite du saut d'une compétition.** Ce que font les joueurs garde sa vraie heure. Dans une ligue, l'app ne compte que les
finales verrouillées après l'arrivée du joueur : un saut qui place un verrou avant cette arrivée lui
retirerait des points à tort. La commande refuse ce saut et donne le plus long possible. Donc :

1. crée les ligues et fais entrer les joueurs en premier, avant le travail de l'admin ;
2. saute jusqu'à une ou deux minutes avant le premier verrou (aucun verrou passé : toujours permis) ;
3. avance ensuite par petits sauts, ou laisse passer le temps.

`--late-members-ok` force le saut : le classement des ligues n'est alors plus comparable. Écris-le
dans le journal, et n'en fais pas une anomalie.

## Une soirée pleine

`npm run rehearsal -- evening` (#2369) joue une soirée à 100, 500 puis 1 000 joueurs, par l'API, et s'arrête au premier palier qui
casse : pronos et jokers jusqu'au verrou, résultats, classements, mercato. Il compare ensuite la base à ce qui a été accepté et aux
points recalculés à part. Lance-le avant et après un changement de vitesse, sur la même machine. Détail et derniers temps :
[`2369.md`](2369.md). Sa mise en place écrit en SQL dans `rehearsal/evening-world.ts` ; ce n'est pas un des cinq rôles.

## Le meeting inventé

`meeting` écrit trois fichiers : `start-lists.pdf` (à donner à l'écran d'import), `results.txt` (à
coller, finale par finale ou toute la soirée) et `expected.json` (ce qu'un admin attentif doit
obtenir : `played` dit si la course se joue, `flaws` et `incidents` ce qui cloche). La même
graine (`--seed`) donne toujours le même meeting. Les heures sont celles de Londres.

Chaque défaut est une option, active par défaut ; `--without pacers,mile` en retire :

| Dans le PDF (`FLAWS`, `rehearsal/start-list.ts`) | |
|---|---|
| `wheelchair`, `para` | course en fauteuil, course para (#2918) |
| `youthRelay`, `relays`, `twoTeamsOneCountry` | relais U18, relais hommes et femmes (#2919), France et France U23 |
| `nationalRace`, `sideRace` | 800 m « National » en plus du 800 m, course B |
| `pacers`, `sharedLanes`, `mile` | meneurs d'allure, deux athlètes par couloir, « 1 Mile » |
| `emptyColumns`, `bornYearOnly` | PB, SB ou rang absents (#2921), année de naissance seule |
| `particles` | « de la », « van der », apostrophe, nom composé |
| `homonym`, `usualFirstName` | deux athlètes du même nom, prénom d'usage au catalogue (#2924) |

| Dans les résultats (`INCIDENTS`, `rehearsal/results.ts`) | |
|---|---|
| `falseStart`, `disqualified` | le vainqueur sort pour faux départ, un 2e est disqualifié |
| `didNotFinish`, `didNotStart`, `noMark` | abandon, non partant, aucun essai valable |
| `tieForFirst`, `tieForThird` | ex æquo à la 1re et à la 3e place |

Plusieurs pages, en-têtes et pieds répétés, course coupée par un saut de page et vent sont toujours
là. Pour un nouveau défaut, ajoute une entrée à `FLAWS` ou `INCIDENTS`.

**Le catalogue** (`rehearsal/catalogue.ts`) est chargé avant de jouer : cinq athlètes par finale,
deux homonymes, un athlète connu sous un prénom d'usage, et les équipes de relais
mixtes. Tous les noms sont inventés.

## Recalculer les points à part

`rehearsal/points.ts` est écrit d'après « Comment jouer », les cartes des jokers et les exemples de
`docs/architecture.md`, sans rien prendre dans `src/`.

```sh
npm run rehearsal -- points soiree.json
```

```json
{
  "finals": [
    {
      "name": "Perche hommes",
      "result": [
        { "athlete": "Thrubustane", "place": 1, "mark": "5.83" },
        { "athlete": "Braxognard", "place": 1, "mark": "5.83" },
        { "athlete": "Yeldandil", "place": 3, "mark": "5.79" }
      ],
      "odds": { "Thrubustane": 1.7, "Braxognard": 2.5, "autre": 4.6 },
      "tolerance": 0.02,
      "predictions": {
        "Chronofan": {
          "podium": ["Thrubustane", "autre", "Braxognard"],
          "marks": ["5.85", null, null],
          "joker": "double"
        }
      }
    }
  ]
}
```

- `result` : les athlètes classés seulement ; au-delà de la 3e place, rien ne compte (#2987). `odds` : absent si la finale n'a pas de cotes.
- `predictions` : **tous** les pronos de la finale, car le coup de flair compte les joueurs.
- `joker` : `double`, `tout ou rien`, `filet`, `espion`, `outsider`, `cocorico` (donne `french`),
  `chrono` (`jokerFor` : la marque ; donne `chronoMargin`), `sabotage` (`jokerFor` : la cible),
  `miroir` (donne `leagueLeader`). Un seul fichier par ligue.
- `rules`, à côté de `finals`, remplace une valeur du barème changée au back-office.

Hors du calcul : les points du Manager, « Ma sélection » et le pentathlon.

Après un changement de ces outils : `npm run rehearsal:test` (base locale démarrée), puis
`base --reset`, car un test fait vieillir toute la base de quatre mois. Un autre
compare ce calcul et celui de l'app sur 5 000 finales inventées.

## Modèle de journal

Écris l'attendu **avant** de jouer. Une étape non jouée garde sa ligne, avec la raison. Pas de nom
de personne, pas de donnée réelle.

```markdown
# Répétition #<numéro> : <titre>

Jouée le <date>, de <heure> à <heure> (Paris), sur le commit <sha>.
Meeting : `--day <jour> --seed <n>`, sans <options retirées>. Largeurs : 390 px, 320 px pour <écrans>.

## Récit

| Heure | Rôle | Geste | Attendu | Vu | Issue |
|---|---|---|---|---|---|
| 14:02 | admin sérieux | donne le PDF | 5 points à régler | 5 points à régler | |
| 14:09 | joueur néophyte | cherche où jouer | un bouton sur l'accueil | hésite entre deux boutons | #… |
| | joueur passionné | joue le Miroir | | non joué : ligue trop petite | |

Heure de la compétition : <chaque `advance`, avec l'heure et le saut ; `--late-members-ok` s'il a servi>

## Points

| Joueur | Finale | Recalculé | Épreuve | Général | Ligue |
|---|---|---|---|---|---|

Avant la correction, puis après.

## Lenteurs

<chaque réponse de plus de 2 s : geste, durée, issue>

## Bilan

- Anomalies : <nombre, issues>
- Non joué : <étapes, et pourquoi>
- Suggestions (cinq au plus) : <ce que vit la personne, ce qu'on changerait, l'effort>
```
