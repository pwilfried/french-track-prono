import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { FamilyRankingRepository } from "@/application/family-ranking";
import { ANIMALS, type Animal } from "@/domain/band";

const isAnimal = (value: string): value is Animal => (ANIMALS as readonly string[]).includes(value);

/**
 * The players of each family who agreed (#1342), read by two database functions: player_details
 * stays private, only ids and counts come out. The client must carry a player's session.
 */
export function createSupabaseFamilyRankingRepository(
  client: SupabaseClient,
): FamilyRankingRepository {
  return {
    async members(animal) {
      const { data, error } = await client.rpc("family_ranking_members", { p_animal: animal });
      if (error) throw new UseCaseError("RANKING_UNAVAILABLE");
      return ((data ?? []) as { profile_id: string }[]).map((row) => row.profile_id);
    },
    async counts() {
      const { data, error } = await client.rpc("family_ranking_counts");
      if (error) throw new UseCaseError("RANKING_UNAVAILABLE");
      const counts: Partial<Record<Animal, number>> = {};
      for (const row of (data ?? []) as { animal: string; players: number }[]) if (isAnimal(row.animal)) counts[row.animal] = row.players;
      return counts;
    },
  };
}
