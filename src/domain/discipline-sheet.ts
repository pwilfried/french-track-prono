import { formatMark, parseMark, type MarkUnit } from "./discipline";
import type { Entry, EventGender } from "./event";
import type { EventOdds } from "./odds";

/**
 * The sheet of a discipline for a beginner (#1352): what it is, a prediction tip, its records,
 * and a drawing of the event. The texts and records come from the base; the drawing from here.
 */

/** The bounds of the base (`disciplines`, `discipline_records`). */
export const SHEET_LIMITS = { description: 400, tip: 300, holder: 80 } as const;

export type RecordScope = "world" | "france";
export const RECORD_SCOPES: RecordScope[] = ["world", "france"];

/** A record of a discipline: its mark in the unit of the discipline, dated when last checked. */
export type DisciplineRecord = {
  gender: EventGender;
  scope: RecordScope;
  mark: number;
  holder: string;
  year: number;
  /** YYYY-MM-DD. */
  updatedOn: string;
};

/** A text as the admin typed it, on one line with single spaces; null when empty. */
export function tidySheetText(text: string): string | null {
  const tidy = text.replace(/\s+/g, " ").trim();
  return tidy === "" ? null : tidy;
}

/** A year of four digits, from 1900 to 2100; null otherwise. */
export function parseRecordYear(text: string): number | null {
  const year = text.trim();
  if (!/^\d{4}$/.test(year)) return null;
  const value = Number(year);
  return value >= 1900 && value <= 2100 ? value : null;
}

/** The sexes a discipline has records for: mixed for a mixed relay, else women and men. */
export function recordGenders(discipline: string): EventGender[] {
  return /mixte/i.test(discipline) ? ["X"] : ["F", "M"];
}

/** What the drawing of an event shows (#1352, the 18 drawings validated on 22 Dec 2026). */
export type Diagram =
  | { kind: "straight"; metres: number }
  | {
      kind: "hurdles";
      metres: number;
      count: number;
      heightCm: number;
      /** Metres from the start to the first hurdle, between two, from the last to the finish. */
      first: number;
      between: number;
      last: number;
    }
  | { kind: "bend"; metres: number }
  | { kind: "lap" }
  | { kind: "lap_hurdles"; heightCm: number }
  /** A race of several laps of 400 m: `quarters` quarter laps (1500 m: 15). */
  | { kind: "laps"; metres: number; quarters: number }
  | { kind: "steeple" }
  | { kind: "relay_short" }
  | { kind: "relay_long" }
  | { kind: "long_jump" }
  /** The board, in metres from the sand. */
  | { kind: "triple_jump"; boardMetres: number }
  | { kind: "high_jump" }
  | { kind: "pole_vault" }
  | { kind: "shot_put" }
  | { kind: "cage"; circleMetres: number }
  | { kind: "javelin" }
  | { kind: "road" }
  | { kind: "combined"; events: string[] };

const STRAIGHT: Record<string, number> = { "50 m": 50, "60 m": 60, "100 m": 100 };
const BEND: Record<string, number> = { "150 m": 150, "200 m": 200, "300 m": 300 };
const LAPS: Record<string, number> = {
  "800 m": 800,
  "1000 m": 1000,
  "1500 m": 1500,
  Mile: 1609,
  "2000 m": 2000,
  "3000 m": 3000,
  "5000 m": 5000,
  "10 000 m": 10000,
};

// The hurdles in a straight line: World Athletics, and the 2026 indoor table of Scottish
// Athletics for the 60 m (checked on 23 Dec 2026).
const MEN_HURDLES = { heightCm: 106.7, first: 13.72, between: 9.14 };
const WOMEN_HURDLES = { heightCm: 84, first: 13, between: 8.5 };

// The events of a combined event. Indoor (heptathlon of the men, pentathlon of the women): the
// list only, its running order is not checked.
const DECATHLON = [
  "100 m",
  "Longueur",
  "Poids",
  "Hauteur",
  "400 m",
  "110 m haies",
  "Disque",
  "Perche",
  "Javelot",
  "1500 m",
];
const HEPTATHLON_WOMEN = [
  "100 m haies",
  "Hauteur",
  "Poids",
  "200 m",
  "Longueur",
  "Javelot",
  "800 m",
];
const HEPTATHLON_MEN = ["60 m", "Longueur", "Poids", "Hauteur", "60 m haies", "Perche", "1000 m"];
const PENTATHLON_WOMEN = ["60 m haies", "Hauteur", "Poids", "Longueur", "800 m"];

