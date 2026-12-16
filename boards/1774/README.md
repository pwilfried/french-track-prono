# Accueil d'une ligue Manager, direction Jeu (maquette validée par Prince le 16 déc. 2026)

Référence visuelle de #1774 (`/manager/[id]`, onglet Saison). **À reproduire avec les composants et jetons de l'app, pas à copier** ; données inventées (pseudos, compétitions, chiffres), ne pas les recopier. En cas d'écart avec l'issue, l'issue décide.

## Écrans (`jeu/`, captures à 390 px)

| Captures (clair, sombre) | Cas |
|---|---|
| `01-normal-*.png` | journée à venir, alignement validé |
| `02-bonus-*.png` | journée bonus, sans adversaire, alignement à faire |
| `03-vide-*.png` | équipe vide : 0 athlète, une alerte par famille |
| `04-long-*.png` | nom de ligue, compétition et pseudo très longs |

Source : `Ecran.dc.html` (props `theme` = `clair` ou `sombre`, `cas` = `normal`, `bonus`, `vide`, `long`) ; `Main.dc.html` montre les deux thèmes côte à côte avec un sélecteur de cas.

## Ce qui change par rapport à l'écran actuel

- **Les écrans de la ligue** : les boutons `buttonVariants` (beiges) deviennent une grille de tuiles 2 colonnes (carte `--game-card`, contour `--game-edge`, icône au trait dans une pastille `--game-tile`, libellé Barlow 800), placée juste sous la carte de la journée à venir. Les liens et leurs conditions restent ceux de `leagueScreens()` ; l'ordre de la maquette n'est qu'un exemple.
- **Calendrier** (`SeasonCalendar`) : la journée qui vient est cerclée de `--game-action`, son « J » en rouge, pastille « Prochaine » pleine rouge ; « Jouée » en pastille contour ; « Bonus » en pastille contour or (`--game-gold-text` / `--game-gold-stroke`) au lieu de `bg-secondary`.
- **Participants et classement** : dossards `Bib` ; la ligne du joueur sur `--game-tile`, cerclée d'or, avec le dossard `tone="me"` ; « admin » en pastille contour or au lieu de `bg-secondary`.
- **Mon équipe en bref** (`TeamBrief`) : familles en tuiles `--game-tile` sans bordure (au lieu de `border-border bg-card`) ; les alertes « Aucun … engagé » en contour `--game-alert-text` avec une icône d'alerte, au lieu de `bg-countdown-soon`.
- **Bilan du mercato** (`MercatoRecap`) : deux tuiles chiffrées (plus gros achat, budget) et le bouton `GAME_OUTLINE_BUTTON` « Revoir le mercato » au lieu de `variant: "muted"`.
- **Carte de la journée** : l'état de l'alignement en pastille contour (`--game-win-text` validé, `--game-alert-text` à faire) ; bouton rouge `GAME_ACTION_BUTTON`.
- Plus aucun `text-muted-foreground` ni `bg-secondary` sur cet écran : titres de section en `--game-section-title`, textes secondaires en `--game-ink-soft`.

## Lire les sources

- Les couleurs passent par des variables (`--pg`, `--card`, `--line`, `--ink`, `--soft`, `--tile`, `--edge`, `--gold`, `--alert`…) qui correspondent aux jetons `--game-*` de l'app (`src/app/globals.css`). Les objets du jeu (dossards, bouton rouge, or) ne changent pas avec le thème.
- Trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import>` insère un autre fichier.
- Captures faites par un rendu local des sources (polices Barlow Condensed et Inter), pas dans le visualiseur de maquettes. Canvas d'origine : https://claude.ai/artifact/EFU8qzdHtB595Rb581LEgx (privé au propriétaire).
