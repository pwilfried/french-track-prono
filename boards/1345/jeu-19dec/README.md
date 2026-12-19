# #1345 — Maquette du 19 déc. 2026 (validée par Prince le 19 déc.)

**Cette maquette remplace `../jeu/` là où elles diffèrent.** Données inventées : ne pas les recopier. Aucun emoji, aucun « · ». Sources `.dc.html` (props `theme` = `nuit` ou `clair`) ; pas de captures PNG pour cette version (`ui-shots` en fournit sur la PR).

## Ce qui change depuis `../jeu/`
- **Accès** : Athlètes est un **onglet seul, à droite de Manager** (6 onglets dans la barre du bas, `Barre.dc.html`). Plus de 3e vue dans Compétitions.
- **Participation en %** à la place du nombre de courses : courses de l'athlète ÷ compétitions classées (niveau ≠ `other`) de la saison où son épreuve était au programme. Plus aucun « en forme » (liste, fiche, filtres, tuiles de la cote).
- **Liste (`Main`)** : cote et « n % participation » à droite (cuivre sous 25 %), « Régulier / Régulière » à partir de 50 %. Le type de compétition se choisit dans « Filtres », bloc « Niveau couru en 2025-26 » (un seul à la fois) : la liste ne garde que les athlètes qui l'ont couru, affiche leur % dans ce type et trie dessus. Saison de référence 2025-26 tant que 2026-27 n'a pas 3 compétitions du jeu.
- **Ligne d'athlète** : composant unique `LigneAthlete`, aussi utilisé au mercato (#1266).
- **Fiche (`Fiche`, props `cas` et `depuis`)** : refonte complète (décision du 18 déc.). Bandeau tartan et débardeur, nom en capitales, cote en pastille or ; tuiles Record et Saison avec lieu et date sur deux lignes et la source ; « à vérifier » en mots (un tap l'explique) ; autres épreuves en lignes discrètes ; bloc « Sa participation » avec onglets de saison (2024-25, 2025-26, 2026-27) et un % par type (Ligue de diamant, Championnats, Tour Gold, France Élite) avec « n sur m », puis le total ; bloc « Sa cote Manager » à deux tuiles (Niveau, Participation). Le bouton de retour dit d'où l'on vient (`depuis` = `podium`, `athletes`, `mercato`). Cas : `complet`, `sansMarque`, `nomLong`, `erreur`.
- **À trancher à l'implémentation** : « Compétitions » est trop long pour une barre à 6 onglets à 320 px (raccourcir, par exemple « Courses »).
