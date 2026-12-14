import type { DisciplineFamily } from "@/domain/discipline";
import type { ManagerSex } from "@/domain/manager-rules";
import {
  availableCredits,
  MAX_BID_DIGITS,
  reservedCredits,
  type ManagerBid,
} from "@/domain/manager-bid";

import { UseCaseError, type ErrorCode } from "./errors";
import type { ManagerCatalogueRepository } from "./manager-catalogue";
import type { ManagerLeagueRepository } from "./manager-leagues";

/** An athlete the player won at the close of a round (#423), for the amount of their bid. */
export type WonAthlete = { athleteId: string; amount: number; round: number };

/**
 * The open round of the mercato (#1084): its number, whether the player finished it, how many of
 * the participants still in the mercato did and who (#1168: their state only, never their bids),
 * how many closed their own (#1166), and how many participants there are.
 */
export type RoundProgress = {
  round: number;
  done: boolean;
  finished: number;
  closed: number;
  members: number;
  /**
   * The participants who finished the round, by user id, first finished first, then those who
   * closed their mercato (#1166): the round no longer waits for them.
   */
  finishedBy: string[];
};

/**
 * The player's own bids in a league, the athletes they won, the budget of the league, whether bids
 * are open, when the open round ends (null before the mercato opens and once it is closed), whether
 * the mercato is closed (#424), whether the player closed their own mercato (#1166), and the open
 * round (null outside the mercato).
 */
export type MyManagerBids = {
  budget: number;
  mercatoOpen: boolean;
  mercatoClosed: boolean;
  mercatoDone: boolean;
  roundEndsAt: string | null;
  round: RoundProgress | null;
  team: WonAthlete[];
  bids: ManagerBid[];
};

export type BidOutcome =
  | "placed"
  | "not_member"
  | "mercato_closed"
  | "round_closing"
  | "round_done"
  | "mercato_done"
  | "not_in_catalogue"
  | "taken"
  | "below_price"
  | "over_budget";

/**
 * Port: the secret bids of the signed-in player. Real adapter = Supabase (the database checks the
 * price and the budget, and shows each player their own bids only); fake = in memory.
 */
export interface ManagerBidRepository {
  mine(leagueId: string): Promise<MyManagerBids | "not_member">;
  /** Places a bid on an athlete, or replaces the former one: the last bid counts. */
  place(leagueId: string, athleteId: string, amount: number): Promise<BidOutcome>;
  withdraw(
    leagueId: string,
    athleteId: string,
  ): Promise<
    "withdrawn" | "not_member" | "mercato_closed" | "round_closing" | "round_done" | "mercato_done"
  >;
  /**
   * « J'ai fini mon mercato » (#1166): the player, whose team is compliant, closes their own
   * mercato; the last one to close theirs ends it.
   */
  closeMine(leagueId: string): Promise<CloseMineOutcome>;
  /**
   * The player finished the open round: no more bids from them until the next one. Once every
   * participant did, the round closes at once (#1084).
   */
  finishRound(leagueId: string): Promise<FinishRoundOutcome>;
}

export type CloseMineOutcome =
  | "closed"
  | "not_member"
  | "mercato_closed"
  | "round_closing"
  | "mercato_done"
  | "team_not_compliant";
export type FinishRoundOutcome =
  "finished" | "not_member" | "mercato_closed" | "round_closing" | "mercato_done";

type Named = {
  name: string;
  price: number;
  /** Of the catalogue, for the team under construction (#1088). */
  sex: ManagerSex | null;
  family: DisciplineFamily | null;
};
export type MyBidLine = ManagerBid & Named;
/** An athlete won, with the country of their singlet (#1483). */
export type MyAthleteLine = WonAthlete & { name: string; countryCode: string | null };

export type MyBidsView = {
  budget: number;
  /** What the athletes won cost. */
  spent: number;
  reserved: number;
  available: number;
  mercatoOpen: boolean;
  mercatoClosed: boolean;
  mercatoDone: boolean;
  roundEndsAt: string | null;
  round: RoundProgress | null;
  /** By athlete name. */
  team: MyAthleteLine[];
  /** By athlete name. */
  bids: MyBidLine[];
};

const refused: Record<Exclude<BidOutcome | CloseMineOutcome, "placed" | "closed">, ErrorCode> = {
  not_member: "LEAGUE_NOT_FOUND",
  mercato_closed: "MERCATO_NOT_OPEN",
  round_closing: "ROUND_CLOSING",
  round_done: "ROUND_DONE",
  mercato_done: "MERCATO_DONE",
  not_in_catalogue: "ATHLETE_NOT_IN_CATALOGUE",
  taken: "ATHLETE_TAKEN",
  below_price: "MANAGER_BID_BELOW_PRICE",
  over_budget: "MANAGER_BID_OVER_BUDGET",
  team_not_compliant: "TEAM_NOT_COMPLIANT",
};

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, "fr", { sensitivity: "base" });

