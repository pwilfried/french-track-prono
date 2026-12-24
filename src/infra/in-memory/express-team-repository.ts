import {
  type ExpressPlayEvening,
  type ExpressTeam,
  type ExpressTeamRepository,
  expressOffer,
} from "@/application/manager-express-team";
import { expressSpent, expressTeamProblem } from "@/domain/manager-express-team";

/**
 * Test double of the ExpressTeamRepository port: published evenings, a session per player (null:
 * a visitor). Same checks as the database (save_express_team).
 */
export function createInMemoryExpressTeamStore(
  evenings: ExpressPlayEvening[],
  options: { now?: () => Date } = {},
) {
  const now = options.now ?? (() => new Date());
  const teams = new Map<string, ExpressTeam>();
  const key = (evening: string, user: string) => `${evening}/${user}`;
  const find = (id: string) => evenings.find((e) => e.id === id) ?? null;

  return {
    session(userId: string | null): ExpressTeamRepository {
      return {
        async evening(id) {
          return structuredClone(find(id));
        },
        async myTeam(id) {
          if (!userId) return null;
          return structuredClone(teams.get(key(id, userId)) ?? null);
        },
        async save(id, picks) {
          if (!userId) return "sign_in";
          const evening = find(id);
          if (!evening) return "not_found";
          const offer = expressOffer(evening);
          const problem = expressTeamProblem(offer, picks, now());
          if (problem) return problem;
          const spent = expressSpent(offer, picks);
          teams.set(key(id, userId), { picks: structuredClone(picks), spent });
          return { spent };
        },
      };
    },
  };
}
