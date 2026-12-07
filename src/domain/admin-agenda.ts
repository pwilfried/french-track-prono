import { competitionDay, daysBetween } from "./competition";

/** The dashboard looks this far ahead (#1292). */
export const AGENDA_HOURS = 48;
/** Under this, a lock is urgent (red tag). */
export const URGENT_HOURS = 3;

const HOUR = 3_600_000;

/** An evening of the agenda against now: tonight, tomorrow, or the day after. */
export type AgendaWhen = "tonight" | "tomorrow" | "later";

/** Where an evening (competition day, YYYY-MM-DD, Paris time) falls from now. */
export function agendaWhen(day: string, now: Date): AgendaWhen {
  const gap = daysBetween(competitionDay(now.toISOString()), day);
  return gap <= 0 ? "tonight" : gap === 1 ? "tomorrow" : "later";
}

/** The lock falls in less than 3 hours (not yet passed). */
export function locksSoon(lockAt: string, now: Date): boolean {
  const left = Date.parse(lockAt) - now.getTime();
  return left > 0 && left < URGENT_HOURS * HOUR;
}

/** Red: urgent; gold: to do; blue: to look at. */
export type TodoLevel = "urgent" | "todo" | "info";
const LEVELS: TodoLevel[] = ["urgent", "todo", "info"];

/** The to-do list: urgent first, then in the given order of kinds; lines at zero left out. */
export function sortTodo<T extends { kind: string; level: TodoLevel; count: number }>(
  lines: readonly T[],
  order: readonly string[],
): T[] {
  return lines
    .filter((line) => line.count > 0)
    .sort(
      (a, b) =>
        LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) ||
        order.indexOf(a.kind) - order.indexOf(b.kind),
    );
}
