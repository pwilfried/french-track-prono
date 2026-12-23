# Le menu du back-office regroupé (maquette validée par Prince le 23 déc. 2026)

Référence visuelle de #2308. Canevas : https://claude.ai/artifact/6o9PaqmbtQWiMaa8PNwEqx. **À reproduire avec les composants et jetons de l'app (`ViewTabs`, style du back-office de #1474), pas à copier.** Données inventées. L'issue décide en cas d'écart.

Seuls le menu, les onglets et la place des pages sont validés. Le contenu des pages est simplifié : chaque page garde sa propre maquette (`boards/1310/`, `1315/`, `1318/`, `1323/`, `1328/`, `1833/`, `2039/`).

## Les 10 entrées
| Entrée | Onglets |
|---|---|
| À faire | Tableau de bord, Soirées |
| Compétitions | aucun ; la fiche d'une compétition porte aussi le Manager express (#2039) et le pentathlon (#1833) |
| Athlètes | Athlètes, Meetings (meetings passés), Disciplines |
| Joueurs | Joueurs, Clubs |
| Ligues | Pronos, Manager ; les signalements en tête |
| Manager | Règles, Cotes, Mercatos (#1314), Points |
| Messages | Annonces, Sondages, Push, Anecdotes (Le saviez-vous ?) |
| Boîte à idées | aucun |
| Règles du jeu | Barème, Jokers, Récompenses |
| Administration | Équipe, Historique |

« Outils de test » reste sous le menu, en préprod seulement.

## Ce qui est validé
- Sur téléphone, le menu s'ouvre en plein écran et tient sans défiler ; sur ordinateur, il reste à gauche.
- 4 onglets au plus, sans défilement horizontal, à 320 px aussi.
- **Jamais deux rangées d'onglets** : dans Soirées, « À venir » et « Terminées » se déplient ; Trophées, Badges et Témoin d'or s'ouvrent depuis la liste de Récompenses, avec un retour.
- Le chiffre or se voit sur l'entrée, puis sur l'onglet concerné. Celui de « À faire » est le total.
- Une ligne de « À traiter » ouvre directement le bon onglet.

## Fichiers
`Main.dc.html` contient tout (menu, onglets, comportement). Les autres le montrent dans un état donné : `*Clair` en clair, `*320` à 320 px, `Ordi*` sur ordinateur, `Compet*` la fiche d'une compétition. Aperçus : `apercu-*.png` (fond gris et étiquettes hors maquette).
