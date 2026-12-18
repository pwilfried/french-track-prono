# Squelettes de chargement au style Jeu, pages de détail (maquette validée par Prince le 18 déc. 2026 à 7 h 33 UTC)

Référence visuelle de #1856 (milestone « À planifier 07 · Squelettes et vitesse »). Mêmes principes que `boards/1855/README.md` (vrais en-tête et barre du bas, motifs du jeu sans texte, reflet coupé par `prefers-reduced-motion`). **À reproduire avec les composants de l'app, pas à copier.** En cas d'écart, l'issue décide.

| Capture | Écran |
|---|---|
| `ligue-sombre.png`, `ligue-clair.png` | Une ligue : titre et bouton en attente, la ligue en course (7 couloirs, dossards à des positions différentes, ligne d'arrivée en damier), carte du fil en dessous |
| `manager-sombre.png`, `manager-clair.png` | Une équipe Manager : stade (tartan autour du terrain vert), 6 débardeurs au trait, deux boutons en attente |
| `competitions-sombre.png`, `epreuve-sombre.png` | Modèles pour une compétition (`/competitions/[slug]`) et une épreuve de ligue : mêmes motifs que les pages principales |

Fiche athlète, Mes points et les autres pages Manager (alignement, mercato, journée, classement) ne sont pas dessinées : couloirs pour les listes, débardeurs pour l'équipe, podium vide pour un résultat.

Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import>` insère un composant. Le composant commun est `Squelette.dc.html` (tweaks `screen`, `dark`, `w`) ; les autres fichiers posent ces tweaks. Canevas : https://claude.ai/artifact/Bw4GdQAk6A4bHAfsgx7nB3
