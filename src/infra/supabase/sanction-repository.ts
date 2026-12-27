import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { SanctionRepository } from "@/application/sanctions";
import type { Sanction } from "@/domain/sanction";

type Row = {
  id: string;
  kind: Sanction["kind"];
  reason: string;
  starts_at: string;
  ends_at: string | null;
  running: boolean;
  read: boolean;
  new_pseudo: string | null;
};

/** The client must carry the player's session: a player reads only their own sanctions. */
export function createSupabaseSanctionRepository(client: SupabaseClient): SanctionRepository {
  return {
    async listMine() {
      const { data, error } = await client.rpc("my_sanctions");
      if (error) throw new UseCaseError("PROFILE_UNAVAILABLE");
      return (data as Row[]).map((row) => ({
        id: row.id,
        kind: row.kind,
        reason: row.reason,
        startsAt: new Date(row.starts_at),
        endsAt: row.ends_at === null ? null : new Date(row.ends_at),
        running: row.running,
        read: row.read,
        newPseudo: row.new_pseudo,
      }));
    },

    async markRead(id) {
      const { error } = await client.rpc("mark_my_sanction_read", { p_sanction: id });
      if (error) throw new UseCaseError("PROFILE_UNAVAILABLE");
    },
  };
}
