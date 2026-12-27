import { describe, expect, it } from "vitest";

import type { RankingPageRepository } from "@/application/ranking-page";

import { TEST_OUTFIT } from "./test-player";

export type RankingPageWorld = {
  /** The rankings, read by the reader. */
  pages: RankingPageRepository;
  /** Two competitions of their own, one event each. */
  competitions: [string, string];
  /**
   * A new player (or the reader, `me`) scores in each competition (null: no line there), a
   * perfect podium in the first one when `perfect`; returns their pseudo.
   */
  score(
    points: [number | null, number | null],
    options?: { perfect?: boolean; me?: boolean; clubId?: string },
  ): Promise<string>;
  /** A validated club of its own; returns its id and name. */
  club(): Promise<{ id: string; name: string }>;
};

const byPseudo = (a: string, b: string) => a.localeCompare(b, "fr", { sensitivity: "base" });

/** Contract of the RankingPageRepository port (#1854), run against the in-memory fake AND Supabase. */
export function rankingPageContract(name: string, world: () => Promise<RankingPageWorld>) {
  describe(`RankingPageRepository contract: ${name}`, () => {
    it("adds up each player's points over the competitions and ranks them as the domain does", async () => {
      const w = await world();
      const a = await w.score([10, 5]);
      const b = await w.score([15, 0]);
      const c = await w.score([3, null]);
      const d = await w.score([3, null], { perfect: true });

      const page = await w.pages.page({ competitionSlugs: w.competitions, offset: 0, limit: 100 });

      expect(page.players).toBe(4);
      // a and b tie on 15 and are listed by pseudo; d's perfect podium puts them above c.
      expect(page.lines.map((l) => [l.line, l.pseudo, l.points, l.rank])).toEqual([
        [1, [a, b].sort(byPseudo)[0], 15, 1],
        [2, [a, b].sort(byPseudo)[1], 15, 1],
        [3, d, 3, 3],
        [4, c, 3, 4],
      ]);
      expect(page.lines.find((l) => l.pseudo === d)).toMatchObject({
        perfectPodiums: 1,
        change: null,
        isMe: false,
      });
    });

    it("counts only the competitions asked", async () => {
      const w = await world();
      const a = await w.score([10, 5]);
      const b = await w.score([15, 0]);

      const page = await w.pages.page({
        competitionSlugs: [w.competitions[0]],
        offset: 0,
        limit: 100,
      });

      expect(page.lines.map((l) => [l.pseudo, l.points, l.rank])).toEqual([
        [b, 15, 1],
        [a, 10, 2],
      ]);
    });

    it("reads one page, and always the reader's line with their neighbours and the player ahead", async () => {
      const w = await world();
      for (const points of [60, 50, 40, 30, 20, 10]) await w.score([points, null]);
      const me = await w.score([5, null], { me: true });

      const page = await w.pages.page({ competitionSlugs: w.competitions, offset: 0, limit: 1 });

      expect(page.players).toBe(7);
      expect(page.lines.map((l) => [l.line, l.points, l.isMe])).toEqual([
        [1, 60, false],
        [5, 20, false],
        [6, 10, false],
        [7, 5, true],
      ]);
      expect(page.lines.at(-1)).toMatchObject({ pseudo: me, outfit: TEST_OUTFIT });
    });

    it("reads the page after the offset", async () => {
      const w = await world();
      for (const points of [60, 50, 40, 30]) await w.score([points, null]);

      const page = await w.pages.page({ competitionSlugs: w.competitions, offset: 1, limit: 2 });

      expect(page.lines.map((l) => [l.line, l.points])).toEqual([
        [2, 50],
        [3, 40],
      ]);
    });

    it("counts the places won since the ranking of the previous competitions", async () => {
      const w = await world();
      const a = await w.score([0, 30]);
      const b = await w.score([10, 0]);
      const c = await w.score([null, 20]);

      const page = await w.pages.page({
        competitionSlugs: w.competitions,
        previousSlugs: [w.competitions[0]],
        offset: 0,
        limit: 100,
      });

      // a was 2nd, b 1st; c was not ranked.
      expect(page.lines.map((l) => [l.pseudo, l.rank, l.change])).toEqual([
        [a, 1, 1],
        [c, 2, null],
        [b, 3, -2],
      ]);
    });

    it("ranks the clubs on the average points of their players, the reader's line marked", async () => {
      const w = await world();
      const club = await w.club();
      const small = await w.club();
      const x = await w.score([9, null], { clubId: club.id });
      const y = await w.score([6, null], { clubId: club.id });
      const me = await w.score([3, null], { clubId: club.id, me: true });
      await w.score([30, null], { clubId: small.id });
      await w.score([30, null], { clubId: small.id });

      const clubs = await w.pages.clubs({ competitionSlugs: w.competitions, minPlayers: 3 });

      expect(clubs).toEqual([
        {
          clubId: club.id,
          name: club.name,
          players: 3,
          average: 6,
          rank: 1,
          members: [
            { pseudo: x, points: 9, isMe: false },
            { pseudo: y, points: 6, isMe: false },
            { pseudo: me, points: 3, isMe: true },
          ],
        },
      ]);
    });
  });
}
