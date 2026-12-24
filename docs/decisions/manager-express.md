# Manager express (v0.66)

Faire découvrir le Manager en une soirée, sans ligue, sans mercato ni saison (#1841, cadré avec le
propriétaire le 21 déc. 2026). Maquette validée par Prince le 22 déc. 2026 : `boards/2039/`.

## L'admin prépare une soirée (#2039)

- Back-office, Manager › Express (`/admin/manager/express`) : l'admin part d'une compétition à
  venir et crée une soirée, puis la prépare sur sa page (`/admin/manager/express/<id>`).
- **Rien en dur** : le nombre de crédits et le nombre d'épreuves sont des réglages de chaque
  soirée. À la création, la base donne 30 crédits et 3 épreuves (valeurs par défaut des colonnes
  de `express_evenings`, jamais écrites dans le code ni dans `messages.fr.ts`). Bornes contrôlées
  en base et dans `EXPRESS_BOUNDS` (`src/domain/manager-express.ts`) : crédits de 5 à 100, 3 à 5
  épreuves, chaque prix de 1 à 100 crédits entiers.
- Un athlète par épreuve dans une équipe : 5 épreuves = 5 athlètes. Avec 3 épreuves : un sprint,
  un demi-fond et un concours (familles du Manager à trois familles, `private.manager_in_family`) ;
  au-delà, l'admin choisit librement. Les relais ne sont pas proposés.
- Par épreuve, l'admin retient 5 ou 6 engagés (liste de départ de l'épreuve) et fixe chaque prix.
  Un brouillon peut rester incomplet ; on l'enregistre d'un bloc (`admin_save_express_evening`).
- **Publication** (`admin_publish_express_evening`) refusée, avec le premier motif trouvé : épreuves
  en nombre différent de celui de la soirée ou familles manquantes avec 3 épreuves (FT091), épreuve
  sans 5 à 6 athlètes avec un prix (FT092), première épreuve commencée (FT094), pas de vrai choix
  (FT093) : il faut au moins 2 équipes dans les crédits de la soirée et au moins 1 au-dessus.
  L'écran fait le même calcul en direct (`expressTeamCounts`, `expressProblem`) ; la base le refait.
- **Verrou commun** : le départ de la première épreuve de la soirée (`lock_at`, posé à la
  publication).
- **Gel** : une fois publiée, ni les réglages, ni les épreuves, ni les prix ne changent (FT090),
  quel que soit l'auteur de l'écriture (déclencheurs) ; seule la suppression en cascade d'une
  compétition, d'une épreuve ou d'un engagé passe encore.
- Droits : seul un admin (second facteur compris, `is_admin()`) crée, enregistre ou publie ; les
  tables ne s'écrivent pas par l'API. Une soirée publiée se lit par tous, un brouillon par les
  admins seuls. Tests : `supabase/tests/manager_express_admin.test.sql`.
- Les résultats sont ceux des épreuves existantes : rien n'est saisi deux fois. Les ligues Manager
  de saison ne changent pas (tables à part).

La composition des équipes (#2040), les points et le classement de la soirée (#2041) et la ligne
de l'accueil (#2042) viennent ensuite.
