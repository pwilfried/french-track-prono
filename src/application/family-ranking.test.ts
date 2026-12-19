import { describe, expect, it } from "vitest";

import type { Animal } from "@/domain/band";

import { countFamilyPlayers, type FamilyRankingRepository } from "./family-ranking";

// Application tests do not import the infra layer: a few lines of fake are enough here.
const families = (members: Partial<Record<Animal, string[]>>): FamilyRankingRepository => ({
  members: async (animal) => members[animal] ?? [],
  counts: async () =>
    Object.fromEntries(Object.entries(members).map(([a, ids]) => [a, ids.length])) as Partial<
      Record<Animal, number>
    >,
});

const sprinters = ["a", "b", "c", "d", "e"];

describe("the other families of the sheet", () => {
  it("count the players who agreed in each family, none when nobody did", async () => {
    const counts = await countFamilyPlayers({
      families: families({ guepard: sprinters, ours: ["x"] }),
    }).execute();
    expect(counts.guepard).toBe(5);
    expect(counts.ours).toBe(1);
    expect(counts.renard).toBe(0);
  });
});
