import { isBannedName } from "@/domain/banned-names";
import type { Outfit } from "@/domain/outfit";
import { normalizeInviteCode, validateLeagueName } from "@/domain/league";
import { checkJokerCards } from "@/domain/league-joker-choice";
import { PREDICTION_JOKERS, type PredictionJoker } from "@/domain/league-jokers";
import {
  validateLeagueFamilies,
  type LeagueFamily,
  type LeagueFamilyRule,
} from "@/domain/league-families";

import { UseCaseError } from "./errors";

export type League = {
  id: string;
  name: string;
  inviteCode: string;
  ownerId: string;
  memberCount: number;
  /** The competitions whose points the league adds up. */
  competitionSlugs: string[];
  /**
   * When each competition entered the league, ISO 8601, by slug (#614): only its events locked
   * after count. A competition missing here counts every event (before #614, official league).
   */
  competitionAddedAt?: Record<string, string>;
  /** Joined in one tap without a code, up to 200 players (#277). */
  isPublic: boolean;
  /** The one official league, chosen by the admin (#1327), without a member limit (#553). */
  isOfficial?: boolean;
  /** The families it is limited to (#613); absent or empty: every event counts. */
  families?: LeagueFamilyRule[];
  /** When the admin closed it, ISO 8601 (#1201): read only, in « Ligues terminées ». */
  closedAt?: string;
};

/** A public league as listed for players who may join it. */
export type PublicLeague = {
  id: string;
  name: string;
  memberCount: number;
  competitionSlugs: string[];
  isOfficial?: boolean;
  /** The families it is limited to (#613); absent or empty: every event counts. */
  families?: LeagueFamily[];
  /** When it was created, ISO 8601: « Découvrir » can show the latest first (#662). */
  createdAt: string;
  /**
   * How many of its events are locked (#1202): above 0, it is « Déjà lancée » and a newcomer
   * only counts the next events. Absent: not known, shown as not started.
   */
  lockedEvents?: number;
};

/** A league the player left of their own accord, to come back to (#1202). */
export type LeftLeague = { id: string; name: string; leftAt: string };

export type LeagueMember = {
  userId: string;
  pseudo: string;
  outfit: Outfit;
  club?: string | null;
  /** When they joined, ISO 8601: only the events locked after count in the league (#376). */
  joinedAt?: string;
  /**
   * When they left the league, ISO 8601 (#1202): they keep their place and the points of the
   * events locked before; absent for a member present.
   */
  leftAt?: string;
  /** Gone because the creator (or the admin) removed them, not of their own accord. */
  removed?: boolean;
  /** The absences they came back from: the events locked meanwhile do not count. */
  absences?: { leftAt: string; backAt: string }[];
  /**
   * The events whose prediction they added to the league (#1068): only those count in it. The
   * real adapter always reads them; absent, every prediction counts.
   */
  countedEvents?: string[];
  /**
   * The league's competitions of the seasons the admin excluded them from (#1316): their lines
   * there do not count, and a ranking made of those competitions only leaves them out. Absent: none.
   */
  excludedFrom?: string[];
};

export type JoinOutcome =
  | { outcome: "joined"; leagueId: string }
  | { outcome: "already_member"; leagueId: string }
  | { outcome: "unknown_code" }
  | { outcome: "full" }
  /** Every event of its competitions is locked: nothing left to predict, closed (#1202). */
  | { outcome: "nothing_left" }
  /** Too many wrong codes lately: joining with a code waits an hour (#155). */
  | { outcome: "too_many" };

/**
 * What an invite code leads to, before any button (#780, #1202): a league open to the player, one
 * with nothing left to predict, one they are already in, an unknown code, or too many wrong codes
 * lately (#155).
 */
export type InviteStatus = "open" | "nothing_left" | "member" | "unknown" | "too_many";

/**
 * Port: leagues, seen by the signed-in player (each method acts as them). Real adapter = Supabase
 * (the database functions check the rules), fake = in memory.
 */
