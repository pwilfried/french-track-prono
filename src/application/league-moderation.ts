import { isBannedName } from "@/domain/banned-names";
import type { Bib } from "@/domain/bib";
import { validateLeagueName } from "@/domain/league";
import { leagueSlugsOfSeason, openingLeagueSeason } from "@/domain/league-season";
import type { SeasonCutover } from "@/domain/season";

import { UseCaseError } from "./errors";
import type { LeagueJokerPlay } from "./league-jokers";
import type { LeagueMember } from "./leagues";
import { getLeagueRanking, type LeagueScope, type RankingRepository } from "./rankings";

/** A league as the admin sees it in the back-office (#321, #383). */
export type AdminLeague = {
  id: string;
  name: string;
  isPublic: boolean;
  /** The creator's pseudo; null once their account is gone. */
  owner: string | null;
  /** ISO 8601. */
  createdAt: string;
  memberCount: number;
  reportCount: number;
  /** Names of the league's competitions, the first one first. */
  competitions: string[];
};

/** A member in the league's sheet, with their points in that league and their rank. */
export type AdminLeagueMember = {
  userId: string;
  pseudo: string;
  bib: Bib;
  isOwner: boolean;
  points: number;
  /** Null for a member excluded from the ranking (#1316). */
  rank: number | null;
};

/** What the ranking of a league is made of: the scores aside, all it takes to compute it. */
export type AdminLeagueCounting = Omit<LeagueScope, "leagueId"> & {
  ownerId: string | null;
  competitionSlugs: string[];
  /** The members, those gone too: they keep their place in the ranking (#1202). */
  members: LeagueMember[];
  plays: LeagueJokerPlay[];
};

/**
 * Port: the moderation of public leagues, by the admin. Real adapter = Supabase (the database
 * checks the admin and logs each action), fake = in memory.
 */
export interface LeagueModerationRepository {
  /** Every league, the newest first, with its reports. */
  list(): Promise<AdminLeague[] | "not_admin">;
  /** What the league counts and for whom. */
  counting(leagueId: string): Promise<AdminLeagueCounting | "not_admin" | "unknown">;
  /** The reports were unfounded: clears them. */
  dismissReports(leagueId: string): Promise<"done" | "not_admin" | "unknown">;
  /** The owner is never removed: they hand over, or the admin deletes the league. */
  removeMember(
    leagueId: string,
    userId: string,
  ): Promise<"done" | "not_admin" | "unknown" | "owner">;
  /** Renames a league and clears its reports. */
  rename(leagueId: string, name: string): Promise<"done" | "not_admin" | "unknown">;
  /** Deletes a league with its members. */
  remove(leagueId: string): Promise<"done" | "not_admin" | "unknown">;
}

type Ports = { moderation: LeagueModerationRepository };

export function listAdminLeagues(ports: Ports) {
  return {
    async execute(): Promise<AdminLeague[]> {
      const listed = await ports.moderation.list();
      if (listed === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return listed;
    },
  };
}

/**
 * The members present in a league with their points and rank: the ranking its page opens on, made
 * by the same code (#1311), so « Chrono », « Miroir » and « Sabotage » count here too. A member
 * excluded from it comes last, without a rank.
 */
export function getLeagueMembers(ports: Ports & { ranking: RankingRepository }) {
  return {
    async execute(input: {
      leagueId: string;
      /** The competitions of the game, to find the season shown. */
      competitions: { slug: string; endsOn: string; withResults: number }[];
      /** The competition day, YYYY-MM-DD. */
      today: string;
      cutover: SeasonCutover;
    }): Promise<AdminLeagueMember[]> {
      const league = await ports.moderation.counting(input.leagueId);
      if (league === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (league === "unknown") throw new UseCaseError("LEAGUE_NOT_FOUND");
      const counted = input.competitions.filter((c) => league.competitionSlugs.includes(c.slug));
      const season = openingLeagueSeason(counted, input.today, input.cutover);
      const rows = await getLeagueRanking({
        ranking: ports.ranking,
        leagues: { members: async () => league.members },
        jokers: { plays: async () => league.plays },
      }).execute({
        ...league,
        leagueId: input.leagueId,
        competitionSlugs: leagueSlugsOfSeason(league, counted, season, input.cutover),
      });
      const place = new Map(rows.map((row, index) => [row.userId, { ...row, index }]));
      const indexOf = (m: AdminLeagueMember) => place.get(m.userId)?.index ?? rows.length;
      return league.members
        .filter((m) => !m.leftAt)
        .map((m) => ({
          userId: m.userId,
          pseudo: m.pseudo,
          bib: m.bib,
          isOwner: m.userId === league.ownerId,
          points: place.get(m.userId)?.points ?? 0,
          rank: place.get(m.userId)?.rank ?? null,
        }))
        .sort((a, b) => indexOf(a) - indexOf(b));
    },
  };
}

export function dismissLeagueReports(ports: Ports) {
  return {
    async execute(input: { leagueId: string }): Promise<void> {
      const outcome = await ports.moderation.dismissReports(input.leagueId);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("LEAGUE_NOT_FOUND");
    },
  };
}

export function removeLeagueMember(ports: Ports) {
  return {
    async execute(input: { leagueId: string; userId: string }): Promise<void> {
      const outcome = await ports.moderation.removeMember(input.leagueId, input.userId);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("LEAGUE_MEMBER_UNKNOWN");
      if (outcome === "owner") throw new UseCaseError("LEAGUE_OWNER_STAYS");
    },
  };
}

export function renameReportedLeague(ports: Ports) {
  return {
    async execute(input: { leagueId: string; name: string }): Promise<void> {
      const name = validateLeagueName(input.name);
      if (!name.ok) throw new UseCaseError(name.code);
      if (isBannedName(name.name)) throw new UseCaseError("LEAGUE_NAME_BANNED");
      const outcome = await ports.moderation.rename(input.leagueId, name.name);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("LEAGUE_NOT_FOUND");
    },
  };
}

export function deleteReportedLeague(ports: Ports) {
  return {
    async execute(input: { leagueId: string }): Promise<void> {
      const outcome = await ports.moderation.remove(input.leagueId);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("LEAGUE_NOT_FOUND");
    },
  };
}
