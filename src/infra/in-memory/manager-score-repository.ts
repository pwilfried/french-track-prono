import type { ManagerScoreRun, ManagerScoreRunRepository } from "@/application/manager-score-runs";
import type {
  ManagerScoreLine,
  ManagerScoreRepository,
  ManagerScoringSheet,
} from "@/application/manager-scores";

/** A competition the fake knows: what the admin's sheet holds, plus the athletes' names. */
export type ManagerScoreFixture = Omit<ManagerScoringSheet, "competitionId"> & {
  competitionId: string;
  slug: string;
  /** The name of the competition; its slug when absent. */
  name?: string;
  /** The first day of the competition (`YYYY-MM-DD`), to order the season; stored order when absent. */
  startsOn?: string;
  names: Record<string, string>;
};

/**
 * Test double of the ManagerScoreRepository port, with the rules of the database: only an admin
 * reads the sheet (lineups are private) and writes the scores, a new computation replaces every
 * score of the competition, a participant reads their own score in their leagues. Only an admin
 * reads the last computations (#1307); the fake knows no results sheet, so none comes after.
 */
export function createInMemoryManagerScoreStore(competitions: ManagerScoreFixture[]) {
  const stored = new Map<string, ManagerScoreLine[]>();
  const computedAt = new Map<string, string>();
  return {
    runs(options: { isAdmin: boolean }): ManagerScoreRunRepository {
      return {
        async runs() {
          if (!options.isAdmin) return "not_admin";
          return [...computedAt].flatMap(([competitionId, at]): ManagerScoreRun[] => {
            const competition = competitions.find((c) => c.competitionId === competitionId);
            if (!competition) return [];
            return [
              {
                competitionSlug: competition.slug,
                competitionName: competition.name ?? competition.slug,
                computedAt: at,
                teams: stored.get(competitionId)?.length ?? 0,
                resultsAfter: 0,
              },
            ];
          });
        },
      };
    },
    session(options: { isAdmin: boolean; userId?: string }): ManagerScoreRepository {
      return {
        async sheet(slug) {
          if (!options.isAdmin) return "not_admin";
          const found = competitions.find((c) => c.slug === slug);
          if (!found) return null;
          const { competitionId, lockAt, indoor, participants, performances, duels } = found;
          return structuredClone({
            competitionId,
            lockAt,
            indoor,
            participants,
            performances,
            duels: duels ?? [],
          });
        },
        async replace(competitionId, lines) {
          if (!options.isAdmin) return "not_admin";
          stored.set(competitionId, structuredClone(lines));
          computedAt.set(competitionId, new Date().toISOString());
          return "saved";
        },
        async season(leagueId) {
          return [...competitions]
            .sort((a, b) => (a.startsOn ?? "").localeCompare(b.startsOn ?? ""))
            .flatMap((c) => {
              const mine = (stored.get(c.competitionId) ?? []).find(
                (l) => l.leagueId === leagueId && l.userId === options.userId,
              );
              return mine
                ? [
                    {
                      athletes: mine.athletes.map(({ athleteId, status, total }) => ({
                        athleteId,
                        status,
                        total,
                      })),
                    },
                  ]
                : [];
            });
        },
        async mine(leagueId, competitionId) {
          const competition = competitions.find((c) => c.competitionId === competitionId);
          const member = competitions.some((c) =>
            c.participants.some((p) => p.leagueId === leagueId && p.userId === options.userId),
          );
          if (!member) return "not_member";
          const line = (stored.get(competitionId) ?? []).find(
            (l) => l.leagueId === leagueId && l.userId === options.userId,
          );
          if (!line) return null;
          const { linedUp, total, hungarian, bonus, athletes, jokers, jokerEffects } =
            structuredClone(line);
          const nameOf = (id: string | null) => (id && competition?.names[id]) ?? null;
          return {
            linedUp,
            total,
            hungarian,
            bonus,
            jokers: jokers ?? 0,
            jokerEffects: (jokerEffects ?? []).map((e) => ({ ...e, name: nameOf(e.athleteId) })),
            athletes: athletes.map((a) => ({
              ...a,
              name: competition?.names[a.athleteId] ?? "?",
            })),
          };
        },
      };
    },
  };
}
