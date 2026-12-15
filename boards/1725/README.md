# Révélation des pronos, direction Jeu (maquette validée par Prince le 15 déc. 2026, 22 h 15)

Référence visuelle de #1725 (v0.49). **À reproduire avec les composants et jetons de l'app, pas à copier** ; données inventées (pseudos, athlètes, pourcentages, textes d'état), ne pas les recopier : les textes viennent de `messages.fr.ts`. En cas d'écart avec l'issue, l'issue décide.

Maquette en ligne (canevas Design, privé) : https://claude.ai/artifact/KabCqWvFvTBj3yioYzpCXK

## Écrans (sources `.dc.html`, 390 px de large)

| Source | Contenu |
|---|---|
| `Main.dc.html` (prop `theme`) | Révélation en sombre : en-tête de l'épreuve et « Verrouillé », titre « Les pronos » et nombre, filtres de ligue en pastilles (choisie en or), tendance de la ligue (pastille 1/2/3 par place, barres, ligne « Toi » en or, deux tuiles de chiffres), cartes des joueurs (dossard, pseudo, « Coup de flair » vert, joker en mini-carte crème, podium en pastilles médaille, réactions en tuiles), carte du joueur cerclée d'or avec les réactions reçues |
| `Clair.dc.html` | La même page en clair (importe `Main` avec `theme="clair"`) |
| `Etats.dc.html` | Avant le verrou, personne dans la ligue, « Tous les joueurs » sans liste, erreur, chargement |
| `Notee.dc.html` | Carte notée après le résultat : pastille de rang, points gagnés en vert, pilule « Arrivée 1re », détail des points en pictos au trait, total |

## Règles

- Sombre : page `#052B5C`, cartes `#0A3A7A`, encarts et tuiles `#041F45`. Clair : page `#FDFBF5`, cartes blanches à filet `#E0D9C6`, tuiles `#F1EDE1`, texte `#052B5C` / `#4A5A78`. Passer par les jetons `--game-*`.
- Médailles : pastille ronde `--game-medal-gold` / `-silver` / `-bronze`, chiffre en Barlow Condensed nuit. Elles ne changent pas avec le thème.
- Sélection (filtre, ligne « Toi », réaction choisie, carte du joueur) : or en sombre ; en clair, nuit pour le filtre et `--game-medal-gold-ink` / `--game-highlight` pour le reste.
- **Les réactions restent en emoji** (décision du 15 déc. 2026, #1472) ; seules leurs tuiles prennent le style Jeu (≥ 44 px).
- Plus d'emoji ailleurs : 🙈, 🦗, 🃏, 🎯 et ceux du détail des points (🥇 🔄 🎯 ✨ 📈 ⏱️ 💣) deviennent des pictos au trait.

Pas de captures PNG : le visualiseur de maquettes n'a pas pu produire les vues en taille réelle (polices web indisponibles dans la session). Ouvrir la maquette en ligne ou les sources.
