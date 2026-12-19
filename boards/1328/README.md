# Back-office annonces et notifications au style Jeu (maquette validée par Prince le 19 déc. 2026, 11 h 56 UTC)

Référence visuelle des issues #1328, #1329 et #1330 (milestone « À planifier 04 · Back-office : annonces et
notifications »). Canevas : https://claude.ai/artifact/7vSY2d2BXLo9tL1bJesdA4.
**À reproduire avec les composants et jetons de l'app (style du back office de #1474), pas à copier.**
Données inventées (épisodes, compétitions, domaine `podcast.example.test`).

## Principe validé : faire gagner du temps à l'admin
- Annonces prêtes à publier, remplies par l'app (nouvel épisode, compétition qui ouvre), plan proposé, un tap.
- Heure de publication proposée, retrait automatique (3 ou 7 jours, fin de la compétition).
- « Annuler » après l'action ; pour une notification, qui ne se reprend pas, l'envoi part après
  quelques secondes avec « Annuler l'envoi » au lieu d'une confirmation.

## Fichiers (390 px ; la prop `dark` passe du sombre au clair)
| Fichier | Écran | Issue |
|---|---|---|
| `Annonces.dc.html` | Prêtes à publier, programmées, en ligne avec vues et clics | #1328, #1329 |
| `NouvelleEpisode.dc.html` (= `Nouvelle` en `mode="episode"`) | Annonce prête depuis le flux du podcast | #1329 |
| `Nouvelle.dc.html` (`mode="blank"`) | Écrire une annonce : lien refusé, aperçu en direct, publier, retirer, prévenir | #1328 |
| `Push.dc.html` | Push : reprendre la dernière annonce, cible, nombre de joueurs, aperçu, test, envoi annulable, derniers envois | #1330 |
| `*Clair.dc.html` | Chaque écran en clair | |

Aperçus : `apercu-*.png` (rendu du canevas, fond gris et étiquettes hors maquette).

## Lire le `.dc.html`
HTML avec des trous `{{ … }}` remplis par `renderVals()` dans le script ; `<sc-for>` répète,
`<sc-if>` affiche selon une condition. Les styles en ligne sont les valeurs à reprendre (via les
jetons de `docs/DESIGN.md`). Les textes d'interface sont dans le HTML et le script.
