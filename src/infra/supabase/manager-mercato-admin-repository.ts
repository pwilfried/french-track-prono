import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type {
  ManagerMercatoAdminRepository,
  MercatoParticipantStatus,
} from "@/application/manager-mercatos-admin";

/** The client must carry the admin's session: the database functions check it (#1314). */
export function createSupabaseManagerMercatoAdminRepository(
  client: SupabaseClient,
): ManagerMercatoAdminRepository {
  return {
    async statuses(leagueId) {
      const { data, error } = await client.rpc("admin_manager_mercato_members", {
        p_league: leagueId,
      });
      if (error?.code === "42501") return "not_admin";
      if (error) throw new UseCaseError("LEAGUES_UNAVAILABLE");
      return (data as { status: MercatoParticipantStatus }[]).map((row) => row.status);
    },

    async rerun(leagueId) {
      const { data, error } = await client.rpc("admin_rerun_manager_round", { p_league: leagueId });
      if (!error) return { ok: true, closed: Number(data) };
      if (error.code === "42501") return { ok: false, reason: "not_admin" };
      if (error.code === "P0002" || error.code === "22P02") return { ok: false, reason: "unknown" };
      return { ok: false, reason: "failed", code: error.code || "unknown" };
    },
  };
}
