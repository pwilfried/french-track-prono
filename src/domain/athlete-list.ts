import { animalOf, type Animal } from "./band";
import {
  DISCIPLINE_FAMILIES,
  parseMark,
  type Discipline,
  type DisciplineFamily,
} from "./discipline";
import type { CountedLevel } from "./race-history";
import { worldAthleticsPoints } from "./world-athletics-points";

/**
 * The Athletes view of the « Compétitions » tab (#1345): who is in the game, their price, their
 * marks and how often they run. Filters and sort live in the URL, so a list can be shared.
 */

/** The race levels in the order the player pages show them (mockup of 19 Dec. 2026). */
export const PLAYER_LEVELS: readonly CountedLevel[] = [
  "diamond_league",
  "championship",
  "tour_gold",
  "france_elite",
];

export const ATHLETE_SORTS = ["price", "pb", "sb", "participation", "name"] as const;
export type AthleteSort = (typeof ATHLETE_SORTS)[number];

/** Athletes per page; « Voir 20 athlètes de plus » adds as many. */
export const ATHLETES_PAGE_SIZE = 20;
/** The last page the list goes to (20 × 25 = 500 athletes). */
export const MAX_ATHLETES_PAGE = 25;
/** A search is at most this long. */
export const MAX_ATHLETE_QUERY = 40;
/** « Cote de 10 cr. ou moins ». */
export const CHEAP_PRICE = 10;
/** « Régulier / Régulière » from this participation (decision of Prince, 19 Dec. 2026). */
export const REGULAR_RATE = 50;
/** Below this participation the rate is written in copper: the athlete runs little. */
export const RARE_RATE = 25;

/** The families of Ma bande, in the order of the filters: one animal each, relays left out. */
export const FILTER_ANIMALS: readonly Animal[] = [
  "guepard",
  "impala",
  "lievre",
  "kangourou",
  "chat",
  "ours",
  "renard",
];

export type AthleteListFilters = {
  query: string;
  animals: Animal[];
  sex: "F" | "M" | null;
  /** True: France only; false: the other countries; null: every country. */
  france: boolean | null;
  /** A race level run in the reference season: the list reads its participation there. */
  level: CountedLevel | null;
  /** A participation of 50 % or more. */
  regular: boolean;
  /** « Cote de 10 cr. ou moins ». */
  cheap: boolean;
  sort: AthleteSort;
  /** 1 to MAX_ATHLETES_PAGE: the list shows page × 20 athletes. */
  page: number;
};

export const NO_ATHLETE_FILTER: AthleteListFilters = {
  query: "",
  animals: [],
  sex: null,
  france: null,
  level: null,
  regular: false,
  cheap: false,
  sort: "price",
  page: 1,
};

const SORT_PARAMS: [AthleteSort, string][] = [
  ["price", "cote"],
  ["pb", "record"],
  ["sb", "saison"],
  ["participation", "participation"],
  ["name", "nom"],
];

type Params = Record<string, string | string[] | undefined>;

const list = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];
const one = (value: string | string[] | undefined): string | undefined =>
  typeof value === "string" ? value : undefined;

/**
 * The filters of the URL (`?q=…&famille=guepard&sexe=F&pays=FRA&niveau=tour_gold&plus=regulier
 * &tri=nom&page=2`). An unknown or repeated value is dropped, never an error: a shared link that
 * got old still opens.
 */
export function parseAthleteListParams(params: Params): AthleteListFilters {
  const sex = one(params.sexe);
  const country = one(params.pays);
  const level = one(params.niveau);
  const sort = one(params.tri);
  const plus = list(params.plus);
  const page = Number(one(params.page));
  return {
    query: (one(params.q) ?? "").trim().slice(0, MAX_ATHLETE_QUERY),
    animals: FILTER_ANIMALS.filter((a) => list(params.famille).includes(a)),
    sex: sex === "F" || sex === "M" ? sex : null,
    france: country === "FRA" ? true : country === "autres" ? false : null,
    level: PLAYER_LEVELS.find((l) => l === level) ?? null,
    regular: plus.includes("regulier"),
    cheap: plus.includes("petite-cote"),
    sort: SORT_PARAMS.find(([, p]) => p === sort)?.[0] ?? "price",
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_ATHLETES_PAGE) : 1,
  };
}

/** The URL value of a sort (« cote », « record »…). */
export const sortParam = (sort: AthleteSort) => SORT_PARAMS.find(([s]) => s === sort)![1];

/** The address of a list: only what differs from the default, in a stable order. */
export function athleteListHref(filters: AthleteListFilters): string {
  const query = new URLSearchParams();
  if (filters.query) query.set("q", filters.query);
  for (const animal of filters.animals) query.append("famille", animal);
  if (filters.sex) query.set("sexe", filters.sex);
  if (filters.france !== null) query.set("pays", filters.france ? "FRA" : "autres");
  if (filters.level) query.set("niveau", filters.level);
  if (filters.regular) query.append("plus", "regulier");
  if (filters.cheap) query.append("plus", "petite-cote");
  if (filters.sort !== "price") query.set("tri", sortParam(filters.sort));
  if (filters.page > 1) query.set("page", String(filters.page));
  const text = query.toString();
  return text ? `/athletes?${text}` : "/athletes";
}

