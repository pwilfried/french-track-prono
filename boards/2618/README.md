# Stories du back-office (maquette validée par Prince le 26 déc. 2026)

Canevas : https://claude.ai/artifact/SEci3N2ZVR5Acyvk6WDNPJ. **À reproduire avec les composants et jetons de l'app, pas à copier.** Noms et chiffres inventés. L'issue décide en cas d'écart. Les images sont au tiers : 360 × 640 pour 1080 × 1920, une seule version, fond nuit.

| Aperçu | Sources | Contenu |
|---|---|---|
| `apercu-1-page-et-visuel.png` | `Main`, `Detail` (et `…Clair`) | La page « Stories » et un visuel ouvert |
| `apercu-2-attente-et-verrou.png` | `Attente`, `Verrou` (et `…Clair`) | Visuels pas encore prêts ; rien avant le verrou |
| `apercu-3-stories-podiums.png` | `Etroit`, `Pronos*`, `Resultat*` | Page à 320 px ; podium des joueurs ; vrai podium |
| `apercu-4-stories-defi-bilan.png` | `Defi*`, `Bilan*` | Battez FrenchTrack ; la soirée en chiffres |

Règles :
- Rien avant le verrou des pronos, admin compris. Pas de pourcentage sous 30 pronos sur la finale.
- Aucun pseudo, e-mail ni nom de ligue sur une image.
- Podium des joueurs : part des joueurs qui mettent l'athlète sur leur podium, à n'importe quelle place ; la position dans le couloir suit ce pourcentage, la ligne d'arrivée vaut 100 %.
- Vrai podium : part des joueurs qui avaient cet athlète à cette place exacte. Le titre passe à « Surprise au … » quand le vainqueur était très peu choisi.
- Animaux de « La soirée en chiffres » : seulement les familles disputées ce soir-là.
- `*Long` : noms longs et valeurs extrêmes (0, 1, 100 %, grands nombres), à garder comme cas de test.
