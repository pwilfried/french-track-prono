# Back-office joueurs et ligues au style Jeu (maquette validée par Prince le 19 déc. 2026, 11 h 32 UTC)

Référence visuelle des issues #1323, #1324, #1325, #1326, #1327 et #1925 (milestone « À planifier 03 ·
Back-office : aider et modérer les joueurs »). Canevas : https://claude.ai/artifact/8xTD18BmW9eH7iTa1uZYZ8.
**À reproduire avec les composants et jetons de l'app (style du back office de #1474), pas à copier.**
Données inventées (pseudos, ligues, adresses en `@example.test`).

## Principe validé : faire gagner du temps à l'admin
- La machine propose, l'admin valide en un tap (sanction d'après l'historique, nouvel admin de ligue).
- Motifs tout prêts ; « Annuler » affiché après l'action (et Historique) au lieu d'une confirmation,
  sauf pour ce qui ne se défait pas.
- Un seul champ de recherche : un « @ » fait passer en e-mail exact, recherche notée dans l'Historique.

## Fichiers (390 px ; la prop `dark` passe du sombre au clair)
| Fichier | Écran | Issue |
|---|---|---|
| `Main.dc.html` | Joueurs : champ unique, puces de filtre, carte « Signalements à traiter », liste paginée | #1323 |
| `Signalements.dc.html` | File des signalements, sanction proposée, motif enregistré, « Annuler » | #1925 |
| `Joueur.dc.html` (`tab="mod"`) | Fiche joueur, Modération : feuille « Suspendre », durées, motifs, aperçu joueur | #1324 |
| `JoueurSupport.dc.html` (= `Joueur` en `tab="sup"`) | Support : connexion, export RGPD et réponse type, « Déconnecter partout » | #1324, #1325 |
| `Ligues.dc.html` (`start="list"` / `"file"`) | Liste des ligues (Admin inactif, Signalées) et fiche ligue : membre proposé, interrupteur ligue officielle | #1326, #1327 |
| `LigueFiche.dc.html` | Fiche ligue seule | #1326, #1327 |
| `Decouvrir.dc.html` | Vue joueur : ligue officielle épinglée en tête | #1327 |
| `*Clair.dc.html` | Chaque écran en clair | |

Aperçus : `apercu-*.png` (rendu du canevas, fond gris et étiquettes hors maquette).

## Lire le `.dc.html`
HTML avec des trous `{{ … }}` remplis par `renderVals()` dans le script ; `<sc-for>` répète,
`<sc-if>` affiche selon une condition. Les styles en ligne sont les valeurs à reprendre (via les
jetons de `docs/DESIGN.md`). Les textes d'interface sont dans le HTML et le script.
