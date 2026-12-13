# REX : retours d'expérience des versions

Un fichier par version taguée : `docs/rex/vX.Y.Z.md`, écrit juste après le tag (décision du
propriétaire du 13 déc. 2026, AGENTS.md, « REX after the tag »). `release.sh` ouvre l'issue
« REX vX.Y.Z » et la lance sur Claude, sauf si le fichier existe déjà. L'agent de `milestone-plan`
lit les actions du dernier REX avant de découper la version suivante.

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
règle est une issue sans milestone>
```

Pas de nom de personne : « le propriétaire », « l'agent ». Pas de donnée réelle de joueur.
