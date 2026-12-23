import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { MyFinalsReader } from "@/application/personal-bests";
import type { PbFinal } from "@/domain/personal-best";

/**
 * The signed-in player's finals (#1828). The client must carry the player's session: `my_finals`
 * reads the caller's own lines (auth.uid()), never another player's.
 */
export function createSupabaseMyFinalsReader(client: SupabaseClient): MyFinalsReader {
  return {
    async read() {
      const { data, error } = await client.rpc("my_finals");
      if (error || !Array.isArray(data)) throw new UseCaseError("PERSONAL_BESTS_UNAVAILABLE");
      // Postgres writes its timestamps with an offset: the app compares them as ISO 8601 UTC.
      return (data as PbFinal[]).map((f) => ({
        ...f,
        startsAt: new Date(f.startsAt).toISOString(),
      }));
    },
  };
}
