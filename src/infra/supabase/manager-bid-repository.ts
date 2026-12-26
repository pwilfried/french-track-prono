import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { BidOutcome, ManagerBidRepository } from "@/application/manager-bids";

import { throwIfSuspended } from "./suspended-player";

/**
 * The answers of place_manager_bid, withdraw_manager_bid, finish_manager_round and
 * close_my_manager_mercato (supabase/migrations, #422, #423, #1084, #1166; FT053 is the close's
 * own).
 */
const refusals: Record<string, Exclude<BidOutcome, "placed">> = {
  "42501": "not_member",
  "22P02": "not_member",
  FT016: "mercato_closed",
  FT020: "round_closing",
  FT044: "round_done",
  FT052: "mercato_done",
  P0002: "not_in_catalogue",
  FT019: "taken",
  FT017: "below_price",
  FT018: "over_budget",
};

type RoundRow = {
  round: number;
  ends_at: string;
  done: boolean;
  finished: number;
  closed: number;
  members: number;
  mercato_done: boolean;
};

/**
 * The player's session. Row level security shows a player their own bids and athletes only; the
 * database checks the price, the budget, the opening of the mercato and the time of the round.
 */
export function createSupabaseManagerBids(client: SupabaseClient): ManagerBidRepository {
  return {
    async mine(leagueId) {
      const league = await client
        .from("manager_leagues")
        .select("rules, mercato_opened_at, mercato_closed_at")
        .eq("id", leagueId)
        .maybeSingle();
      if (league.error?.code === "22P02") return "not_member";
      if (league.error) throw new UseCaseError("MANAGER_BIDS_UNAVAILABLE");
      if (!league.data) return "not_member";
      const [bids, awards, progress] = await Promise.all([
        client
          .from("manager_bids")
          .select("athlete_id, amount, bid_at")
          .eq("league_id", leagueId)
          .order("bid_at"),
        client
          .from("manager_awards")
          .select("athlete_id, amount, round")
          .eq("league_id", leagueId)
          .order("round"),
        // The open round, its end, who finished it and who closed their mercato, as the database
        // computes them (#1084, #1166).
        client.rpc("manager_round_progress", { p_league: leagueId }),
      ]);
      if (bids.error || awards.error || progress.error) {
        throw new UseCaseError("MANAGER_BIDS_UNAVAILABLE");
      }
      const rules = league.data.rules as { budget: number };
      const opened = league.data.mercato_opened_at as string | null;
      const closed = league.data.mercato_closed_at !== null;
      const open = (progress.data as RoundRow[] | null)?.[0];
      // Who finished the open round: the participants read it, not their bids (#1168).
      const done = open
        ? await client
            .from("manager_round_done")
            .select("user_id")
            .eq("league_id", leagueId)
            .eq("round", open.round)
            .order("finished_at")
        : null;
      // A participant who closed their mercato no longer plays the round: they count as finished.
      const out = open
        ? await client
            .from("manager_members")
            .select("user_id")
            .eq("league_id", leagueId)
            .not("mercato_done_at", "is", null)
        : null;
      if (done?.error || out?.error) throw new UseCaseError("MANAGER_BIDS_UNAVAILABLE");
      const finishedBy = (done?.data ?? []).map((d) => d.user_id as string);
      for (const m of out?.data ?? []) {
        if (!finishedBy.includes(m.user_id as string)) finishedBy.push(m.user_id as string);
      }
      return {
        budget: Number(rules.budget),
        mercatoOpen: opened !== null && Date.parse(opened) <= Date.now() && !closed,
        mercatoClosed: closed,
        mercatoDone: open?.mercato_done ?? false,
        roundEndsAt: open ? new Date(open.ends_at).toISOString() : null,
        round: open
          ? {
              round: open.round,
              done: open.done,
              finished: open.finished,
              closed: open.closed,
              members: open.members,
              finishedBy,
            }
          : null,
        team: awards.data.map((a) => ({
          athleteId: a.athlete_id as string,
          amount: a.amount as number,
          round: a.round as number,
        })),
        bids: bids.data.map((b) => ({
          athleteId: b.athlete_id as string,
          amount: b.amount as number,
          bidAt: b.bid_at as string,
        })),
      };
    },
    async place(leagueId, athleteId, amount) {
      const { error } = await client.rpc("place_manager_bid", {
        p_league: leagueId,
        p_athlete: athleteId,
        p_amount: amount,
      });
      if (!error) return "placed";
      throwIfSuspended(error);
      const refusal = refusals[error.code];
      if (refusal) return refusal;
      throw new UseCaseError("MANAGER_BIDS_UNAVAILABLE");
    },
    async withdraw(leagueId, athleteId) {
      const { error } = await client.rpc("withdraw_manager_bid", {
        p_league: leagueId,
        p_athlete: athleteId,
      });
      if (!error) return "withdrawn";
      throwIfSuspended(error);
      const refusal = refusals[error.code];
      if (
        refusal === "not_member" ||
        refusal === "mercato_closed" ||
        refusal === "round_closing" ||
        refusal === "round_done" ||
        refusal === "mercato_done"
      ) {
        return refusal;
      }
      throw new UseCaseError("MANAGER_BIDS_UNAVAILABLE");
    },
    async finishRound(leagueId) {
      const { error } = await client.rpc("finish_manager_round", { p_league: leagueId });
      if (!error) return "finished";
      throwIfSuspended(error);
      const refusal = refusals[error.code];
      if (
        refusal === "not_member" ||
        refusal === "mercato_closed" ||
        refusal === "round_closing" ||
        refusal === "mercato_done"
      ) {
        return refusal;
      }
      throw new UseCaseError("MANAGER_BIDS_UNAVAILABLE");
    },
    async closeMine(leagueId) {
      const { error } = await client.rpc("close_my_manager_mercato", { p_league: leagueId });
      if (!error) return "closed";
      throwIfSuspended(error);
      if (error.code === "FT053") return "team_not_compliant";
      const refusal = refusals[error.code];
      if (
        refusal === "not_member" ||
        refusal === "mercato_closed" ||
        refusal === "round_closing" ||
        refusal === "mercato_done"
      ) {
        return refusal;
      }
      throw new UseCaseError("MANAGER_BIDS_UNAVAILABLE");
    },
  };
}
