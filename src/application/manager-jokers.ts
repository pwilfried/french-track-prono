import {
  isManagerJoker,
  managerJokerHand,
  scoutReport,
  type ManagerJoker,
  type ManagerJokerHand,
  type ScoutReport,
  type ScoutStarter,
} from "@/domain/manager-jokers";
import type { MarkUnit } from "@/domain/discipline";

import { UseCaseError, type ErrorCode } from "./errors";

/**
 * A joker played in a Manager league (#1091): its matchday's competition and its target, as the
 * database stores it. `athleteId`: captain, athlete hit by the false start, 9th starter, athlete
 * coached in, starter of « Record perso »; `replacedId`: the starter the coaching took out;
 * `coached`: the coaching is used; `recordMark`: the personal best copied with « Record perso »
 * (#1250), in `discipline`.
 */
export type ManagerJokerPlayRow = {
  userId: string;
  competitionId: string;
  kind: ManagerJoker;
  athleteId: string | null;
  discipline: string | null;
  replacedId: string | null;
  coached: boolean;
  recordMark?: string | null;
};

/**
 * A starter of the player's match sheet, for « Record perso » (#1250): the discipline they count
 * in, and their personal best in it from the athlete page; null when none is known.
 */
export type StarterRecord = {
  athleteId: string;
  discipline: string;
  record: { mark: string; value: number; unit: MarkUnit } | null;
};

/** Why playing, removing or using a joker did not happen, besides success. The database decides. */
export type ManagerJokerOutcome =
  | "done"
  | "locked"
  | "not_available"
  | "no_duel"
  | "away"
  | "bad_target"
  | "no_coaching"
  | "not_member"
  /** « Scout » is down on the matchday: it stays (#1249). */
  | "scout_final"
  /** « Transfert express »: the mercato still open, or a head-to-head running (#1249). */
  | "transfer_closed"
  | "over_budget"
  | "team_not_compliant"
  | "athlete_taken";

/**
 * Where « Transfert express » stands for the player (#1249): in the league's hand, played (with
 * the athletes let go and signed), possible now (the mercato over, no head-to-head running).
 */
export type ExpressTransferState = {
  inLeague: boolean;
  used: { outId: string | null; inId: string | null } | null;
  open: boolean;
};

/** The head-to-head of the player on a matchday, for the jokers: the targets of a false start. */
export type JokerDuel = {
  home: boolean;
  opponentId: string;
  /** The athletes of the opponent's team, names only. */
  opponentTeam: { athleteId: string; name: string }[];
};

/**
 * Port: the jokers of the Manager leagues (#1091). Real adapter = Supabase (the player's session:
 * the database shows the opponent's joker from the lock only); fake = in memory.
 */
export interface ManagerJokerRepository {
  /** The jokers the league received when it was created; none outside it. */
  leagueJokers(leagueId: string): Promise<string[]>;
  /** The jokers the signed-in player may see: theirs, and the others' once the lineup is locked. */
  plays(leagueId: string): Promise<ManagerJokerPlayRow[]>;
  /** The player's head-to-head on the competition; null on a bonus matchday or without one. */
  duel(leagueId: string, competitionId: string): Promise<JokerDuel | null | "not_member">;
  /** The starters of the player's match sheet on the competition, with their personal best. */
  starterRecords(leagueId: string, competitionId: string): Promise<StarterRecord[]>;
  /** Plays a joker on the player's head-to-head of the competition; replaces the one on it. */
  play(
    leagueId: string,
    competitionId: string,
    kind: ManagerJoker,
    athleteId: string | null,
  ): Promise<ManagerJokerOutcome>;
  /** Takes back the joker of the matchday, before the lock. */
  remove(leagueId: string, competitionId: string): Promise<ManagerJokerOutcome>;
  /** « Coaching », after the lock: `inId` takes the place of the starter `outId`. */
  coach(
    leagueId: string,
    competitionId: string,
    outId: string,
    inId: string,
  ): Promise<ManagerJokerOutcome>;
  /**
   * What « Scout » shows of the opponent's lineup now (#1249): their starters, and whether a
   * captain is down; only with the card down on this head-to-head.
   */
  scout(
    leagueId: string,
    competitionId: string,
  ): Promise<{ starters: ScoutStarter[]; captain: boolean } | "not_available">;
  /** Where « Transfert express » stands for the player. */
  transferState(leagueId: string): Promise<ExpressTransferState | "not_member">;
  /** « Transfert express »: lets go `outId` of the team and signs the free athlete `inId`. */
  transfer(leagueId: string, outId: string, inId: string): Promise<ManagerJokerOutcome>;
}

const CODES: Record<Exclude<ManagerJokerOutcome, "done">, ErrorCode> = {
  locked: "LINEUP_LOCKED",
  not_available: "JOKER_NOT_AVAILABLE",
  no_duel: "MANAGER_JOKER_NO_DUEL",
  away: "MANAGER_JOKER_AWAY",
  bad_target: "MANAGER_JOKER_BAD_TARGET",
  no_coaching: "MANAGER_JOKER_NO_COACHING",
  not_member: "LEAGUE_NOT_FOUND",
  scout_final: "MANAGER_SCOUT_FINAL",
  transfer_closed: "MANAGER_TRANSFER_CLOSED",
  over_budget: "MANAGER_TRANSFER_OVER_BUDGET",
  team_not_compliant: "MANAGER_TRANSFER_NOT_COMPLIANT",
  athlete_taken: "ATHLETE_TAKEN",
};

