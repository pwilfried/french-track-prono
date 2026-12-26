import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { PseudoReportRepository } from "@/application/pseudo-reports";

import { throwIfSuspended } from "./suspended-player";

/** The client must carry the player's session: the database reads who reports from it. */
export function createSupabasePseudoReportRepository(
  client: SupabaseClient,
): PseudoReportRepository {
  return {
    async listMine() {
      const { data, error } = await client.rpc("my_pseudo_reports");
      if (error) throw new UseCaseError("REPORT_UNAVAILABLE");
      return (data as { pseudo: string }[]).map((row) => row.pseudo);
    },

    async report(pseudo, reason) {
      const { error } = await client.rpc("report_pseudo", { p_pseudo: pseudo, p_reason: reason });
      if (!error) return "done";
      throwIfSuspended(error);
      if (error.code === "P0002") return "unknown";
      if (error.code === "FT035") return "too_many";
      throw new UseCaseError("REPORT_UNAVAILABLE");
    },
  };
}
