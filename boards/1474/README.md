# #1474 — Back-office au style Jeu (maquette validée par Prince le 12 déc. 2026, 14 h 57 UTC)

Référence visuelle de l'issue #1474 (et du regroupement par jour de #1306). **À reproduire avec les
composants de l'app (`ViewTabs` et `FilterChips` de #1473), pas à copier.**

## Fichiers
- `Main.dc.html` : la fiche compétition du back-office (390 px), source exacte de la maquette :
  couleurs claires et sombres (objet `c` du script), tailles, espacements, textes et comportement
  (onglets, filtres, jours repliables, menu, recherche des engagés). La prop `dark` passe du sombre
  au clair. Les données sont inventées (« Championnats de France », 3 jours, 38 épreuves,
  601 engagés aux noms fictifs).
- Captures (rendu de la maquette) :
  - `1-epreuves-sombre.png` : onglet Épreuves, jour en cours ouvert, jours finis et à venir repliés ;
  - `2-epreuves-clair.png` : le même en clair (onglet actif bleu nuit, texte blanc) ;
  - `3-menu-sombre.png`, `4-menu-clair.png` : menu en 5 groupes, élément courant seul marqué ;
  - `5-engages-sombre.png` : onglet Engagés, un jour choisi, une épreuve dépliée.

## Ce qui est validé
- Onglets segmentés et puces de filtre identiques à l'app (#1473), cibles de 44 px.
- Menu : titres de groupe en minuscules distingués par la taille, icônes au trait, compteurs or en
  chiffres Barlow, seul l'élément courant est marqué (même surface que l'onglet actif).
- Titres en Barlow Condensed 900 ; aucun emoji, « · » ni « → » ; pas de tartan, dossard ni animal.
- **Longues listes** : épreuves groupées par jour (jour en cours ouvert, jours finis repliés avec
  « n épreuves, toutes corrigées », pastille rouge du nombre à saisir) ; un filtre d'état ne garde que
  les jours concernés. Engagés : un sélecteur de jour, une ligne repliée par épreuve avec son nombre
  d'engagés, une recherche (nom ou épreuve) sur tous les jours.

## Lire le `.dc.html`
HTML avec des trous `{{ … }}` remplis par `renderVals()` dans le script ; `<sc-for>` répète,
`<sc-if>` affiche selon une condition. Les styles sont en ligne : ce sont les valeurs à reprendre
(via les jetons de `docs/DESIGN.md` quand ils existent).

La description complète et les critères d'acceptation sont dans les issues #1474 et #1306.