const done = (outcome: ManagerJokerOutcome) => {
  if (outcome !== "done") throw new UseCaseError(CODES[outcome]);
};

/** The jokers of a player on a matchday: the hand, theirs on it, and the opponent's once seen. */
export type MyManagerJokers = {
  /** The head-to-head of the matchday; null on a bonus one: no joker there. */
  duel: JokerDuel | null;
  hand: ManagerJokerHand;
  /** The joker the player plays on the matchday, with its target. */
  mine: ManagerJokerPlayRow | null;
  /** The opponent's joker on the matchday: null before the lock, or without one. */
  opponent: ManagerJokerPlayRow | null;
  /** The starters of the player's match sheet with their personal best (« Record perso »). */
  records: StarterRecord[];
  /** The opponent's lineup of now, once « Scout » is down on the matchday (#1249). */
  scouted: ScoutReport | null;
};

/** « Transfert express » played: never the card of a matchday (#1249). */
const transferUse = (state: ExpressTransferState | "not_member") =>
  state !== "not_member" && state.used
    ? [{ kind: "express_transfer" as const, competitionId: null }]
    : [];

export function getMyManagerJokers(ports: { jokers: ManagerJokerRepository; userId: string }) {
  const own = (plays: ManagerJokerPlayRow[]) => plays.filter((p) => p.userId === ports.userId);
  return {
    async execute(input: { leagueId: string; competitionId: string }): Promise<MyManagerJokers> {
      const [duel, league, plays, transfer] = await Promise.all([
        ports.jokers.duel(input.leagueId, input.competitionId),
        ports.jokers.leagueJokers(input.leagueId),
        ports.jokers.plays(input.leagueId),
        ports.jokers.transferState(input.leagueId),
      ]);
      if (duel === "not_member") throw new UseCaseError("LEAGUE_NOT_FOUND");
      const hand = managerJokerHand(
        league.filter(isManagerJoker),
        [...own(plays), ...transferUse(transfer)],
        input.competitionId,
      );
      // The starters' records matter only while « Record perso » can be put down on the matchday.
      const records =
        duel && (hand.remaining.includes("personal_best") || hand.onMatchday === "personal_best")
          ? await ports.jokers.starterRecords(input.leagueId, input.competitionId)
          : [];
      const onMatchday = (userId: string | undefined) =>
        plays.find((p) => p.userId === userId && p.competitionId === input.competitionId) ?? null;
      const scout =
        duel && hand.onMatchday === "scout"
          ? await ports.jokers.scout(input.leagueId, input.competitionId)
          : "not_available";
      return {
        duel,
        hand,
        mine: onMatchday(ports.userId),
        opponent: onMatchday(duel?.opponentId),
        records,
        scouted: scout === "not_available" ? null : scoutReport(scout.starters, scout.captain),
      };
    },
  };
}

/** Plays a joker with the lineup, or changes it, until the lock (#1091). */
export function playManagerJoker(ports: { jokers: ManagerJokerRepository }) {
  return {
    async execute(input: {
      leagueId: string;
      competitionId: string;
      kind: ManagerJoker;
      athleteId: string | null;
    }): Promise<void> {
      done(
        await ports.jokers.play(input.leagueId, input.competitionId, input.kind, input.athleteId),
      );
    },
  };
}

/** Takes back the joker of the matchday, until the lock. */
export function removeManagerJoker(ports: { jokers: ManagerJokerRepository }) {
  return {
    async execute(input: { leagueId: string; competitionId: string }): Promise<void> {
      done(await ports.jokers.remove(input.leagueId, input.competitionId));
    },
  };
}

/** « Coaching », after the lock, once, before the starter's event (#1091). */
export function coachManagerLineup(ports: { jokers: ManagerJokerRepository }) {
  return {
    async execute(input: {
      leagueId: string;
      competitionId: string;
      outId: string;
      inId: string;
    }): Promise<void> {
      done(await ports.jokers.coach(input.leagueId, input.competitionId, input.outId, input.inId));
    },
  };
}

/**
 * « Transfert express » on the team page (#1249): whether the card can be played now, and the
 * athletes let go and signed once it is.
 */
export function getExpressTransfer(ports: { jokers: ManagerJokerRepository }) {
  return {
    async execute(input: { leagueId: string }): Promise<ExpressTransferState> {
      const state = await ports.jokers.transferState(input.leagueId);
      if (state === "not_member") throw new UseCaseError("LEAGUE_NOT_FOUND");
      return state;
    },
  };
}

/**
 * Signs « Transfert express » (#1249): once in the season, after the mercato, never while a
 * head-to-head runs; the budget, a compliant team and a free athlete, as the database checks.
 */
export function signExpressTransfer(ports: { jokers: ManagerJokerRepository }) {
  return {
    async execute(input: { leagueId: string; outId: string; inId: string }): Promise<void> {
      done(await ports.jokers.transfer(input.leagueId, input.outId, input.inId));
    },
  };
}
