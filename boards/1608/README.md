# Compléter mon profil, direction Jeu (maquette validée par Prince le 14 déc. 2026)

Référence visuelle de #1608. **À reproduire avec les composants et jetons de l'app, pas à copier** ; données inventées (pseudo, numéro, club), ne pas les recopier. En cas d'écart avec l'issue, l'issue décide.

## Écrans (`jeu/`, captures à 390 px)

| Capture | Source | Contenu |
|---|---|---|
| `01-profilclub-sombre.png`, `01-profilclub-clair.png` | `ProfilClub.dc.html`, `ProfilClubClair.dc.html` | Étape 1 « Mon club » : barre d'étapes, dossard qui imprime le club, recherche, ce qui est visible des autres |
| `02-profilepreuves-sombre.png`, `02-profilepreuves-clair.png` | `ProfilEpreuves.dc.html`, `ProfilEpreuvesClair.dc.html` | Étape 2 « Mes épreuves » : six tuiles, « Préciser les épreuves », classement de ma famille, Enregistrer / Retour / Plus tard |

## Règles

- Les ronds à initiale des tuiles ne sont qu'un repère : dans l'app, le composant `Animal` choisi par `profileFamilyAnimal` (Guépard, Impala, Lièvre, Kangourou, Ours, Renard).
- Tuile allumée : sombre, fond `#0D4690` et filet or `#FFC857` ; clair, fond `#FFF4D6` (`--game-highlight`) et filet nuit. Coche en pastille or.
- Barre d'étapes : traits faits en or (sombre) ou nuit (clair). Feuille : `#0A3A7A` en sombre, blanche en clair ; voile `rgba(5,43,92,.45)` en clair.
- Passer par les jetons `--game-*` ; le dossard et le bouton rouge ne changent pas avec le thème.

Captures faites par un rendu local des sources (polices Barlow Condensed et Inter), pas dans le visualiseur de maquettes. La source `ProfilEpreuves*.dc.html` est interactive dans le visualiseur (tuiles et interrupteur).
