import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { JokerOutcome, LeagueJokerRepository } from "@/application/league-jokers";

import { leaguePlaysOf, type LeaguePlayRow } from "./league-plays";
import { slotFromRow } from "./podium-slot";

/** A row of `league_spy_trend` (#1493): a place (1 to 3), an athlete picked there, counts. */
type SpyTrendRow = {
  place: number;
  athlete: string | null;
  picks: number;
  mine: boolean;
  total: number;
};
const PLACES = ["first", "second", "third"] as const;

/** What `play_league_joker` and `remove_league_joker` raise, as outcomes. */
const OUTCOMES: Record<string, JokerOutcome> = {
  FT043: "locked",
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
  const outcomeOf = (error: { code: string } | null): JokerOutcome =>
    !error ? "done" : (OUTCOMES[error.code] ?? fail());

  return {
    async catalogue(game) {
      const { data, error } = await client
        .from("jokers")
        .select("kind, active")
        .eq("game", game)
        .order("position")
        .returns<{ kind: string; active: boolean }[]>();
      if (error) fail();
      return data!.map((row) => ({ joker: row.kind, active: row.active }));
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
      const rows = (data ?? []) as SpyTrendRow[];
      return {
        total: rows[0]?.total ?? 0,
        picks: rows.map((row) => ({
          place: PLACES[row.place - 1]!,
          athleteId: slotFromRow(row.athlete),
          count: row.picks,
          mine: row.mine,
        })),
      };
    },
  };
}
