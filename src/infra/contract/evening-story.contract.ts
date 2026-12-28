import { beforeAll, describe, expect, it } from "vitest";

import type { EveningStoryReader } from "@/application/evening-story";

/**
 * An evening of its own with two finals and four athletes on each start list: `lockedEventId`, where
 * all but c have odds, predicted by two players (a b « autre athlète », then b a « autre athlète »)
 * with the result a b c and a FrenchTrack podium b a c worth 5 points, beaten by one of the two;
 * `openEventId`, predicted too but still open.
 */
export type EveningStoryWorld = {
  admin: EveningStoryReader;
  fan: EveningStoryReader;
  competitionSlug: string;
  day: string;
  lockedEventId: string;
  openEventId: string;
  athleteIds: string[];
};

/** Contract of the EveningStoryReader port (#2619), run against the in-memory fake AND Supabase. */
export function eveningStoryContract(name: string, world: () => Promise<EveningStoryWorld>) {
  describe(`EveningStoryReader contract: ${name}`, () => {
    let w: EveningStoryWorld;
    beforeAll(async () => {
      w = await world();
    });

    it("refuses a player who is not an admin", async () => {
      await expect(w.fan.read(w.competitionSlug, w.day)).rejects.toMatchObject({
        code: "NOT_ADMIN",
      });
    });

    it("counts the predictions of a locked final against its result", async () => {
      const evening = await w.admin.read(w.competitionSlug, w.day);
      const [a, b, c, d] = w.athleteIds;

      expect(evening?.players).toBe(2);
      const final = evening?.finals.find((f) => f.eventId === w.lockedEventId);
      expect(final).toMatchObject({
        discipline: "100 m",
        family: "sprint",
        gender: "F",
        locked: true,
        cancelled: false,
        finished: true,
        counts: {
          predictions: 2,
          exactPlaces: 4,
          perfect: 1,
          others: { first: 0, second: 0, third: 2 },
          challenge: { podium: [b, a, c], points: 5, players: 2, beatenBy: 1 },
        },
      });
      const places = final?.counts?.athletes.map((x) => [
        x.athleteId,
        x.first,
        x.second,
        x.third,
        x.rank,
        x.withoutOdds,
      ]);
      expect(places).toHaveLength(4);
      expect(places).toEqual(
        expect.arrayContaining([
          [a, 1, 1, 0, 1, false],
          [b, 1, 1, 0, 2, false],
          [c, 0, 0, 0, 3, true],
          [d, 0, 0, 0, null, false],
        ]),
      );
    });

    it("gives no count on a final still open", async () => {
      const evening = await w.admin.read(w.competitionSlug, w.day);

      expect(evening?.finals.find((f) => f.eventId === w.openEventId)).toMatchObject({
        locked: false,
        finished: false,
        counts: null,
      });
    });

    it("knows no evening for another competition, another day or a day that is no date", async () => {
      expect(await w.admin.read("no-such-competition", w.day)).toBeNull();
      expect(await w.admin.read(w.competitionSlug, "2001-01-01")).toBeNull();
      expect(await w.admin.read(w.competitionSlug, "demain")).toBeNull();
      expect(await w.admin.read(w.competitionSlug, "2031-02-31")).toBeNull();
    });
  });
}
