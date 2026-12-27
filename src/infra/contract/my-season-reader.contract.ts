import { describe, expect, it } from "vitest";

import type { MySeasonData, MySeasonReader } from "@/application/my-season-data";

/**
 * Two competitions of their own, one final each (e1, e2). Ana scored 12 on e1 (perfect podium)
 * and predicted e1 and e2. Bob scored 3 on e1 (the winner, a French athlete he picked first) and
 * 5 on e2; he predicted e1 only. A second final of the first competition is cancelled: nobody
 * predicted it.
 */
export type MySeasonWorld = {
  competitionSlugs: [string, string];
  /** The season as Bob reads it, and as Ana reads it. */
  bob: { userId: string; reader: MySeasonReader };
  ana: { userId: string; reader: MySeasonReader };
  e1: { id: string; startsAt: string };
  e2: { id: string; startsAt: string };
  cancelledId: string;
};

/** The lists in a stable order, whatever the order the adapter gives them in. */
const sorted = (season: MySeasonData) => ({
  ...season,
  finals: [...season.finals].sort((a, b) => a.eventId.localeCompare(b.eventId)),
  lines: [...season.lines].sort((a, b) => a.eventId.localeCompare(b.eventId)),
  computedEvents: [...season.computedEvents].sort((a, b) => a.eventId.localeCompare(b.eventId)),
  predictedEventIds: [...season.predictedEventIds].sort(),
  frenchWinnerEventIds: [...season.frenchWinnerEventIds].sort(),
});

/** Contract of the MySeasonReader port (#1853), run against the in-memory fake AND Supabase. */
export function mySeasonReaderContract(name: string, world: () => Promise<MySeasonWorld>) {
  describe(`MySeasonReader contract: ${name}`, () => {
    it("reads the signed-in player's season over every competition at once", async () => {
      const w = await world();
      const [c1, c2] = w.competitionSlugs;
      const season = await w.bob.reader.read(w.bob.userId, w.competitionSlugs);

      const line = (eventId: string, eventStartsAt: string) => ({
        eventId,
        eventStartsAt,
        discipline: "100 m",
        gender: "F" as const,
        family: "sprint" as const,
      });
      expect(sorted(season)).toEqual(
        sorted({
          rank: 2,
          players: 2,
          points: 8,
          lines: [
            { ...line(w.e1.id, w.e1.startsAt), points: 3, reasons: [{ kind: "exact", slot: 1 }] },
            { ...line(w.e2.id, w.e2.startsAt), points: 5, reasons: [] },
          ],
          computedEvents: [
            { eventId: w.e1.id, startsAt: w.e1.startsAt, points: 15 },
            { eventId: w.e2.id, startsAt: w.e2.startsAt, points: 5 },
          ],
          finals: [
            { eventId: w.e1.id, startsAt: w.e1.startsAt, competitionSlug: c1 },
            { eventId: w.e2.id, startsAt: w.e2.startsAt, competitionSlug: c2 },
          ],
          predictedEventIds: [w.e1.id],
          frenchWinnerEventIds: [w.e1.id],
        }),
      );
    });

    it("never gives a player another player's predictions or lines", async () => {
      const w = await world();

      // Bob reads his own prediction only, even asked with Ana's id: Ana's e2 stays hers.
      const asBob = await w.bob.reader.read(w.ana.userId, w.competitionSlugs);
      expect(asBob.predictedEventIds).toEqual([w.e1.id]);
      expect(asBob.points).toBe(8);
      const asAna = await w.ana.reader.read(w.ana.userId, w.competitionSlugs);
      expect([...asAna.predictedEventIds].sort()).toEqual([w.e1.id, w.e2.id].sort());
      expect(asAna).toMatchObject({ rank: 1, points: 12, frenchWinnerEventIds: [] });
      expect(asAna.lines.map((l) => l.eventId)).toEqual([w.e1.id]);
    });

    it("leaves a cancelled final out of the finals to predict", async () => {
      const w = await world();

      const { finals } = await w.bob.reader.read(w.bob.userId, [w.competitionSlugs[0]]);
      const ids = finals.map((f) => f.eventId);
      expect(ids).toContain(w.e1.id);
      expect(ids).not.toContain(w.cancelledId);
    });

    it("counts the competitions given only", async () => {
      const w = await world();

      const first = await w.bob.reader.read(w.bob.userId, [w.competitionSlugs[0]]);
      expect(first).toMatchObject({ rank: 2, players: 2, points: 3 });
      expect(await w.bob.reader.read(w.bob.userId, [`other-${crypto.randomUUID()}`])).toEqual({
        rank: null,
        players: 0,
        points: 0,
        lines: [],
        computedEvents: [],
        finals: [],
        predictedEventIds: [],
        frenchWinnerEventIds: [],
      });
    });
  });
}
