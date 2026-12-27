import { ANIMALS, BAND_ORDER, type Animal } from "@/domain/band";

import { UseCaseError } from "./errors";
import type { OutfitRepository } from "./save-outfit";

/** An animal the player won and was not told about, with the first final that gave it. */
export type NewAnimal = { animal: Animal; discipline: string; gender: "F" | "M" | "X" };

/** Port: the announcements of the signed-in player (#2586). Real = Supabase, fake = in memory. */
export interface NewAnimalRepository {
  mine(): Promise<NewAnimal[]>;
  markSeen(animals: readonly Animal[]): Promise<void>;
}

const known = (names: readonly string[]) => ANIMALS.filter((a) => names.includes(a));

/** The animals to announce, all on one screen. */
export function getNewAnimals(ports: { newAnimals: NewAnimalRepository }) {
  return {
    async execute(): Promise<NewAnimal[]> {
      const won = await ports.newAnimals.mine();
      return won.sort((a, b) => BAND_ORDER.indexOf(a.animal) - BAND_ORDER.indexOf(b.animal));
    },
  };
}

/** The player closed the announcement: it does not come back. */
export function markAnimalsSeen(ports: { newAnimals: NewAnimalRepository }) {
  return {
    async execute(input: { animals: readonly string[] }): Promise<void> {
      const animals = known(input.animals);
      if (animals.length > 0) await ports.newAnimals.markSeen(animals);
    },
  };
}

/** « Le porter »: the player wears one of the animals announced; the rest of the outfit stays. */
export function wearAnimal(ports: { outfits: OutfitRepository; newAnimals: NewAnimalRepository }) {
  return {
    async execute(input: {
      userId: string;
      animal: string;
      shown: readonly string[];
    }): Promise<void> {
      const [animal] = known([input.animal]);
      if (!animal) throw new UseCaseError("OUTFIT_INVALID");
      const outfit = await ports.outfits.find(input.userId);
      if (!outfit) throw new UseCaseError("PROFILE_UNAVAILABLE");
      const outcome = await ports.outfits.save(input.userId, { ...outfit, animal });
      if (outcome === "locked") throw new UseCaseError("OUTFIT_LOCKED");
      await markAnimalsSeen(ports).execute({ animals: input.shown });
    },
  };
}
