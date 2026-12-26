import type { ManagerBidRepository, WonAthlete } from "@/application/manager-bids";
import type {
  DraftClosed,
  DraftRefusal,
  ManagerDraftRepository,
} from "@/application/manager-drafts";
import type { ManagerRevealRepository } from "@/application/manager-reveal";
import type { DisciplineFamily } from "@/domain/discipline";
import { bidProblem, type ManagerBid } from "@/domain/manager-bid";
import { isCompliantTeam, type BuildRules } from "@/domain/manager-build";
import {
  autoClosures,
  closeMineProblem,
  completeTeams,
  mercatoEnd,
  type Recruiter,
} from "@/domain/manager-mercato";
import type { RoundBid } from "@/domain/manager-reveal";
import { awardBids, everyoneFinished, roundEndsAt, type RoundRules } from "@/domain/manager-round";
import { managerFamilyOf, type ManagerSex } from "@/domain/manager-rules";

const ROUNDS: RoundRules = { firstHours: 48, longRounds: 1, nextHours: 24 };

/**
 * Test double of the ManagerBidRepository port: one store of bids, a session per player, who sees
 * their own bids only. `prices` is the catalogue (athlete → reference price), `athletes` their sex
 * and family (a woman sprinter when not given); `members` the participants by league; `rules` what
 * makes a team compliant (by default, one athlete). `closeRound` does what the scheduled job does
 * in the database (#423). Rounds have no limit (#1166): each participant closes their own mercato,
 * with a compliant team, or it closes by itself once they cannot recruit any more (a non-compliant
 * team being completed at once); the mercato ends once every participant closed theirs. `reveals`
 * is a player's view of the bids of the closed rounds (#604): everyone's, once closed. A round
 * closes early once every participant still in the mercato has finished it (#1084). `drafts` is a
 * player's draft of bids (#1167), open until the close of round 1, which deletes it.
 */
