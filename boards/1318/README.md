# Back-office données athlètes au style Jeu (maquette validée par Prince le 19 déc. 2026, 11 h 20 UTC)

Référence visuelle des issues #1318, #1914, #1918, #1319, #1321, #1923 (et du bouton de #1392).
Canevas : https://claude.ai/artifact/PYrXJH5sXGoeQYaaEgzr7f. **À reproduire avec les composants et
jetons de l'app (style du back office de #1474), pas à copier.** Données inventées.

## Principe validé : faire gagner du temps à l'admin
- La machine propose, l'admin valide en un tap (prix proposé, lien sûr, discipline déduite des
  courses, nom presque reconnu, club ressemblant).
- Actions groupées quand c'est sûr ; le douteux se traite un par un (file « À traiter »).
- « Annuler » affiché après l'action (et Historique) au lieu d'une page de confirmation, sauf pour
  ce qui ne se défait pas.

## Fichiers (390 px ; la prop `dark` passe du sombre au clair)
| Fichier | Écran | Issue |
|---|---|---|
| `Main.dc.html` | Liste des athlètes, puces qualité, cartes d'action groupée, doublon possible | #1318 |
| `File.dc.html` | File « À traiter » : une carte à la fois, valider, passer, annuler | #1923 |
| `Import.dc.html` (`mode="meeting"`) | Import d'un meeting : reconnus, inconnus, nom presque reconnu, « Créer les n » | #1914 |
| `Coller.dc.html` (= `Import` en `mode="paste"`) | Coller une liste de départ, lignes sautées | #1918 |
| `Fiche.dc.html` | Fiche athlète, onglet Perfs : sources, écart « Garder / Prendre » ; onglet Usage | #1319 |
| `Club.dc.html` | Fiche club : club ressemblant, fusions, minimum de joueurs avec effet affiché | #1321 |
| `*Clair.dc.html`, `Main320.dc.html` | Mêmes écrans en clair, liste à 320 px | |

Aperçus : `apercu-*.png` (rendu du canevas, fond gris et étiquettes hors maquette).

## Lire le `.dc.html`
HTML avec des trous `{{ … }}` remplis par `renderVals()` dans le script ; `<sc-for>` répète,
`<sc-if>` affiche selon une condition. Les styles en ligne sont les valeurs à reprendre (via les
jetons de `docs/DESIGN.md`). Les textes d'interface sont dans le HTML et le script.

La description complète et les critères sont dans les issues (section « Maquette validée »).
