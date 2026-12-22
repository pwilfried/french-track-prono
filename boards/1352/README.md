# #1352 — Fiche discipline pour néophytes : « L'épreuve dessinée » (piste B, choisie par Prince le 22 déc. 2026)

Remplace la fiche du 12 déc. (dossier `jeu/`, gardé plus bas pour mémoire). Canevas : https://claude.ai/artifact/C6mo8tbn9WmxgXfV9EWsxQ (planche B).
**À reproduire avec les composants et jetons de l'app, pas à copier.** Favoris inventés ; les records viennent de la base, jamais du texte.

- `dessin/Dessin.dc.html` : la feuille, sur deux disciplines (100 m femmes, 400 m haies hommes).
- `dessin/apercu-epreuve-dessinee.png` : capture.

Ordre de la feuille : schéma de l'épreuve à l'échelle, explication, records, conseil de prono, favoris de la finale. Aucun emoji.
Reste à dessiner : les schémas des autres types d'épreuve (demi-fond, relais, sauts, lancers…).

---

## Ancienne version (12 déc. 2026), ne plus suivre

Référence visuelle de l'issue #1352. **À reproduire avec les composants de l'app, pas à copier.**

Direction « Jeu » validée par Prince le 12 déc. 2026 : fond nuit `#052B5C`, cartes `#0A3A7A`, piste tartan `#C24A33` à lignes blanches, ligne d'arrivée en damier, rouge `#E03020` pour l'action principale, or `#FFC857` pour les points et la sélection, vert `#2BB673` seulement pour les points gagnés ; titres en Barlow Condensed 900 capitales, texte en Inter ; dossards blancs, animaux de Ma bande, aucune emoji. Voir `docs/DESIGN.md`, section « Direction Jeu ».

- `jeu/JeuDiscipline.dc.html` : la fiche, ouverte par-dessus la page (feuille) : bandeau tartan avec l'animal et les haies, explication, records (à remplir depuis les données, jamais inventés), favorites du soir, conseil.

- `jeu/1-fiche-discipline-jeu.png` : capture à 390 px (rendu statique).

Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import name="…">` insère un dessin (Animal, JokerArt, Singlet). Données inventées : ne pas les recopier.
