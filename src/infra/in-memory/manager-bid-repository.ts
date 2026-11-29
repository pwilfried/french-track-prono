import type { ManagerBidRepository, WonAthlete } from "@/application/manager-bids";
import type { ManagerRevealRepository } from "@/application/manager-reveal";
import { bidProblem, type ManagerBid } from "@/domain/manager-bid";
import { mayCloseMercato, mercatoCloseReason, type Recruiter } from "@/domain/manager-mercato";
import { PLANNED_ROUNDS } from "@/domain/manager-league";
import type { RoundBid } from "@/domain/manager-reveal";
import { awardBids, roundEndsAt, type RoundRules } from "@/domain/manager-round";
import type { MercatoCloseMode } from "@/domain/manager-rules";

const ROUNDS: RoundRules = { firstHours: 48, longRounds: 2, nextHours: 24 };

/**
 * Test double of the ManagerBidRepository port: one store of bids, a session per player, who sees
 * their own bids only. `prices` is the catalogue (athlete → reference price); `members` the
 * participants by league. `closeRound` does what the scheduled job does in the database (#423),
 * then closes the mercato when no participant can recruit any more, if the rules allow it (#424).
 * `reveals` is a player's view of the bids of the closed rounds (#604): everyone's, once closed.
 * A round closes early once every participant has finished it (#1084).
 */