export interface LeagueRepository {
  /**
   * `families` empty or absent: a league on all events (#613). Throws COMPETITION_FINISHED for a
   * finished competition and LEAGUE_COMPETITION_REQUIRED without any (#614). `jokers`: the 5
   * chosen by the creator of a private league (#2043), or every active one when fewer are left
   * (#2549); absent, « Classique » or every active one when 5 or fewer are left; a public league
   * gets the cards of its fixed set the admin left on (#2389). Throws LEAGUE_JOKERS_INVALID
   * otherwise (or for a joker the admin turned off).
   */
  create(
    name: string,
    competitionSlugs: string[],
    isPublic: boolean,
    families?: LeagueFamily[],
    jokers?: readonly PredictionJoker[],
  ): Promise<League>;
  join(code: string): Promise<JoinOutcome>;
  /** The leagues the player is a member of. */
  listMine(): Promise<League[]>;
  /**
   * Null when the league does not exist or the player is not a member. The members gone are
   * listed too, with `leftAt` (#1202): they keep their place in the ranking.
   */
  members(leagueId: string): Promise<LeagueMember[] | null>;
  /**
   * The member leaves; their row stays, with their points (#1202). "official": the player who
   * created the official league stays, since leaving it alone would delete it (#2673).
   */
  leave(leagueId: string): Promise<"left" | "must_hand_over" | "official">;
  /** The creator removes a member present, never themself (#1202): the points stay. */
  removeMember(
    leagueId: string,
    userId: string,
  ): Promise<"removed" | "not_owner" | "unknown_member" | "owner">;
  /** The creator changes the invite code: the old one no longer lets anyone in (#1202). */
  changeCode(
    leagueId: string,
  ): Promise<{ outcome: "changed"; code: string } | { outcome: "not_owner" }>;
  /**
   * The admin closes a predictions league (#1201): its ranking is frozen and it becomes read only.
   * "in_progress": an event of the league is locked and not scored yet.
   */
  closeLeague(leagueId: string): Promise<"closed" | "not_owner" | "in_progress">;
  /** The admin reopens a closed league, or relaunches it for the next season (#1201). */
  reopenLeague(leagueId: string): Promise<"reopened" | "not_owner">;
  /** The leagues the player left of their own accord (#1202). */
  listLeft(): Promise<LeftLeague[]>;
  /**
   * Comes back to a league left of their own accord, without the code; "unknown_code" when the
   * player did not leave it (or was removed: they come back with the code).
   */
  rejoin(leagueId: string): Promise<JoinOutcome>;
  handOver(leagueId: string, newOwnerId: string): Promise<"done" | "not_owner" | "unknown_member">;
  /** Adds a competition not finished yet to a league; only its creator may (#614). */
  addCompetition(
    leagueId: string,
    competitionSlug: string,
  ): Promise<"added" | "not_owner" | "unknown" | "finished">;
  /**
   * Adds a family to a league limited to families; only its creator may, and none is ever removed
   * (#613). Adding a family it already has changes nothing.
   */
  addFamily(leagueId: string, family: LeagueFamily): Promise<"added" | "not_owner" | "all_events">;
  /** Every public league. */
  listPublic(): Promise<PublicLeague[]>;
  /** Joins a public league without its code; "unknown_code" when it is not a public league. */
  joinPublic(leagueId: string): Promise<JoinOutcome>;
  /** What the invite code leads to; an unknown code counts as a wrong one, like `join`. */
  inviteStatus(code: string): Promise<InviteStatus>;
  /**
   * The jokers of the league behind a code, in the order of the catalogue, before joining it
   * (#2043): never its name nor its players. Null for an unknown code (counted as a wrong one, like
   * `join`) or after too many wrong codes.
   */
  inviteJokers(code: string): Promise<PredictionJoker[] | null>;
  /** Reports a public league to the admin (once per player). */
  report(leagueId: string): Promise<"reported" | "unknown" | "too_many">;
}

type Ports = { leagues: LeagueRepository };

