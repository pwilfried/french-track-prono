import type { AthleteAdminRepository } from "./edit-athlete";
import type { ClubAdminRepository } from "./club-admin";
import type { ReportQueueRepository } from "./report-queue";
import type { ResultBacklogReader } from "./result-backlog";
import type { SuggestionRepository } from "./suggestions";

export type AdminTodoPorts = {
  backlog: Pick<ResultBacklogReader, "listWithoutResult">;
  clubs: ClubAdminRepository;
  /** The reported leagues, reactions and pseudos (#1925). */
  reports: Pick<ReportQueueRepository, "next">;
  /** The players' suggestions (#1349). */
  suggestions: Pick<SuggestionRepository, "listAll">;
  /** The athletes the script could not link to Wikidata alone (#1291). */
  athletes: Pick<AthleteAdminRepository, "listToReview">;
};

/** What waits for the admin in each section; null when that section could not be read. */
export type AdminTodo = {
  results: number | null;
  clubs: number | null;
  reports: number | null;
  /** Suggestions received and not yet looked at (#1349). */
  ideas: number | null;
  /** Athletes waiting to be linked to Wikidata (#1291). */
  athletes: number | null;
};

async function orNull<T>(read: () => Promise<T | "not_admin">, count: (value: T) => number) {
  try {
    const value = await read();
    return value === "not_admin" ? null : count(value);
  } catch {
    return null;
  }
}

/**
 * The counters of the back-office menu: results to enter (every competition, #1208), clubs to
 * validate, the reports to handle (#1925), and the suggestions received (#1349).
 */
export function getAdminTodo(ports: AdminTodoPorts) {
  return {
    async execute(input: { now: Date }): Promise<AdminTodo> {
      const [results, clubs, reports, ideas, athletes] = await Promise.all([
        orNull(
          () => ports.backlog.listWithoutResult(input.now),
          (list) => list.length,
        ),
        orNull(
          () => ports.clubs.list("", true),
          (list) => list.length,
        ),
        orNull(
          () => ports.reports.next(),
          (queue) => queue.left,
        ),
        orNull(
          () => ports.suggestions.listAll(),
          (list) => list.filter((s) => s.status === "received").length,
        ),
        orNull(
          () => ports.athletes.listToReview(),
          (list) => list.length,
        ),
      ]);
      return { results, clubs, reports, ideas, athletes };
    },
  };
}
