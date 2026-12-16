import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import {
  managerLeagueState,
  type ManagerLeagueModerationRepository,
} from "@/application/manager-league-moderation";
import { bibOf } from "@/domain/bib";

import { readAll } from "./read-all";

const fail = (): never => {
  throw new UseCaseError("LEAGUES_UNAVAILABLE");
};

const iso = (value: string | null) => (value ? new Date(value).toISOString() : null);

const outcomeOf = (error: { code?: string } | null) => {
  if (!error) return "done" as const;
  if (error.code === "42501") return "not_admin" as const;
  if (error.code === "P0002" || error.code === "22P02") return "unknown" as const;
  return fail();
};

/** The client must carry the admin's session: the database functions check the admin (#1213). */
export function createSupabaseManagerLeagueModerationRepository(
  client: SupabaseClient,
): ManagerLeagueModerationRepository {
  return {
    async list() {
      const { data, error } = await readAll((from, to) =>
        client.rpc("admin_list_manager_leagues").range(from, to),
      );
      if (error) return error.code === "42501" ? "not_admin" : fail();
      const now = new Date();
      return (
        data as {
          league_id: string;
          name: string;
          is_public: boolean;
          owner: string | null;
          created_at: string;
          member_count: number;
          competitions: string[] | null;
          mercato_opened_at: string | null;
          mercato_closed_at: string | null;
          open_round: number | null;
          round_ends_at: string | null;
          season_ended_at: string | null;
        }[]
      ).map((row) => ({
        id: row.league_id,
        name: row.name,
        isPublic: row.is_public,
        owner: row.owner,
        createdAt: new Date(row.created_at).toISOString(),
        memberCount: Number(row.member_count),
        competitions: row.competitions ?? [],
        state: managerLeagueState(
          {
            mercatoOpenedAt: iso(row.mercato_opened_at),
            mercatoClosedAt: iso(row.mercato_closed_at),
            openRound: row.open_round,
            roundEndsAt: iso(row.round_ends_at),
            seasonEndedAt: iso(row.season_ended_at),
          },
          now,
        ),
      }));
    },

    async members(leagueId) {
      const { data, error } = await client.rpc("admin_manager_league_members", {
        p_league: leagueId,
      });
      if (error) return error.code === "42501" ? "not_admin" : fail();
      return (
        data as {
          user_id: string;
          pseudo: string;
          bib_number: number;
          bib_color: string;
          is_owner: boolean;
          joined_at: string;
          team_size: number;
          budget_left: number;
        }[]
      ).map((row) => ({
        userId: row.user_id,
        pseudo: row.pseudo,
        bib: bibOf(row.bib_number, row.bib_color),
        isOwner: row.is_owner,
        joinedAt: new Date(row.joined_at).toISOString(),
        teamSize: Number(row.team_size),
        budgetLeft: Number(row.budget_left),
      }));
    },

    async rename(leagueId, name) {
      const { error } = await client.rpc("admin_rename_manager_league", {
        p_league: leagueId,
        p_name: name,
      });
      if (error?.code === "FT010") throw new UseCaseError("LEAGUE_NAME_BANNED");
      if (error?.code === "22023" || error?.code === "FT076") throw new UseCaseError("LEAGUE_NAME_INVALID");
      return outcomeOf(error);
    },

    async removeMember(leagueId, userId) {
      const { error } = await client.rpc("admin_remove_manager_member", {
        p_league: leagueId,
        p_user: userId,
      });
      if (error?.code === "2BP01") return "owner";
      return outcomeOf(error);
    },

    async remove(leagueId) {
      const { error } = await client.rpc("admin_delete_manager_league", { p_league: leagueId });
      return outcomeOf(error);
    },
  };
}
