# Réactions du jeu : « La tribune » (piste A choisie par Prince le 16 déc. 2026 à 10 h 43 UTC, maquette validée à 10 h 44 UTC)

Référence visuelle de #1728. **À reproduire avec les composants et jetons de l'app, pas à copier** ; les dessins de la maquette sont des esquisses à redessiner proprement dans `src/components/game/` (dessins originaux au trait, une story chacun). Données inventées.

Six réactions, une clé chacune (l'ordre compte) :

| Clé | Mot sous le dessin | Nom accessible | Dessin | Remplace |
|---|---|---|---|---|
| `clap` | Clap | Clap rythmé | main levée qui frappe | 👏 |
| `false_start` | Faux départ | Faux départ | carton du starter sur son manche | 🤡 |
| `photo_finish` | Photo-finish | Photo-finish | ligne d'arrivée et temps figé | 😮 |
| `record` | Record | Record | panneau qui s'allume | 🔥 |
| `hurdle_down` | Haie à terre | Haie renversée | haie couchée | 😂 |
| `on_the_line` | Sur la ligne | Pile sur la ligne | damier d'arrivée | 🎯 |

| Capture | Ce qu'il faut retenir |
|---|---|
| `06-reactions-sombre.png`, `07-reactions-clair.png` | Sous le podium révélé d'un autre : la barre ressemble à une tribune, deux rangées de gradins de 3 (pas six cartes pareilles), dessin + mot + nombre (Barlow), 72 px de haut. Réaction choisie : disque or derrière le dessin (nuit en clair), mot en gras ; un tap réagit, un second tap retire. Nom accessible « Clap rythmé, 3 ». Sur ton propre podium : « tes réactions reçues » sur un panneau d'affichage de stade (fond `#111214` dans les deux modes, dessin blanc, chiffres or), seulement les réactions reçues. Fil de la ligue : les mêmes six réactions en pastilles rondes de 44 px (dessin + nombre), choix en or (nuit en clair). |
| `08-reactions-320.png` | À 320 px : le nombre passe sous le mot si besoin, les pastilles du fil vont à la ligne. |

Décision du 16 déc. : les **mêmes six réactions dans le fil de la ligue** (aujourd'hui 4 emoji `MOMENT_EMOJIS` dans `moment_reactions`) : la migration convertit aussi ces lignes (fire → record, clap → clap, wow → photo_finish, laugh → hurdle_down), même compte avant et après. Les messages tout faits (`PRESET_MESSAGES`) ne changent pas. Ma communauté n'affiche pas de réactions : rien à ajouter.

Source : `Reactions.dc.html` (tweak `piste` : seule `tribune` est retenue ; `pancartes` est la piste écartée), `dark`, `w`.

Sécurité : une réaction par joueur et par prono (ou moment), seulement après le verrou et entre membres d'une même ligue ; contrainte de valeurs en base et test pgTAP (valeurs refusées, droits).
