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

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/**
 * The « Engagés » search (#1306): by athlete name or event name, over every day. An event whose
 * name matches stays whole; otherwise only the matching athletes stay, and an event with none goes.
 */
export function searchEntrants<E extends { label: string; entrants: readonly { name: string }[] }>(
  events: readonly E[],
  query: string,
): E[] {
  const q = plain(query);
  if (!q) return [...events];
  return events.flatMap((e) => {
    if (plain(e.label).includes(q)) return [e];
    const entrants = e.entrants.filter((a) => plain(a.name).includes(q));
    return entrants.length > 0 ? [{ ...e, entrants }] : [];
  });
}

/**
 * What a folded day tells at a glance (#1663): how many results are still to enter (events that
 * have started without an official result), and whether every event of the day has its result.
 */
export function daySummary(
  events: readonly { startsAt: string; finished: boolean }[],
  now: string,
): { toEnter: number; allDone: boolean } {
  return {
    toEnter: events.filter((e) => !e.finished && e.startsAt <= now).length,
    allDone: events.length > 0 && events.every((e) => e.finished),
  };
}
