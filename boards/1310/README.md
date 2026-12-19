# Back-office barème, jokers et disciplines au style Jeu (maquette validée par Prince le 19 déc. 2026, 12 h 04 UTC)

Référence visuelle des issues #1309, #1310, #1311, #1312 et #1320 (milestone « À planifier 05 · Back-office :
barème, jokers, disciplines »). Canevas : https://claude.ai/artifact/KHtZgsjcrsQcZSTDuStbzG.
**À reproduire avec les composants et jetons de l'app (style du back office de #1474), pas à copier.**
Les petites cartes de jokers sont les `JokerCard` et `JokerArt` de l'app ; les en-têtes de famille des
disciplines prennent les dessins Ma bande (`src/components/band/animal-drawings.tsx`). Données inventées.

## Principe validé : faire gagner du temps à l'admin
- Barème : + et −, simulateur en direct, une seule vérification ; changement rejoué sur la dernière
  compétition avant d'enregistrer ; date d'effet proposée (prochaine compétition, nommée).
- Jokers : carte « à faire » (ligues sans un joker actif) avec l'action en un tap et « Annuler ».
- Couper un joker partout : motif en un tap, coupure après quelques secondes avec « Annuler ».
- Disciplines : marques vraies hors bornes repérées, bornes proposées d'après les marques, même valeur
  pour toute une famille.

## Fichiers (390 px ; la prop `dark` passe du sombre au clair)
| Fichier | Écran | Issue |
|---|---|---|
| `Bareme.dc.html` | Barème : simulateur, valeurs avec − et +, valeurs changées en or, barre « Vérifier » | #1310 |
| `BaremeRevue.dc.html` | N changements : avant et après, rejoué sur la dernière compétition, date d'effet, annonce | #1309, #1310 |
| `Jokers.dc.html` | Jokers Pronos et Manager : carte « à faire », grille de cartes et stats | #1312 |
| `Joker.dc.html` | Fiche joker : stats, valeur et aperçu, ligues, couper partout annulable | #1311, #1312 |
| `Disciplines.dc.html` (`start="list"`) | Disciplines par famille, carte « à regarder » | #1320 |
| `DisciplineFiche.dc.html` (= `Disciplines` en `start="sheet"`) | Feuille d'une discipline : bornes proposées, même valeur pour la famille | #1320 |
| `*Clair.dc.html` | Chaque écran en clair | |

Aperçus : `apercu-*.png` (rendu du canevas, fond gris et étiquettes hors maquette).

## Lire le `.dc.html`
HTML avec des trous `{{ … }}` remplis par `renderVals()` dans le script ; `<sc-for>` répète,
`<sc-if>` affiche selon une condition. Les styles en ligne sont les valeurs à reprendre (via les
jetons de `docs/DESIGN.md`). Les textes d'interface sont dans le HTML et le script.
