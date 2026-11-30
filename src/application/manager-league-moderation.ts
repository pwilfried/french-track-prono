import { isBannedName } from "@/domain/banned-names";
import type { Bib } from "@/domain/bib";
import { validateLeagueName } from "@/domain/league";

import { UseCaseError } from "./errors";

/**
 * Where a Manager league stands (#1213): its mercato not open yet, the mercato (the round under
 * way and when it closes), the season, or over.
 */
export type AdminManagerLeagueState =
  | { kind: "waiting" }
  | { kind: "mercato"; round: number; roundEndsAt: string }
  | { kind: "season" }
  | { kind: "over"; endedAt: string };

/** A Manager league as the admin sees it in the back-office. */
export type AdminManagerLeague = {
  id: string;
  name: string;
  isPublic: boolean;
  /** The creator's pseudo; null once their account is gone. */
  owner: string | null;
  /** ISO 8601. */
  createdAt: string;
  memberCount: number;
  /** Names of the league's competitions, the first one first. */
  competitions: string[];
  state: AdminManagerLeagueState;
};

/** A participant in the league's sheet, with their team and what is left of their budget. */
export type AdminManagerMember = {
  userId: string;
  pseudo: string;
  bib: Bib;
  isOwner: boolean;
  /** ISO 8601. */
  joinedAt: string;
  teamSize: number;
  budgetLeft: number;
};

/** The dates the database gives about a league, all ISO 8601 or null. */
export type ManagerLeagueDates = {
  mercatoOpenedAt: string | null;
  mercatoClosedAt: string | null;
  openRound: number | null;
  roundEndsAt: string | null;
  seasonEndedAt: string | null;
};

/** The state of a league from its dates: a mercato planned later is still waiting. */
export function managerLeagueState(dates: ManagerLeagueDates, now: Date): AdminManagerLeagueState {
  if (dates.seasonEndedAt) return { kind: "over", endedAt: dates.seasonEndedAt };
  if (dates.mercatoClosedAt) return { kind: "season" };
  if (
    !dates.mercatoOpenedAt ||
    Date.parse(dates.mercatoOpenedAt) > now.getTime() ||
    dates.openRound === null ||
    !dates.roundEndsAt
  )
    return { kind: "waiting" };
  return { kind: "mercato", round: dates.openRound, roundEndsAt: dates.roundEndsAt };
}

type Outcome = "done" | "not_admin" | "unknown";

/**
 * Port: the admin's moderation of the Manager leagues (#1213). Real adapter = Supabase (the
 * database checks the admin and logs each action), fake = in memory.
 */
export interface ManagerLeagueModerationRepository {
  /** Every Manager league, the newest first. */
  list(): Promise<AdminManagerLeague[] | "not_admin">;
  /** The participants, the earliest to join first. */
  members(leagueId: string): Promise<AdminManagerMember[] | "not_admin">;
  rename(leagueId: string, name: string): Promise<Outcome>;
  /** The creator is never removed: the admin deletes the league instead. */
  removeMember(leagueId: string, userId: string): Promise<Outcome | "owner">;
  /** Deletes a league with everything in it. */
  remove(leagueId: string): Promise<Outcome>;
}

type Ports = { manager: ManagerLeagueModerationRepository };

const check = (
  outcome: Outcome | "owner",
  unknown: "LEAGUE_NOT_FOUND" | "LEAGUE_MEMBER_UNKNOWN",
) => {
  if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
  if (outcome === "unknown") throw new UseCaseError(unknown);
  if (outcome === "owner") throw new UseCaseError("LEAGUE_OWNER_STAYS");
};

export function listAdminManagerLeagues(ports: Ports) {
  return {
    async execute(): Promise<AdminManagerLeague[]> {
      const listed = await ports.manager.list();
      if (listed === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return listed;
    },
  };
}

export function getManagerLeagueMembers(ports: Ports) {
  return {
    async execute(input: { leagueId: string }): Promise<AdminManagerMember[]> {
      const members = await ports.manager.members(input.leagueId);
      if (members === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return members;
    },
  };
}

/** The same rules as at creation: length, characters, no banned word. */
export function renameManagerLeague(ports: Ports) {
  return {
    async execute(input: { leagueId: string; name: string }): Promise<void> {
      const name = validateLeagueName(input.name);
      if (!name.ok) throw new UseCaseError(name.code);
      if (isBannedName(name.name)) throw new UseCaseError("LEAGUE_NAME_BANNED");
      check(await ports.manager.rename(input.leagueId, name.name), "LEAGUE_NOT_FOUND");
    },
  };
}

export function removeManagerMember(ports: Ports) {
  return {
    async execute(input: { leagueId: string; userId: string }): Promise<void> {
      check(
        await ports.manager.removeMember(input.leagueId, input.userId),
        "LEAGUE_MEMBER_UNKNOWN",
      );
    },
  };
}

export function deleteManagerLeague(ports: Ports) {
  return {
    async execute(input: { leagueId: string }): Promise<void> {
      check(await ports.manager.remove(input.leagueId), "LEAGUE_NOT_FOUND");
    },
  };
}
