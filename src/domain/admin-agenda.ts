import { eveningWhen } from "./evening-date";

/** The dashboard looks this far ahead (#1292). */
export const AGENDA_HOURS = 48;
/** Under this, a lock is urgent (red tag). */
export const URGENT_HOURS = 3;

const HOUR = 3_600_000;

/** An evening of the agenda against now: tonight, tomorrow, or the day after. */
export type AgendaWhen = "tonight" | "tomorrow" | "later";

/** Where an evening of the agenda, given by its events, falls from now. */
export function agendaWhen(events: readonly { startsAt: string }[], now: Date): AgendaWhen {
  const when = eveningWhen(events, now);
  if (when === "other") return "later";
  return when === "tomorrow" ? "tomorrow" : "tonight";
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
