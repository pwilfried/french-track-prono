import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { NewAnimal, NewAnimalRepository } from "@/application/new-animals";

const fail = (): never => {
  throw new UseCaseError("PROFILE_UNAVAILABLE");
};

/** The client must carry the player's session: both functions only speak of the caller. */
export function createSupabaseNewAnimalRepository(client: SupabaseClient): NewAnimalRepository {
  return {
    async mine() {
      const { data, error } = await client.rpc("my_new_animals");
      if (error) fail();
      return data as NewAnimal[];
    },

    async markSeen(animals) {
      const { error } = await client.rpc("mark_my_animals_seen", { p_animals: animals });
      if (error) fail();
    },
  };
}
