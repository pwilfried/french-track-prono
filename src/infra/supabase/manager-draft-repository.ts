import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type {
  DraftClosed,
  DraftRefusal,
  ManagerDraftRepository,
} from "@/application/manager-drafts";

import { throwIfSuspended } from "./suspended-player";

/**
 * The answers of place_manager_draft, withdraw_manager_draft and validate_manager_draft
 * (supabase/migrations, #1167): those of a bid, and FT054 once round 1 is over.
 */
const closed: Record<string, DraftClosed> = {
  "42501": "not_member",
  "22P02": "not_member",
  FT054: "draft_closed",
  FT016: "mercato_closed",
  FT020: "round_closing",
  FT044: "round_done",
  FT052: "mercato_done",
};
const refusals: Record<string, DraftRefusal> = {
  P0002: "not_in_catalogue",
  FT019: "taken",
  FT017: "below_price",
  FT018: "over_budget",
};
const REFUSALS = new Set<string>(Object.values(refusals));
const isRefusal = (value: string): value is DraftRefusal => REFUSALS.has(value);

/**
 * The player's session. Row level security shows a player their own draft only; the database
 * checks each line as a bid and keeps the draft open until the end of round 1.
 */
export function createSupabaseManagerDrafts(client: SupabaseClient): ManagerDraftRepository {
  return {
    async mine(leagueId) {
      const league = await client
        .from("manager_leagues")
        .select("id")
        .eq("id", leagueId)
        .maybeSingle();
      if (league.error?.code === "22P02") return "not_member";
      if (league.error) throw new UseCaseError("MANAGER_BIDS_UNAVAILABLE");
      if (!league.data) return "not_member";
      const { data, error } = await client
        .from("manager_drafts")
        .select("athlete_id, amount, drafted_at")
        .eq("league_id", leagueId)
        .order("drafted_at");
      if (error) throw new UseCaseError("MANAGER_BIDS_UNAVAILABLE");
      return data.map((d) => ({
        athleteId: d.athlete_id as string,
        amount: d.amount as number,
        bidAt: d.drafted_at as string,
      }));
    },
    async place(leagueId, athleteId, amount) {
      const { error } = await client.rpc("place_manager_draft", {
        p_league: leagueId,
        p_athlete: athleteId,
        p_amount: amount,
      });
      if (!error) return "placed";
      throwIfSuspended(error);
      const refusal = closed[error.code] ?? refusals[error.code];
      if (refusal) return refusal;
      throw new UseCaseError("MANAGER_BIDS_UNAVAILABLE");
    },
    async withdraw(leagueId, athleteId) {
      const { error } = await client.rpc("withdraw_manager_draft", {
        p_league: leagueId,
        p_athlete: athleteId,
      });
      if (!error) return "withdrawn";
      throwIfSuspended(error);
      const refusal = closed[error.code];
      if (refusal) return refusal;
      throw new UseCaseError("MANAGER_BIDS_UNAVAILABLE");
    },
    async validate(leagueId) {
      const { data, error } = await client.rpc("validate_manager_draft", { p_league: leagueId });
      throwIfSuspended(error);
      if (error) {
        const refusal = closed[error.code];
        if (refusal) return refusal;
        throw new UseCaseError("MANAGER_BIDS_UNAVAILABLE");
      }
      return ((data ?? []) as { draft_athlete: string; refusal: string }[]).flatMap((row) =>
        isRefusal(row.refusal) ? [{ athleteId: row.draft_athlete, refusal: row.refusal }] : [],
      );
    },
  };
}