export function createLeague(ports: Ports) {
  return {
    async execute(input: {
      name: string;
      competitionSlugs: string[];
      isPublic?: boolean;
      /** None: « Toutes les épreuves » (#613). */
      families?: string[];
      /** The 5 jokers of a private league (#2043); none: « Classique ». Ignored for a public one. */
      jokers?: string[];
    }): Promise<League> {
      const name = validateLeagueName(input.name);
      if (!name.ok) throw new UseCaseError(name.code);
      const families = validateLeagueFamilies(input.families ?? []);
      if (!families.ok) throw new UseCaseError(families.code);
      const isPublic = input.isPublic ?? false;
      // Everyone sees a public league: its name is moderated (#277).
      if (isPublic && isBannedName(name.name)) throw new UseCaseError("LEAGUE_NAME_BANNED");
      // At least one competition, not finished (decision of the owner, 12 Nov 2026, #614): the
      // repository checks that none is finished.
      const competitionSlugs = [...new Set(input.competitionSlugs)];
      if (competitionSlugs.length === 0) throw new UseCaseError("LEAGUE_COMPETITION_REQUIRED");
      // The database picks the cards of a public league (its fixed set the admin left on, #2389),
      // and of a private one whose creator chose none (« Classique », or all when few are left).
      if (isPublic || !input.jokers) {
        return ports.leagues.create(name.name, competitionSlugs, isPublic, families.families);
      }
      const jokers = checkJokerCards(input.jokers, PREDICTION_JOKERS);
      if (!jokers.ok) throw new UseCaseError(jokers.code);
      return ports.leagues.create(
        name.name,
        competitionSlugs,
        isPublic,
        families.families,
        jokers.jokers,
      );
    },
  };
}

export function joinLeague(ports: Ports) {
  return {
    async execute(input: { code: string }): Promise<string> {
      const code = normalizeInviteCode(input.code);
      if (!code) throw new UseCaseError("LEAGUE_CODE_UNKNOWN");
      const joined = await ports.leagues.join(code);
      if (joined.outcome === "unknown_code") throw new UseCaseError("LEAGUE_CODE_UNKNOWN");
      if (joined.outcome === "full") throw new UseCaseError("LEAGUE_FULL");
      if (joined.outcome === "nothing_left") throw new UseCaseError("LEAGUE_NOTHING_LEFT");
      if (joined.outcome === "too_many") throw new UseCaseError("LEAGUE_TOO_MANY_ATTEMPTS");
      if (joined.outcome === "already_member") throw new UseCaseError("ALREADY_MEMBER");
      return joined.leagueId;
    },
  };
}

/** What the invite page shows before any button: a league with nothing left to predict is closed. */
export function leagueInvite(ports: Ports) {
  return {
    async execute(input: { code: string }): Promise<InviteStatus> {
      const code = normalizeInviteCode(input.code);
      if (!code) return "unknown";
      return ports.leagues.inviteStatus(code);
    },
  };
}

/**
 * The jokers of the league behind a code, shown before « Rejoindre la ligue » (#2043); null when
 * the code leads nowhere.
 */
export function leagueInviteJokers(ports: Ports) {
  return {
    async execute(input: { code: string }): Promise<PredictionJoker[] | null> {
      const code = normalizeInviteCode(input.code);
      if (!code) return null;
      return ports.leagues.inviteJokers(code);
    },
  };
}

export function listMyLeagues(ports: Ports) {
  return {
    async execute(): Promise<League[]> {
      const leagues = await ports.leagues.listMine();
      return [...leagues].sort((a, b) =>
        a.name.localeCompare(b.name, "fr", { sensitivity: "base" }),
      );
    },
  };
}

/**
 * The player's leagues, or "error" when they cannot be read (#1882): « no league » and « leagues
 * unreadable » must not look the same, or a page calls the player's predictions free.
 */
export async function readMyLeagues(ports: Ports): Promise<League[] | "error"> {
  try {
    return await listMyLeagues(ports).execute();
  } catch (error) {
    if (error instanceof UseCaseError) return "error";
    throw error;
  }
}

export function getLeague(ports: Ports) {
  return {
    async execute(input: {
      leagueId: string;
    }): Promise<{ league: League; members: LeagueMember[] }> {
      const [mine, members] = await Promise.all([
        ports.leagues.listMine(),
        ports.leagues.members(input.leagueId),
      ]);
      const league = mine.find((l) => l.id === input.leagueId);
      if (!league || !members) throw new UseCaseError("LEAGUE_NOT_FOUND");
      return { league, members };
    },
  };
}

