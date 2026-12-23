import { validateClubName } from "@/domain/player-details";

import { UseCaseError } from "./errors";

/** A club as the admin sees it in the back-office « Clubs » (#366). */
export type AdminClub = {
  id: string;
  name: string;
  city: string;
  department: string;
  source: "import" | "player" | "admin";
  validated: boolean;
  playerCount: number;
  /** ISO 8601: when the club was imported or typed. */
  createdAt: string;
};

/** A merge made into a club, as the club file lists it (#2054). */
export type ClubMerge = {
  /** The line of the admin log. */
  id: string;
  /** The name of the club that was merged in. */
  name: string;
  players: number;
  /** ISO 8601. */
  at: string;
};

export type ClubFields = { name: string; city: string; department: string };

/**
 * Port: the admin's management of clubs. Real adapter = Supabase (the database checks the admin
 * and logs each action), fake = in memory.
 */
export interface ClubAdminRepository {
  /**
   * Clubs whose name or town contains the query, those to validate first; 50 unless `limit`,
   * every one of them with "all" (#508).
   */
  list(
    query: string,
    pendingOnly: boolean,
    limit?: number | "all",
  ): Promise<AdminClub[] | "not_admin">;
  /** Creates (id null) or edits a club; returns its id. */
  save(id: string | null, club: ClubFields): Promise<string | "not_admin" | "unknown" | "banned">;
  validate(id: string): Promise<"done" | "not_admin" | "unknown">;
  /** Deletes a club; its players simply have no club any more. */
  remove(id: string): Promise<"done" | "not_admin" | "unknown">;
  /** Moves the players of `fromId` to `intoId` (they get a notice), then deletes `fromId`. */
  merge(fromId: string, intoId: string): Promise<number | "not_admin" | "unknown" | "same">;
  /** The merges made into a club that nobody undid, newest first (#2054). */
  merges(clubId: string): Promise<ClubMerge[] | "not_admin">;
  /**
   * Undoes the last validation or merge of this club (#2054): "changed" when something happened
   * since (a player moved on, the club kept is gone), "unknown" when nothing is left to undo.
   */
  undo(clubId: string): Promise<"done" | "not_admin" | "unknown" | "changed">;
}

type Ports = { clubs: ClubAdminRepository };

const check = (outcome: string) => {
  if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
  if (outcome === "unknown") throw new UseCaseError("CLUB_UNKNOWN");
  if (outcome === "banned") throw new UseCaseError("CLUB_NAME_BANNED");
  if (outcome === "same") throw new UseCaseError("CLUB_MERGE_SAME");
};

export function listAdminClubs(ports: Ports) {
  return {
    async execute(input: {
      query: string;
      pendingOnly: boolean;
      /** Every club, for the back-office list (#381). */
      all?: boolean;
    }): Promise<AdminClub[]> {
      const clubs = await ports.clubs.list(
        input.query.trim().slice(0, 80),
        input.pendingOnly,
        input.all ? "all" : undefined,
      );
      if (clubs === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return clubs;
    },
  };
}

export function saveClub(ports: Ports) {
  return {
    async execute(input: { id: string | null } & ClubFields): Promise<string> {
      const name = validateClubName(input.name);
      if (!name.ok) throw new UseCaseError(name.code);
      const city = input.city.replace(/\s+/g, " ").trim();
      if (city.length > 80) throw new UseCaseError("CLUB_NAME_INVALID");
      const outcome = await ports.clubs.save(input.id || null, {
        name: name.name,
        city,
        department: input.department.trim().slice(0, 3),
      });
      check(outcome);
      return outcome;
    },
  };
}

export function validateClub(ports: Ports) {
  return {
    async execute(input: { id: string }): Promise<void> {
      check(await ports.clubs.validate(input.id));
    },
  };
}

export function deleteClub(ports: Ports) {
  return {
    async execute(input: { id: string }): Promise<void> {
      check(await ports.clubs.remove(input.id));
    },
  };
}

/** Merges a duplicate into the right club (#381); returns how many players moved. */
export function mergeClub(ports: Ports) {
  return {
    async execute(input: { fromId: string; intoId: string }): Promise<number> {
      if (input.fromId === input.intoId) throw new UseCaseError("CLUB_MERGE_SAME");
      const outcome = await ports.clubs.merge(input.fromId, input.intoId);
      if (typeof outcome === "number") return outcome;
      check(outcome);
      throw new UseCaseError("CLUB_UNKNOWN");
    },
  };
}

/** The merges made into a club, for its file (#2054). */
export function listClubMerges(ports: Ports) {
  return {
    async execute(input: { clubId: string }): Promise<ClubMerge[]> {
      const merges = await ports.clubs.merges(input.clubId);
      if (merges === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return merges;
    },
  };
}

/** Undoes the last validation or merge of a club (#2054); the undo is a line of the log. */
export function undoClubChange(ports: Ports) {
  return {
    async execute(input: { clubId: string }): Promise<void> {
      const outcome = await ports.clubs.undo(input.clubId);
      if (outcome === "changed") throw new UseCaseError("CLUB_UNDO_CHANGED");
      check(outcome);
    },
  };
}
