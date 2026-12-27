# REX : retours d'expérience des versions

Un fichier par version taguée : `docs/rex/vX.Y.Z.md`, écrit juste après le tag (décision du
propriétaire du 13 déc. 2026, AGENTS.md, « REX after the tag »). `release.sh` ouvre l'issue
« REX vX.Y.Z » et la lance sur Claude, sauf si le fichier existe déjà. L'agent de `milestone-plan`
lit les actions du dernier REX avant de découper la version suivante.

Une action qui change la chaîne ou une règle devient une issue `p2` du milestone correctif
`vX.Y.1 Actions du REX vX.Y.0` (décision du propriétaire du 14 déc. 2026, #1635), ou du prochain
numéro correctif libre : l'issue « REX vX.Y.Z » donne le nom. L'agent du REX crée ce milestone :

- sa description est son critère « It works when… » ;
- pas d'issues de pilotage (`milestone-plan`, `refactor-check`, `break-check`, `docs-check`) ;
- la ligne « Go prod : donné » seulement si aucune action ne touche `src/`, `supabase/`, `public/`,
  `next.config.ts`, `package.json`, `package-lock.json`, `tsconfig.json`, `vercel.json` ni `.nvmrc`
  (outillage, tests, docs : rien ne change pour les joueurs), jamais « donné par le propriétaire »,
  réservé au propriétaire (#2294) ; sinon, l'issue « Go prod » habituelle.

Sans action de ce genre, pas de milestone. La chaîne le traite et le tague avant la version suivante.

Le REX d'un milestone « Actions du REX » (issue « REX vX.Y.Z (jalon d'actions) », #1688) est court :
pour chaque erreur, ce qui s'est passé et la cause vérifiée, sans récit. Il n'ouvre un nouveau
milestone d'actions que si l'incident vient des changements de ce jalon, ou s'il bloque la chaîne ;
un défaut ancien de la chaîne devient une issue `p2` sans milestone.
Sans incident (ni passage e2e rouge, ni PR renvoyée à Claude, ni coupure de quota), pas de REX
du tout (#1697).

## Modèle

```markdown
# REX vX.Y.Z (nom du milestone)

Dernière issue fermée : <date, heure de Paris>. Tag : <date, heure de Paris>.

## Ce qui s'est passé
<les faits datés, heure de Paris, avec leurs issues et PR>

## Causes
<une cause vérifiée par erreur (log, trace, diff), jamais supposée>

## Actions
<pour chaque cause : la règle ou l'issue qui l'évite ; une action qui change la chaîne ou une
règle est une issue du milestone correctif vX.Y.1>
```

Pas de nom de personne : « le propriétaire », « l'agent ». Pas de donnée réelle de joueur.
