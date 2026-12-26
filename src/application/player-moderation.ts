import { validateEmail } from "@/domain/auth";
import type { Bib } from "@/domain/bib";
import { PLAYERS_PAGE, type PlayerFilter } from "@/domain/player-search";
import { validatePseudo } from "@/domain/profile";

import { UseCaseError } from "./errors";

/** A player as the admin sees them in the back-office « Joueurs » (#343). */
export type AdminPlayer = {
  id: string;
  pseudo: string;
  bib: Bib;
  blocked: boolean;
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
  /** Reports that wait on the leagues this player created and on their reactions. */
  reports: number;
  /** In the general ranking (#382); null for a blocked player or one without points. */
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
  /** Reported leagues and reactions that wait for the admin. */
  toHandle: number;
};

/** One league of a player, with their rank in it (#382). */
export type PlayerLeague = { id: string; name: string; memberCount: number; rank: number };

/**
 * Port: the admin's moderation of players. Real adapter = Supabase (the database checks the
 * admin and logs each action), fake = in memory. An admin cannot be blocked or deleted.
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
  /** Every blocked player. */
  blockedIds(): Promise<string[] | "not_admin">;
  /** The leagues of a player and their rank in each. */
  leaguesOf(playerId: string): Promise<PlayerLeague[] | "not_admin">;
  setBlocked(playerId: string, blocked: boolean): Promise<"done" | "not_admin" | "unknown">;
  /** Deletes the account as if the player did it. */
  remove(playerId: string): Promise<"done" | "not_admin" | "unknown">;
  /** Closes every session of the player and removes their notification devices (#2381). */
  signOutEverywhere(playerId: string): Promise<"done" | "not_admin" | "unknown">;
  /** Gives the player a new pseudo; they are told once in the app (#1213). */
  rename(
    playerId: string,
    pseudo: string,
  ): Promise<"done" | "not_admin" | "unknown" | "pseudo_taken">;
}

type Ports = { players: PlayerModerationRepository };

const check = (outcome: "done" | "not_admin" | "unknown") => {
  if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
  if (outcome === "unknown") throw new UseCaseError("PLAYER_UNKNOWN");
};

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

/** One player as in the list, read again after an action on them; null when they are gone. */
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

export function getPlayerLeagues(ports: Ports) {
  return {
    async execute(input: { playerId: string }): Promise<PlayerLeague[]> {
      const leagues = await ports.players.leaguesOf(input.playerId);
      if (leagues === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return leagues;
    },
  };
}

export function setPlayerBlocked(ports: Ports) {
  return {
    async execute(input: { playerId: string; blocked: boolean }): Promise<void> {
      check(await ports.players.setBlocked(input.playerId, input.blocked));
    },
  };
}

export function deletePlayer(ports: Ports) {
  return {
    async execute(input: { playerId: string }): Promise<void> {
      check(await ports.players.remove(input.playerId));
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

/** Replaces an offensive pseudo (#1213), with the rules of the sign-up, uniqueness included. */
export function renamePlayer(ports: Ports) {
  return {
    async execute(input: { playerId: string; pseudo: string }): Promise<void> {
      const pseudo = validatePseudo(input.pseudo);
      if (!pseudo.ok) throw new UseCaseError(pseudo.code);
      const outcome = await ports.players.rename(input.playerId, pseudo.pseudo);
      if (outcome === "pseudo_taken") throw new UseCaseError("PSEUDO_TAKEN");
      check(outcome);
    },
  };
}
