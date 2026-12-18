# Épreuves de la ligue : le résumé (maquette validée par Prince le 18 déc. 2026 à 9 h 03 UTC)

Référence visuelle de #1871. Prince a choisi la variante « résumé » plutôt que la liste raccourcie : l'onglet Pronos de la ligue liste déjà les finales à jouer, en cours et terminées (avec les points), donc l'onglet Classement ne les répète pas. **À reproduire avec les composants de l'app, pas à copier.** En cas d'écart, l'issue décide.

| Capture | Écran |
|---|---|
| `resume-sombre.png`, `resume-clair.png`, `resume-320.png` | Sous le classement : badge des familles, puis une carte « Épreuves de la ligue » avec trois compteurs (à jouer, à venir, terminées), la prochaine finale qui compte (dessin de sa discipline, nom, jour et heure, « Jouer »), le bouton « Voir les pronos de la ligue » (onglet Pronos) et une ligne sur les finales hors ligue |

Règles :

- Plus aucune épreuve hors ligue listée une par une : une seule phrase dit combien il y en a et qu'on peut quand même les pronostiquer.
- Pas de « · ». Libellés courts en minuscules (« à jouer », « prochaine finale »), titre en capitales condensées.
- Sans finale à venir : pas de ligne « prochaine finale », compteurs seuls et bouton. Sans finale du tout : le texte vide actuel (`eventsEmpty`).
- La « prochaine finale » montre « Posé » au lieu de « Jouer » si le podium est déjà posé.

Données inventées (ligue Sauts et Lancers, 2 compétitions, 44 finales dont 18 hors ligue). Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<dc-import>` insère un composant ; `Resume.dc.html` porte les tweaks `dark` et `w`. Canevas (avec la liste courte écartée, pour mémoire) : https://claude.ai/artifact/Jj8VjBwYZuYN8iqQJfmV5g
