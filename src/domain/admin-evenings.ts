import { competitionDay, daysBetween } from "./competition";

/** The evenings page looks this far back (« Terminées ») and ahead (« À venir »), in days (#1301). */
export const EVENINGS_PAST_DAYS = 7;
export const EVENINGS_AHEAD_DAYS = 7;

/** An evening against now; « other » is named by its date. */
export type EveningWhen = "yesterday" | "tonight" | "tomorrow" | "other";

/** Where an evening of competition (YYYY-MM-DD, Paris, the night until 6 am) falls from now. */
export function eveningWhen(day: string, now: Date): EveningWhen {
  const gap = daysBetween(competitionDay(now.toISOString()), day);
  return gap === -1 ? "yesterday" : gap === 0 ? "tonight" : gap === 1 ? "tomorrow" : "other";
}

/** Green: done; red: missing; grey: not yet; « none »: does not apply (a heat, or too late). */
export type Step = "done" | "missing" | "later" | "none";

/** The four steps of an event, in order: start list, odds, FrenchTrack, result. */
export type Steps = { startList: Step; odds: Step; frenchTrack: Step; result: Step };

/** What is known of an event to draw its steps. */
export type StepFacts = {
  locked: boolean;
  final: boolean;
  result: boolean;
  startList: boolean;
  odds: boolean;
  frenchTrack: boolean;
  /** A round leading to it is still without a result: its start list cannot be set yet. */
  roundsLeft: boolean;
  /** The admin cancelled it (#2302): nothing is left to do. */
  cancelled?: boolean;
};

/**
 * The steps of an event (#1301). Odds and the FrenchTrack podium follow the start list, and only a
 * final has them; after the lock they can no longer be set.
 */
export function eventSteps(e: StepFacts): Steps {
  if (e.cancelled) {
    const set = (done: boolean): Step => (done ? "done" : "none");
    return {
      startList: set(e.startList),
      odds: set(e.odds),
      frenchTrack: set(e.frenchTrack),
      result: "none",
    };
  }
  const startList: Step = e.startList || e.result ? "done" : e.roundsLeft ? "later" : "missing";
  const forFinal = (set: boolean): Step =>
    !e.final
      ? "none"
      : set
        ? "done"
        : e.locked
          ? "none"
          : startList === "done"
            ? "missing"
            : "later";
  return {
    startList,
    odds: forFinal(e.odds),
    frenchTrack: forFinal(e.frenchTrack),
    result: e.result ? "done" : e.locked ? "missing" : "later",
  };
}

/** The tabs of the evenings page. */
export type EveningTab = "todo" | "upcoming" | "done";

/** « À traiter » when something waits, else « À venir » until every result is in, else « Terminées ». */
export function eveningTab(counts: {
  toEnter: number;
  toPrepare: number;
  resultsLeft: number;
}): EveningTab {
  if (counts.toEnter + counts.toPrepare > 0) return "todo";
  return counts.resultsLeft > 0 ? "upcoming" : "done";
}
