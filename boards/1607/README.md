# Connexion, direction Jeu (maquette validée par Prince le 14 déc. 2026)

Référence visuelle de #1607. **À reproduire avec les composants et jetons de l'app, pas à copier** ; données inventées (e-mail, code), ne pas les recopier. En cas d'écart avec l'issue, l'issue décide.

## Écrans (`jeu/`, captures à 390 px)

| Capture | Source | Contenu |
|---|---|---|
| `01-main-sombre.png`, `01-main-clair.png` | `Main.dc.html`, `MainClair.dc.html` | Étape e-mail : bande de piste et dossard « ??? », champ, captcha, « Recevoir mon code », avantages |
| `02-code-sombre.png`, `02-code-clair.png` | `Code.dc.html`, `CodeClair.dc.html` | Étape code : « Autre e-mail », code dans un dossard, captcha, « Me connecter », lien / spams / renvoi. Plus de bouton « Coller le code » |
| `03-codebloque-sombre.png`, `03-codebloque-clair.png` | `CodeBloque.dc.html`, `CodeBloqueClair.dc.html` | Haut : code faux (à faire dans #1607). Bas : blocage après trop d'essais, référence pour #1469, pas pour #1607 |

## Règles

- Sombre : page `#052B5C`, cartes `#0A3A7A`, en-tête et encarts `#041F45`. Clair : page `#FDFBF5`, cartes blanches à filet `#E0D9C6`, tuiles `#F1EDE1`, texte `#052B5C` / `#4A5A78`. Passer par les jetons `--game-*`.
- La piste, le damier, le dossard et le bouton rouge (`#E03020`, ombre `#9E1F14`) ne changent pas avec le thème.
- Erreur : `#FF6B5B` en sombre, `#C42818` en clair (`--game-alert-text`). Le compte à rebours du blocage : or en texte en sombre, pastille or en clair.
- Le bloc captcha en pointillés marque seulement sa place : garder le composant `Captcha` actuel.

Captures faites par un rendu local des sources (polices Barlow Condensed et Inter), pas dans le visualiseur de maquettes.
