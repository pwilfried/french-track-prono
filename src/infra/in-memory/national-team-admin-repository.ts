import { UseCaseError } from "@/application/errors";
import type {
  AdminNationalTeam,
  NationalTeamAdminRepository,
} from "@/application/national-team-admin";
import { parisToUtc } from "@/domain/competition";
import { checkNationalTeam, frenchShortage, type FrenchAthletes } from "@/domain/national-team";

/**
 * Test double of the NationalTeamAdminRepository port, with the rules of the database: admin only;
 * an unknown competition is refused; a published game no longer changes; publishing needs a saved
 * draft, the lock still ahead and before the championship, and enough French athletes.
 */
export function createInMemoryNationalTeamAdminStore(fixture: {
  admins: string[];
  /** Each competition, with the day it starts. */
  competitions: Record<string, string>;
  french: FrenchAthletes;
}) {
  const games = new Map<string, AdminNationalTeam>();
  return {
    session(userId: string): NationalTeamAdminRepository {
      const known = (slug: string) => {
        if (!fixture.admins.includes(userId)) throw new UseCaseError("NOT_ADMIN");
        if (!Object.hasOwn(fixture.competitions, slug)) {
          throw new UseCaseError("COMPETITION_NOT_FOUND");
        }
      };
      return {
        async find(slug) {
          known(slug);
          return {
            game: structuredClone(games.get(slug) ?? null),
            french: { ...fixture.french },
          };
        },
        async save(slug, rules) {
          known(slug);
          const refusal = checkNationalTeam(rules);
          if (refusal) throw new UseCaseError(refusal);
          if (games.get(slug)?.publishedAt) throw new UseCaseError("NATIONAL_TEAM_PUBLISHED");
          games.set(slug, { ...structuredClone(rules), publishedAt: null });
        },
        async publish(slug) {
          known(slug);
          const game = games.get(slug);
          if (!game) throw new UseCaseError("NATIONAL_TEAM_NOT_FOUND");
          if (game.publishedAt) throw new UseCaseError("NATIONAL_TEAM_PUBLISHED");
          const lock = new Date(game.lockAt);
          const start = new Date(parisToUtc(`${fixture.competitions[slug]}T00:00`));
          if (lock <= new Date() || lock > start) {
            throw new UseCaseError("NATIONAL_TEAM_DATES_INVALID");
          }
          const shortage = frenchShortage(game, fixture.french);
          if (shortage) throw new UseCaseError(shortage);
          game.publishedAt = new Date().toISOString();
        },
      };
    },
  };
}
