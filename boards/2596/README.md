# E-mails, page « Installer l'appli » et invitations (maquette validée par Prince le 25 déc. 2026)

Référence visuelle de #2596 (page), #2597 (invitations) et #2598 (e-mails). Canevas : https://claude.ai/artifact/5xSgXbUoGuwXGSsYA9tzj4. **À reproduire avec les composants et jetons de l'app, pas à copier.** Données inventées (codes, adresses, pseudo). L'issue décide en cas d'écart.

| Aperçu | Sources | Contenu |
|---|---|---|
| `apercu-1-emails.png` | `ConnexionActuel`, `Main`, `Bienvenue`, `InstalleriPhone` | Avant, connexion, première connexion, page iPhone |
| `apercu-2-installer.png` | `Installer*` | #2596 : iPhone, Android, ouvert dans une autre appli, en clair |
| `apercu-3-rappels.png` | `Rappel*` | #2597 : accueil, premier podium enregistré, « Mes rappels » sur iPhone, accueil en clair |
| `apercu-4-autres-emails.png` | `Adresse`, `Alerte`, `Inactif`, `ConnexionSombre`, `ConnexionSansImages`, `Connexion320` | #2598 : les autres e-mails, sombre, images bloquées, 320 px |

- `Boite.dc.html` donne les objets et les textes d'aperçu des e-mails.
- `img/` : les images des e-mails (PNG, 1200 x 480 pour les bandeaux), à servir depuis le site ; `img/art.py` montre comment elles sont dessinées. Dans les sources, `/_blob/…` ne marche que dans le canevas.
- Un e-mail se construit en tableaux et styles en ligne : le HTML de la maquette ne convient pas tel quel.
- Le code passe avant le bouton, et n'est ni dans l'objet ni dans l'aperçu. Pas d'invitation à installer dans les e-mails de sécurité ou de suppression.
