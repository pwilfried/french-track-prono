import { UseCaseError } from "./errors";

/** The last Manager computation of a competition (#1307), as the admin reads it. */
export type ManagerScoreRun = {
  competitionSlug: string;
  competitionName: string;
  /** When the scores were last stored. */
  computedAt: string;
  /** How many teams (a participant of a league) it scored. */
  teams: number;
  /** How many events had their results sent after it: their computation did not run. */
  resultsAfter: number;
};

/**
 * Port: the Manager computations (#1307). Real adapter = Supabase (an admin RPC reading the
 * scores and the admin log); fake = in memory, along with the Manager scores.
 */
export interface ManagerScoreRunRepository {
  /** Admin only: one line per competition computed at least once. */
  runs(): Promise<ManagerScoreRun[] | "not_admin">;
}

/**
 * Manager › Points (#1307): every results sheet computes the Manager scores of its competition
 * (#665); the admin sees the last computation of each one, and computes again the ones a result
 * was sent after.
 */
export function listManagerScoreRuns(ports: { runs: ManagerScoreRunRepository }) {
  return {
    async execute(): Promise<(ManagerScoreRun & { upToDate: boolean })[]> {
      const runs = await ports.runs.runs();
      if (runs === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return runs
        .map((r) => ({ ...r, upToDate: r.resultsAfter === 0 }))
        .sort(
          (a, b) =>
            b.computedAt.localeCompare(a.computedAt) ||
            a.competitionSlug.localeCompare(b.competitionSlug),
        );
    },
  };
}
