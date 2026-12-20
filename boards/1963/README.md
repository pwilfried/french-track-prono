# Une saison visible et modifiable sur tous les classements (maquette validée par Prince le 20 déc. 2026, 8 h 28 UTC)

Référence visuelle de l'issue #1963. Canevas : https://claude.ai/artifact/Jgr4g5w1fUPFpYoooF4iut.
**À reproduire avec les composants et jetons de l'app (`SeasonPicker` de `src/components/leagues/league-season.tsx`, à aligner), pas à copier.** Données inventées.

## Ce qui change
- **Un seul sélecteur**, même nom et même place partout : « Saison 2026-27 » sous le titre (Général, Profil), sous les onglets (ligue). Cible de 44 px, icône calendrier, flèche.
- **Un tap ouvre une feuille** « Saison » : une ligne par saison avec mon rang et mes points ; un tap choisit et ferme ; bouton « Fermer ». Pas de puces de saison en plus (règle 8 « Penser joueur »).
- **Cumul** (décision du 20 déc.) : dernière ligne « Toutes les saisons : cumul, sans remise à zéro », sur le **Général et le Profil seulement**. Pas dans une ligue : une ligue se joue saison par saison. Demande une version « toutes saisons » du classement côté base, avec les mêmes garde-fous de volume que #1953.
- **Ligue** : les points d'une saison sont ceux des compétitions de la ligue qui se jouent dans cette saison d'athlétisme. La feuille le dit : « Les points d'une saison viennent des compétitions qui s'y jouent. »
- **Une saison sans point ne montre jamais une liste de 0** : elle le dit et propose la saison qui en a (« Voir la saison 2026-27 »). Un joueur ou une ligue qui n'a de points que dans une saison s'ouvre sur celle-là.
- **La saison reste dans l'adresse** : on partage la saison, pas seulement la page.
- **Une seule saison** : le nom reste affiché, sans flèche ni tap.
- **Général** : ligne de filtres Tous, Guépards, Clubs + « Filtres » (3 ou 4 puces au plus, règle du 19 déc.).
- Hors champ : « Ce soir », la page d'une compétition, le Manager.

## Fichiers (390 px ; `Main` prend `theme` = `nuit` ou `clair`, `ecran` = `general`, `ligue` ou `profil`, `cas` = `normal`, `feuille`, `pasJoue` ou `sansPoints`)
| Fichier | Écran |
|---|---|
| `Main.dc.html`, `Clair.dc.html` | 1 et 2. Général, nuit et clair |
| `FeuilleNuit.dc.html`, `FeuilleClair.dc.html` | 3 et 4. Feuille de saison du Général (avec cumul) |
| `PasJoue.dc.html` | 5. Général, saison sans moi |
| `LigueNuit.dc.html` | 6. Ligue, saison avec points |
| `LigueSansPoints.dc.html` | 7. Ligue, saison sans point |
| `ProfilClair.dc.html` | 8. Profil |
| `FeuilleLigue.dc.html` | 9. Feuille d'une ligue (sans cumul, avec la phrase) |
| `FeuilleProfil.dc.html` | 10. Feuille du Profil (avec cumul) |
| `Entete`, `BarreBas`, `Animal` | Composants de la maquette #1546 |

Aperçus : `apercu-*.png` (rendu du canevas, fond gris et barre de l'éditeur hors maquette ; polices du web non chargées dans la capture, donc les titres sont plus larges qu'avec Barlow Condensed).

La description complète et les critères sont dans l'issue #1963.
