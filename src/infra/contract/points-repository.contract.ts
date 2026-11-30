import { describe, expect, it } from "vitest";

import type { PointsRepository, ScoreLine } from "@/application/compute-event-points";
import { DEFAULT_RULES } from "@/domain/scoring";

/**
 * A locked event of its own with an official podium (athletes[0], [1], [2] in this order) and two
 * predictions: the admin's (perfect podium) and the player's (winner only).
 */
export type PointsWorld = {
  competitionSlug: string;
  eventId: string;
  athleteIds: string[];
  adminId: string;
  playerId: string;
  admin: PointsRepository;
  player: PointsRepository;
};

/** Contract of the PointsRepository port, run against the in-memory fake AND Supabase. */
export function pointsRepositoryContract(name: string, world: () => Promise<PointsWorld>) {
  const byUser = (lines: ScoreLine[]) =>
    [...lines].sort((a, b) => a.userId.localeCompare(b.userId));

  describe(`PointsRepository contract: ${name}`, () => {
    it("loads an event with its result, all its predictions and the scoring rules", async () => {
      const w = await world();

      const event = await w.admin.loadEvent(w.eventId);

      expect(Date.parse(event!.lockAt)).toBeLessThanOrEqual(Date.now());
      expect([...event!.results].sort((a, b) => a.rank - b.rank)).toEqual([
        { athleteId: w.athleteIds[0], rank: 1 },
        { athleteId: w.athleteIds[1], rank: 2 },
        { athleteId: w.athleteIds[2], rank: 3 },
      ]);
      expect(event!.predictions.map((p) => [p.userId, p.first, p.second]).sort()).toEqual(
        [
          [w.adminId, w.athleteIds[0], w.athleteIds[1]],
          [w.playerId, w.athleteIds[0], w.athleteIds[3]],
        ].sort(),
      );
      expect(event!.rules).toEqual(DEFAULT_RULES);
    });

    it("loads nothing for an unknown event", async () => {
      const w = await world();

      expect(await w.admin.loadEvent(crypto.randomUUID())).toBeNull();
    });

    it("lets an admin replace the score lines of an event, without duplicates, with the points of each league joker", async () => {
      const w = await world();
      const jokers = {
        double: 24,
        all_or_nothing: 36,
        safety_net: 12,
        spy: 12,
        outsider: 12,
        cocorico: 12,
      };
      const lines: ScoreLine[] = [
        {
          userId: w.adminId,
          points: 12,
          reasons: [{ kind: "perfect_podium" }],
          jokers,
          winnerMark: 9.85,
        },
        { userId: w.playerId, points: 3, reasons: [{ kind: "exact", slot: 1 }] },
      ];

      expect(await w.admin.replaceEventScores(w.eventId, lines)).toBe("saved");
      expect(await w.admin.replaceEventScores(w.eventId, lines)).toBe("saved");

      expect(byUser(await w.player.findEventScores(w.eventId))).toEqual(byUser(lines));
    });

    it("lists only the player's own lines of the competition", async () => {
      const w = await world();
      await w.admin.replaceEventScores(w.eventId, [
        { userId: w.adminId, points: 12, reasons: [{ kind: "perfect_podium" }] },
        { userId: w.playerId, points: 3, reasons: [{ kind: "exact", slot: 1 }] },
      ]);

      const mine = await w.player.listMine(w.playerId, w.competitionSlug);

      expect(mine.filter((l) => l.eventId === w.eventId)).toEqual([
        {
          userId: w.playerId,
          eventId: w.eventId,
          points: 3,
          reasons: [{ kind: "exact", slot: 1 }],
        },
      ]);
      expect(await w.player.listMine(w.playerId, "another-competition")).toEqual([]);
    });

    it("tells which events have a result and which have points", async () => {
      const w = await world();
      expect(await w.admin.progress(w.competitionSlug)).toEqual({
        withResult: [w.eventId],
        scored: [],
      });

      await w.admin.replaceEventScores(w.eventId, [{ userId: w.playerId, points: 3, reasons: [] }]);

      expect(await w.admin.progress(w.competitionSlug)).toEqual({
        withResult: [w.eventId],
        scored: [w.eventId],
      });
    });

    it("lists the events of the competition: final, start time and result", async () => {
      const w = await world();

      const events = await w.admin.competitionEvents(w.competitionSlug);

      expect(events.find((e) => e.eventId === w.eventId)).toEqual({
        eventId: w.eventId,
        final: true,
        startsAt: expect.stringMatching(/Z$/),
        withResult: true,
      });
      expect(await w.admin.competitionEvents("another-competition")).toEqual([]);
    });

    it("refuses a player who is not admin and keeps the points", async () => {
      const w = await world();
      const lines: ScoreLine[] = [{ userId: w.playerId, points: 3, reasons: [] }];
      await w.admin.replaceEventScores(w.eventId, lines);

      expect(await w.player.replaceEventScores(w.eventId, [])).toBe("not_admin");

      expect(await w.player.findEventScores(w.eventId)).toEqual(lines);
    });
  });
}
