/** The five people of a rehearsal, each with an account and a browser of their own. */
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
};
