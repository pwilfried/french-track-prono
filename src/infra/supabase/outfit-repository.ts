import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { OutfitRepository } from "@/application/save-outfit";
import { ANIMALS } from "@/domain/band";
import { outfitOf } from "@/domain/outfit";

/** The client must carry the player's session: a player only changes their own outfit. */
export function createSupabaseOutfitRepository(client: SupabaseClient): OutfitRepository {
  return {
    async find(userId) {
      const { data, error } = await client
        .from("profiles")
        .select("outfit")
        .eq("id", userId)
        .maybeSingle<{ outfit: unknown }>();
      if (error) throw new UseCaseError("PROFILE_UNAVAILABLE");
      return data && outfitOf(data.outfit);
    },

    async myUnlocks() {
      const { data, error } = await client
        .rpc("my_outfit_unlocks")
        .single<{ animals: string[]; laurel: boolean }>();
      if (error) throw new UseCaseError("PROFILE_UNAVAILABLE");
      return {
        animals: ANIMALS.filter((animal) => data.animals.includes(animal)),
        laurel: data.laurel,
      };
    },

    async save(userId, outfit) {
      const { error } = await client
        .from("profiles")
        .update({
          animal: outfit.animal,
          singlet_pattern: outfit.pattern,
          bib_color: outfit.color,
          pattern_color: outfit.patternColor,
          bib_number: outfit.number,
          accessory: outfit.accessory,
        })
        .eq("id", userId);
      if (!error) return "saved";
      if (error.code === "FT140") return "locked";
      throw new UseCaseError("PROFILE_UNAVAILABLE");
    },
  };
}
