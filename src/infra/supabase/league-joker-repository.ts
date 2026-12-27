import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { JokerOutcome, LeagueJokerRepository } from "@/application/league-jokers";

import type { JokerCut } from "@/domain/joker-cut";
import type { JokerStats } from "@/domain/joker-stats";

import { leaguePlaysOf, type LeaguePlayRow } from "./league-plays";
import { slotFromRow } from "./podium-slot";
import { throwIfSuspended } from "./suspended-player";

/** A row of `league_spy_trend` (#1493, #1643): a place (1 to 3), its most picked athlete. */
type SpyTrendRow = { place: number; athlete: string | null };
const PLACES = ["first", "second", "third"] as const;

/** A row of `admin_joker_stats` (#1312). */
type JokerStatsRow = Omit<JokerStats, "joker" | "playedLeagues"> & {
  kind: string;
  played_leagues: number;
};

/** A row of `admin_joker_cuts` (#2378). */
type JokerCutRow = Omit<JokerCut, "joker"> & { kind: string };

/** What `play_league_joker` and `remove_league_joker` raise, as outcomes. */
const OUTCOMES: Record<string, JokerOutcome> = {
  FT043: "locked",
  // Cancelled by the admin (#2302): no card goes on it any more.
  FT139: "locked",
  FT045: "not_available",
  FT046: "spy_spent",
  FT075: "spy_too_early",
  FT047: "not_in_league",
  FT048: "bad_target",
  FT049: "mirror_top",
  FT055: "bad_mark",
  FT056: "cocorico_off",
  "42501": "not_member",
  // An id that is not a uuid: no such league.
  "22P02": "not_member",
};

/**
 * The client must carry the player's session (#1090): the database lets a player play their own
 * jokers only, and shows the others' once the event is locked.
 */
