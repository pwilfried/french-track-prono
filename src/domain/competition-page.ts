import { splitDuration } from "./countdown";
import { compareEvents, type EventSummary } from "./event";
import { openEvents } from "./event-list";

/** No event published yet, one still taking predictions, or every event locked (#2103). */
export type CompetitionPhase = "noProgram" | "open" | "over";

export function competitionPhase(events: readonly EventSummary[], now: Date): CompetitionPhase {
  if (events.length === 0) return "noProgram";
  return events.some((e) => Date.parse(e.lockAt) > now.getTime()) ? "open" : "over";
}

/**
 * What the big countdown and its button aim at (#2103): the first open event the player has not
 * predicted, else, once all are posed, the next lock. Null once every event is locked.
 */
export function countdownTarget(
  events: EventSummary[],
  posed: ReadonlySet<string>,
  now: Date,
): { event: EventSummary; allPosed: boolean } | null {
  const open = openEvents(events, now, events.length);
  if (open.length === 0) return null;
  const todo = open.find((e) => !posed.has(e.id));
  return todo ? { event: todo, allPosed: false } : { event: open[0]!, allPosed: true };
}

/** The finished events, the latest start first, at most `count`. */
export function lastFinished(events: readonly EventSummary[], count: number): EventSummary[] {
  return events
    .filter((e) => e.status === "finished")
    .sort((a, b) => compareEvents(b, a))
    .slice(0, count);
}

export type CountdownUnit = "days" | "hours" | "minutes" | "seconds";

/**
 * The figures of the big countdown: days, hours and minutes a day ahead or more; hours and minutes
 * within a day; minutes and seconds in the last hour.
 */
export function bigCountdownParts(seconds: number): { unit: CountdownUnit; value: number }[] {
  const parts = splitDuration(seconds);
  const units: CountdownUnit[] =
    parts.days > 0
      ? ["days", "hours", "minutes"]
      : seconds >= 3_600
        ? ["hours", "minutes"]
        : ["minutes", "seconds"];
  return units.map((unit) => ({ unit, value: parts[unit] }));
}
