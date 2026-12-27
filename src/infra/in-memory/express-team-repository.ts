import {
  type ExpressPlayAthlete,
  type ExpressPlayEvening,
  type ExpressTeam,
  type ExpressTeamRepository,
  expressOffer,
} from "@/application/manager-express-team";
import { type ExpressPerformance, expressPlacePoints } from "@/domain/manager-express-score";
import { expressSpent, expressTeamProblem } from "@/domain/manager-express-team";

/**
 * A published evening as the test sets it up: the results are entered later (`enterResult`), an
 * event is called off with `cancelEvent`.
 */
export type ExpressFakeEvening = Omit<ExpressPlayEvening, "events"> & {
  events: (Omit<ExpressPlayEvening["events"][number], "athletes" | "cancelled"> & {
    athletes: Omit<ExpressPlayAthlete, "result">[];
  })[];
};

/**
 * Test double of the ExpressTeamRepository port: published evenings, a session per player (null:
 * a visitor). Same checks as the database (save_express_team), same points and same filter as
 * express_ranking. `pseudos`: the players' pseudos; `leagues`: the members of each predictions
 * league.
 */
export function createInMemoryExpressTeamStore(
  evenings: ExpressFakeEvening[],
  options: { now?: () => Date; pseudos?: Record<string, string>; leagues?: string[][] } = {},
) {
  const now = options.now ?? (() => new Date());
  const leagues = structuredClone(options.leagues ?? []);
  const teams = new Map<string, ExpressTeam>();
  const results = new Map<string, ExpressPerformance>();
  const cancelled = new Set<string>();
  const key = (a: string, b: string) => `${a}/${b}`;
  const find = (id: string): ExpressPlayEvening | null => {
    const evening = evenings.find((e) => e.id === id);
    if (!evening) return null;
    return {
      ...structuredClone(evening),
      events: evening.events.map((e) => ({
        ...structuredClone(e),
        cancelled: cancelled.has(e.eventId),
        athletes: e.athletes.map((a) => ({
          ...a,
          result: structuredClone(results.get(key(e.eventId, a.athleteId)) ?? null),
        })),
      })),
    };
  };
  const shareLeague = (a: string, b: string) =>
    a === b || leagues.some((members) => members.includes(a) && members.includes(b));

  return {
    /** Players who join a predictions league together. */
    addLeague(members: string[]) {
      leagues.push([...members]);
    },
    /** The admin enters (or corrects) an athlete's result; null removes it. */
    enterResult(eventId: string, athleteId: string, result: ExpressPerformance | null) {
      if (result) results.set(key(eventId, athleteId), result);
      else results.delete(key(eventId, athleteId));
    },
    /** The admin calls an event off (#2302). */
    cancelEvent(eventId: string) {
      cancelled.add(eventId);
    },
    session(userId: string | null): ExpressTeamRepository {
      return {
        async evening(id) {
          return find(id);
        },
        async openEvening() {
          const open = evenings
            .filter((e) => Date.parse(e.lockAt) > now().getTime())
            .sort((a, b) => Date.parse(a.lockAt) - Date.parse(b.lockAt))[0];
          return open
            ? { id: open.id, budget: open.budget, events: open.events.length, lockAt: open.lockAt }
            : null;
        },
        async myTeam(id) {
          if (!userId) return null;
          return structuredClone(teams.get(key(id, userId)) ?? null);
        },
        async teamOf(id, player) {
          const evening = find(id);
          if (!userId || !evening) return null;
          const locked = Date.parse(evening.lockAt) <= now().getTime();
          if (player !== userId && !(locked && shareLeague(userId, player))) return null;
          return structuredClone(teams.get(key(id, player)) ?? null);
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
        async ranking(id, onlyLeagues) {
          if (!userId) return null;
          const evening = find(id);
          if (!evening || Date.parse(evening.lockAt) > now().getTime()) return [];
          return [...teams.entries()].flatMap(([k, team]) => {
            const [eveningId, player] = k.split("/") as [string, string];
            if (eveningId !== id || (onlyLeagues && !shareLeague(userId, player))) return [];
            const points = team.picks.reduce(
              (total, p) =>
                total + expressPlacePoints(results.get(key(p.eventId, p.athleteId)) ?? undefined),
              0,
            );
            return [
              {
                userId: player,
                pseudo: options.pseudos?.[player] ?? player,
                points,
                spent: team.spent,
              },
            ];
          });
        },
        async hasLeague() {
          return userId !== null && leagues.some((members) => members.includes(userId));
        },
      };
    },
  };
}