export function createSupabaseLeagueJokerRepository(client: SupabaseClient): LeagueJokerRepository {
  const fail = (): never => {
    throw new UseCaseError("JOKERS_UNAVAILABLE");
  };
  const outcomeOf = (error: { code: string } | null): JokerOutcome => {
    throwIfSuspended(error);
    return !error ? "done" : (OUTCOMES[error.code] ?? fail());
  };

  return {
    async catalogue(game) {
      const { data, error } = await client
        .from("jokers")
        .select("kind, active, activated_at")
        .eq("game", game)
        .order("position")
        .returns<{ kind: string; active: boolean; activated_at: string | null }[]>();
      if (error) fail();
      return data!.map((row) => ({
        joker: row.kind,
        active: row.active,
        activatedAt: row.activated_at,
      }));
    },

    async setActive(game, joker, active) {
      const { error } = await client.rpc("set_joker_active", {
        p_game: game,
        p_kind: joker,
        p_active: active,
      });
      if (!error) return "saved";
      if (error.code === "42501") return "not_admin";
      if (error.code === "P0002") return "unknown";
      return fail();
    },

    async stats(game) {
      const { data, error } = await client
        .rpc("admin_joker_stats")
        .eq("game", game)
        .returns<JokerStatsRow[]>();
      if (error?.code === "42501") return "not_admin";
      if (error) fail();
      return (data as JokerStatsRow[]).map((row) => ({
        joker: row.kind,
        leagues: row.leagues,
        told: row.told,
        others: row.others,
        played: row.played,
        playedLeagues: row.played_leagues,
        measured: row.measured,
        points: row.points === null ? null : Number(row.points),
        winners: row.winners,
      }));
    },

    async cuts(game) {
      const { data, error } = await client
        .rpc("admin_joker_cuts")
        .eq("game", game)
        .returns<JokerCutRow[]>();
      if (error?.code === "42501") return "not_admin";
      if (error) fail();
      return (data as JokerCutRow[]).map(({ id, kind, reason, seconds, done, cards }) => ({
        id,
        joker: kind,
        reason,
        seconds,
        done,
        cards,
      }));
    },

    async cut(game, joker, { reason, announcement }) {
      const { error } = await client.rpc("admin_cut_joker", {
        p_game: game,
        p_kind: joker,
        p_reason: reason,
        p_title: announcement.title,
        p_subtitle: announcement.subtitle,
      });
      if (!error) return "planned";
      if (error.code === "42501") return "not_admin";
      if (error.code === "P0002") return "unknown";
      if (error.code === "FT127") return "already_off";
      if (error.code === "22023") return "invalid";
      return fail();
    },

    async cancelCut(id) {
      const { data, error } = await client.rpc("admin_cancel_joker_cut", { p_id: id });
      if (error?.code === "42501") return "not_admin";
      if (error) fail();
      return data === true ? "cancelled" : "too_late";
    },

    async finishCut(id) {
      const { data, error } = await client.rpc("admin_finish_joker_cut", { p_id: id });
      if (error?.code === "42501") return "not_admin";
      if (error) fail();
      return data === true ? "done" : "waiting";
    },

    async restore(game, joker) {
      const { error } = await client.rpc("admin_restore_joker", { p_game: game, p_kind: joker });
      if (!error) return "saved";
      if (error.code === "42501") return "not_admin";
      if (error.code === "P0002") return "unknown";
      return fail();
    },

    async leagueJokers(leagueId) {
      const { data, error } = await client
        .from("league_jokers")
        .select("kind")
        .eq("league_id", leagueId)
        .returns<{ kind: string }[]>();
      if (error?.code === "22P02") return [];
      if (error) fail();
      return data!.map((row) => row.kind);
    },

    async plays(leagueId) {
      const { data, error } = await client.rpc("league_joker_plays_of", { p_league: leagueId });
      if (error?.code === "22P02") return [];
      if (error) fail();
      return leaguePlaysOf(data as LeaguePlayRow[]);
    },

    async play(leagueId, eventId, joker, target, mark) {
      const { error } = await client.rpc("play_league_joker", {
        p_league: leagueId,
        p_event: eventId,
        p_kind: joker,
        p_target: target ?? null,
        p_mark: mark ?? null,
      });
      return outcomeOf(error);
    },

    async remove(leagueId, eventId) {
      const { error } = await client.rpc("remove_league_joker", {
        p_league: leagueId,
        p_event: eventId,
      });
      return outcomeOf(error);
    },

    async setLeagueJokers(leagueId, jokers) {
      const { error } = await client.rpc("set_league_jokers", {
        p_league: leagueId,
        p_jokers: jokers,
      });
      if (!error) return "saved";
      if (error.code === "42501" || error.code === "22P02") return "not_owner";
      if (error.code === "FT088") return "frozen";
      if (error.code === "FT087") return "invalid";
      return fail();
    },

    async jokersEditable(leagueId) {
      const { data, error } = await client.rpc("league_jokers_editable", { p_league: leagueId });
      if (error?.code === "42501" || error?.code === "22P02") return false;
      if (error) fail();
      return data === true;
    },

    async newJokers(leagueId) {
      const { data, error } = await client.rpc("league_new_jokers", { p_league: leagueId });
      if (error?.code === "42501" || error?.code === "22P02") return [];
      if (error) fail();
      return (data as string[] | null) ?? [];
    },

    async spyTrend(leagueId, eventId) {
      const { data, error } = await client.rpc("league_spy_trend", {
        p_league: leagueId,
        p_event: eventId,
      });
      if (error?.code === "FT033") throw new UseCaseError("JOKER_NOT_AVAILABLE");
      if (error?.code === "42501" || error?.code === "22P02") {
        throw new UseCaseError("LEAGUE_NOT_FOUND");
      }
      if (error) fail();
      return ((data ?? []) as SpyTrendRow[]).map((row) => ({
        place: PLACES[row.place - 1]!,
        athleteId: slotFromRow(row.athlete),
      }));
    },
  };
}
