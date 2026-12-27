import { describe, expect, it } from "vitest";

import { getMyBadges } from "@/application/get-my-badges";

import { createInMemoryBadgeLevelStore, createInMemoryMySeasonReader } from "./index";

/** The full days (« Fidèle ») of a player over one evening of three finals. */
async function fullDays(given: { cancelled: string[]; predicted: string[] }): Promise<number> {
  const season = createInMemoryMySeasonReader({
    events: ["e1", "e2", "e3"].map((id, i) => ({
      id,
      competitionSlug: "c",
      startsAt: `2026-11-23T19:${i}0:00.000Z`,
      discipline: "100 m",
      gender: "F",
      round: "final",
      family: "sprint",
      cancelled: given.cancelled.includes(id),
    })),
    lines: [],
    predictions: given.predicted.map((eventId) => ({ userId: "me", eventId, firstCountry: null })),
  }).session("me");
  const { progress } = await getMyBadges({
    season,
    levels: createInMemoryBadgeLevelStore().session("me"),
  }).execute({ userId: "me", competitionSlugs: ["c"] });
  return progress.find((p) => p.badge === "fidele")!.current;
}

describe("Fidèle on a day with a cancelled final (#2767)", () => {
  it("counts the day when every final but the cancelled one is predicted", async () => {
    expect(await fullDays({ cancelled: ["e3"], predicted: ["e1", "e2"] })).toBe(1);
  });

  it("changes nothing when the cancelled final was predicted", async () => {
    expect(await fullDays({ cancelled: ["e3"], predicted: ["e1", "e2", "e3"] })).toBe(1);
    expect(await fullDays({ cancelled: ["e3"], predicted: ["e1", "e3"] })).toBe(0);
  });

  it("does not count a day whose finals are all cancelled, even predicted", async () => {
    const all = ["e1", "e2", "e3"];
    expect(await fullDays({ cancelled: all, predicted: all })).toBe(0);
  });

  it("still needs every final that took place", async () => {
    expect(await fullDays({ cancelled: [], predicted: ["e1", "e2"] })).toBe(0);
  });
});
