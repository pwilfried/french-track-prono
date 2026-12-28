import { describe, expect, it } from "vitest";

import type { NewAnimalRepository } from "@/application/new-animals";

/**
 * Contract of the NewAnimalRepository port, run against the in-memory fake AND the real Supabase
 * adapter. `newPlayer` gives a player whose only point is in a women's javelin final.
 */
export function newAnimalRepositoryContract(
  name: string,
  newPlayer: () => Promise<NewAnimalRepository>,
) {
  describe(`NewAnimalRepository contract: ${name}`, () => {
    it("announces an animal won, with the final that gave it", async () => {
      const newAnimals = await newPlayer();

      expect(await newAnimals.mine()).toEqual([
        { animal: "ours", discipline: "Javelot", gender: "F" },
      ]);
    });

    it("does not announce it again once seen, however often it is marked", async () => {
      const newAnimals = await newPlayer();

      await newAnimals.markSeen(["ours"]);
      await newAnimals.markSeen(["ours"]);

      expect(await newAnimals.mine()).toEqual([]);
    });

    it("keeps what several tabs mark at the same time", async () => {
      const newAnimals = await newPlayer();

      await Promise.all(
        (["chat", "ours", "renard", "ours"] as const).map((animal) =>
          newAnimals.markSeen([animal]),
        ),
      );

      expect(await newAnimals.mine()).toEqual([]);
    });
  });
}
