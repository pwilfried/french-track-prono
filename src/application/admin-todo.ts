import type { ClubAdminRepository } from "./club-admin";
import type { LeagueModerationRepository } from "./league-moderation";
import type { ResultBacklogReader } from "./result-backlog";

export type AdminTodoPorts = {
  backlog: ResultBacklogReader;
  clubs: ClubAdminRepository;
  moderation: LeagueModerationRepository;
};

/** What waits for the admin in each section; null when that section could not be read. */
export type AdminTodo = { results: number | null; clubs: number | null; leagues: number | null };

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
 * validate, reported leagues.
 */
export function getAdminTodo(ports: AdminTodoPorts) {
  return {
    async execute(input: { now: Date }): Promise<AdminTodo> {
      const [results, clubs, leagues] = await Promise.all([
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
      ]);
      return { results, clubs, leagues };
    },
  };
}
