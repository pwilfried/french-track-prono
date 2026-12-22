# Manager express (maquette validée par Prince le 22 déc. 2026)

Référence visuelle de #2039, #2040, #2041 et #2042. Canevas : https://claude.ai/artifact/1zb64JET2cqHCvhSRFnwax. **À reproduire avec les composants et jetons de l'app, pas à copier.** Données inventées.

## Rien en dur (décision de Prince)
Le nombre de crédits et le nombre d'épreuves se règlent au back-office, **soirée par soirée**. Aucun « 3 athlètes » ni « 30 crédits » écrit dans le code ou dans `messages.fr.ts` : les textes, la jauge, les contrôles en base et la vérification avant publication lisent les réglages de la soirée. Un athlète par épreuve, donc 5 athlètes = 5 épreuves. Ces réglages sont figés à la publication, comme les prix.

| Aperçu | Écran | Issue |
|---|---|---|
| 1 | composer | #2040 |
| 2 | budget dépassé, validation bloquée | #2040 |
| 3 | forfait avant le verrou, clair | #2040 |
| 4 | sans compte : on compose, le compte est demandé à la validation | #2040 |
| 5 | équipe validée, modifiable jusqu'au verrou | #2040, #2042 |
| 6, 7 | pendant la soirée, « Tous » et « Mes ligues » | #2041 |
| 8 | back-office : règles, épreuves, prix, vérification, publication | #2039 |
| 9 | ligne dans le bloc Manager de l'accueil | #2042 |

- Jauge : une piste, ligne d'arrivée au budget de la soirée ; au-delà, elle la dépasse et passe en `--game-alert-text`. Elle est décorative : le texte au-dessus dit la même chose.
- Le bas de l'écran 1 (jauge et bouton) reste collé en bas de l'écran.
- Accueil : **pas de carte à part**. Une ligne dans le bloc « Manager » (#1988, `boards/1988/`), montrée aussi aux joueurs sans ligue Manager tant qu'une soirée est ouverte.

## Départage (Prince, 22 déc. 2026, après la maquette)

À égalité de points, le joueur qui a dépensé le moins de crédits passe devant ; mêmes points et mêmes crédits : ex æquo. Détail dans #2041.
