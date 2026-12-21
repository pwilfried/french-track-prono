import { describe, expect, it } from "vitest";

import type { EventPredictionCounter } from "@/application/event-prediction-count";

/** An admin and a player, each with their own session; an event with two predictions, one with none. */
export type EventPredictionCounterWorld = {
  admin: EventPredictionCounter;
  fan: EventPredictionCounter;
  withTwo: string;
  withNone: string;
};

/** Contract of the EventPredictionCounter port (#1611), run against the fake AND Supabase. */
export function eventPredictionCounterContract(
  name: string,
  world: () => Promise<EventPredictionCounterWorld>,
) {
  describe(`EventPredictionCounter: ${name}`, () => {
    it("counts the predictions of an event for an admin", async () => {
      const w = await world();
      expect(await w.admin.count(w.withTwo)).toBe(2);
    });

    it("counts zero for an event nobody predicted", async () => {
      const w = await world();
      expect(await w.admin.count(w.withNone)).toBe(0);
    });

    it("refuses a player who is not an admin", async () => {
      const w = await world();
      await expect(w.fan.count(w.withTwo)).rejects.toMatchObject({ code: "NOT_ADMIN" });
    });
  });
}
