import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { AdminPlayer, PlayerModerationRepository } from "@/application/player-moderation";
import { bibOf } from "@/domain/bib";

import { readAll } from "./read-all";

const fail = (): never => {
  throw new UseCaseError("PLAYERS_UNAVAILABLE");
};

const outcomeOf = (error: { code?: string } | null) => {
  if (!error) return "done" as const;
  if (error.code === "42501") return "not_admin" as const;
  if (error.code === "P0002" || error.code === "22P02") return "unknown" as const;
  return fail();
};

type PlayerRow = {
  user_id: string;
  pseudo: string;
  bib_number: number;
  bib_color: string;
  blocked: boolean;
  is_admin: boolean;
  joined_at: string;
  club: string | null;
  points: number;
  predictions: number;
  leagues: number;
  last_active_at: string;
  reports: number;
  rank: number | null;
  /** The players of the search and filter, on each row. */
  total: number;
};

const playerOf = (row: PlayerRow): AdminPlayer => ({
  id: row.user_id,
  pseudo: row.pseudo,
  bib: bibOf(row.bib_number, row.bib_color),
  blocked: row.blocked,
  isAdmin: row.is_admin,
  joinedAt: new Date(row.joined_at).toISOString(),
  club: row.club,
  points: Number(row.points),
  predictions: Number(row.predictions),
  leagues: Number(row.leagues),
  lastActiveAt: new Date(row.last_active_at).toISOString(),
  reports: Number(row.reports),
  rank: row.rank === null ? null : Number(row.rank),
});

/** The client must carry the admin's session: the database functions check the admin. */
export function createSupabasePlayerModerationRepository(
  client: SupabaseClient,
): PlayerModerationRepository {
  return {
    async list({ query, filter, offset, limit }) {
      const { data, error } = await client.rpc("admin_list_players", {
        p_query: query,
        p_filter: filter,
        p_offset: offset,
        p_limit: limit,
      });
      if (error) return error.code === "42501" ? "not_admin" : fail();
      const rows = data as PlayerRow[];
      return { players: rows.map(playerOf), total: Number(rows[0]?.total ?? 0) };
    },

    async find(playerId) {
      const { data, error } = await client.rpc("admin_list_players", { p_player: playerId });
      if (error) return error.code === "42501" ? "not_admin" : fail();
      const row = (data as PlayerRow[])[0];
      return row ? playerOf(row) : null;
    },

    async findIdByEmail(email) {
      const { data, error } = await client.rpc("admin_find_player_by_email", { p_email: email });
      if (error?.code === "42501") return "not_admin";
      if (error?.code === "FT129") return "too_many";
      return error ? fail() : (data as string | null);
    },

    async counts() {
      const { data, error } = await client.rpc("admin_player_counts").single();
      if (error) return error.code === "42501" ? "not_admin" : fail();
      const row = data as Record<string, number>;
      return {
        all: Number(row.total),
        reported: Number(row.reported),
        blocked: Number(row.blocked),
        fresh: Number(row.fresh),
        idle: Number(row.idle),
        no_prediction: Number(row.no_prediction),
        activeWeek: Number(row.active_week),
        toHandle: Number(row.to_handle),
      };
    },

    async blockedIds() {
      const { data, error } = await readAll<{ user_id: string }>((from, to) =>
        client.rpc("admin_list_players", { p_filter: "blocked" }).range(from, to),
      );
      if (error) return error.code === "42501" ? "not_admin" : fail();
      return data.map((row) => row.user_id);
    },

    async leaguesOf(playerId) {
      const { data, error } = await client.rpc("admin_player_leagues", { p_user: playerId });
      if (error) return error.code === "42501" ? "not_admin" : fail();
      return (
        data as { league_id: string; name: string; member_count: number; rank: number }[]
      ).map((row) => ({
        id: row.league_id,
        name: row.name,
        memberCount: Number(row.member_count),
        rank: Number(row.rank),
      }));
    },

    async setBlocked(playerId, blocked) {
      const { error } = await client.rpc("admin_set_player_blocked", {
        p_user: playerId,
        p_blocked: blocked,
      });
      return outcomeOf(error);
    },

    async remove(playerId) {
      const { error } = await client.rpc("admin_delete_player", { p_user: playerId });
      return outcomeOf(error);
    },

    async signOutEverywhere(playerId) {
      const { error } = await client.rpc("admin_sign_out_player", { p_user: playerId });
      return outcomeOf(error);
    },

    async rename(playerId, pseudo) {
      const { error } = await client.rpc("admin_rename_player", {
        p_user: playerId,
        p_pseudo: pseudo,
      });
      if (error?.code === "23505") return "pseudo_taken";
      if (error?.code === "FT013") throw new UseCaseError("PSEUDO_BANNED");
      if (error?.code === "22023") throw new UseCaseError("PSEUDO_INVALID");
      return outcomeOf(error);
    },
  };
}