/**
 * The player's bids in a league, the athletes they won, the credits spent, reserved and left
 * (#422, #423).
 */
export function getMyManagerBids(ports: {
  bids: ManagerBidRepository;
  catalogue: ManagerCatalogueRepository;
}) {
  return {
    async execute(input: { leagueId: string }): Promise<MyBidsView> {
      const [mine, athletes] = await Promise.all([
        ports.bids.mine(input.leagueId),
        ports.catalogue.list(input.leagueId),
      ]);
      if (mine === "not_member" || athletes === "not_member") {
        throw new UseCaseError("LEAGUE_NOT_FOUND");
      }
      const byId = new Map(athletes.map((a) => [a.athleteId, a]));
      const named = (athleteId: string): Named => {
        const athlete = byId.get(athleteId);
        return {
          name: athlete?.name ?? "",
          price: athlete?.price ?? 0,
          sex: athlete?.sex ?? null,
          family: athlete?.family ?? null,
        };
      };
      const spent = mine.team.reduce((sum, a) => sum + a.amount, 0);
      return {
        budget: mine.budget,
        spent,
        reserved: reservedCredits(mine.bids),
        available: availableCredits(mine.budget - spent, mine.bids),
        mercatoOpen: mine.mercatoOpen,
        mercatoClosed: mine.mercatoClosed,
        mercatoDone: mine.mercatoDone,
        roundEndsAt: mine.roundEndsAt,
        round: mine.round,
        team: mine.team
          .map((a) => ({
            ...a,
            name: named(a.athleteId).name,
            countryCode: byId.get(a.athleteId)?.countryCode ?? null,
          }))
          .sort(byName),
        bids: mine.bids.map((b) => ({ ...b, ...named(b.athleteId) })).sort(byName),
      };
    },
  };
}

/**
 * Whether one of the player's Manager leagues takes their bids now: the home says so (#526); not
 * once they closed their own mercato there (#1166).
 */
export function isMercatoOpenForMe(ports: {
  managerLeagues: Pick<ManagerLeagueRepository, "listMine">;
  bids: ManagerBidRepository;
}) {
  return {
    async execute(): Promise<boolean> {
      const leagues = await ports.managerLeagues.listMine();
      const states = await Promise.all(leagues.map((league) => ports.bids.mine(league.id)));
      return states.some(
        (state) => state !== "not_member" && state.mercatoOpen && !state.mercatoDone,
      );
    },
  };
}

/** Places or changes a secret bid; the amount comes from the form, in whole credits. */
export function placeManagerBid(ports: { bids: ManagerBidRepository }) {
  return {
    async execute(input: { leagueId: string; athleteId: string; amount: string }): Promise<void> {
      const text = input.amount.trim();
      if (!/^\d+$/.test(text) || text.length > MAX_BID_DIGITS || Number(text) <= 0) {
        throw new UseCaseError("MANAGER_BID_INVALID");
      }
      const outcome = await ports.bids.place(input.leagueId, input.athleteId, Number(text));
      if (outcome !== "placed") throw new UseCaseError(refused[outcome]);
    },
  };
}

/** Withdraws a bid, which frees its credits. */
export function withdrawManagerBid(ports: { bids: ManagerBidRepository }) {
  return {
    async execute(input: { leagueId: string; athleteId: string }): Promise<void> {
      const outcome = await ports.bids.withdraw(input.leagueId, input.athleteId);
      if (outcome !== "withdrawn") throw new UseCaseError(refused[outcome]);
    },
  };
}

/** The player finished the open round of the mercato (« J'ai fini ce tour », #1084). */
export function finishManagerRound(ports: { bids: ManagerBidRepository }) {
  return {
    async execute(input: { leagueId: string }): Promise<void> {
      const outcome = await ports.bids.finishRound(input.leagueId);
      if (outcome !== "finished") throw new UseCaseError(refused[outcome]);
    },
  };
}

/**
 * « J'ai fini mon mercato » (#1166): the player, whose team is compliant, closes their own mercato;
 * the last one to close theirs ends the mercato of the league.
 */
export function closeMyManagerMercato(ports: { bids: ManagerBidRepository }) {
  return {
    async execute(input: { leagueId: string }): Promise<void> {
      const outcome = await ports.bids.closeMine(input.leagueId);
      if (outcome !== "closed") throw new UseCaseError(refused[outcome]);
    },
  };
}
