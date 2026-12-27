import { validateOutfit, type Outfit, type OutfitInput, type OutfitUnlocks } from "@/domain/outfit";

import { UseCaseError } from "./errors";

/** Port: the outfit of the signed-in player (#2579). Real adapter = Supabase, fake = in memory. */
export interface OutfitRepository {
  /** The outfit of a player, theirs or another's; null for a player without profile. */
  find(userId: string): Promise<Outfit | null>;
  /** What the signed-in player won: never asked about another player. */
  myUnlocks(): Promise<OutfitUnlocks>;
  /** "locked": a part of the outfit that changes is not won yet; nothing is saved. */
  save(userId: string, outfit: Outfit): Promise<"saved" | "locked">;
}

/** The player changes their outfit. The database checks again what they won. */
export function saveOutfit(ports: { outfits: OutfitRepository }) {
  return {
    async execute(input: { userId: string; outfit: OutfitInput }): Promise<void> {
      const result = validateOutfit(input.outfit);
      if (!result.ok) throw new UseCaseError(result.code);
      const outcome = await ports.outfits.save(input.userId, result.outfit);
      if (outcome === "locked") throw new UseCaseError("OUTFIT_LOCKED");
    },
  };
}
