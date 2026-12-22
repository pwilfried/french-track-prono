# #1353 — Carte story « Ma soirée » : « Le dossard devant le tableau » (piste D, validée par Prince le 22 déc. 2026)

Remplace la carte du 12 déc. (dossier `jeu/`, gardé pour mémoire). Canevas : https://claude.ai/artifact/Frb4iWrCRJQ2srjphvTDgH (planche D).
**À reproduire, pas à copier.** Données inventées. La maquette est au tiers : 360 × 640 pour une image de 1080 × 1920.

- `duo/Duo.dc.html` : la carte, sur deux cas (belle soirée avec joker ; 2 points, 12 finales, pseudo et ligue longs).
- `duo/apercu-dossard-tableau.png` : capture.

Règles :
- Le dossard dit qui et combien : numéro, pseudo, total de la soirée, place et mouvement dans la ligue.
- Le tableau dit d'où viennent les points : 5 lignes au plus, finales qui rapportent d'abord ; au-delà, la dernière ligne devient « n autres finales ». Finale à 0 point éteinte mais lisible. Joker : « X2 » sur fond or.
- Police Doto pour le tableau seulement (exception à Barlow et Inter).
- Seulement les données du joueur : jamais le pseudo d'un autre, ni e-mail, ni nom.

---

## Ancienne version (12 déc. 2026), ne plus suivre

Référence visuelle de l'issue #1353. **À reproduire avec les composants de l'app, pas à copier.**

Direction « Jeu » validée par Prince le 12 déc. 2026 : fond nuit `#052B5C`, cartes `#0A3A7A`, piste tartan `#C24A33` à lignes blanches, ligne d'arrivée en damier, rouge `#E03020` pour l'action principale, or `#FFC857` pour les points et la sélection, vert `#2BB673` seulement pour les points gagnés ; titres en Barlow Condensed 900 capitales, texte en Inter ; dossards blancs, animaux de Ma bande, aucune emoji. Voir `docs/DESIGN.md`, section « Direction Jeu ».

- `jeu/JeuStory.dc.html` : la carte 9:16 (360 × 640) : gain de la soirée en grand, meilleur coup, rang dans la ligue, joker joué, dossard et adresse du site en pied.

- `jeu/1-carte-soiree-jeu.png` : capture à 390 px (rendu statique).

Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="…">` insère un dessin (Animal, JokerArt, Singlet). Données inventées : ne pas les recopier.
