import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { LeagueModerationRepository, OfficialChange } from "@/application/league-moderation";
import { bibOf } from "@/domain/bib";

import { leagueOf, type LeagueRow } from "./league-moment-repository";
import { readAll } from "./read-all";

/** What a league counts, as admin_league_counting gives it. */
type CountingRow = Omit<LeagueRow, "members"> & {
  members: (NonNullable<LeagueRow["members"]>[number] & {
    pseudo: string;
    bib_number: number;
    bib_color: string;
  })[];
  excluded: { user_id: string; competition_slug: string }[];
};

const fail = (): never => {
  throw new UseCaseError("LEAGUES_UNAVAILABLE");
};

/** The league and what its members did lately, as admin_league_file gives them (#1326). */
type FileRow = {
  name: string;
  is_public: boolean;
  is_official: boolean;
  created_at: string;
  closed: boolean;
  owner_id: string;
  reports: number;
  jokers: number;
  competitions: string[];
  members: {
    user_id: string;
    last_active_at: string;
    idle: boolean;
    suspended: boolean;
    predictions: number;
  }[];
};

/** The client must carry the admin's session: the database functions check the admin. */
export function createSupabaseLeagueModerationRepository(
  client: SupabaseClient,
): LeagueModerationRepository {
  return {
    async list() {
      // Every league (#508), a page at a time.
      const { data, error } = await readAll((from, to) =>
        client.rpc("admin_list_leagues").range(from, to),
      );
      if (error) return error.code === "42501" ? "not_admin" : fail();
      return (
        data as {
          league_id: string;
          name: string;
          is_public: boolean;
          owner: string | null;
          created_at: string;
          member_count: number;
          report_count: number;
          competitions: string[] | null;
          owner_idle: boolean;
          is_official: boolean;
        }[]
      ).map((row) => ({
        id: row.league_id,
        name: row.name,
        isPublic: row.is_public,
        owner: row.owner,
        createdAt: new Date(row.created_at).toISOString(),
        memberCount: Number(row.member_count),
        reportCount: Number(row.report_count),
        competitions: row.competitions ?? [],
        ownerIdle: row.owner_idle,
        isOfficial: row.is_official,
      }));
    },

    async counting(leagueId) {
      const { data, error } = await client.rpc("admin_league_counting", { p_league: leagueId });
      if (error) return error.code === "42501" ? "not_admin" : fail();
      if (!data) return "unknown";
      const row = data as CountingRow;
      const league = leagueOf(row);
      return {
        competitionSlugs: league.competitionSlugs,
        ...(league.competitionAddedAt ? { competitionAddedAt: league.competitionAddedAt } : {}),
        ...(league.families ? { families: league.families } : {}),
        // Same members, in the same order, with who they are.
        members: league.members.map((member, i) => {
          const { pseudo, bib_number, bib_color } = row.members[i]!;
          const excludedFrom = row.excluded
            .filter((x) => x.user_id === member.userId)
            .map((x) => x.competition_slug);
          return {
            ...member,
            pseudo,
            bib: bibOf(bib_number, bib_color),
            ...(excludedFrom.length > 0 ? { excludedFrom } : {}),
          };
        }),
        plays: league.jokerPlays ?? [],
      };
    },

    async profile(leagueId) {
      const { data, error } = await client.rpc("admin_league_file", { p_league: leagueId });
      if (error) return error.code === "42501" ? "not_admin" : fail();
      if (!data) return "unknown";
      const row = data as FileRow;
      return {
        name: row.name,
        isPublic: row.is_public,
        isOfficial: row.is_official,
        createdAt: new Date(row.created_at).toISOString(),
        closed: row.closed,
        ownerId: row.owner_id,
        reports: row.reports,
        jokers: row.jokers,
        competitions: row.competitions,
        activity: row.members.map((m) => ({
          userId: m.user_id,
          lastActiveAt: new Date(m.last_active_at).toISOString(),
          idle: m.idle,
          suspended: m.suspended,
          predictions: m.predictions,
        })),
      };
    },

    async setAdmin(leagueId, userId) {
      const { data, error } = await client.rpc("admin_set_league_admin", {
        p_league: leagueId,
        p_user: userId,
      });
      if (!error) return { line: data as string };
      if (error.code === "42501") return "not_admin";
      if (error.code === "FT135") return "has_admin";
      if (error.code === "FT136") return "refused";
      if (error.code === "P0002" || error.code === "22P02") return "unknown";
      return fail();
    },

    async setOfficial(leagueId, official) {
      const { data, error } = await client.rpc("admin_set_official_league", {
        p_league: leagueId,
        p_official: official,
      });
      if (!error) return (data as OfficialChange | null) ?? "unchanged";
      if (error.code === "42501") return "not_admin";
      if (error.code === "FT137") return "refused";
      if (error.code === "P0002" || error.code === "22P02") return "unknown";
      return fail();
    },

    async dismissReports(leagueId) {
      const { error } = await client.rpc("admin_dismiss_league_reports", { p_league: leagueId });
      if (!error) return "done";
      if (error.code === "42501") return "not_admin";
      if (error.code === "P0002" || error.code === "22P02") return "unknown";
      return fail();
    },

    async removeMember(leagueId, userId) {
      const { error } = await client.rpc("admin_remove_league_member", {
        p_league: leagueId,
        p_user: userId,
      });
      if (!error) return "done";
      if (error.code === "42501") return "not_admin";
      if (error.code === "2BP01") return "owner";
      if (error.code === "P0002" || error.code === "22P02") return "unknown";
      return fail();
    },

    async rename(leagueId, name) {
      const { error } = await client.rpc("admin_rename_league", { p_league: leagueId, p_name: name });
      if (!error) return "done";
      if (error.code === "42501") return "not_admin";
      if (error.code === "P0002" || error.code === "22P02") return "unknown";
      if (error.code === "FT010") throw new UseCaseError("LEAGUE_NAME_BANNED");
      if (error.code === "22023" || error.code === "FT076") throw new UseCaseError("LEAGUE_NAME_INVALID");
      return fail();
    },

    async remove(leagueId) {
      const { error } = await client.rpc("admin_delete_league", { p_league: leagueId });
      if (!error) return "done";
      if (error.code === "42501") return "not_admin";
      if (error.code === "P0002" || error.code === "22P02") return "unknown";
      return fail();
    },
  };
}
