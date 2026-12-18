# Classement de ligue, version courte (maquette validée par Prince le 18 déc. 2026 à 9 h 29 UTC)

Référence visuelle de #1872. **À reproduire avec les composants de l'app, pas à copier.** En cas d'écart, l'issue décide.

Règle : celle de la course de l'onglet Classement, déjà codée (`raceItems`, `RACE_FULL_LIMIT = 15`, `src/components/leaderboard/race-rows.ts`, #1488), appliquée aux lignes fines de `LeagueRanking`. Au-delà de 15 joueurs : le podium (3 premières lignes), le joueur avec son voisin au-dessus et en dessous, et le dernier ; les joueurs cachés sont comptés sur une ligne en pointillés (« 7 joueurs entre le podium et toi », « 26 joueurs plus bas »). « Voir les 40 joueurs » déplie sur place, « Revenir autour de moi » replie. Jusqu'à 15 joueurs, rien ne change. Les ex aequo gardent le même rang. Le pseudo long est coupé par des points de suspension sur une ligne.

| Capture | Écran |
|---|---|
| `ligue-40-sombre.png`, `ligue-40-clair.png`, `ligue-40-320.png` | Ligue de 40, le joueur 12e |
| `toi-38e.png` | Le joueur 38e : un seul trou, « 33 joueurs entre le podium et toi » |
| `ligue-7.png` | Ligue de 7 : tout le monde, pas de bouton |

Les boutons Fil, Membres, Inviter sous le classement existent déjà (`more`, #1447) ; à 320 px, « Membres (40) » doit tenir sur une ligne. Pseudos inventés. `Main.dc.html` porte les tweaks `dark`, `w`, `taille`, `moi`. Canevas : https://claude.ai/artifact/MhwuzUXqy5F6L2aYqmhfce
