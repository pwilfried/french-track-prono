import type { EventGender, EventStatus } from "./event";

/** The rounds of a race, in the order they are run. */
export const ROUNDS = ["series", "quarter", "semi", "final"] as const;
export type Round = (typeof ROUNDS)[number];

/** Heats first, the final last. */
export function compareRounds(a: string, b: string): number {
  return ROUNDS.indexOf(a as Round) - ROUNDS.indexOf(b as Round);
}

/**
 * Players predict finals only (option A), and a final only once every round leading to it is
 * finished: the start list of the final is then known.
 */
export function canPredictRound(round: Round, previous: { status: EventStatus }[]): boolean {
  return round === "final" && previous.every((r) => r.status === "finished");
}

/** A round in its race: same competition, discipline and gender; `parentId`: the round it leads to. */
export type Lap = {
  id: string;
  parentId: string | null;
  competitionId: string;
  discipline: string;
  gender: EventGender;
  round: Round;
};

const sameRace = (a: Lap, b: Lap) =>
  a.competitionId === b.competitionId && a.discipline === b.discipline && a.gender === b.gender;

/**
 * The rounds to run before an event, `direct` when they lead straight to it. A final also waits for
 * the rounds of its race that lead nowhere yet (#3048): a heat left out must not open it. The
 * database applies the same rule (`private.rounds_before`).
 */
export function roundsBefore<T extends Lap>(event: Lap, all: T[]): (T & { direct: boolean })[] {
  const found = new Map<string, T & { direct: boolean }>();
  let steps = all.filter(
    (r) =>
      r.parentId === event.id ||
      (event.round === "final" && r.round !== "final" && !r.parentId && sameRace(r, event)),
  );
  while (steps.length > 0) {
    for (const r of steps) found.set(r.id, { ...r, direct: r.parentId === event.id });
    steps = all.filter((r) => r.parentId && found.has(r.parentId) && !found.has(r.id));
  }
  return [...found.values()];
}

/** A final still closed to predictions: a round before it, among `all`, has no result yet. */
export function awaitsRounds(event: Lap, all: (Lap & { status: EventStatus })[]): boolean {
  return event.round === "final" && !canPredictRound(event.round, roundsBefore(event, all));
}

/** The rounds an event can lead to: those of the nearest later kind its race has. */
export function nextRounds<T extends Lap>(event: Lap, all: T[]): T[] {
  const later = all.filter((r) => sameRace(r, event) && compareRounds(r.round, event.round) > 0);
  const nearest = later.map((r) => r.round).sort(compareRounds)[0];
  return later.filter((r) => r.round === nearest);
}

/** Each round with its number among those of its kind: heat 1, heat 2, semi-final 1. */
export function numberRounds<T extends { round: Round }>(rounds: T[]): (T & { number: number })[] {
  const counts = new Map<Round, number>();
  return rounds.map((r) => {
    const number = (counts.get(r.round) ?? 0) + 1;
    counts.set(r.round, number);
    return { ...r, number };
  });
}
