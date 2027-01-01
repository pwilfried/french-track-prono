import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { scoreEvent, type EventToScore } from "@/application/compute-event-points";
import { managerStandings, seasonDuels } from "@/domain/manager-championship";
import { seasonSchedule } from "@/domain/manager-schedule";
import { DEFAULT_RULES, type OfficialLine } from "@/domain/scoring";

/**
 * Issue #2366 (v0.78 attack tests): several accounts for one person. What the accomplices predict or
 * line up never changes what a player earns by themselves. The « coup de flair » depends on
 * everybody's podiums: it is counted apart, and followed in the attack map.
 */
const RESULT: OfficialLine[] = ["a", "b", "c", "d"].map((athleteId, i) => ({
  athleteId,
  rank: i + 1,
}));

const podium = fc
  .shuffledSubarray(["a", "b", "c", "d", "e"], { minLength: 3, maxLength: 3 })
  .map(([first, second, third]) => ({ first: first!, second: second!, third: third! }));

/** The points of a player without the « coup de flair ». */
function ownPoints(predictions: EventToScore["predictions"], userId: string): number {
  const event = { lockAt: "", results: RESULT, rules: DEFAULT_RULES, predictions };
  const line = scoreEvent(event, null).lines.find((l) => l.userId === userId)!;
  const flair = line.reasons.some((r) => r.kind === "flair") ? DEFAULT_RULES.flairBonus : 0;
  return line.points - flair;
}

describe("a cheater with accomplices (#2366)", () => {
  it("earns on a final what their own podium is worth, whatever the other accounts predict", () => {
    fc.assert(
      fc.property(podium, fc.array(podium, { maxLength: 40 }), (mine, others) => {
        const me = { userId: "me", ...mine };
        const accounts = others.map((p, i) => ({ userId: `account${i}`, ...p }));

        expect(ownPoints([me, ...accounts], "me")).toBe(ownPoints([me], "me"));
      }),
    );
  });

  it("gets at most the duels of the accomplice, and no rival loses a point of their own duels", () => {
    const players = ["me", "accomplice", "rival1", "rival2"];
    const fixtures = seasonSchedule(players).flatMap((day, i) =>
      day.map((f) => ({ round: i + 1, ...f })),
    );
    const rounds = Math.max(...fixtures.map((f) => f.round));
    const matchdays = Array.from({ length: rounds }, (_, i) => ({
      round: i + 1,
      competitionId: `c${i + 1}`,
      bonus: false,
    }));
    const total = fc.integer({ min: 1, max: 300 });
    const season = fc.array(fc.tuple(total, total, total, total), {
      minLength: rounds,
      maxLength: rounds,
    });
    const standings = (
      totals: [number, number, number, number][],
      thrown: (i: number) => boolean,
    ) => {
      const scores = totals.flatMap((day, i) =>
        players.map((userId, p) => ({
          competitionId: `c${i + 1}`,
          userId,
          total: userId === "accomplice" && thrown(i) ? 0 : day[p]!,
        })),
      );
      const rows = managerStandings(players, seasonDuels(matchdays, fixtures, scores));
      return Object.fromEntries(rows.map((r) => [r.userId, r.points]));
    };
    /** The matchdays where the accomplice meets the cheater: they line nobody up. */
    const against = new Set(
      fixtures
        .filter((f) => [f.home, f.away].sort().join() === "accomplice,me")
        .map((f) => f.round - 1),
    );
    expect(against.size).toBe(2);

    fc.assert(
      fc.property(season, (totals) => {
        const fair = standings(totals, () => false);
        const thrown = standings(totals, (i) => against.has(i));

        expect(thrown.me! - fair.me!).toBeGreaterThanOrEqual(0);
        expect(thrown.me! - fair.me!).toBeLessThanOrEqual(3 * against.size);
        expect([thrown.rival1, thrown.rival2]).toEqual([fair.rival1, fair.rival2]);
      }),
    );
  });
});