/**
 * In which of my leagues each of my podiums counts (#1447): the league counts the competition and
 * I added the podium to it (#1068). By event id; a podium counted nowhere is left out.
 */
export function listPredictionLeagues(ports: Ports) {
  return {
    async execute(input: {
      userId: string;
      events: { id: string; competitionSlug: string }[];
    }): Promise<Record<string, string[]>> {
      if (input.events.length === 0) return {};
      const slugs = new Set(input.events.map((e) => e.competitionSlug));
      const mine = (await ports.leagues.listMine()).filter((l) =>
        l.competitionSlugs.some((slug) => slugs.has(slug)),
      );
      const counted = await Promise.all(
        mine.map(async (league) => {
          const me = (await ports.leagues.members(league.id))?.find(
            (m) => m.userId === input.userId,
          );
          return { league, me };
        }),
      );
      const where: Record<string, string[]> = {};
      for (const event of input.events) {
        const ids = counted
          .filter(
            ({ league, me }) =>
              me !== undefined &&
              !me.leftAt &&
              league.competitionSlugs.includes(event.competitionSlug) &&
              (!me.countedEvents || me.countedEvents.includes(event.id)),
          )
          .map(({ league }) => league.id);
        if (ids.length > 0) where[event.id] = ids;
      }
      return where;
    },
  };
}

export function leaveLeague(ports: Ports) {
  return {
    async execute(input: { leagueId: string }): Promise<void> {
      const outcome = await ports.leagues.leave(input.leagueId);
      if (outcome === "must_hand_over") throw new UseCaseError("LEAGUE_OWNER_MUST_HAND_OVER");
      if (outcome === "official") throw new UseCaseError("LEAGUE_OFFICIAL");
    },
  };
}

/** The creator removes a member (#1202): their points and place stay, a place frees up. */
export function removeLeagueMember(ports: Ports) {
  return {
    async execute(input: { leagueId: string; userId: string }): Promise<void> {
      const outcome = await ports.leagues.removeMember(input.leagueId, input.userId);
      if (outcome === "not_owner") throw new UseCaseError("NOT_LEAGUE_OWNER");
      if (outcome === "unknown_member") throw new UseCaseError("LEAGUE_MEMBER_UNKNOWN");
      if (outcome === "owner") throw new UseCaseError("LEAGUE_OWNER_MUST_HAND_OVER");
    },
  };
}

/** The creator changes the invite code (#1202); returns the new one. */
export function changeLeagueCode(ports: Ports) {
  return {
    async execute(input: { leagueId: string }): Promise<string> {
      const changed = await ports.leagues.changeCode(input.leagueId);
      if (changed.outcome === "not_owner") throw new UseCaseError("NOT_LEAGUE_OWNER");
      return changed.code;
    },
  };
}

/** The admin closes a predictions league (#1201); refused while an event is in progress. */
export function closeLeague(ports: Ports) {
  return {
    async execute(input: { leagueId: string }): Promise<void> {
      const outcome = await ports.leagues.closeLeague(input.leagueId);
      if (outcome === "not_owner") throw new UseCaseError("NOT_LEAGUE_OWNER");
      if (outcome === "in_progress") throw new UseCaseError("LEAGUE_IN_PROGRESS");
    },
  };
}

/** The admin reopens a closed league, or relaunches it for the next season (#1201). */
export function reopenLeague(ports: Ports) {
  return {
    async execute(input: { leagueId: string }): Promise<void> {
      const outcome = await ports.leagues.reopenLeague(input.leagueId);
      if (outcome === "not_owner") throw new UseCaseError("NOT_LEAGUE_OWNER");
    },
  };
}

/** The leagues the player left of their own accord, the latest first (#1202). */
export function listLeftLeagues(ports: Ports) {
  return {
    async execute(): Promise<LeftLeague[]> {
      const left = await ports.leagues.listLeft();
      return [...left].sort((a, b) => b.leftAt.localeCompare(a.leftAt));
    },
  };
}

