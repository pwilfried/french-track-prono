import { describe, expect, it } from "vitest";

import { DEFAULT_OUTFIT } from "@/domain/outfit";

import {
  getNewAnimals,
  markAnimalsSeen,
  wearAnimal,
  type NewAnimal,
  type NewAnimalRepository,
} from "./new-animals";
import type { OutfitRepository } from "./save-outfit";

const bear = { animal: "ours", discipline: "Javelot", gender: "F" } as const;
const kangaroo = { animal: "kangourou", discipline: "Triple saut", gender: "F" } as const;

/** A player who won the bear and the kangaroo and was told about neither. */
function given() {
  let mine = DEFAULT_OUTFIT;
  let unseen: NewAnimal[] = [bear, kangaroo];
  const newAnimals: NewAnimalRepository = {
    mine: async () => [...unseen],
    markSeen: async (animals) => {
      unseen = unseen.filter((u) => !animals.includes(u.animal));
    },
  };
  const outfits: OutfitRepository = {
    find: async () => mine,
    myUnlocks: async () => ({ animals: ["lievre", "kangourou", "ours"], laurel: false }),
    save: async (_userId, outfit) => {
      if (!["lievre", "kangourou", "ours"].includes(outfit.animal)) return "locked";
      mine = outfit;
      return "saved";
    },
  };
  return { newAnimals, outfits };
}

describe("new animals", () => {
  it("lists every animal won and not announced, in the order of the band", async () => {
    const ports = given();

    expect(await getNewAnimals(ports).execute()).toEqual([kangaroo, bear]);
  });

  it("does not announce an animal again once it was seen", async () => {
    const ports = given();

    await markAnimalsSeen(ports).execute({ animals: ["ours"] });

    expect(await getNewAnimals(ports).execute()).toEqual([kangaroo]);
  });

  it("dresses the player with the chosen animal and remembers all those shown", async () => {
    const ports = given();
    const before = await ports.outfits.find("me");

    await wearAnimal(ports).execute({
      userId: "me",
      animal: "ours",
      shown: ["kangourou", "ours"],
    });

    expect(await ports.outfits.find("me")).toEqual({ ...before, animal: "ours" });
    expect(await getNewAnimals(ports).execute()).toEqual([]);
  });

  it("keeps the outfit saved from another tab since the announcement was shown", async () => {
    const ports = given();
    const since = { ...DEFAULT_OUTFIT, number: 7, accessory: "glasses" } as const;
    await ports.outfits.save("me", since);

    await wearAnimal(ports).execute({ userId: "me", animal: "ours", shown: ["ours"] });

    expect(await ports.outfits.find("me")).toEqual({ ...since, animal: "ours" });
  });

  it("refuses an animal not won and keeps the announcement", async () => {
    const ports = given();

    await expect(
      wearAnimal(ports).execute({ userId: "me", animal: "renard", shown: ["ours"] }),
    ).rejects.toMatchObject({ code: "OUTFIT_LOCKED" });
    expect(await getNewAnimals(ports).execute()).toHaveLength(2);
  });

  it("refuses a name that is no animal of the game", async () => {
    await expect(
      wearAnimal(given()).execute({ userId: "me", animal: "licorne", shown: [] }),
    ).rejects.toMatchObject({ code: "OUTFIT_INVALID" });
  });
});
