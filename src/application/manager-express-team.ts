import {
  type ExpressOffer,
  type ExpressPick,
  type ExpressTeamProblem,
  expressTeamProblem,
} from "@/domain/manager-express-team";
import {
  type ExpressPerformance,
  type ExpressRankedLine,
  type ExpressScoreLine,
  expressPlacePoints,
  expressRanking,
} from "@/domain/manager-express-score";

import { type ErrorCode, UseCaseError } from "./errors";

/** An athlete of the evening as the player sees it: the admin's price, and a withdrawal (DNS). */
export type ExpressPlayAthlete = {
  athleteId: string;
  name: string;
  countryCode: string;
  seasonBest: string | null;
  price: number;
  withdrawn: boolean;
  /** Their result in the event (#2041), or null while there is none. */
  result: ExpressPerformance | null;
};

export type ExpressPlayEvent = {
  eventId: string;
  discipline: string;
  gender: "F" | "M" | "X";
  startsAt: string;
  /** Called off by the admin (#2302): it will not be run, and scores 0 for everyone. */
  cancelled: boolean;
  athletes: ExpressPlayAthlete[];
};

/** A published evening, readable by everyone, visitors included: the evening and its prices. */
export type ExpressPlayEvening = {
  id: string;
  competitionName: string;
  city: string | null;
  budget: number;
  lockAt: string;
  events: ExpressPlayEvent[];
};

/** The evening the home offers (#2042): published, not yet locked, the one that locks first. */
export type ExpressOpenEvening = {
  id: string;
  budget: number;
  /** How many events, so how many athletes in a team: read from the evening, never written. */
  events: number;
  lockAt: string;
};

export type ExpressTeam = { picks: ExpressPick[]; spent: number };

/** Why the database refused a team (the same checks as expressTeamProblem, done again there). */
export type ExpressTeamRefusal = "sign_in" | "not_found" | ExpressTeamProblem;

/**
 * Port: the player's side of a Manager express evening (#2040). Real adapter = Supabase
 * (save_express_team), fake = in memory.
 */
export interface ExpressTeamRepository {
  /** A published evening, or null (a draft, or no such evening). */
  evening(id: string): Promise<ExpressPlayEvening | null>;
  /** The published evening that is not locked yet (the first to lock), or null. */
  openEvening(): Promise<ExpressOpenEvening | null>;
  /** The signed-in player's team for the evening, or null (none yet, or a visitor). */
  myTeam(id: string): Promise<ExpressTeam | null>;
  /**
   * Another player's team (#2041), or null when it is not readable: before the lock, or without a
   * league in common (the rules of #2040, held by the database).
   */
  teamOf(id: string, userId: string): Promise<ExpressTeam | null>;
  save(id: string, picks: ExpressPick[]): Promise<{ spent: number } | ExpressTeamRefusal>;
  /**
   * The points and the credits of every team of the evening (#2041), computed by the database; no
   * line before the lock. `leagues`: only the players who share a predictions league with the
   * signed-in player (and them). Null for a visitor.
   */
  ranking(id: string, leagues: boolean): Promise<ExpressScoreLine[] | null>;
  /** Whether the signed-in player belongs to a predictions league. */
  hasLeague(): Promise<boolean>;
}

const REFUSALS: Record<ExpressTeamRefusal, ErrorCode> = {
  sign_in: "EXPRESS_SIGN_IN",
  not_found: "EXPRESS_NOT_FOUND",
  locked: "EXPRESS_LOCKED",
  events: "EXPRESS_TEAM_EVENTS",
  athlete: "EXPRESS_TEAM_ATHLETE",
  withdrawn: "EXPRESS_WITHDRAWN",
  budget: "EXPRESS_OVER_BUDGET",
};

/** What the domain checks: the credits, the lock and the priced athletes of the evening. */
export function expressOffer(evening: ExpressPlayEvening): ExpressOffer {
  return {
    budget: evening.budget,
    lockAt: evening.lockAt,
    events: evening.events.map((e) => ({
      eventId: e.eventId,
      athletes: e.athletes.map(({ athleteId, price, withdrawn }) => ({
        athleteId,
        price,
        withdrawn,
      })),
    })),
  };
}

