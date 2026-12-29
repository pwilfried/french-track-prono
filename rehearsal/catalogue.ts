// The athletes of the rehearsals, all invented. Some are known to the app before the meeting
// (loaded with the demo set, rehearsal/database.ts), the others only appear in the start list: on
// an empty catalogue, #2919 and #2924 do not show.
import { createDraw } from "./draw";
import { writeMark } from "./marks";

export type Gender = "F" | "M";
export type Unit = "time" | "distance";

/** The finals of the meeting: the title of the PDF, the name in the app, a usual mark (hundredths). */
export type EventModel = {
  title: string;
  discipline: string;
  gender: Gender;
  unit: Unit;
  mark: number;
};
export const EVENTS: EventModel[] = [
  { title: "Pole Vault", discipline: "Saut à la perche", gender: "M", unit: "distance", mark: 580 },
  { title: "Shot Put", discipline: "Lancer du poids", gender: "F", unit: "distance", mark: 1890 },
  { title: "400m Hurdles", discipline: "400 m haies", gender: "F", unit: "time", mark: 5410 },
  { title: "100m", discipline: "100 m", gender: "F", unit: "time", mark: 1105 },
  { title: "800m", discipline: "800 m", gender: "M", unit: "time", mark: 10430 },
  { title: "Long Jump", discipline: "Saut en longueur", gender: "F", unit: "distance", mark: 680 },
  { title: "1500m", discipline: "1500 m", gender: "M", unit: "time", mark: 21190 },
  { title: "Javelin Throw", discipline: "Javelot", gender: "M", unit: "distance", mark: 8420 },
  { title: "200m", discipline: "200 m", gender: "M", unit: "time", mark: 2010 },
];

export type Athlete = {
  firstName: string;
  lastName: string;
  country: string;
  gender: Gender;
  discipline: string;
  /** As a start list prints it: "3 JUL 2003". */
  born: string;
  pb: string | null;
  sb: string | null;
};

const STARTS = "Zorv Quel Brax Vund Drosk Plim Kwarn Yeld Thrub Morv Gliss Fenk Oxt Skarb".split(
  " ",
);
const ENDS =
  "andil oquex emirol ustane ovrick ixelma abrune ognard ultrec ekkori imbuz aldwen".split(" ");
const FIRST: Record<Gender, string[]> = {
  F: "Adèle Bianca Chloé Dunja Elvira Fatou Greta Hanna Ilaria Joana Katrin Lucie Marit Nadia Odile Petra Renata Sofia Tessa Ursula".split(
    " ",
  ),
  M: "Anton Bastien Cédric Dario Emil Fabrice Goran Hugo Idris Jonas Kacper Loïc Marius Nils Oskar Pavel Quentin Rafael Stefan Tibor".split(
    " ",
  ),
};
const COUNTRIES = "FRA FRA FRA USA GBR ITA GER NED KEN ETH JAM POL ESP BEL SUI SWE NOR CAN".split(
  " ",
);
const MONTHS = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ");

/** A surname nobody else has: 168 of them, taken in a fixed scattered order. */
export function surname(n: number): string {
  const count = STARTS.length * ENDS.length;
  if (n >= count) throw new Error(`only ${count} invented surnames`);
  const k = (n * 25) % count; // 25 and 168 have no common factor: every surname comes once
  return STARTS[k % STARTS.length]! + ENDS[Math.floor(k / STARTS.length)]!;
}

/** The nth invented athlete of an event. */
export function inventAthlete(n: number, event: EventModel): Athlete {
  const draw = createDraw(7919 * (n + 1));
  const better = event.unit === "time" ? -1 : 1;
  const pb = event.mark + better * draw.int(0, Math.round(event.mark * 0.01));
  const sb = pb - better * draw.int(0, Math.round(event.mark * 0.015));
  return {
    firstName: draw.pick(FIRST[event.gender]),
    lastName: surname(n),
    country: draw.pick(COUNTRIES),
    gender: event.gender,
    discipline: event.discipline,
    born: `${draw.int(1, 28)} ${draw.pick(MONTHS)} ${draw.int(1994, 2006)}`,
    pb: writeMark(pb, event.unit),
    sb: writeMark(sb, event.unit),
  };
}

/** Athletes of each final that the app knows beforehand; the PDF adds NEW_PER_EVENT others. */
export const KNOWN_PER_EVENT = 5;
export const NEW_PER_EVENT = 3;
const PER_EVENT = KNOWN_PER_EVENT + NEW_PER_EVENT;

const athletesOf = (index: number) =>
  Array.from({ length: PER_EVENT }, (_, i) => inventAthlete(index * PER_EVENT + i, EVENTS[index]!));
export const knownOf = (index: number) => athletesOf(index).slice(0, KNOWN_PER_EVENT);
export const newOf = (index: number) => athletesOf(index).slice(KNOWN_PER_EVENT);
/** The next surname never used by the finals: for the races a flaw of the PDF adds. */
export const FIRST_FREE_SURNAME = EVENTS.length * PER_EVENT;

/** The final of this title, as the PDF writes it without « Men » or « Women ». */
export const eventOf = (title: string) => EVENTS.find((e) => e.title === title)!;

/** One name, two people: the app has to ask which one runs. */
export const HOMONYMS: [Athlete, Athlete] = [
  {
    ...inventAthlete(160, eventOf("200m")),
    firstName: "Elior",
    lastName: "Vastrelin",
    country: "FRA",
  },
  {
    ...inventAthlete(161, eventOf("800m")),
    firstName: "Elior",
    lastName: "Vastrelin",
    country: "BEL",
  },
];

/** Known in the app under the name everybody uses; the PDF prints the one of the passport (#2924). */
export const NICKNAMED = {
  inApp: {
    ...inventAthlete(162, eventOf("Pole Vault")),
    firstName: "Zim",
    lastName: "Quorvandel",
    country: "SWE",
  } as Athlete,
  passportFirstName: "Archibald",
};

/** Countries whose mixed relay team is known, and only that one (#2919). */
export const MIXED_TEAMS = [
  { country: "FRA", name: "France" },
  { country: "GBR", name: "Grande-Bretagne" },
  { country: "NED", name: "Pays-Bas" },
  { country: "GER", name: "Allemagne" },
];

/** Everybody the app knows before the meeting. */
export const CATALOGUE: Athlete[] = [
  ...EVENTS.flatMap((_, index) => knownOf(index)),
  ...HOMONYMS,
  NICKNAMED.inApp,
];
