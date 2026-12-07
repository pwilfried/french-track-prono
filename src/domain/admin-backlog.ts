import { competitionDay } from "./competition";
import type { Round } from "./rounds";

/** What the back-office needs of an event to sort its work (#1208). */
type Timed = { id: string; slug: string; startsAt: string };

const byStart = <T extends Timed>(a: T, b: T) =>
  a.startsAt.localeCompare(b.startsAt) || a.slug.localeCompare(b.slug);

/** An evening of competition (Paris time, the night until 6 am included) and its events. */
export type Evening<T> = { day: string; events: T[] };

/** Groups events by evening, the oldest first, each evening in start order. */
export function byEvening<T extends Timed>(events: readonly T[]): Evening<T>[] {
  const evenings = new Map<string, T[]>();
  for (const event of [...events].sort(byStart)) {
    const day = competitionDay(event.startsAt);
    evenings.set(day, [...(evenings.get(day) ?? []), event]);
  }
  return [...evenings.entries()].map(([day, list]) => ({ day, events: list }));
}

/**
 * The event to enter after the one just saved: the same evening of the same competition first,
 * then the same evening elsewhere, then the oldest one left. Null when everything is entered.
 */
export function nextToEnter<T extends Timed & { competitionSlug: string }>(
  backlog: readonly T[],
  saved: Timed & { competitionSlug?: string },
): T | null {
  const left = backlog.filter((e) => e.id !== saved.id).sort(byStart);
  const evening = competitionDay(saved.startsAt);
  const sameEvening = left.filter((e) => competitionDay(e.startsAt) === evening);
  return (
    sameEvening.find((e) => e.competitionSlug === saved.competitionSlug) ??
    sameEvening[0] ??
    left[0] ??
    null
  );
}

type Final = Timed & { round: Round };

/** The finals FrenchTrack has not picked a podium for (#1208), heats and semi-finals left out. */
export function finalsWithoutChallenge<T extends Final>(
  events: readonly T[],
  challenged: ReadonlySet<string>,
): T[] {
  return events.filter((e) => e.round === "final" && !challenged.has(e.slug));
}
