import { validateEmail } from "@/domain/auth";
import type { Bib } from "@/domain/bib";
import { PLAYERS_PAGE, type PlayerFilter } from "@/domain/player-search";
import { sanctionReason, type SuspensionLength } from "@/domain/player-suspension";

import { UseCaseError } from "./errors";
import type { PlayerFileData } from "./player-file";

/** A player as the admin sees them in the back-office « Joueurs » (#343). */
export type AdminPlayer = {
  id: string;
  pseudo: string;
  bib: Bib;
  /** Cannot play now: for a few days, or for good. */
  suspended: boolean;
  isAdmin: boolean;
  /** ISO 8601. */
  joinedAt: string;
  club: string | null;
  /** All the points of the general ranking. */
  points: number;
  predictions: number;
  leagues: number;
  /** ISO 8601: the latest sign-in, prediction or reaction. */
  lastActiveAt: string;
  /** Reports that wait on the leagues this player created, their reactions and their pseudo. */
  reports: number;
  /** In the general ranking (#382); null for a player suspended for good or without points. */
  rank: number | null;
};

/** One page of the list (#1323) and how many players the search and filter find in all. */
export type PlayerPage = { players: AdminPlayer[]; total: number };

export type PlayerPageQuery = {
  /** Words of the pseudo, in any order, without accents or case; empty: everyone. */
  query: string;
  filter: PlayerFilter;
  offset: number;
  limit: number;
};

/** How many players each filter keeps, and the figures at the top of the page (#1323). */
export type PlayerCounts = Record<PlayerFilter, number> & {
  /** Players active in the last 7 days. */
  activeWeek: number;
  /** Reported leagues, reactions and pseudos that wait for the admin. */
  toHandle: number;
};

/** One league of a player, with their rank in it (#382). */
export type PlayerLeague = { id: string; name: string; memberCount: number; rank: number };

type Refusal = "not_admin" | "unknown";
/** The id of the line of the Historique, to undo it. */
export type Logged = { line: string };

/**
 * Port: the admin's moderation of players. Real adapter = Supabase (the database checks the
 * admin and logs each action), fake = in memory. An admin cannot be suspended or deleted.
 */
export interface PlayerModerationRepository {
  /** One page of the players, the newest first. Never the e-mail address. */
  list(query: PlayerPageQuery): Promise<PlayerPage | "not_admin">;
  /** One player, as in the list; null when there is none. */
  find(playerId: string): Promise<AdminPlayer | null | "not_admin">;
  /**
   * The id of the player with this exact address, whatever its case; null when there is none. The
   * log keeps each search, never the address. A few searches a minute at most.
   */
  findIdByEmail(email: string): Promise<string | null | "not_admin" | "too_many">;
  counts(): Promise<PlayerCounts | "not_admin">;
  /** Every player suspended for good: out of the rankings. */
  blockedIds(): Promise<string[] | "not_admin">;
  /** The leagues of a player and their rank in each. */
  leaguesOf(playerId: string): Promise<PlayerLeague[] | "not_admin">;
  /** What the file of a player adds to the list (#1324); null when there is none. */
  file(playerId: string): Promise<PlayerFileData | null | "not_admin">;
  /** One suspension at a time: the one that runs is lifted first. The player reads the reason. */
  suspend(
    playerId: string,
    length: SuspensionLength,
    reason: string,
  ): Promise<Logged | Refusal | "already_suspended">;
  liftSuspension(playerId: string): Promise<Logged | Refusal | "not_suspended">;
  /** Deletes the account as if the player did it; the log keeps the reason. */
  remove(playerId: string, reason: string): Promise<"done" | Refusal>;
  /** Closes every session of the player and removes their notification devices (#2381). */
  signOutEverywhere(playerId: string): Promise<"done" | Refusal>;
  /**
   * Replaces the pseudo by a provisional one, « Joueur_ » and digits, with a warning the player
   * reads (#2388); they cannot take the former one back. Once: it is then already replaced.
   */
  replacePseudo(playerId: string, reason: string): Promise<Logged | Refusal | "already_replaced">;
  /** The reports on the pseudo were unfounded: it stays. */
  dismissPseudoReports(playerId: string): Promise<"done" | Refusal>;
}

