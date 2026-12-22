import { describe, expect, it } from "vitest";

import type { RankingLine, RankingRepository } from "@/application/rankings";

/** A competition of its own with two score lines: Ana 12 (perfect, with the points of each league joker), Bob 3 (winner). */
export type RankingWorld = {
  competitionSlug: string;
  expected: RankingLine[];
  reader: RankingRepository;
};

/** Contract of the RankingRepository port, run against the in-memory fake AND Supabase. */
export function rankingRepositoryContract(name: string, world: () => Promise<RankingWorld>) {
  const byUser = (lines: RankingLine[]) =>
    [...lines].sort((a, b) => a.userId.localeCompare(b.userId));

  describe(`RankingRepository contract: ${name}`, () => {
    it("reads every score line of a competition with the pseudos and the points of the league jokers", async () => {
      const w = await world();

      expect(byUser(await w.reader.competitionLines(w.competitionSlug))).toEqual(
        byUser(w.expected),
      );
    });

    it("reads only the lines of the players given (#1955)", async () => {
      const w = await world();
      const first = w.expected[0]!.userId;

      expect(await w.reader.competitionLines(w.competitionSlug, [first])).toEqual(
        w.expected.filter((l) => l.userId === first),
      );
      expect(await w.reader.competitionLines(w.competitionSlug, [])).toEqual([]);
    });

    it("reads nothing for another competition", async () => {
      const w = await world();

      expect(await w.reader.competitionLines(`other-${crypto.randomUUID()}`)).toEqual([]);
    });
  });
}
