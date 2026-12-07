import type { AthleteAdminRepository } from "./edit-athlete";
import type { ClubAdminRepository } from "./club-admin";
import type { LeagueModerationRepository } from "./league-moderation";
import type { MomentReactionRepository } from "./moment-reactions";
import type { ResultBacklogReader } from "./result-backlog";
import type { SuggestionRepository } from "./suggestions";

export type AdminTodoPorts = {
  backlog: Pick<ResultBacklogReader, "listWithoutResult">;
  clubs: ClubAdminRepository;
  moderation: LeagueModerationRepository;
  /** The reported reactions and messages of the feeds (#672). */
  feedReports: Pick<MomentReactionRepository, "reports">;
  /** The players' suggestions (#1349). */
  suggestions: Pick<SuggestionRepository, "listAll">;
  /** The athletes the script could not link to Wikidata alone (#1291). */
  athletes: Pick<AthleteAdminRepository, "listToReview">;
};

/** What waits for the admin in each section; null when that section could not be read. */
export type AdminTodo = {
  results: number | null;
  clubs: number | null;
  leagues: number | null;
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
 * validate, reported leagues plus reported reactions and messages of the feeds (#1213), and the
 * suggestions received (#1349).
 */
export function getAdminTodo(ports: AdminTodoPorts) {
  return {
    async execute(input: { now: Date }): Promise<AdminTodo> {
      const [results, clubs, reportedLeagues, feedReports, ideas, athletes] = await Promise.all([
        orNull(
          () => ports.backlog.listWithoutResult(input.now),
          (list) => list.length,
        ),
        orNull(
          () => ports.clubs.list("", true),
          (list) => list.length,
        ),
        orNull(
          () => ports.moderation.list(),
          (list) => list.filter((league) => league.reportCount > 0).length,
        ),
        orNull(
          () => ports.feedReports.reports(),
          (list) => list.length,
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
      // One side unreadable: the other still counts; both unreadable: no counter.
      const leagues =
        reportedLeagues === null && feedReports === null
          ? null
          : (reportedLeagues ?? 0) + (feedReports ?? 0);
      return { results, clubs, leagues, ideas, athletes };
    },
  };
}
