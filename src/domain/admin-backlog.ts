import { competitionDay } from "./competition";
import type { Round } from "./rounds";

/** What the back-office needs of an event to sort its work (#1208). */
type Timed = { id: string; slug: string; startsAt: string };

/** The order of the results to enter (« Saisir la soirée », #1303): by start, then slug. */
export const byStart = <T extends Timed>(a: T, b: T) =>
  a.startsAt.localeCompare(b.startsAt) || a.slug.localeCompare(b.slug);

/**
 * The event to enter after the one just saved: the next of the same evening in the order of
 * « Saisir la soirée » (by start, every competition, #1303), then one left earlier that evening,
 * then the oldest one left. Null when everything is entered.
 */
export function nextToEnter<T extends Timed>(backlog: readonly T[], saved: Timed): T | null {
  const left = backlog.filter((e) => e.id !== saved.id).sort(byStart);
  const evening = competitionDay(saved.startsAt);
  const sameEvening = left.filter((e) => competitionDay(e.startsAt) === evening);
  return sameEvening.find((e) => byStart(e, saved) > 0) ?? sameEvening[0] ?? left[0] ?? null;
}

/**
 * Where an event stands among the results left to enter its evening (« Épreuve 1 sur 2 à saisir »,
 * #1303), in the order of « Saisir la soirée ». Null when it no longer waits for its result.
 */
export function placeToEnter(
  backlog: readonly Timed[],
  event: Timed,
): { place: number; of: number } | null {
  const evening = competitionDay(event.startsAt);
  const left = backlog.filter((e) => competitionDay(e.startsAt) === evening).sort(byStart);
  const index = left.findIndex((e) => e.id === event.id);
  return index < 0 ? null : { place: index + 1, of: left.length };
}

type Final = Timed & { round: Round };

/** The finals FrenchTrack has not picked a podium for (#1208), heats and semi-finals left out. */
export function finalsWithoutChallenge<T extends Final>(
  events: readonly T[],
  challenged: ReadonlySet<string>,
): T[] {
  return events.filter((e) => e.round === "final" && !challenged.has(e.slug));
}
