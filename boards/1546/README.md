# Variante claire de la direction Jeu (maquette validée par Prince le 13 déc. 2026 à 12 h 12 UTC)

Référence visuelle de #1546 (jetons, en-tête, barre du bas, Classement, Profil) et de #1548 (finale, ligue, Mes pronos). **À reproduire avec les composants et jetons de l'app, pas à copier** ; données inventées, ne pas les recopier. Le mode sombre ne change pas : il reste la direction Jeu validée le 12 déc. 2026 (`boards/1447`, `1453`, `1487`, `1480`).

## Règle du clair

- Page crème `#FDFBF5` (comme Accueil et Compétitions), cartes blanches avec filet `#E0D9C6`, tuiles internes `#F1EDE1`, texte nuit `#052B5C`, texte doux `#4A5A78`.
- Les objets du jeu ne changent pas : tartan `#C24A33` (texte blanc, bords `#A83C28`), damier, dossards (blancs, filet `#D6CFBB` pour tenir sur le crème), podium or / argent / bronze, bouton rouge `#E03020` avec son ombre `#9E1F14`.
- L'or en texte n'est pas lisible sur le crème : les points passent en pastille (fond `#FFC857`, chiffre nuit) ; petit texte or en `#6E4A08` ; médailles en texte ou trait sur blanc : `#B07800`, `#7D848F`, `#A0603A`.
- Vert des points gagnés : pastille `#2BB673` à texte nuit, ou texte `#0F6E42`. Compte à rebours sous 1 h : `#C42818`.
- Sélecteurs : piste `#D9E4F5` (`--brand-soft`), segment choisi nuit à texte blanc, 44 px. Puces : blanches, filet `#C9C1AA`, choisie or. Feuilles : blanches, voile `rgba(5,43,92,.45)`.
- En-tête et barre du bas restent crèmes ; onglet actif en rouge `#C42818` avec un trait rouge au-dessus.

## Écrans (`jeu/`, captures à 390 px)

| Capture | Source | Issue |
|---|---|---|
| `01-classement-ligues.png` | `Main.dc.html` | #1546 |
| `02-classement-ce-soir.png` | `Soir.dc.html` | #1546 |
| `03-classement-general.png` | `General.dc.html` | #1546 |
| `04-profil.png` | `Profil.dc.html` | #1546 |
| `05-finale.png` | `Finale.dc.html` | #1548 |
| `06-ligue.png` | `Ligue.dc.html` | #1548 |
| `07-mes-pronos.png` | `MesPronos.dc.html` | #1548 |

Composants de la maquette : `Entete.dc.html`, `BarreBas.dc.html`, `Animal.dc.html`, `JokerArt.dc.html`. Captures faites dans le visualiseur de maquettes à 390 px ; les maquettes Classement et Profil de départ sont dans `boards/1487` et `boards/1453`.
