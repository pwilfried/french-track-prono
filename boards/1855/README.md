# Squelettes de chargement au style Jeu, pages principales (maquette validée par Prince le 18 déc. 2026 à 7 h 33 UTC)

Référence visuelle de #1855 (milestone « À planifier 07 · Squelettes et vitesse »). **À reproduire avec les composants et jetons de l'app (`--game-*`, `Bib`, `Podium`, `Singlet`, `PageSkeleton`), pas à copier.** En cas d'écart, l'issue décide.

Principes :

- L'en-tête et la barre du bas restent les vrais (`loading.tsx` est rendu dans le layout) ; seul le contenu est dessiné en attente.
- Motifs du jeu, sans aucun texte ni emoji : couloirs de tartan vides et numérotés (lignes de couloir blanches), dossards vides, marches du podium or/argent/bronze avec des cercles pointillés, débardeurs au trait pour le Manager, badges en pointillés pour le profil.
- La forme suit la page chargée (même hauteur des blocs, même ordre) pour que rien ne saute à l'arrivée du contenu.
- Animation : un reflet traverse les couloirs de gauche à droite (1,6 s, en boucle), comme un coureur qui passe. Avec `prefers-reduced-motion`, aucun reflet, forme immobile.
- Un seul texte, lu par les lecteurs d'écran (`role="status"`, clé `messages.loading.*`) ; tous les dessins sont `aria-hidden`.

| Capture | Écran |
|---|---|
| `01-essai.png` | Tableau d'essai (choix de l'écran, sombre ou clair) |
| `accueil-sombre.png`, `accueil-clair.png` | Accueil : titre, carte de la soirée avec 3 couloirs, deux tuiles, bouton rouge en attente |
| `competitions-sombre.png`, `competitions-clair.png`, `competitions-320.png` | Compétitions : bouton de compétition avec dossard, barre des jours, 5 couloirs d'épreuves |
| `epreuve-sombre.png`, `epreuve-clair.png` | Épreuve : podium vide 2-1-3, 8 couloirs d'athlètes |
| `classement-sombre.png`, `classement-clair.png`, `classement-320-clair.png` | Classement : sélecteur de vue, lignes avec pastille de médaille pour les 3 premiers, dossard, points en or ; la ligne du joueur est surlignée |
| `profil-sombre.png`, `profil-clair.png` | Profil : grand dossard, 3 chiffres de la saison, vitrine de badges en pointillés |

Ligues, Mes pronos, Communauté et l'accueil Manager ne sont pas dessinés : mêmes motifs (couloirs pour les listes, cartes vides pour les ligues, débardeurs pour le Manager).

Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import>` insère un composant. Le composant commun est `Squelette.dc.html` (tweaks `screen`, `dark`, `w`) ; les autres fichiers posent ces tweaks. Canevas : https://claude.ai/artifact/Bw4GdQAk6A4bHAfsgx7nB3
