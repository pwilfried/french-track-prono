import type { MyNationalTeam } from "@/application/national-team";
import { NATIONAL_TEAM_DEFAULTS } from "@/domain/national-team";
import type { PickableAthlete } from "@/domain/national-team-picks";

type Line = [name: string, gender: "F" | "M", event: string, family: Family];
type Family = PickableAthlete["disciplines"][number]["family"];

const LINES: Line[] = [
  ["Inès Moreau", "F", "100 m", "sprint"],
  ["Tom Lambert", "M", "100 m", "sprint"],
  ["Awa Diallo", "F", "200 m", "sprint"],
  ["Sam Traoré", "M", "200 m", "sprint"],
  ["Lou Petit", "F", "400 m", "sprint"],
  ["Léo Gomez", "M", "400 m", "sprint"],
  ["Zoé Roche", "F", "100 m haies", "hurdles"],
  ["Yanis Leroy", "M", "110 m haies", "hurdles"],
  ["Maya Faure", "F", "400 m haies", "hurdles"],
  ["Noé Perrin", "M", "400 m haies", "hurdles"],
  ["Nina Blanc", "F", "800 m", "middle"],
  ["Hugo Fabre", "M", "800 m", "middle"],
  ["Elsa Garnier", "F", "1500 m", "middle"],
  ["Paul Aubry", "M", "1500 m", "middle"],
  ["Rose Noël", "F", "Saut à la perche", "vertical_jumps"],
  ["Axel Robin", "M", "Saut à la perche", "vertical_jumps"],
  ["Sarah Brun", "F", "Lancer du disque", "throws"],
  ["Max Baron", "M", "Lancer du poids", "throws"],
  ["Clara Adam", "F", "Heptathlon", "combined"],
  ["Luc Weber", "M", "Décathlon", "combined"],
  ["Malo Camara", "M", "Triple saut", "horizontal_jumps"],
];

/** Invented athletes, for the stories. */
export const ATHLETES: PickableAthlete[] = LINES.map(([name, gender, event, family]) => ({
  athleteId: name,
  name,
  gender,
  disciplines: [{ name: event, family }],
}));

const WOMEN = ATHLETES.filter((a) => a.gender === "F");
const MEN = ATHLETES.filter((a) => a.gender === "M");

/** A team with the proposed rules, the first women and men of the list picked. */
export const teamOf = (women: number, men: number): MyNationalTeam => ({
  ...NATIONAL_TEAM_DEFAULTS,
  lockAt: "2027-08-01T21:59:00.000Z",
  picks: [...WOMEN.slice(0, women), ...MEN.slice(0, men)],
  announcement: null,
  endsOn: "2027-09-19",
  finals: [],
});
