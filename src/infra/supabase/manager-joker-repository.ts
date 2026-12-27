import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { ManagerJokerOutcome, ManagerJokerRepository } from "@/application/manager-jokers";
import type { MarkUnit } from "@/domain/discipline";
import { isManagerJoker } from "@/domain/manager-jokers";
import type { ManagerFamily } from "@/domain/manager-rules";

import { throwIfSuspended } from "./suspended-player";

/** What the RPCs of the Manager jokers raise, as outcomes (#1091). */
const OUTCOMES: Record<string, ManagerJokerOutcome> = {
  FT023: "locked",
  FT045: "not_available",
  FT048: "no_duel",
  FT049: "away",
  FT050: "bad_target",
  FT051: "no_coaching",
  FT053: "team_not_compliant",
  FT057: "scout_final",
  FT058: "transfer_closed",
  FT059: "over_budget",
  FT060: "athlete_taken",
  "42501": "not_member",
  // An id that is not a uuid: no such league or athlete.
  "22P02": "not_member",
};

type PlayRow = {
  user_id: string;
  competition_id: string;
  kind: string;
  athlete_id: string | null;
  discipline: string | null;
  replaced_id: string | null;
  coached_at: string | null;
  record_mark: string | null;
};

type StarterRecordRow = {
  athlete_id: string;
  discipline: string;
  mark: string | null;
  value: number | null;
  unit: MarkUnit;
};

type ScoutRow = {
  starters: { athlete_id: string; name: string; family: ManagerFamily | null }[];
  captain: boolean;
};

type TransferStateRow = {
  in_league: boolean;
  used: boolean;
  out_id: string | null;
  in_id: string | null;
  open: boolean;
};

/**
 * The client must carry the player's session (#1091): the database lets a player play their own
 * jokers only, and shows the opponent's once the lineup is locked.
 */
export function createSupabaseManagerJokerRepository(
  client: SupabaseClient,
): ManagerJokerRepository {
  const fail = (error: { code: string; message?: string }): never => {
    throw new UseCaseError("JOKERS_UNAVAILABLE", {
      cause: `${error.code} ${error.message ?? ""}`.trim().slice(0, 200),
    });
  };
  const outcomeOf = (error: { code: string; message?: string } | null): ManagerJokerOutcome => {
    throwIfSuspended(error);
    return !error ? "done" : (OUTCOMES[error.code] ?? fail(error));
  };

  return {
    async leagueJokers(leagueId) {
      const { data, error } = await client
        .from("manager_league_jokers")
        .select("kind")
        .eq("league_id", leagueId)
        .returns<{ kind: string }[]>();
      if (error?.code === "22P02") return [];
      if (error) fail(error);
      return data!.map((row) => row.kind);
    },

    async plays(leagueId) {
      const { data, error } = await client
        .from("manager_joker_plays")
        .select(
          "user_id, competition_id, kind, athlete_id, discipline, replaced_id, coached_at, record_mark",
        )
        .eq("league_id", leagueId)
        .returns<PlayRow[]>();
      if (error?.code === "22P02") return [];
      if (error) fail(error);
      return data!.flatMap((row) =>
        isManagerJoker(row.kind)
          ? [
              {
                userId: row.user_id,
                competitionId: row.competition_id,
                kind: row.kind,
                athleteId: row.athlete_id,
                discipline: row.discipline,
                replacedId: row.replaced_id,
                coached: row.coached_at !== null,
                recordMark: row.record_mark,
              },
            ]
          : [],
      );
    },

    async duel(leagueId, competitionId) {
      const { data, error } = await client.rpc("manager_joker_duel", {
        p_league: leagueId,
        p_competition: competitionId,
      });
      if (error?.code === "42501" || error?.code === "22P02") return "not_member";
      if (error) fail(error);
      const row = data as {
        home: boolean;
        opponent_id: string;
        opponent_team: { athlete_id: string; name: string }[];
      } | null;
      return (
        row && {
          home: row.home,
          opponentId: row.opponent_id,
          opponentTeam: row.opponent_team.map((a) => ({ athleteId: a.athlete_id, name: a.name })),
        }
      );
    },

    async starterRecords(leagueId, competitionId) {
      const { data, error } = await client.rpc("manager_starter_records", {
        p_league: leagueId,
        p_competition: competitionId,
      });
      if (error?.code === "42501" || error?.code === "22P02") return [];
      if (error) fail(error);
      return ((data ?? []) as StarterRecordRow[]).map((row) => ({
        athleteId: row.athlete_id,
        discipline: row.discipline,
        record:
          row.mark !== null && row.value !== null
            ? { mark: row.mark, value: Number(row.value), unit: row.unit }
            : null,
      }));
    },

    async play(leagueId, competitionId, kind, athleteId) {
      const { error } = await client.rpc("play_manager_joker", {
        p_league: leagueId,
        p_competition: competitionId,
        p_kind: kind,
        p_athlete: athleteId,
      });
      return outcomeOf(error);
    },

    async remove(leagueId, competitionId) {
      const { error } = await client.rpc("remove_manager_joker", {
        p_league: leagueId,
        p_competition: competitionId,
      });
      return outcomeOf(error);
    },

    async coach(leagueId, competitionId, outId, inId) {
      const { error } = await client.rpc("coach_manager_lineup", {
        p_league: leagueId,
        p_competition: competitionId,
        p_out: outId,
        p_in: inId,
      });
      return outcomeOf(error);
    },

    async scout(leagueId, competitionId) {
      const { data, error } = await client.rpc("manager_scout_report", {
        p_league: leagueId,
        p_competition: competitionId,
      });
      if (error && ["FT045", "42501", "22P02"].includes(error.code)) return "not_available";
      if (error) fail(error);
      const row = data as ScoutRow;
      return {
        starters: row.starters.map((s) => ({
          athleteId: s.athlete_id,
          name: s.name,
          family: s.family,
        })),
        captain: row.captain,
      };
    },

    async transferState(leagueId) {
      const { data, error } = await client.rpc("manager_express_transfer_state", {
        p_league: leagueId,
      });
      if (error?.code === "42501" || error?.code === "22P02") return "not_member";
      if (error) fail(error);
      const row = data as TransferStateRow;
      return {
        inLeague: row.in_league,
        used: row.used ? { outId: row.out_id, inId: row.in_id } : null,
        open: row.open,
      };
    },

    async transfer(leagueId, outId, inId) {
      const { error } = await client.rpc("sign_manager_express_transfer", {
        p_league: leagueId,
        p_out: outId,
        p_in: inId,
      });
      return outcomeOf(error);
    },
  };
}
