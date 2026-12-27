# Conception

## 1. Vision

Rendre le pronostic d'athlétisme aussi simple et addictif que le pronostic de foot : en
quelques secondes, on compose son podium, on rejoint une ligue d'amis, on suit son
classement et on chambre ses potes quand le favori s'écroule.

**Public** : auditeurs de FrenchTrack et passionnés d'athlé, mobile d'abord.

**Promesse** : intuitif, moderne, facile, drôle, attractif. Chaque choix technique ou
visuel est jugé à cette aune.

## 2. Règles du jeu

### Pronostic
Pour chaque épreuve, le joueur désigne **3 athlètes** : 1er, 2e, 3e. Le pronostic est
modifiable jusqu'à l'heure de verrouillage (`lock_at`, 5 min avant le départ), puis figé.
Les pronos des autres joueurs ne deviennent visibles **qu'après verrouillage**.

### Barème (stocké en base, table `scoring_rules`, modifiable sans toucher au code)

| Situation | Points |
|---|---|
| Bon athlète à la bonne place | 3 par place |
| Athlète sur le podium, mauvaise place | 1 |
| Podium parfait (bonus) | +3 (donc 12 max) |
| Coup de flair : vainqueur trouvé, choisi par moins de 15 % des joueurs (min. 10 pronos) | +2 |
| Jokers de ligue (chacun une fois par ligue, un par épreuve, #1090) | Double ×2, Tout ou rien ×3 ou 0, Filet, Espion, Outsider : dans le classement de la ligue seulement |

Départage : points, puis podiums parfaits, puis vainqueurs trouvés.

### Notifications
Le joueur choisit ses familles dans « Mes rappels » : pronos oubliés, résultats du soir, Manager,
ma ligue et **chambrage** (#1093, active par défaut). Toutes parlent sur le ton du chambrage entre
amis, avec le vocabulaire de la piste, sans jamais viser autre chose que le jeu. Le chambrage part
après les points d'une soirée, dans une ligue où l'on a au moins un adversaire, une fois par soirée
au plus : un ami vient de te doubler (ou tu l'as doublé), tu finis lanterne rouge avec 0 pt, tu es
le seul à avoir raté (ou trouvé) le vainqueur d'une finale. Côté Manager, la révélation de chaque
tour de mercato dit combien d'athlètes tu as eus et qui t'en a soufflé un ; une confrontation
perdue ou gagnée de loin devient une « raclée ». Au plus 3 push par jour, jamais deux fois le même
message. Détails : `docs/architecture.md`, « Notifications push ».

### Prévu après la V1
Série en feu (+1 après 3 épreuves de suite avec des points), questions bonus (record battu,
médailles françaises), badges (Nostradamus, Chasseur d'outsiders, Fan des Bleus).
Les tables sont déjà dans le schéma.

### Points à trancher plus tard
- Ex æquo sur le podium officiel (ex. hauteur dames, deux 3es) : le schéma les gère (même rang),
  le calcul actuel compte les deux comme « sur le podium ».
- Forfaits : un athlète qui ne court pas rapporte 0.
- Un ou deux classés seulement, ou finale annulée : voir `docs/architecture.md`, « Podium
  incomplet » et « Épreuve annulée ».
- Relais : on pronostique des équipes (pays), pas des athlètes.

## 3. Architecture

```
Navigateur (mobile d'abord)
        │
Next.js (pages, Server Actions, route handlers)
        │  @supabase/ssr
Supabase : Auth (lien magique) · PostgreSQL · Row Level Security
        │
Fonctions SQL : join_league() (le calcul des points est dans le domaine TypeScript)
```

Principes :
- **La logique de points vit dans le domaine TypeScript** (fonction pure), enregistrée de façon
  idempotente côté serveur : on peut la relancer après correction d'un résultat.
- **La sécurité vit en base** (RLS + trigger de verrouillage) : même si le front est contourné,
  on ne peut pas pronostiquer après le départ ni lire les pronos des autres avant.
- **Données de référence** (compétitions, épreuves, résultats) : écrites par le back-office
  avec la clé « service role », jamais exposée au navigateur.
- **Un seul langage** (TypeScript) côté app, types générés depuis la base
  (`supabase gen types typescript`).

## 4. Modèle de données (déjà écrit : `supabase/migrations/20261106000000_init.sql`)

| Groupe | Tables |
|---|---|
| Joueurs et ligues | `profiles`, `leagues`, `league_members`, `league_competitions` |
| Référentiel | `competitions`, `events`, `athletes`, `entries` (liste de départ) |
| Jeu | `predictions`, `results`, `score_events`, `bonus_questions`, `bonus_answers` |
| Progression | `badges`, `user_badges`, `scoring_rules` |

À savoir sur les données de test (`supabase/seed.sql`) :
- 28 épreuves, podiums seulement (rang 1 à 3) + finalistes français. Source : NBC Sports.
- **Jours et ordre de passage** tirés du communiqué de World Athletics (sous réserve de modifications) : vendredi 19 h-22 h, samedi et dimanche 18 h-21 h, heure de Budapest. Les **heures exactes sont des estimations** (réparties dans la plage selon l'ordre de passage) : à remplacer par le programme officiel.
- **Saut en longueur dames** : la source donne un ordre incohérent avec les marques, à vérifier.
- Pour tester le jeu, il faudra des listes de départ plus complètes que les podiums.

## 5. Choix techniques et alternatives écartées

| Choix | Pourquoi | Écarté |
|---|---|---|
| Supabase | Auth + BDD + sécurité par ligne dans un seul outil, tourne en local | Firebase (NoSQL peu adapté aux classements), backend maison (trop long pour une V1) |
| Next.js | Un seul projet pour front et API, déploiement simple sur Vercel | SPA React + API séparée |
| Tailwind + shadcn/ui | Interface moderne rapide, composants accessibles, tout reste modifiable | UI kit lourd (MUI) |
| Connexion par lien magique | Pas de mot de passe, inscription en 10 secondes | Mot de passe classique |

## 6. Sources de données (à décider)

V1 : saisie manuelle des listes de départ et des résultats via un petit back-office.

Back-office (v0.35) : « À faire » compte les résultats à saisir sur toutes les compétitions, par soirée,
et propose l'épreuve suivante après chaque saisie. L'admin crée les épreuves d'une compétition en collant
son programme ; chaque ligne est vérifiée avant l'ajout. Corriger l'horaire d'une épreuve verrouillée
la laisse verrouillée (sauf « Rouvrir les pronos »). Les cotes sont suggérées d'après les meilleures
performances de la saison, bornées de 1,3 à 8 ; l'admin garde le dernier mot. Détails : `docs/architecture.md`.
Back-office (v0.36) : l'admin modère les ligues Manager (renommer, retirer un participant, supprimer) et
remplace un pseudo choquant ; il colle une liste d'athlètes (aperçu avant création), fusionne un doublon ou
supprime une fiche inutilisée ; une compétition garde le barème de son premier verrou, sauf si l'admin corrige une erreur ;
une annonce ou un sondage peut prévenir les joueurs par une notification, et il lit les résultats des sondages.
Plus tard : import depuis une source d'athlétisme (à étudier : licence, fiabilité, coût).
