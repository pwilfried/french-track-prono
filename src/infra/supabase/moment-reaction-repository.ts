import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { MomentReactionRepository } from "@/application/moment-reactions";
import { bibOf } from "@/domain/bib";
import type { MomentResponse } from "@/domain/moment-reactions";

import { throwIfSuspended } from "./suspended-player";

type ReactionRow = {
  id: string;
  moment_key: string;
  kind: "emoji" | "message";
  code: string;
  pseudo: string;
  bib_number: number;
  bib_color: string;
  mine: boolean;
  reported: boolean;
};

// Not a member (42501), an unknown moment (P0002), a code out of the lists (23514).
const REFUSED = new Set(["42501", "P0002", "23514"]);

const fail = (): never => {
  throw new UseCaseError("LEAGUES_UNAVAILABLE");
};


/**
 * The client carries the player's session: the database functions check the member and the
 * lists; row level security hides what is hidden, and everything outside the league.
 */
export function createSupabaseMomentReactionRepository(
  client: SupabaseClient,
): MomentReactionRepository {
  const write = async (fn: string, args: Record<string, unknown>) => {
    const { error } = await client.rpc(fn, args);
    if (!error) return "done" as const;
    throwIfSuspended(error);
    if (REFUSED.has(error.code)) return "refused" as const;
    return fail();
  };
  return {
    async list(leagueId) {
      const { data, error } = await client.rpc("league_feed_reactions", { p_league: leagueId });
      if (error) fail();
      return ((data ?? []) as ReactionRow[]).map(
        (row): MomentResponse => ({
          id: row.id,
          momentKey: row.moment_key,
          kind: row.kind,
          code: row.code,
          pseudo: row.pseudo,
          bib: bibOf(row.bib_number, row.bib_color),
          mine: row.mine,
          reported: row.reported,
        }),
      );
    },

    addReaction: (leagueId, momentKey, reaction) =>
      write("add_moment_reaction", { p_league: leagueId, p_key: momentKey, p_code: reaction }),

    removeReaction: (leagueId, momentKey, reaction) =>
      write("remove_moment_reaction", { p_league: leagueId, p_key: momentKey, p_code: reaction }),

    sendMessage: (leagueId, momentKey, message) =>
      write("send_moment_message", { p_league: leagueId, p_key: momentKey, p_code: message }),

    async report(reactionId) {
      const { error } = await client.rpc("report_moment_reaction", { p_reaction: reactionId });
      if (!error) return "done";
      throwIfSuspended(error);
      if (error.code === "P0002" || error.code === "22P02") return "unknown";
      if (error.code === "FT035") return "too_many";
      return fail();
    },
  };
}
