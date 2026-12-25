import { UseCaseError } from "@/application/errors";
import type { MyNationalTeam, NationalTeamRepository } from "@/application/national-team";
import { applyPick, teamStanding, type PickableAthlete } from "@/domain/national-team-picks";

/**
 * Test double of the NationalTeamRepository port, with the rules of the database: nothing before
 * the opening, no change from the lock on, the size of the team and the minimum per gender, each
 * player their own picks.
 */
export function createInMemoryNationalTeamStore(fixture: {
  /** The published games by competition, and the French athletes of the app. */
  competitions: Record<string, { opensAt: string; rules: Omit<MyNationalTeam, "picks"> }>;
  athletes: PickableAthlete[];
}) {
  const { competitions, athletes } = fixture;
  /** Picks by « player competition ». */
  const picks = new Map<string, PickableAthlete[]>();
  const passed = (iso: string) => Date.parse(iso) <= Date.now();
  const open = (slug: string) => {
    const game = Object.hasOwn(competitions, slug) ? competitions[slug] : null;
    return game && passed(game.opensAt) ? game : null;
  };
  return {
    lock(slug: string) {
      competitions[slug]!.rules.lockAt = new Date(Date.now() - 60_000).toISOString();
    },
    session(userId: string): NationalTeamRepository {
      const mine = (slug: string) => picks.get(`${userId} ${slug}`) ?? [];
      return {
        async find(slug) {
          const game = open(slug);
          if (!game) return null;
          return structuredClone({ ...game.rules, picks: mine(slug) });
        },
        athletes: async (slug) => (open(slug) ? structuredClone(athletes) : []),
        async setPick(slug, athleteId, picked) {
          const game = open(slug);
          if (!game) throw new UseCaseError("NATIONAL_TEAM_NOT_OPEN");
          if (passed(game.rules.lockAt)) throw new UseCaseError("NATIONAL_TEAM_LOCKED");
          const team = mine(slug);
          if (team.some((p) => p.athleteId === athleteId) === picked) return;
          const athlete = athletes.find((a) => a.athleteId === athleteId);
          if (!athlete) throw new UseCaseError("NATIONAL_TEAM_ATHLETE_INVALID");
          const { left, closed } = teamStanding(game.rules, team);
          if (picked && left === 0) throw new UseCaseError("NATIONAL_TEAM_COMPLETE");
          if (picked && closed[athlete.gender]) throw new UseCaseError("NATIONAL_TEAM_GENDER_FULL");
          picks.set(`${userId} ${slug}`, applyPick(team, { athlete, picked }));
        },
      };
    },
  };
}
