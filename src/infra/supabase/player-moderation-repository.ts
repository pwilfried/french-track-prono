import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { PlayerFileData } from "@/application/player-file";
import type { AdminPlayer, PlayerModerationRepository } from "@/application/player-moderation";
import { bibOf } from "@/domain/bib";

import { readAll } from "./read-all";

const fail = (): never => {
  throw new UseCaseError("PLAYERS_UNAVAILABLE");
};

const refusalOf = (error: { code?: string }) => {
  if (error.code === "42501") return "not_admin" as const;
  if (error.code === "P0002" || error.code === "22P02") return "unknown" as const;
  return fail();
};
const outcomeOf = (error: { code?: string } | null) => (error ? refusalOf(error) : "done");

type PlayerRow = {
  user_id: string;
  pseudo: string;
  bib_number: number;
  bib_color: string;
  /** Suspended for good. */
  blocked: boolean;
  suspended: boolean;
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
  suspended: row.suspended,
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

/** What admin_player_file gives. */
type FileRow = {
  owned_leagues: string[];
  predictions: {
    event_id: string;
    discipline: string;
    gender: "F" | "M" | "X";
    competition: string;
    points: number | null;
  }[];
  manager_teams: (Omit<PlayerFileData["managerTeams"][number], "id" | "isOwner"> & {
    league_id: string;
    is_owner: boolean;
  })[];
  trophies: PlayerFileData["trophies"];
  /** As PlayerReport, but `last_at`. */
  reports: (Record<string, unknown> & { last_at: string })[];
  sanctions: {
    id: string;
    kind: "warning" | "suspension";
    reason: string;
    starts_at: string;
    ends_at: string | null;
    lifted: boolean;
    running: boolean;
  }[];
  support: {
    last_sign_in_at: string | null;
    email_confirmed: boolean;
    demo: boolean;
    notified: boolean;
    reminders: PlayerFileData["support"]["reminders"];
  };
};

const fileOf = (row: FileRow): PlayerFileData => ({
  ownedLeagues: row.owned_leagues,
  predictions: row.predictions.map(({ event_id, discipline, gender, competition, points }) => ({
    eventId: event_id,
    discipline,
    gender,
    competition,
    points,
  })),
  managerTeams: row.manager_teams.map(({ league_id, is_owner, ...team }) => ({
    ...team,
    id: league_id,
    isOwner: is_owner,
  })),
  trophies: row.trophies,
  reports: row.reports.map(
    ({ last_at, ...report }) => ({ ...report, lastAt: last_at }) as PlayerFileData["reports"][number],
  ),
  sanctions: row.sanctions.map(({ starts_at, ends_at, ...sanction }) => ({
    ...sanction,
    startsAt: starts_at,
    endsAt: ends_at,
  })),
  support: {
    lastSignInAt: row.support.last_sign_in_at,
    emailConfirmed: row.support.email_confirmed,
    demo: row.support.demo,
    notified: row.support.notified,
    reminders: row.support.reminders,
  },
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
      const { data, error } = await readAll<PlayerRow>((from, to) =>
        client.rpc("admin_list_players", { p_filter: "blocked" }).range(from, to),
      );
      if (error) return error.code === "42501" ? "not_admin" : fail();
      return data.filter((row) => row.blocked).map((row) => row.user_id);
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

    async file(playerId) {
      const { data, error } = await client.rpc("admin_player_file", { p_user: playerId });
      if (error) return error.code === "42501" ? "not_admin" : fail();
      return data ? fileOf(data as FileRow) : null;
    },

    async suspend(playerId, length, reason) {
      const { data, error } = await client.rpc("admin_suspend_player", {
        p_user: playerId,
        p_length: length,
        p_reason: reason,
      });
      if (error?.code === "FT130") return "already_suspended";
      return error ? refusalOf(error) : { line: data as string };
    },

    async liftSuspension(playerId) {
      const { data, error } = await client.rpc("admin_lift_suspension", { p_user: playerId });
      if (error?.code === "FT131") return "not_suspended";
      return error ? refusalOf(error) : { line: data as string };
    },

    async remove(playerId, reason) {
      const { error } = await client.rpc("admin_delete_player", {
        p_user: playerId,
        p_reason: reason,
      });
      return outcomeOf(error);
    },

    async signOutEverywhere(playerId) {
      const { error } = await client.rpc("admin_sign_out_player", { p_user: playerId });
      return outcomeOf(error);
    },

    async replacePseudo(playerId, reason) {
      const { data, error } = await client.rpc("admin_replace_pseudo", {
        p_user: playerId,
        p_reason: reason,
      });
      if (error?.code === "FT133") return "already_replaced";
      return error ? refusalOf(error) : { line: data as string };
    },

    async dismissPseudoReports(playerId) {
      const { error } = await client.rpc("admin_dismiss_pseudo_reports", { p_user: playerId });
      return outcomeOf(error);
    },
  };
}
