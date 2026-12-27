import { describe, expect, it } from "vitest";

import type { EveningRankingRepository } from "@/application/rankings";

import { TEST_OUTFIT } from "./test-player";

/**
 * A competition of its own with one final on `day`: Ana 12 (perfect podium), Bob 3 (winner found),
 * read by Bob. Both wear TEST_OUTFIT.
 */
export type EveningWorld = {
  competitionSlug: string;
  /** The competition day of the final, YYYY-MM-DD. */
  day: string;
  ana: { userId: string; pseudo: string };
  bob: { userId: string; pseudo: string };
  reader: EveningRankingRepository;
};

const dayAfter = (day: string) =>
  new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Contract of the EveningRankingRepository port (#1953), run against the fake AND Supabase. */
export function eveningRankingRepositoryContract(name: string, world: () => Promise<EveningWorld>) {
  describe(`EveningRankingRepository contract: ${name}`, () => {
    it("ranks the players of the evening on its points, one line each", async () => {
      const w = await world();

      const tonight = await w.reader.evening({
        competitionSlugs: [w.competitionSlug],
        today: w.day,
      });

      expect(tonight).toEqual({
        day: w.day,
        rows: [
          {
            userId: w.ana.userId,
            pseudo: w.ana.pseudo,
            outfit: TEST_OUTFIT,
            club: null,
            points: 12,
            perfectPodiums: 1,
            winnersFound: 0,
            rank: 1,
            change: null,
          },
          {
            userId: w.bob.userId,
            pseudo: w.bob.pseudo,
            outfit: TEST_OUTFIT,
            club: null,
            points: 3,
            perfectPodiums: 0,
            winnersFound: 1,
            rank: 2,
            change: null,
          },
        ],
      });
    });

    it("shows the last evening with points on a day without finals", async () => {
      const w = await world();

      const tonight = await w.reader.evening({
        competitionSlugs: [w.competitionSlug],
        today: dayAfter(w.day),
      });

      expect(tonight.day).toBe(w.day);
      expect(tonight.rows.map((r) => r.points)).toEqual([12, 3]);
    });

    it("stays on today, empty, while tonight's finals wait for their results", async () => {
      const w = await world();
      const today = dayAfter(w.day);

      expect(
        await w.reader.evening({ competitionSlugs: [w.competitionSlug], today, finalsToday: true }),
      ).toEqual({ day: today, rows: [] });
    });

    it("reads nothing for another competition", async () => {
      const w = await world();

      expect(
        await w.reader.evening({
          competitionSlugs: [`other-${crypto.randomUUID()}`],
          today: w.day,
        }),
      ).toEqual({ day: w.day, rows: [] });
    });
  });
}