/** Comes back to a league left of their own accord (#1202): the same rules as joining. */
export function rejoinLeague(ports: Ports) {
  return {
    async execute(input: { leagueId: string }): Promise<string> {
      const joined = await ports.leagues.rejoin(input.leagueId);
      if (joined.outcome === "unknown_code") throw new UseCaseError("LEAGUE_NOT_FOUND");
      if (joined.outcome === "full") throw new UseCaseError("LEAGUE_FULL");
      if (joined.outcome === "nothing_left") throw new UseCaseError("LEAGUE_NOTHING_LEFT");
      if (joined.outcome === "too_many") throw new UseCaseError("LEAGUE_TOO_MANY_ATTEMPTS");
      return joined.leagueId;
    },
  };
}

export function handOverLeague(ports: Ports) {
  return {
    async execute(input: { leagueId: string; newOwnerId: string }): Promise<void> {
      const outcome = await ports.leagues.handOver(input.leagueId, input.newOwnerId);
      if (outcome === "not_owner") throw new UseCaseError("NOT_LEAGUE_OWNER");
      if (outcome === "unknown_member") throw new UseCaseError("LEAGUE_MEMBER_UNKNOWN");
    },
  };
}

export function addLeagueCompetition(ports: Ports) {
  return {
    async execute(input: { leagueId: string; competitionSlug: string }): Promise<void> {
      const outcome = await ports.leagues.addCompetition(input.leagueId, input.competitionSlug);
      if (outcome === "not_owner") throw new UseCaseError("NOT_LEAGUE_OWNER");
      if (outcome === "unknown") throw new UseCaseError("COMPETITION_NOT_FOUND");
      if (outcome === "finished") throw new UseCaseError("COMPETITION_FINISHED");
    },
  };
}

/**
 * The creator adds a family to a league limited to families (#613): it counts from now on, only
 * for the events not started yet; a family is never removed.
 */
export function addLeagueFamily(ports: Ports) {
  return {
    async execute(input: { leagueId: string; family: string }): Promise<void> {
      const families = validateLeagueFamilies([input.family]);
      if (!families.ok || families.families.length !== 1) {
        throw new UseCaseError("LEAGUE_FAMILY_INVALID");
      }
      const outcome = await ports.leagues.addFamily(input.leagueId, families.families[0]!);
      if (outcome === "not_owner") throw new UseCaseError("NOT_LEAGUE_OWNER");
      if (outcome === "all_events") throw new UseCaseError("LEAGUE_ALL_EVENTS");
    },
  };
}

/** The public leagues the player is not in yet, the biggest first. */
export function listPublicLeagues(ports: Ports) {
  return {
    async execute(): Promise<PublicLeague[]> {
      const [all, mine] = await Promise.all([ports.leagues.listPublic(), ports.leagues.listMine()]);
      const joined = new Set(mine.map((l) => l.id));
      return all
        .filter((l) => !joined.has(l.id))
        .sort(
          (a, b) =>
            b.memberCount - a.memberCount ||
            a.name.localeCompare(b.name, "fr", { sensitivity: "base" }),
        );
    },
  };
}

/** Joins a public league in one tap; a player already in it is simply taken to it. */
export function joinPublicLeague(ports: Ports) {
  return {
    async execute(input: { leagueId: string }): Promise<string> {
      const joined = await ports.leagues.joinPublic(input.leagueId);
      if (joined.outcome === "unknown_code") throw new UseCaseError("LEAGUE_NOT_FOUND");
      if (joined.outcome === "full") throw new UseCaseError("LEAGUE_FULL");
      if (joined.outcome === "nothing_left") throw new UseCaseError("LEAGUE_NOTHING_LEFT");
      if (joined.outcome === "too_many") throw new UseCaseError("LEAGUE_TOO_MANY_ATTEMPTS");
      return joined.leagueId;
    },
  };
}

/** Reports a public league to the admin (#321); reporting twice changes nothing; 20 a day (#913). */
export function reportLeague(ports: Ports) {
  return {
    async execute(input: { leagueId: string }): Promise<void> {
      const outcome = await ports.leagues.report(input.leagueId);
      if (outcome === "unknown") throw new UseCaseError("LEAGUE_NOT_FOUND");
      if (outcome === "too_many") throw new UseCaseError("REPORT_LIMIT");
    },
  };
}
