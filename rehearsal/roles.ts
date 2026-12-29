/** The people of a rehearsal, each with an account and a browser of their own. */
export type Role = {
  email: string;
  pseudo: string;
  admin: boolean;
  /** Left on the welcome tour after the sign-up, as someone who discovers the app. */
  keepsTour: boolean;
  /** How to play them; docs/repetition/README.md says more. */
  plays: string;
};

const role = (
  name: string,
  given: Omit<Role, "email" | "admin" | "keepsTour"> & Partial<Role>,
) => ({
  email: `repetition-${name}@example.test`,
  admin: false,
  keepsTour: false,
  ...given,
});

export const ROLES: Record<string, Role> = {
  "admin-serieux": role("admin-serieux", {
    pseudo: "Méthodique",
    admin: true,
    plays: "lit chaque écran, règle chaque point, contrôle avant de publier",
  }),
  "admin-presse": role("admin-presse", {
    pseudo: "Vitefait",
    admin: true,
    plays: "se trompe de PDF ou de ville, appuie deux fois, revient en arrière, puis répare",
  }),
  "joueur-neophyte": role("joueur-neophyte", {
    pseudo: "Premierpas",
    keepsTour: true,
    plays: "découvre l'app et l'athlé, ne connaît aucun mot, s'arrête dès qu'il hésite",
  }),
  "joueur-passionne": role("joueur-passionne", {
    pseudo: "Chronofan",
    plays: "joue tout : cotes, perfs, jokers, ligues, et vérifie ses points",
  }),
  "joueur-nimporte-quoi": role("joueur-nimporte-quoi", {
    pseudo: "Patatras",
    plays: "touche partout, saisit n'importe quoi, change d'avis, joue après l'heure",
  }),
  // The season (#2932): these join the players above, for the year.
  "saison-reguliere": role("saison-reguliere", {
    pseudo: "Metronome",
    plays: "joue toutes les finales, les favoris d'abord, sans joker",
  }),
  "saison-distrait": role("saison-distrait", {
    pseudo: "Unsurdeux",
    plays: "oublie une soirée sur deux",
  }),
  "saison-mars": role("saison-mars", {
    pseudo: "Tardivement",
    plays: "arrive en cours de saison et rejoint une ligue déjà lancée",
  }),
  "saison-juin": role("saison-juin", {
    pseudo: "Departjuin",
    plays: "joue le début de la saison, quitte sa ligue, ne revient pas",
  }),
  "saison-premier": role("saison-premier", {
    pseudo: "Toutenhaut",
    plays: "joue juste, mène sa ligue, défend sa place",
  }),
  "saison-dernier": role("saison-dernier", {
    pseudo: "Zeropointe",
    plays: "se trompe toujours, dernier sans point",
  }),
  "saison-indecis": role("saison-indecis", {
    pseudo: "Changedavis",
    plays: "refait chaque podium jusqu'au verrou",
  }),
  "saison-jokers": role("saison-jokers", {
    pseudo: "Jokermaniac",
    plays: "pose un joker dès qu'il le peut",
  }),
};