/** The drawing of a discipline for this sex; null when there is none (a discipline added later). */
export function diagramOf(discipline: string, gender: EventGender): Diagram | null {
  const men = gender === "M";
  if (discipline in STRAIGHT) return { kind: "straight", metres: STRAIGHT[discipline] };
  if (discipline in BEND) return { kind: "bend", metres: BEND[discipline] };
  if (discipline in LAPS) {
    const metres = LAPS[discipline];
    return { kind: "laps", metres, quarters: Math.floor(metres / 100) };
  }
  switch (discipline) {
    case "60 m haies":
      return men
        ? { kind: "hurdles", metres: 60, count: 5, ...MEN_HURDLES, last: 9.72 }
        : { kind: "hurdles", metres: 60, count: 5, ...WOMEN_HURDLES, last: 13 };
    case "100 m haies":
      return { kind: "hurdles", metres: 100, count: 10, ...WOMEN_HURDLES, last: 10.5 };
    case "110 m haies":
      return { kind: "hurdles", metres: 110, count: 10, ...MEN_HURDLES, last: 14.02 };
    case "400 m":
      return { kind: "lap" };
    case "400 m haies":
      return { kind: "lap_hurdles", heightCm: men ? 91.4 : 76.2 };
    case "3000 m steeple":
      return { kind: "steeple" };
    case "Relais 4x100 m":
    case "Relais mixte 4x100 m":
      return { kind: "relay_short" };
    case "Relais 4x400 m":
    case "Relais mixte 4x400 m":
      return { kind: "relay_long" };
    case "Saut en longueur":
      return { kind: "long_jump" };
    case "Triple saut":
      return { kind: "triple_jump", boardMetres: men ? 13 : 11 };
    case "Saut en hauteur":
      return { kind: "high_jump" };
    case "Saut à la perche":
      return { kind: "pole_vault" };
    case "Lancer du poids":
      return { kind: "shot_put" };
    case "Lancer du disque":
      return { kind: "cage", circleMetres: 2.5 };
    case "Lancer du marteau":
      return { kind: "cage", circleMetres: 2.135 };
    case "Javelot":
      return { kind: "javelin" };
    case "Marathon":
      return { kind: "road" };
    case "Décathlon":
      return { kind: "combined", events: DECATHLON };
    case "Heptathlon":
      return { kind: "combined", events: men ? HEPTATHLON_MEN : HEPTATHLON_WOMEN };
    case "Pentathlon":
      return men ? null : { kind: "combined", events: PENTATHLON_WOMEN };
    default:
      return null;
  }
}

/** A favourite of an event: an athlete of the start list, with its season best and its odds. */
export type Favourite = Omit<Entry, "seasonBest"> & { mark: string | null; odds: number | null };

/**
 * The three favourites of an event: with odds, the three shortest; otherwise the three best
 * season bests of the start list. Empty when there is nothing to go on.
 */
export function favourites(
  entries: readonly Entry[],
  discipline: { unit: MarkUnit; lowerIsBetter: boolean },
  odds: EventOdds | null,
): Favourite[] {
  const tidy = (mark: string | null) => {
    const value = mark === null ? null : parseMark(mark, discipline.unit);
    return value === null ? null : formatMark(value, discipline.unit);
  };
  const toFavourite = ({ seasonBest, ...entry }: Entry, odd: number | null): Favourite => ({
    ...entry,
    mark: tidy(seasonBest),
    odds: odd,
  });
  if (odds && odds.proposed.length > 0) {
    const byId = new Map(entries.map((e) => [e.athleteId, e]));
    return [...odds.proposed]
      .sort((a, b) => a.odds - b.odds)
      .flatMap((p) => {
        const entry = byId.get(p.athleteId);
        return entry ? [toFavourite(entry, p.odds)] : [];
      })
      .slice(0, 3);
  }
  const sign = discipline.lowerIsBetter ? 1 : -1;
  return entries
    .flatMap((entry) => {
      const value = entry.seasonBest ? parseMark(entry.seasonBest, discipline.unit) : null;
      return value === null ? [] : [{ entry, value }];
    })
    .sort((a, b) => sign * (a.value - b.value))
    .slice(0, 3)
    .map(({ entry }) => toFavourite(entry, null));
}
