import { describe, expect, it } from "vitest";

import type { Animal } from "@/domain/band";
import { MIN_FAMILY_PLAYERS } from "@/domain/family-ranking";

import {
  countFamilyPlayers,
  getFamilyRanking,
  type FamilyRankingRepository,
} from "./family-ranking";
import type { RankingLine, RankingRepository } from "./rankings";

const line = (userId: string, points: number, eventId = "e1"): RankingLine => ({
  userId,
  pseudo: userId.toUpperCase(),
  bib: { number: 7, color: "blue" },
  points,
  reasons: [],
  eventId,
  eventStartsAt: "2026-11-23T19:00:00.000Z",
});

// Application tests do not import the infra layer: a few lines of fake are enough here.
const families = (members: Partial<Record<Animal, string[]>>): FamilyRankingRepository => ({
  members: async (animal) => members[animal] ?? [],
  counts: async () =>
    Object.fromEntries(Object.entries(members).map(([a, ids]) => [a, ids.length])) as Partial<
      Record<Animal, number>
    >,
});

const ranking = (lines: RankingLine[]): RankingRepository & { reads: number } => {
  const repo = {
    reads: 0,
    competitionLines: async () => {
      repo.reads += 1;
      return lines;
    },
  };
  return repo;
};

const sprinters = ["a", "b", "c", "d", "e"];

describe("a player looks at the ranking of the cheetahs", () => {
  it("ranks only the sprinters who agreed, on the points of the season", async () => {
    // given five sprinters who agreed, and a player who did not
    const lines = [line("a", 10), line("b", 30), line("c", 20), line("stranger", 50)];
    // when the ranking of the cheetahs is read
    const shown = await getFamilyRanking({
      ranking: ranking(lines),
      families: families({ guepard: sprinters }),
    }).execute({ animal: "guepard", competitionSlugs: ["s1"] });
    // then the sprinters who agreed are ranked, the other never appears
    expect(shown.players).toBe(5);
    expect(shown.rows?.map((r) => [r.userId, r.rank])).toEqual([
      ["b", 1],
      ["c", 2],
      ["a", 3],
    ]);
  });

  it("adds up the points of every competition of the season", async () => {
    const shown = await getFamilyRanking({
      ranking: ranking([line("a", 10, "e1"), line("a", 5, "e2"), line("b", 12)]),
      families: families({ guepard: sprinters }),
    }).execute({ animal: "guepard", competitionSlugs: ["s1"] });
    expect(shown.rows?.[0]).toMatchObject({ userId: "a", points: 15, rank: 1 });
  });

  it("waits for enough players before showing a ranking, without reading the points", async () => {
    // given three foxes who agreed
    const points = ranking([line("a", 10)]);
    // when the ranking of the foxes is read
    const shown = await getFamilyRanking({
      ranking: points,
      families: families({ renard: ["a", "b", "c"] }),
    }).execute({ animal: "renard", competitionSlugs: ["s1"] });
    // then it says how many they are, and shows no ranking
    expect(shown).toEqual({ animal: "renard", players: 3, rows: null });
    expect(points.reads).toBe(0);
    expect(3).toBeLessThan(MIN_FAMILY_PLAYERS);
  });
});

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
