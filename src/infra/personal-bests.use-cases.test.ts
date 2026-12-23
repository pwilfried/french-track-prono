import { describe, expect, it } from "vitest";

import {
  getMyPersonalBests,
  getNewPersonalBest,
  getPersonalBestDetail,
} from "@/application/personal-bests";
import { DEFAULT_CUTOVER } from "@/domain/season";

import { createInMemoryMyFinalsReader } from "./index";

const final = (eventId: string, discipline: string, startsAt: string, place: string) => ({
  eventId,
  discipline,
  family: discipline === "100 m" ? ("sprint" as const) : ("middle" as const),
  startsAt,
  competitionEndsOn: startsAt.slice(0, 10),
  place,
});

// Ana's 1500 m: Rabat (8), then Liévin (12): a PB. Her 100 m: Monaco (6). Bob: 15 at Rabat.
const store = createInMemoryMyFinalsReader({
  finals: [
    final("rabat", "1500 m", "2026-05-31T19:00:00.000Z", "Rabat"),
    final("monaco", "100 m", "2026-07-10T19:00:00.000Z", "Monaco"),
    final("lievin", "1500 m", "2026-12-22T19:00:00.000Z", "Liévin"),
  ],
  lines: [
    { userId: "ana", eventId: "rabat", points: 8 },
    { userId: "ana", eventId: "monaco", points: 6 },
    { userId: "ana", eventId: "lievin", points: 12 },
    { userId: "bob", eventId: "rabat", points: 15 },
  ],
});
const finals = store.session("ana");

describe("personal bests", () => {
  it("lists a player's PBs by family, the latest one first for the profile", async () => {
    // Given Ana's three finals, when she opens « Mes PB »
    const mine = await getMyPersonalBests({ finals }).execute();
    // Then she sees one PB per discipline, by animal, and the 1500 m as her latest PB, new
    expect(mine.groups.map((g) => [g.key, g.bests.map((b) => [b.discipline, b.points])])).toEqual([
      ["guepard", [["100 m", 6]]],
      ["lievre", [["1500 m", 12]]],
    ]);
    expect(mine.latest?.discipline).toBe("1500 m");
    expect(mine.latest?.isNew).toBe(true);
  });

  it("announces a PB on the result of a final that beats an earlier one", async () => {
    // Given Ana beat her 1500 m at Liévin, when she opens its result
    const pb = await getNewPersonalBest({ finals }).execute({ eventId: "lievin" });
    // Then « PB ! », 4 more than at Rabat
    expect(pb).toMatchObject({ points: 12, gain: 4, previous: { place: "Rabat" } });
    // And her first 1500 m announces nothing
    expect(await getNewPersonalBest({ finals }).execute({ eventId: "rabat" })).toBeNull();
  });

  it("gives the PB and the SB of the season on the page of a discipline", async () => {
    const detail = await getPersonalBestDetail({ finals }).execute({
      discipline: "1500 m",
      today: "2026-12-23",
      cutover: DEFAULT_CUTOVER,
    });
    expect(detail).toMatchObject({ pb: 12, sb: 12, played: 2, season: 2027 });
  });

  it("never mixes in another player's points", async () => {
    const bob = await getMyPersonalBests({ finals: store.session("bob") }).execute();
    expect(bob.bests.map((b) => [b.discipline, b.points])).toEqual([["1500 m", 15]]);
  });

  it("has nothing before the first final", async () => {
    const none = await getMyPersonalBests({ finals: store.session("cleo") }).execute();
    expect(none).toEqual({ bests: [], groups: [], latest: null });
  });
});
