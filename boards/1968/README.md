# Fiche athlète : PB et SB en plein air et en salle (maquette validée par Prince le 20 déc. 2026, 8 h 03 UTC)

Référence visuelle de l'issue #1968 (et des textes de #1972). Canevas : https://claude.ai/artifact/5vX379iYg2nR3jVgQDFFGd.
**À reproduire avec les composants et jetons de l'app (`src/components/athletes/athlete-sheet.tsx`), pas à copier.** Données inventées.

## Ce qui change (seulement le haut de la fiche joueur)
Le reste (bandeau tartan, débardeur, cote Manager, « Sa participation », « Sa cote Manager », Wikipédia) est celui de la maquette #1345 du 19 déc. (`boards/1345/jeu-19dec/Fiche.dc.html`).

- **Vocabulaire** : « PB » et « SB 2026 » (décision de Prince du 20 déc. 2026, qui remplace « record et saison » du 13 déc.). Les `aria-label` disent les mots en entier : « record perso plein air : 1:58,21 », « meilleure marque de la saison 2026 salle : 2:01,30 ».
- **Discipline principale** : une colonne « Plein air » et une colonne « Salle » (icône au trait soleil et toit), PB puis SB dans chacune, avec lieu, date, source et « à vérifier » (un tap l'explique). Tout est visible à l'ouverture, sans onglet.
- **Une surface sans marque ne s'affiche pas** : un athlète sans record en salle ne montre que le plein air, sans colonne vide ni tiret ; une discipline de salle seule (60 m, 60 m haies) ne montre que la salle. Les tuiles passent alors sur deux colonnes (PB, SB côte à côte).
- **Légende**, une seule fois sous les tuiles : « PB : record perso. SB : meilleure marque de la saison 2026. » Texte unique dans `messages.fr.ts`, réutilisé par #1972.
- **Ses autres épreuves** : en-tête « PB » et « SB 2026 » une seule fois ; une ligne par épreuve, avec « plein air » et « salle » en sous-ligne quand l'épreuve a les deux.
- Une seule SB par discipline et par surface (la saison en cours) ; aucun SB de la saison précédente.

## Fichiers (390 px ; `Main` prend les props `theme` = `nuit` ou `clair` et `cas` = `complet`, `pleinAir`, `salle`, `sansMarque`)
| Fichier | Écran |
|---|---|
| `Main.dc.html` | Fiche, cas par défaut : 800 m femmes avec plein air et salle, sombre |
| `Clair.dc.html` | Le même en clair |
| `PleinAir.dc.html` | 400 m haies : plein air seul |
| `Salle.dc.html` | 60 m : discipline de salle seule |
| `SansMarque.dc.html` | Triple saut : aucune marque |
| `Singlet`, `Animal`, `Barre` | Composants de la maquette #1345 |

Aperçus : `apercu-*.png` (rendu du canevas, fond gris et barre de l'éditeur hors maquette ; polices du web non chargées dans la capture, donc un nom long passe à la ligne autrement qu'avec Barlow Condensed).

La description complète et les critères sont dans l'issue #1968.
