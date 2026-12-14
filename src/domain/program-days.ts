import { competitionDay } from "./competition";

/** The events of one competition day (YYYY-MM-DD, Paris time, the night belongs to the evening before). */
export type ProgramDay<T> = { day: string; events: T[] };

/** Groups events by competition day (#1306): days and the events of each in time order. */
export function groupByDay<T extends { startsAt: string }>(events: readonly T[]): ProgramDay<T>[] {
  const days = new Map<string, T[]>();
  for (const e of [...events].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    const day = competitionDay(e.startsAt);
    days.set(day, [...(days.get(day) ?? []), e]);
  }
  return [...days].map(([day, list]) => ({ day, events: list }));
}

/**
 * The day left open in a long programme: today, else the next day to come, else the last one
 * (the others fold). Null when there is no day.
 */
export function openDay(days: readonly string[], today: string): string | null {
  const sorted = [...days].sort();
  return sorted.find((d) => d >= today) ?? sorted.at(-1) ?? null;
}
