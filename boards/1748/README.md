# Dessins des 4 jokers de ligue, direction Jeu (maquette validée par Prince le 16 déc. 2026)

Référence visuelle de #1748. **À reproduire avec les composants et jetons de l'app, pas à copier.** En cas d'écart avec l'issue, l'issue décide.

## Fichiers (`jeu/`)

| Capture | Source |
|---|---|
| `01-jokers.png` (1280 px, en haut les 4 en grand, puis les 9 à 56 px en clair et en sombre) | `Jokers.dc.html` |

## Les dessins

Chaque dessin est un `<symbol>` de `Jokers.dc.html` (`#j-sabotage`, `#j-mirror`, `#j-chrono`, `#j-cocorico`), sur la même grille 64 × 64 et avec le même trait que `JOKER_ARTS` (`src/components/game/joker-art.tsx` : trait `--game-night` 2,4, `--game-action`, `--game-gold`, `--game-cream`). Les tracés peuvent être repris tels quels dans `Drawing`.

| Joker | Objet d'athlé | Couleurs |
|---|---|---|
| Sabotage | une haie dont la barre est cassée en deux | barre rouge et crème |
| Miroir | le dossard n° 1 et son reflet en pointillés, sous une ligne rouge | dossard or |
| Chrono | le tableau d'affichage de l'arrivée (« 9.92 ») sur son pied | fond nuit, chiffres or, voyant rouge |
| Cocorico | un débardeur à trois bandes bleu-blanc-rouge (pas un drapeau) | `--game-bib-blue`, blanc, `--game-action` |

Chrono n'utilise pas le chronomètre : il est déjà pris par un joker Manager (`stopwatch`).

## Lire la source

Les cartes de la maquette imitent `JokerCard` (bandeau rouge, carte crème, nom en capitales) ; la carte reste crème en mode sombre, le dessin ne change donc pas avec le thème. Captures faites par un rendu local de la source (polices Barlow Condensed et Inter). Canvas d'origine : https://claude.ai/artifact/JUF1JL7gKJz4BzLZfER5Kn (privé au propriétaire).