type Ports = { players: PlayerModerationRepository };

function check<T>(outcome: T | Refusal): asserts outcome is Exclude<T, Refusal> {
  if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
  if (outcome === "unknown") throw new UseCaseError("PLAYER_UNKNOWN");
}

/** The reason of a sanction or a deletion, required. */
function requireReason(text: string): string {
  const reason = sanctionReason(text);
  if (reason === null) throw new UseCaseError("SANCTION_REASON_INVALID");
  return reason;
}

/** One page of the back-office list (#1323): the search, the filter and the page run in the database. */
export function listAdminPlayers(ports: Ports) {
  return {
    async execute(input: Partial<PlayerPageQuery> = {}): Promise<PlayerPage> {
      const page = await ports.players.list({
        query: "",
        filter: "all",
        offset: 0,
        limit: PLAYERS_PAGE,
        ...input,
      });
      if (page === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return page;
    },
  };
}

export function countAdminPlayers(ports: Ports) {
  return {
    async execute(): Promise<PlayerCounts> {
      const counts = await ports.players.counts();
      if (counts === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return counts;
    },
  };
}

/** One player as in the list; null when they are gone. */
export function getAdminPlayer(ports: Ports) {
  return {
    async execute(input: { playerId: string }): Promise<AdminPlayer | null> {
      const player = await ports.players.find(input.playerId);
      if (player === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return player;
    },
  };
}

/**
 * Finds the player who cannot sign in any more by their whole e-mail address (#1323). An address
 * that cannot be one is refused before it is searched.
 */
export function findPlayerByEmail(ports: Ports) {
  return {
    async execute(input: { email: string }): Promise<AdminPlayer | null> {
      const email = validateEmail(input.email);
      if (!email.ok) throw new UseCaseError(email.code);
      const playerId = await ports.players.findIdByEmail(email.email);
      if (playerId === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (playerId === "too_many") throw new UseCaseError("EMAIL_SEARCH_LIMIT");
      return playerId === null ? null : getAdminPlayer(ports).execute({ playerId });
    },
  };
}

/** Suspends a player with a reason they will read (#1324); the line of the log undoes it. */
export function suspendPlayer(ports: Ports) {
  return {
    async execute(input: {
      playerId: string;
      length: SuspensionLength;
      reason: string;
    }): Promise<Logged> {
      const reason = requireReason(input.reason);
      const outcome = await ports.players.suspend(input.playerId, input.length, reason);
      if (outcome === "already_suspended") throw new UseCaseError("PLAYER_ALREADY_SUSPENDED");
      check(outcome);
      return outcome;
    },
  };
}

export function liftPlayerSuspension(ports: Ports) {
  return {
    async execute(input: { playerId: string }): Promise<Logged> {
      const outcome = await ports.players.liftSuspension(input.playerId);
      if (outcome === "not_suspended") throw new UseCaseError("PLAYER_NOT_SUSPENDED");
      check(outcome);
      return outcome;
    },
  };
}

export function deletePlayer(ports: Ports) {
  return {
    async execute(input: { playerId: string; reason: string }): Promise<void> {
      check(await ports.players.remove(input.playerId, requireReason(input.reason)));
    },
  };
}

/** The account is stolen (#2381): the player signs in again with a new link sent to their address. */
export function signPlayerOut(ports: Ports) {
  return {
    async execute(input: { playerId: string }): Promise<void> {
      check(await ports.players.signOutEverywhere(input.playerId));
    },
  };
}

/** Replaces an offensive or misleading pseudo and warns the player (#2388); undone by its line. */
export function replacePlayerPseudo(ports: Ports) {
  return {
    async execute(input: { playerId: string; reason: string }): Promise<Logged> {
      const outcome = await ports.players.replacePseudo(
        input.playerId,
        requireReason(input.reason),
      );
      if (outcome === "already_replaced") throw new UseCaseError("PSEUDO_ALREADY_REPLACED");
      check(outcome);
      return outcome;
    },
  };
}

/** « Rien à reprocher »: the reports on the pseudo no longer wait. */
export function dismissPseudoReports(ports: Ports) {
  return {
    async execute(input: { playerId: string }): Promise<void> {
      check(await ports.players.dismissPseudoReports(input.playerId));
    },
  };
}