export function createInMemoryManagerBidStore(input: {
  budget: number;
  prices: Record<string, number>;
  athletes?: Record<string, { sex: ManagerSex; family: DisciplineFamily }>;
  members: Record<string, string[]>;
  rules?: BuildRules;
}) {
  const rules = input.rules ?? { minTeamSize: 1, quotas: [] };
  const profile = (athleteId: string) =>
    input.athletes?.[athleteId] ?? { sex: "F" as const, family: "sprint" as const };
  const bids = new Map<string, ManagerBid[]>();
  /** League/player → their draft of bids (#1167). */
  const drafts = new Map<string, ManagerBid[]>();
  /** League → athlete → its owner and what it cost. */
  const awards = new Map<string, Map<string, WonAthlete & { userId: string }>>();
  /**
   * League → when its mercato opened, how many rounds are closed and their real closes, who
   * finished the open round, who closed their own mercato, whether the mercato is closed.
   */
  const mercato = new Map<
    string,
    {
      openedAt: string;
      closed: number;
      ends: string[];
      done: Set<string>;
      mine: Set<string>;
      over: boolean;
    }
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
  const free = (leagueId: string) =>
    Object.keys(input.prices).filter((athleteId) => !awards.get(leagueId)?.has(athleteId));
  /** Every participant's situation and the cheapest athlete still free, as the close reads them. */
  const situation = (leagueId: string) => {
    const prices = free(leagueId).map((athleteId) => input.prices[athleteId]!);
    const players: Recruiter[] = members(leagueId).map((userId) => {
      const team = wonBy(leagueId, userId);
      return {
        userId,
        left: input.budget - team.reduce((sum, a) => sum + a.amount, 0),
        compliant: isCompliantTeam(
          rules,
          team.map((a) => profile(a.athleteId)),
        ),
        done: mercato.get(leagueId)?.mine.has(userId) ?? false,
      };
    });
    return { cheapestFree: prices.length > 0 ? Math.min(...prices) : null, players };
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
    for (const userId of members(leagueId)) {
      bids.delete(key(leagueId, userId));
      // A draft never validated does not count.
      drafts.delete(key(leagueId, userId));
    }
  };
  /** The complement gives the teams of `userIds` their missing athletes, in round `round`. */
  const complete = (leagueId: string, userIds: string[], round: number) => {
    const { players } = situation(leagueId);
    const families = rules.quotas.map((q) => q.family);
    const teams = players
      .filter((p) => userIds.includes(p.userId))
      .map((p) => ({
        userId: p.userId,
        left: p.left,
        athletes: wonBy(leagueId, p.userId).flatMap((a) => {
          const { sex, family } = profile(a.athleteId);
          const managerFamily = managerFamilyOf(family, families);
          return managerFamily ? [{ sex, family: managerFamily }] : [];
        }),
      }));
    const pool = free(leagueId).flatMap((id) => {
      const { sex, family } = profile(id);
      const managerFamily = managerFamilyOf(family, families);
      return managerFamily ? [{ id, sex, family: managerFamily, price: input.prices[id]! }] : [];
    });
    for (const a of completeTeams(rules, teams, pool, () => 0)) {
      awards.get(leagueId)!.set(a.athleteId, { ...a, round });
    }
  };
  /**
   * The bids under way are resolved as a last round (with `last`, the open round closes even
   * without a bid), the teams completed, then the mercato is closed.
   */
  const finish = (leagueId: string, last = false) => {
    const state = mercato.get(leagueId)!;
    if (
      last ||
      members(leagueId).some((userId) => (bids.get(key(leagueId, userId)) ?? []).length > 0)
    ) {
      award(leagueId, new Date(tick).toISOString());
    }
    complete(leagueId, members(leagueId), state.closed + 1);
    state.over = true;
  };
  /**
   * Once the bids of a round are resolved: the mercato of each participant who cannot recruit any
   * more closes by itself, a non-compliant team completed at once; then the mercato ends once
   * every participant closed theirs.
   */
  const settle = (leagueId: string) => {
    const state = mercato.get(leagueId)!;
    const closures = autoClosures(situation(leagueId));
    for (const c of closures) state.mine.add(c.userId);
    complete(
      leagueId,
      closures.filter((c) => c.complete).map((c) => c.userId),
      state.closed,
    );
    const now = new Date(tick).toISOString();
    if (mercatoEnd({ ...situation(leagueId), deadline: null, now })) finish(leagueId);
  };
  /** After a participant finished the round or closed their mercato. */
  const advance = (leagueId: string) => {
    const state = mercato.get(leagueId)!;
    const now = new Date(tick).toISOString();
    if (mercatoEnd({ ...situation(leagueId), deadline: null, now })) {
      finish(leagueId, true);
      return;
    }
    const players = members(leagueId).map((userId) => ({
      finished: state.done.has(userId),
      done: state.mine.has(userId),
    }));
    if (!everyoneFinished(players)) return;
    award(leagueId, now);
    settle(leagueId);
  };
  return {
    openMercato(leagueId: string) {
      mercato.set(leagueId, {
        openedAt: new Date(tick).toISOString(),
        closed: 0,
        ends: [],
        done: new Set(),
        mine: new Set(),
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
    /** Closes the open round of a league at its end, then settles it. */
    closeRound(leagueId: string) {
      const state = open(leagueId);
      if (!state) throw new Error("the mercato of the league is not open");
      award(leagueId, openRoundEnds(state));
      settle(leagueId);
    },
    drafts(userId: string): ManagerDraftRepository {
      const member = (leagueId: string) => members(leagueId).includes(userId);
      const bidder = this.session(userId);
      /** Why the draft is closed now, or null: open before the opening and during round 1. */
      const closedNow = (leagueId: string): DraftClosed | null => {
        if (!member(leagueId)) return "not_member";
        const state = mercato.get(leagueId);
        if (state === undefined) return null;
        if (state.over || state.closed > 0) return "draft_closed";
        if (state.mine.has(userId)) return "mercato_done";
        if (state.done.has(userId)) return "round_done";
        return null;
      };
      return {
        async mine(leagueId) {
          if (!member(leagueId)) return "not_member";
          return structuredClone(drafts.get(key(leagueId, userId)) ?? []);
        },
        async place(leagueId, athleteId, amount) {
          const refusal = closedNow(leagueId);
          if (refusal) return refusal;
          const price = input.prices[athleteId];
          if (price === undefined) return "not_in_catalogue";
          if (awards.get(leagueId)?.has(athleteId)) return "taken";
          const lines = drafts.get(key(leagueId, userId)) ?? [];
          const spent = wonBy(leagueId, userId).reduce((sum, a) => sum + a.amount, 0);
          const problem = bidProblem({
            athleteId,
            amount,
            price,
            budget: input.budget - spent,
            bids: lines,
          });
          if (problem === "invalid") throw new Error("the use case checks the amount");
          if (problem) return problem;
          tick += 1;
          drafts.set(key(leagueId, userId), [
            ...lines.filter((l) => l.athleteId !== athleteId),
            { athleteId, amount, bidAt: new Date(tick).toISOString() },
          ]);
          return "placed";
        },
        async withdraw(leagueId, athleteId) {
          const refusal = closedNow(leagueId);
          if (refusal) return refusal;
          const lines = drafts.get(key(leagueId, userId)) ?? [];
          drafts.set(
            key(leagueId, userId),
            lines.filter((l) => l.athleteId !== athleteId),
          );
          return "withdrawn";
        },
        async validate(leagueId) {
          const refusal = closedNow(leagueId);
          if (refusal) return refusal;
          if (!open(leagueId)) return "mercato_closed";
          const setAside: { athleteId: string; refusal: DraftRefusal }[] = [];
          for (const line of drafts.get(key(leagueId, userId)) ?? []) {
            const outcome = await bidder.place(leagueId, line.athleteId, line.amount);
            if (outcome === "placed") continue;
            if (
              outcome === "not_in_catalogue" ||
              outcome === "taken" ||
              outcome === "below_price" ||
              outcome === "over_budget"
            ) {
              setAside.push({ athleteId: line.athleteId, refusal: outcome });
            } else throw new Error(`a round 1 bid is refused: ${outcome}`);
          }
          drafts.delete(key(leagueId, userId));
          return setAside;
        },
      };
    },
    session(userId: string): ManagerBidRepository {
      const member = (leagueId: string) => members(leagueId).includes(userId);
      const closedMine = (leagueId: string) => open(leagueId)?.mine.has(userId) ?? false;
      return {
        async mine(leagueId) {
          if (!member(leagueId)) return "not_member";
          const state = mercato.get(leagueId);
          const current = open(leagueId);
          return {
            budget: input.budget,
            mercatoOpen: current !== undefined,
            mercatoClosed: state?.over ?? false,
            mercatoDone: closedMine(leagueId),
            roundEndsAt: current ? openRoundEnds(current) : null,
            round: current
              ? {
                  round: current.closed + 1,
                  done: current.done.has(userId),
                  finished: [...current.done].filter((u) => !current.mine.has(u)).length,
                  closed: current.mine.size,
                  members: members(leagueId).length,
                  finishedBy: [
                    ...current.done,
                    ...[...current.mine].filter((u) => !current.done.has(u)),
                  ],
                }
              : null,
            team: wonBy(leagueId, userId),
            bids: structuredClone(bids.get(key(leagueId, userId)) ?? []),
          };
        },
        async place(leagueId, athleteId, amount) {
          if (!member(leagueId)) return "not_member";
          if (!open(leagueId)) return "mercato_closed";
          if (closedMine(leagueId)) return "mercato_done";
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
          if (closedMine(leagueId)) return "mercato_done";
          if (open(leagueId)!.done.has(userId)) return "round_done";
          const kept = bids.get(key(leagueId, userId)) ?? [];
          bids.set(
            key(leagueId, userId),
            kept.filter((b) => b.athleteId !== athleteId),
          );
          return "withdrawn";
        },
        async finishRound(leagueId) {
          if (!member(leagueId)) return "not_member";
          const state = open(leagueId);
          if (!state) return "mercato_closed";
          if (closedMine(leagueId)) return "mercato_done";
          state.done.add(userId);
          tick += 1;
          advance(leagueId);
          return "finished";
        },
        async closeMine(leagueId) {
          if (!member(leagueId)) return "not_member";
          const state = open(leagueId);
          if (!state) return "mercato_closed";
          const me = situation(leagueId).players.find((p) => p.userId === userId)!;
          const problem = closeMineProblem(me);
          if (problem) return problem;
          state.mine.add(userId);
          tick += 1;
          advance(leagueId);
          return "closed";
        },
      };
    },
  };
}