/** The evening, whether it is locked at `now` and, for a signed-in player, their team. */
export function getExpressPlay(ports: { teams: ExpressTeamRepository }) {
  return {
    async execute(
      id: string,
      signedIn: boolean,
      now: Date,
    ): Promise<{ evening: ExpressPlayEvening; team: ExpressTeam | null; locked: boolean }> {
      const [evening, team] = await Promise.all([
        ports.teams.evening(id),
        signedIn ? ports.teams.myTeam(id) : null,
      ]);
      if (!evening) throw new UseCaseError("EXPRESS_NOT_FOUND");
      return { evening, team, locked: Date.parse(evening.lockAt) <= now.getTime() };
    },
  };
}

/**
 * The player validates their team: a visitor is asked to sign in; a team over the credits, without
 * one athlete per event, with a withdrawn athlete or after the lock is refused (expressTeamProblem,
 * checked again by the database).
 */
export function saveExpressTeam(ports: { teams: ExpressTeamRepository }) {
  return {
    async execute(input: {
      id: string;
      picks: ExpressPick[];
      signedIn: boolean;
      now: Date;
    }): Promise<{ spent: number }> {
      if (!input.signedIn) throw new UseCaseError("EXPRESS_SIGN_IN");
      const evening = await ports.teams.evening(input.id);
      if (!evening) throw new UseCaseError("EXPRESS_NOT_FOUND");
      const problem = expressTeamProblem(expressOffer(evening), input.picks, input.now);
      if (problem) throw new UseCaseError(REFUSALS[problem]);
      const outcome = await ports.teams.save(input.id, input.picks);
      if (typeof outcome === "string") throw new UseCaseError(REFUSALS[outcome]);
      return outcome;
    },
  };
}

/** An athlete of the player's team and what they bring (#2041). */
export type ExpressScoredPick = {
  event: ExpressPlayEvent;
  athlete: ExpressPlayAthlete;
  points: number;
};

/** The player's team with the points of each athlete, in the order of the events. */
export function expressScoredTeam(
  evening: ExpressPlayEvening,
  team: ExpressTeam,
): ExpressScoredPick[] {
  return evening.events.flatMap((event) => {
    const picked = team.picks.find((p) => p.eventId === event.eventId);
    const athlete = event.athletes.find((a) => a.athleteId === picked?.athleteId);
    return athlete
      ? [{ event, athlete, points: expressPlacePoints(athlete.result ?? undefined) }]
      : [];
  });
}

/**
 * The team of another player of the evening with the points of each athlete (#2041), or null when
 * it is not readable (before the lock, no league in common, or no team).
 */
export function getExpressTeamOf(ports: { teams: ExpressTeamRepository }) {
  return {
    async execute(input: {
      evening: ExpressPlayEvening;
      userId: string;
    }): Promise<ExpressScoredPick[] | null> {
      const team = await ports.teams.teamOf(input.evening.id, input.userId);
      return team ? expressScoredTeam(input.evening, team) : null;
    },
  };
}

/** How many events of the evening are still to be run: no result yet, and not cancelled. */
export function expressEventsLeft(evening: ExpressPlayEvening): number {
  return evening.events.filter((e) => !e.cancelled && e.athletes.every((a) => a.result === null))
    .length;
}

export type ExpressRankingView = {
  lines: ExpressRankedLine[];
  /** The signed-in player's line, or null when they have no team. */
  me: ExpressRankedLine | null;
  /** With `leagues`: whether the player is in a predictions league at all. */
  hasLeague: boolean;
};

/**
 * The ranking of a locked evening (#2041), for a signed-in player: points, then fewer credits
 * spent; « Mes ligues » keeps the players who share a predictions league with them.
 */
export function getExpressRanking(ports: { teams: ExpressTeamRepository }) {
  return {
    async execute(input: {
      id: string;
      userId: string;
      leagues: boolean;
    }): Promise<ExpressRankingView> {
      const [scores, hasLeague] = await Promise.all([
        ports.teams.ranking(input.id, input.leagues),
        input.leagues ? ports.teams.hasLeague() : true,
      ]);
      if (scores === null) throw new UseCaseError("EXPRESS_SIGN_IN");
      const lines = expressRanking(scores);
      return { lines, me: lines.find((l) => l.userId === input.userId) ?? null, hasLeague };
    },
  };
}

/**
 * The home line of an open evening (#2042): the evening and whether the player already has a
 * team in it. Null when no evening is open.
 */
export function getOpenExpressEvening(ports: { teams: ExpressTeamRepository }) {
  return {
    async execute(signedIn: boolean): Promise<(ExpressOpenEvening & { composed: boolean }) | null> {
      const open = await ports.teams.openEvening();
      if (!open) return null;
      const team = signedIn ? await ports.teams.myTeam(open.id) : null;
      return { ...open, composed: team !== null };
    },
  };
}
