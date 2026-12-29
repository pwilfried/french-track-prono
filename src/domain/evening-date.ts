import { competitionDay, daysBetween, parisDay } from "./competition";

// How an evening is dated (#3054). An evening of competition holds the night until 6 am
// (`competitionDay`), but a date written on a screen is always the true Paris day of the event.

type Timed = { startsAt: string };

/** Whether an event starts between midnight and 6 am in Paris: its evening began the day before. */
export const isNight = (startsAt: string) => parisDay(startsAt) !== competitionDay(startsAt);

/** The true Paris dates (YYYY-MM-DD) the events of an evening fall on; at least one event. */
export function eveningDates(events: readonly Timed[]): { first: string; last: string } {
  const days = events.map((e) => parisDay(e.startsAt)).sort();
  return { first: days[0]!, last: days.at(-1)! };
}

/** An evening against now; « other » is named by its date. */
export type EveningWhen = "yesterday" | "tonight" | "tomorrow" | "other";

/**
 * Where an evening falls from now, by its events: last night and tonight run until 6 am, but
 * « tomorrow » is said only when its first event has tomorrow's date.
 */
export function eveningWhen(events: readonly Timed[], now: Date): EveningWhen {
  const gap = daysBetween(competitionDay(now.toISOString()), competitionDay(events[0]!.startsAt));
  if (gap === 0) return "tonight";
  if (gap === -1) return "yesterday";
  const days = daysBetween(parisDay(now.toISOString()), eveningDates(events).first);
  return days === 1 ? "tomorrow" : "other";
}