/** How many filters are on (the search and the sort do not count): the number on « Filtres ». */
export function activeFilterCount(filters: AthleteListFilters): number {
  return (
    filters.animals.length +
    (filters.sex ? 1 : 0) +
    (filters.france !== null ? 1 : 0) +
    (filters.level ? 1 : 0) +
    (filters.regular ? 1 : 0) +
    (filters.cheap ? 1 : 0)
  );
}

/** A level chosen sorts by the participation in it (mockup of 19 Dec.); else the sort chosen. */
export const effectiveSort = (filters: AthleteListFilters): AthleteSort =>
  filters.level ? "participation" : filters.sort;

/** The families of events the animals chosen stand for (the hare runs the middle and the long). */
export function familiesOf(animals: readonly Animal[]): DisciplineFamily[] {
  return DISCIPLINE_FAMILIES.filter((family) => {
    const animal = animalOf(family);
    return animal !== null && animals.includes(animal);
  });
}

/** A participation in whole per cent, 0 to 100; null when the event was never on the programme. */
export function participationRate(races: number, scheduled: number): number | null {
  if (scheduled <= 0) return null;
  return Math.round((Math.min(Math.max(races, 0), scheduled) / scheduled) * 100);
}

export const isRegular = (rate: number | null) => rate !== null && rate >= REGULAR_RATE;
export const isRare = (rate: number | null) => rate !== null && rate < RARE_RATE;

/** One athlete of the list, as the database gives it. */
export type AthleteListItem = {
  athleteId: string;
  slug: string;
  name: string;
  countryCode: string;
  gender: "F" | "M" | "X";
  /** The main discipline; null when the athlete has none yet. */
  discipline: string | null;
  family: DisciplineFamily | null;
  pb: string | null;
  /** The season best of the calendar year; null when not run yet. */
  sb: string | null;
  price: number;
  /** Races and classed competitions of the reference season (in the level chosen, if any). */
  races: number;
  scheduled: number;
};

/** One row of the participation of an athlete: a season, a level. */
export type LevelParticipation = {
  season: number;
  level: CountedLevel;
  races: number;
  scheduled: number;
};

export type SeasonParticipationView = {
  season: number;
  /** The levels where the event was on the programme or the athlete ran, in the page order. */
  levels: { level: CountedLevel; races: number; scheduled: number; rate: number | null }[];
  races: number;
  scheduled: number;
  rate: number | null;
};

/**
 * The participation block of the athlete page: the given seasons (latest last, as the tabs read),
 * a line per level and the total of all the competitions.
 */
export function participationBySeason(
  rows: readonly LevelParticipation[],
  seasons: readonly number[],
): SeasonParticipationView[] {
  return seasons.map((season) => {
    const levels = PLAYER_LEVELS.flatMap((level) => {
      const row = rows.find((r) => r.season === season && r.level === level);
      if (!row || (row.scheduled === 0 && row.races === 0)) return [];
      const races = Math.max(row.races, 0);
      return [
        { level, races, scheduled: row.scheduled, rate: participationRate(races, row.scheduled) },
      ];
    });
    const races = levels.reduce((n, l) => n + l.races, 0);
    const scheduled = levels.reduce((n, l) => n + l.scheduled, 0);
    return { season, levels, races, scheduled, rate: participationRate(races, scheduled) };
  });
}

/** The season the participation is read in: the current one from 3 games played, else the last. */
export const referenceSeason = (current: number, gamesPlayed: number, gamesNeeded: number) =>
  gamesPlayed >= gamesNeeded ? current : current - 1;

/** How strong an athlete is, in words (the « Niveau » tile of the Manager price). */
export type AthleteLevel = "top" | "high" | "good" | "fair" | "unknown";

/**
 * The level of an athlete from the World Athletics points of their personal best in their main
 * discipline: very high from 1 200 points (a world-class final), high from 1 100, good from 1 000;
 * unknown without a mark the tables read.
 */
export function athleteLevel(input: {
  sex: "F" | "M" | "X";
  discipline: Discipline | null;
  pb: string | null;
}): AthleteLevel {
  const { sex, discipline, pb } = input;
  if (!discipline || !pb || (sex !== "F" && sex !== "M")) return "unknown";
  const value = parseMark(pb, discipline.unit);
  const points = value === null ? null : worldAthleticsPoints(discipline.name, sex, value);
  if (points === null) return "unknown";
  if (points >= 1200) return "top";
  if (points >= 1100) return "high";
  if (points >= 1000) return "good";
  return "fair";
}
