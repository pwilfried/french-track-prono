# Ma communauté au style Jeu (maquette validée par Prince le 16 déc. 2026 à 10 h 44 UTC)

Référence visuelle de #1727 (milestone « À planifier 07 · Communauté et réactions au style Jeu »). **À reproduire avec les composants et jetons de l'app (`--game-*`, `Bib`, `FilterChips`, podium de #1453, `Animal`), pas à copier.** Les données sont inventées : ne pas les recopier. En cas d'écart, l'issue décide.

Même contenu et même ordre que la v0.43 (#1452) : Pour toi (sondages), Dans tes ligues (soirées), FrenchTrack (annonces, Battez FrenchTrack).

| Capture | Ce qu'il faut retenir |
|---|---|
| `01-communaute-sombre.png`, `02-communaute-clair.png` | Titre « MA COMMUNAUTÉ » (Barlow Condensed 900 capitales) et sous-titre. Filtres Tout, Pour toi, Mes ligues, FrenchTrack dans une piste (choix or en sombre, nuit en clair), 44 px. Titres de section en minuscules, gris-bleu. Sondage ouvert : pastille or « Sondage », clôture, question, consigne, réponses en couloirs numérotés (numéro blanc sur tartan) ; un tap vote, les autres réponses s'atténuent, « Vote en cours… », puis résultats en couloirs (barre tartan, ton vote en or avec « Ton vote ») et « Merci, ton vote est compté. ». Sondage clos : résultats seuls. Fin de saison : date, nom de la ligue en capitales, podium à 3 marches or/argent/bronze posé sur une bande de tartan, animal de Ma bande au-dessus du 1er, toi en or, phrase du vainqueur, « 5 trophées et badges de la soirée » repliés (chevron SVG). Moments simples groupés par jour, une ligne par moment : picto au trait, libellé, pseudo, ligue. FrenchTrack : épisode (rond rouge, triangle SVG), compétition ouverte (piste au trait), programme (feuille au trait), Battez FrenchTrack (dossard « FT », score, verdict en vert). |
| `03-communaute-320.png` | À 320 px : filtres sur 2 × 2, noms longs sur 2 lignes, rien ne déborde. |
| `04-communaute-vide.png` | Vide : bande de tartan avec damier, phrase, « Voir les compétitions » (contour). |
| `05-communaute-erreur.png` | Erreur : message `COMMUNITY_UNAVAILABLE`, « Réessayer ». |

Aucun emoji (les emoji de `messages.community.announcement.emoji`, `challenge.emoji` et le « 🏆 » de `seasonEnd` disparaissent), aucun « · » (les trophées s'écrivent « Podium parfait pour Nadia »), pas de « › » ni « ▶ » en texte.

Source : `Main.dc.html` (tweaks `dark`, `w` 390/320, `etat` plein/vide/erreur), composant `Animal.dc.html`. Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import>` insère un composant. Captures : rendu local à échelle 2.

Sécurité inchangée : les moments ne montrent que pseudo, dossard et ligue des ligues du joueur ; le vote reste une fonction serveur bornée (une voix par joueur, avant la clôture).
