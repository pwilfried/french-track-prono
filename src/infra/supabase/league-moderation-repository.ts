import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { LeagueModerationRepository } from "@/application/league-moderation";
import { bibOf } from "@/domain/bib";

import { leagueOf, type LeagueRow } from "./league-moment-repository";
import { readAll } from "./read-all";

/** What a league counts, as admin_league_counting gives it. */
type CountingRow = Omit<LeagueRow, "members"> & {
  owner_id: string | null;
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
      }));
    },

    async counting(leagueId) {
      const { data, error } = await client.rpc("admin_league_counting", { p_league: leagueId });
      if (error) return error.code === "42501" ? "not_admin" : fail();
      if (!data) return "unknown";
      const row = data as CountingRow;
      const league = leagueOf(row);
      return {
        ownerId: row.owner_id,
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