export function createInMemoryManagerBidStore(input: {
  budget: number;
  prices: Record<string, number>;
  members: Record<string, string[]>;
  closeModes?: MercatoCloseMode[];
}) {
  const modes = input.closeModes ?? ["budgets_spent", "last_bidder", "scheduled"];
  const bids = new Map<string, ManagerBid[]>();
  /** League → athlete → its owner and what it cost. */
  const awards = new Map<string, Map<string, WonAthlete & { userId: string }>>();
  /**
   * League → when its mercato opened, how many rounds are closed and their real closes, who
   * finished the open round, whether the mercato is closed.
   */
  const mercato = new Map<
    string,
    { openedAt: string; closed: number; ends: string[]; done: Set<string>; over: boolean }
  >();
  /** League → the bids of each closed round, kept at its close (#604). */
  const history = new Map<string, (RoundBid & { round: number })[]>();
  /** League/player → the last round whose reveal they saw. */
  const revealed = new Map<string, number>();
  // A clock that always moves on, like clock_timestamp() in the database.
  let tick = Date.parse("2027-01-01T00:00:00.000Z");
  const key = (leagueId: string, userId: string) => `${leagueId}/${userId}`;
  const wonBy = (leagueId: string, userId: string) =>
    [...(awards.get(leagueId)?.values() ?? [])]
      .filter((a) => a.userId === userId)
      .map(({ athleteId, amount, round }) => ({ athleteId, amount, round }));
  const members = (leagueId: string) => input.members[leagueId] ?? [];
  /** Every participant's situation and the cheapest athlete still free, as the close reads them. */
  const situation = (leagueId: string) => {
    const won = awards.get(leagueId);
    const free = Object.entries(input.prices)
      .filter(([athleteId]) => !won?.has(athleteId))
      .map(([, price]) => price);
    const players: Recruiter[] = members(leagueId).map((userId) => {
      const team = wonBy(leagueId, userId);
      return {
        userId,
        left: input.budget - team.reduce((sum, a) => sum + a.amount, 0),
        athletes: team.length,
      };
    });
    return {
      modes,
      cheapestFree: free.length > 0 ? Math.min(...free) : null,
      players,
    };
  };
  const open = (leagueId: string) => {
    const state = mercato.get(leagueId);
    return state !== undefined && !state.over ? state : undefined;
  };
  /** When the open round of a league ends. */
  const openRoundEnds = (state: { openedAt: string; closed: number; ends: string[] }) =>
    roundEndsAt(state.openedAt, ROUNDS, state.closed + 1, state.ends);
  /** The round closes at `endsAt`: the highest bid on each athlete wins, the others are freed. */
  const award = (leagueId: string, endsAt: string) => {
    const state = mercato.get(leagueId)!;
    const won = awards.get(leagueId)!;
    state.closed += 1;
    state.ends.push(endsAt);
    state.done.clear();
    const all = members(leagueId).flatMap((userId) =>
      (bids.get(key(leagueId, userId)) ?? []).map((b) => ({ ...b, userId })),
    );
    const winners = awardBids(all);
    for (const a of winners) won.set(a.athleteId, { ...a, round: state.closed });
    const wonBids = new Set(winners.map((a) => `${a.athleteId}/${a.userId}`));
    history.set(leagueId, [
      ...(history.get(leagueId) ?? []),
      ...all.map(({ userId, athleteId, amount }) => ({
        userId,
        athleteId,
        amount,
        won: wonBids.has(`${athleteId}/${userId}`),
        round: state.closed,
      })),
    ]);
    for (const userId of members(leagueId)) bids.delete(key(leagueId, userId));
  };
  /** The bids under way are resolved as a last round, then the mercato is closed. */
  const finish = (leagueId: string) => {
    if (members(leagueId).some((userId) => (bids.get(key(leagueId, userId)) ?? []).length > 0)) {
      award(leagueId, new Date(tick).toISOString());
    }
    mercato.get(leagueId)!.over = true;
  };
  return {
    openMercato(leagueId: string) {
      mercato.set(leagueId, {
        openedAt: new Date(tick).toISOString(),
        closed: 0,
        ends: [],
        done: new Set(),
        over: false,
      });
      awards.set(leagueId, new Map());
    },
    reveals(userId: string): ManagerRevealRepository {
      const member = (leagueId: string) => members(leagueId).includes(userId);
      return {
        async bidRounds(leagueId) {
          if (!member(leagueId)) return "not_member";
          const seen = revealed.get(key(leagueId, userId)) ?? 0;
          const rounds = [...new Set((history.get(leagueId) ?? []).map((b) => b.round))];
          return rounds.sort((a, b) => a - b).map((round) => ({ round, seen: round <= seen }));
        },
        async roundBids(leagueId, round) {
          if (!member(leagueId)) return "not_member";
          return (history.get(leagueId) ?? [])
            .filter((b) => b.round === round)
            .map(({ userId, athleteId, amount, won }) => ({ userId, athleteId, amount, won }));
        },
        async markRevealed(leagueId, round) {
          if (!member(leagueId)) return "not_member";
          if (round < 1 || round > (mercato.get(leagueId)?.closed ?? 0)) return "not_closed";
          const k = key(leagueId, userId);
          revealed.set(k, Math.max(revealed.get(k) ?? 0, round));
          return "marked";
        },
      };
    },
    /** Closes the open round of a league, then its mercato if nobody can recruit any more. */
    closeRound(leagueId: string) {
      const state = open(leagueId);
      if (!state) throw new Error("the mercato of the league is not open");
      award(leagueId, openRoundEnds(state));
      const now = new Date(tick).toISOString();
      if (mercatoCloseReason({ ...situation(leagueId), closesAt: null, now })) finish(leagueId);
    },
    session(userId: string): ManagerBidRepository {
      const member = (leagueId: string) => members(leagueId).includes(userId);
      const mayClose = (leagueId: string) =>
        open(leagueId) !== undefined && mayCloseMercato(userId, situation(leagueId));
      return {
        async mine(leagueId) {
          if (!member(leagueId)) return "not_member";
          const state = mercato.get(leagueId);
          const current = open(leagueId);
          return {
            budget: input.budget,
            mercatoOpen: current !== undefined,
            mercatoClosed: state?.over ?? false,
            canClose: mayClose(leagueId),
            roundEndsAt: current ? openRoundEnds(current) : null,
            round: current
              ? {
                  round: current.closed + 1,
                  done: current.done.has(userId),
                  finished: current.done.size,
                  members: members(leagueId).length,
                  finishedBy: [...current.done],
                }
              : null,
            team: wonBy(leagueId, userId),
            bids: structuredClone(bids.get(key(leagueId, userId)) ?? []),
          };
        },
        async place(leagueId, athleteId, amount) {
          if (!member(leagueId)) return "not_member";
          if (!open(leagueId)) return "mercato_closed";
          if (open(leagueId)!.done.has(userId)) return "round_done";
          const price = input.prices[athleteId];
          if (price === undefined) return "not_in_catalogue";
          if (awards.get(leagueId)?.has(athleteId)) return "taken";
          const mine = bids.get(key(leagueId, userId)) ?? [];
          const spent = wonBy(leagueId, userId).reduce((sum, a) => sum + a.amount, 0);
          const problem = bidProblem({
            athleteId,
            amount,
            price,
            budget: input.budget - spent,
            bids: mine,
          });
          if (problem === "invalid") throw new Error("the use case checks the amount");
          if (problem) return problem;
          tick += 1;
          bids.set(key(leagueId, userId), [
            ...mine.filter((b) => b.athleteId !== athleteId),
            { athleteId, amount, bidAt: new Date(tick).toISOString() },
          ]);
          return "placed";
        },
        async withdraw(leagueId, athleteId) {
          if (!member(leagueId)) return "not_member";
          if (!open(leagueId)) return "mercato_closed";
          if (open(leagueId)!.done.has(userId)) return "round_done";
          const mine = bids.get(key(leagueId, userId)) ?? [];
          bids.set(
            key(leagueId, userId),
            mine.filter((b) => b.athleteId !== athleteId),
          );
          return "withdrawn";
        },
        async finishRound(leagueId) {
          if (!member(leagueId)) return "not_member";
          const state = open(leagueId);
          if (!state) return "mercato_closed";
          state.done.add(userId);
          if (state.done.size < members(leagueId).length) return "finished";
          // Everyone is done: the round closes now; the mercato ends after the last planned one.
          tick += 1;
          const now = new Date(tick).toISOString();
          award(leagueId, now);
          const reason = mercatoCloseReason({ ...situation(leagueId), closesAt: null, now });
          if (state.closed >= PLANNED_ROUNDS || reason) finish(leagueId);
          return "finished";
        },
        async close(leagueId) {
          if (!member(leagueId)) return "not_member";
          if (!open(leagueId)) return "mercato_closed";
          if (!mayClose(leagueId)) return "not_last_bidder";
          finish(leagueId);
          return "closed";
        },
      };
    },
  };
}
