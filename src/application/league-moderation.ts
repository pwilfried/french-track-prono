import { isBannedName } from "@/domain/banned-names";
import type { Outfit } from "@/domain/outfit";
import { validateLeagueName } from "@/domain/league";
import { leagueHeirs, type LeagueActivity } from "@/domain/league-heir";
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
  /** Its admin did nothing for 30 days (#1326); never for the official league. */
  ownerIdle: boolean;
  /** The one official league (#553, #1327). */
  isOfficial: boolean;
};

/** A member in the league's file: their points in that league, their rank, what they did lately. */
export type AdminLeagueMember = LeagueActivity & {
  userId: string;
  pseudo: string;
  outfit: Outfit;
  isOwner: boolean;
  points: number;
  /** Null for a member excluded from the ranking (#1316). */
  rank: number | null;
};

/** The league itself, at the top of its file (#1326). */
type LeagueAbout = Pick<
  AdminLeague,
  "name" | "isPublic" | "isOfficial" | "createdAt" | "competitions"
> & {
  closed: boolean;
  /** How many players reported it and still wait. */
  reports: number;
  /** How many jokers it plays with. */
  jokers: number;
};

/** What the database says of a league besides its ranking; `activity`: of the members present. */
export type AdminLeagueProfile = LeagueAbout & {
  ownerId: string;
  activity: (LeagueActivity & { userId: string })[];
};

export type LeagueFile = LeagueAbout & {
  members: AdminLeagueMember[];
  /** Null while its admin is active. `heirs`: who can take over, the most active first. */
  handover: { admin: AdminLeagueMember; heirs: AdminLeagueMember[] } | null;
};

/** What the ranking of a league is made of: the scores aside, all it takes to compute it. */
export type AdminLeagueCounting = Omit<LeagueScope, "leagueId"> & {
  competitionSlugs: string[];
  /** The members, those gone too: they keep their place in the ranking (#1202). */
  members: LeagueMember[];
  plays: LeagueJokerPlay[];
};

/** The change of the official league: `former`, the league that lost the status to this one. */
export type OfficialChange = { line: string; former: string | null };

/**
 * Port: the moderation of public leagues, by the admin. Real adapter = Supabase (the database
 * checks the admin and logs each action), fake = in memory.
 */
export interface LeagueModerationRepository {
  /** Every league, the newest first, with its reports. */
  list(): Promise<AdminLeague[] | "not_admin">;
  /** What the league counts and for whom. */
  counting(leagueId: string): Promise<AdminLeagueCounting | "not_admin" | "unknown">;
  profile(leagueId: string): Promise<AdminLeagueProfile | "not_admin" | "unknown">;
  /** "has_admin": its admin is active, or it is the official league; "refused": this member is
   * suspended or inactive. */
  setAdmin(
    leagueId: string,
    userId: string,
  ): Promise<{ line: string } | "not_admin" | "unknown" | "has_admin" | "refused">;
  /** Makes it the only official league, or takes the status away. "unchanged": already so;
   * "refused": a private or closed league. */
  setOfficial(
    leagueId: string,
    official: boolean,
  ): Promise<OfficialChange | "unchanged" | "not_admin" | "unknown" | "refused">;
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
 * The file of a league (#1326): its members present with their points and rank, in the order of the
 * ranking its page opens on, made by the same code (#1311), so « Chrono », « Miroir » and
 * « Sabotage » count here too; a member excluded from it comes last, without a rank. Then who can
 * take the league over, when its admin is inactive.
 */
export function getLeagueFile(ports: Ports & { ranking: RankingRepository }) {
  return {
    async execute(input: {
      leagueId: string;
      /** The competitions of the game, to find the season shown. */
      competitions: { slug: string; endsOn: string; withResults: number }[];
      /** The competition day, YYYY-MM-DD. */
      today: string;
      cutover: SeasonCutover;
    }): Promise<LeagueFile> {
      const [profile, league] = await Promise.all([
        ports.moderation.profile(input.leagueId),
        ports.moderation.counting(input.leagueId),
      ]);
      if (profile === "not_admin" || league === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (profile === "unknown" || league === "unknown") throw new UseCaseError("LEAGUE_NOT_FOUND");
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
      const { ownerId, activity, ...about } = profile;
      const place = new Map(rows.map((row, index) => [row.userId, { ...row, index }]));
      const indexOf = (m: AdminLeagueMember) => place.get(m.userId)?.index ?? rows.length;
      const members = league.members
        .flatMap((m) => {
          // A member who came or left between the two reads is left out.
          const lately = activity.find((a) => a.userId === m.userId);
          if (m.leftAt || !lately) return [];
          return {
            ...lately,
            pseudo: m.pseudo,
            outfit: m.outfit,
            isOwner: m.userId === ownerId,
            points: place.get(m.userId)?.points ?? 0,
            rank: place.get(m.userId)?.rank ?? null,
          };
        })
        .sort((a, b) => indexOf(a) - indexOf(b));
      const admin = members.find((m) => m.isOwner);
      return {
        ...about,
        members,
        handover:
          admin?.idle && !about.isOfficial ? { admin, heirs: leagueHeirs(members, ownerId) } : null,
      };
    },
  };
}

/** Gives a league whose admin is inactive to one of its members (#1326). */
export function setLeagueAdmin(ports: Ports) {
  return {
    /** The line of the Historique, for « Annuler ». */
    async execute(input: { leagueId: string; userId: string }): Promise<{ line: string }> {
      const outcome = await ports.moderation.setAdmin(input.leagueId, input.userId);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("LEAGUE_MEMBER_UNKNOWN");
      if (outcome === "has_admin") throw new UseCaseError("LEAGUE_ADMIN_ACTIVE");
      if (outcome === "refused") throw new UseCaseError("LEAGUE_HEIR_REFUSED");
      return outcome;
    },
  };
}

/** Makes a public league the official one, the former one losing the status, or stops it (#1327). */
export function setOfficialLeague(ports: Ports) {
  return {
    /** The change, for « Annuler »; null when the league was already so (a second tap). */
    async execute(input: { leagueId: string; official: boolean }): Promise<OfficialChange | null> {
      const outcome = await ports.moderation.setOfficial(input.leagueId, input.official);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("LEAGUE_NOT_FOUND");
      if (outcome === "refused") throw new UseCaseError("LEAGUE_OFFICIAL_REFUSED");
      return outcome === "unchanged" ? null : outcome;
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
