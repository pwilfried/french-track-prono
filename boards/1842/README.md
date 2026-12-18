# Pronos libres hors ligue au style Jeu (maquette validée par Prince le 18 déc. 2026 à 6 h 34 UTC)

Référence visuelle de #1842 (milestone « Recette Jeu »). Piste A choisie le 16 déc. 2026. **À reproduire avec les composants et jetons de l'app (`--game-*`, carte de la soirée de Mes pronos, `DayProgress`, `FilterChips`, `Animal`), pas à copier.** Données inventées : ne pas les recopier. En cas d'écart, l'issue décide.

| Capture | Ce qu'il faut retenir |
|---|---|
| `01-accueil-sans-et-avec-ligue.png` | De gauche à droite : sans ligue en sombre, en clair, à 320 px, puis avec ligues. Sans ligue : « 12 FINALES OUVERTES », « Pronos libres : joue celles qui te tentent. Chaque podium compte au classement général. », « 2 podiums posés », pas d'anneau, bouton « Choisir mes finales », puis « C'est entre amis que ça se joue » avec Créer ma ligue et Rejoindre une ligue publique. Avec ligues : « 9 PODIUMS À FAIRE », « Pour tes ligues : … », anneau 3/12, bouton « Faire mes 9 podiums », ligne pointillée « Hors de tes ligues : 6 finales ouvertes …, pour le général », puis Toi et tes potes. |
| `02-competitions-sans-et-avec-ligue.png` | Sans ligue (sombre, clair) : tuile « 12 finales ouvertes », bande « Pronos libres … » avec « Créer ma ligue », filtre « Ouvertes ». Avec ligues : tuile « 9 à faire pour tes ligues », ligne « Compte dans … », filtre « À faire ». L'app garde ses filtres « Posés », « Terminées », « Toutes » (l'issue décide). |
| `03-mes-pronos-sans-et-avec-ligue.png` | Sans ligue (sombre, clair) : filtre « Ce soir 12 », même carte que l'accueil, « Joue aussi contre tes potes » (Créer ma ligue, Ligue publique), « Voir toutes les finales ouvertes ». Avec ligues : « À faire », carte avec anneau, « Plus tard dans tes ligues », ligne hors ligue. |

Source : `Main.dc.html` (accueil, tweaks `dark`, `ligue`, `w`), `Competitions.dc.html` et `MesPronos.dc.html` (tweaks `dark`, `ligue`), les autres fichiers posent ces tweaks ; composant `Animal.dc.html`. Lire un `.dc.html` : trous `{{ … }}` remplis par `renderVals()`, `<sc-for>` répète, `<sc-if>` affiche selon une condition, `<dc-import>` insère un composant.

Sécurité : « dans tes ligues » se calcule côté serveur à partir des seules ligues du joueur connecté ; aucun nom de ligue privée d'un autre joueur ne s'affiche.
