import { describe, expect, it } from "vitest";

import type { MyFinalsReader } from "@/application/personal-bests";

/**
 * One competition of its own (in `place`, last day `endsOn`), two finals: Ana scored 8 then 10 + 2
 * (two lines of the general ranking on f2) and 20 on a heat; Bob scored 3 on f1.
 */
export type MyFinalsWorld = {
  ana: MyFinalsReader;
  bob: MyFinalsReader;
  f1: { id: string; startsAt: string };
  f2: { id: string; startsAt: string };
  place: string;
  endsOn: string;
};

/** Contract of the MyFinalsReader port (#1828), run against the in-memory fake AND Supabase. */
export function myFinalsReaderContract(name: string, world: () => Promise<MyFinalsWorld>) {
  describe(`MyFinalsReader contract: ${name}`, () => {
    it("reads the signed-in player's finals with the points of the general ranking", async () => {
      const w = await world();
      const final = (f: { id: string; startsAt: string }, points: number) => ({
        eventId: f.id,
        discipline: "100 m",
        family: "sprint",
        startsAt: f.startsAt,
        competitionEndsOn: w.endsOn,
        place: w.place,
        points,
      });
      expect(await w.ana.read()).toEqual([final(w.f1, 8), final(w.f2, 12)]);
    });

    it("never gives another player's finals", async () => {
      const w = await world();
      expect((await w.bob.read()).map((f) => [f.eventId, f.points])).toEqual([[w.f1.id, 3]]);
    });
  });
}
