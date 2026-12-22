# Le stade du Manager (maquette validée par Prince le 22 déc. 2026)

Référence visuelle de #2099. Canevas : https://claude.ai/artifact/1XJJRdnosabuW27Y8cfeCd. **À reproduire avec les composants et jetons de l'app, pas à copier.** Noms et résultats inventés.

## Règles
- **3 familles** : sprint et haies, demi-fond et fond, concours (sauts et lancers réunis). L'admin peut revenir à **4 familles** (sauts et lancers séparés).
- **2 places par famille**, réglable de 1 à 3. Titulaires = familles × places, calculé, jamais saisi.
- **Valeurs de départ** : budget 500, 16 athlètes minimum, 4 remplaçants. Quotas par famille et par sexe toujours réglables ; à recalculer pour 3 familles (la simulation prenait au moins 4 athlètes par famille).
- **Une ligue créée garde ses règles**, familles comprises, jusqu'à la fin. Aucune ligue en prod le 22 déc. 2026 ; les ligues de démo de préprod sont à recréer.
- Compétitions : aucun code, c'est déjà un réglage (Diamond League, Gyulai et le grand championnat pour la première saison).

## Écrans (maquette)
- **Le stade se construit à partir de la liste des familles et de leurs places** : plus aucune position en dur. Piste en haut (sprint et haies) et en bas (demi-fond et fond), herbe au milieu pour les concours, un bloc par famille. Une à trois cartes par rangée, la hauteur suit.
- Le même composant sert à l'alignement, aux deux stades de la confrontation et à l'aperçu du back-office.
- Carte : maillot du pays, plaque avec nom et épreuve, ligne R et T si besoin. L'étiquette de famille et l'animal disparaissent de la carte : la famille est écrite sur le stade.
- Confrontation : plaque dorée pour le duel gagné à une place, bande du score en bleu nuit. L'ordre ne change pas (adversaire en haut, score, « Mon stade » en bas).
- **Rien d'autre ne change** : feuille de réglage d'une place (remplaçant, seuil), banc, remplaçants prévus, réserve, validation, jokers, « Place par place » et résumé restent ceux de l'app.
- Back-office : nombre de familles et places par famille avec aperçu en direct, à placer dans le bloc « alignement » de #1313.

