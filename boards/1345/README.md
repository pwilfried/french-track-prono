# #1345 — Onglet Athlètes et fiche athlète au style Jeu (maquette validée par Prince le 13 déc. 2026 à 14 h 29 UTC)

Référence visuelle de l'issue #1345. **À reproduire avec les composants et jetons de l'app, pas à copier** ; données inventées (athlètes, joueurs, ligue), ne pas les recopier. Maquette source : canevas « Athlètes, Prix Manager et Croissance au style Jeu » (privé au compte de Prince).

Direction « Jeu » (12 déc.) en nuit, règle du clair de `boards/1546` en clair. Chaque `.dc.html` prend la prop `theme` (`nuit` ou `clair`) : l'objet `t` du script donne les couleurs exactes des deux modes. Aucun emoji, aucun « · », pas de « → » dans les boutons.

## Fichiers (`jeu/`)
- `Main.dc.html` : liste (recherche, tri, feuille de filtres, état « aucun résultat » en tapant un nom absent) ; captures `athletes-liste-nuit.png`, `athletes-liste-clair.png`, `athletes-filtres-nuit.png`, `athletes-filtres-clair.png`.
- `Fiche.dc.html` : fiche enrichie ; captures `fiche-athlete-nuit.png`, `fiche-athlete-clair.png`.

## Ce qui est validé
- Accès : 3e vue du sélecteur de Compétitions (« Compétitions, Mes pronos, Athlètes »), décision du 6 déc. gardée.
- Ligne d'athlète : débardeur aux couleurs du pays, code pays + nom en capitales condensées, animal + épreuve, « record » et « saison » (« pas encore » sans marque), « en forme » si la marque de la saison est proche du record ; à droite la cote en pastille or (« 24 cr. », écrite comme au mercato) et le nombre de courses de la saison, en cuivre à 1 ou 2 courses.
- Tri (liste déroulante) : Cote Manager par défaut, Record, Meilleure marque de la saison, Nombre de courses, Nom. Bouton « Filtres » qui passe en or avec le nombre de filtres actifs.
- Feuille de filtres : Famille (7 familles avec leur animal), Sexe, Pays (France, Autres pays), Niveau couru cette saison (Ligue de diamant, Championnats, Tour Gold, France Élite, en toutes lettres), Plus (En forme, Régulier 6 courses ou plus, Cote de 10 cr. ou moins) ; « Tout retirer » ; bouton « Voir n athlètes ». Filtres et tri dans l'URL.
- Aucun résultat : deux animaux, « Personne à ce nom », boutons « Effacer la recherche » et « Retirer les filtres ».
- Fiche : bandeau tartan avec le débardeur et son dossard, nom en capitales, pays, animal et épreuve ; cote en grande pastille or ; tuiles Record (source) et Saison 2026-27 (« En forme : à x % de son record ») ; « Ses courses 2026-27 » : une ligne par niveau avec barre et « n sur m », étiquette au trait « Régulier / Régulière », participation en % avec l'explication ; « Sa cote Manager » avec trois tuiles Niveau, Courses, Forme en mots ; « Sa prochaine finale » avec « Faire mon podium ». Pas d'âge.
- Sécurité (inchangée) : la cote devient publique par une vue ou une fonction qui n'expose que les colonnes affichées.

## Lire un `.dc.html`
Trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="…">` insère un composant (`Animal` = dessins de Ma bande, `Singlet` = débardeur aux couleurs du pays, `Barre` = barre du bas). Captures à 390 px, rendu du visualiseur de maquettes.

> **19 déc. 2026 : la version à suivre est dans `jeu-19dec/`** (voir son README). Elle remplace `jeu/` là où elles diffèrent.
