import { describe, expect, it } from "vitest";

import {
  disciplineDetail,
  newPersonalBest,
  personalBestGroups,
  personalBests,
  type PbFinal,
} from "./personal-best";
import { DEFAULT_CUTOVER } from "./season";

let id = 0;
const final = (over: Partial<PbFinal>): PbFinal => ({
  eventId: `e${++id}`,
  discipline: "1500 m",
  family: "middle",
  startsAt: "2026-05-31T19:00:00.000Z",
  competitionEndsOn: "2026-05-31",
  place: "Rabat",
  points: 0,
  ...over,
});

describe("personalBests", () => {
  it("keeps the best score of each discipline, women and men together", () => {
    const finals = [
      final({ discipline: "1500 m", points: 4, startsAt: "2026-05-31T19:00:00.000Z" }),
      final({ discipline: "1500 m", points: 9, startsAt: "2026-07-10T19:00:00.000Z" }),
      final({ discipline: "100 m", family: "sprint", points: 6 }),
    ];
    const bests = personalBests(finals);
    expect(bests.map((b) => [b.discipline, b.points, b.played])).toEqual([
      ["100 m", 6, 1],
      ["1500 m", 9, 2],
    ]);
    expect(bests[1]!.final.eventId).toBe(finals[1]!.eventId);
  });

  it("keeps the first final that reached the best when a later one only equals it", () => {
    const first = final({ points: 7, startsAt: "2026-05-31T19:00:00.000Z" });
    const equal = final({ points: 7, startsAt: "2026-07-10T19:00:00.000Z" });
    expect(personalBests([equal, first])[0]!.final.eventId).toBe(first.eventId);
  });

  it("marks a PB beaten on the player's last day of finals as new", () => {
    const finals = [
      final({ points: 4, startsAt: "2026-05-31T19:00:00.000Z" }),
      final({ points: 12, startsAt: "2026-12-22T19:00:00.000Z" }),
      final({ discipline: "100 m", family: "sprint", points: 6 }),
    ];
    const bests = personalBests(finals);
    expect(bests.find((b) => b.discipline === "1500 m")!.isNew).toBe(true);
    expect(bests.find((b) => b.discipline === "100 m")!.isNew).toBe(false);
  });

  it("does not mark a first score as new: it becomes the PB without a word", () => {
    expect(personalBests([final({ points: 5 })])[0]!.isNew).toBe(false);
  });

  it("has no PB before the first final", () => {
    expect(personalBests([])).toEqual([]);
  });
});

describe("newPersonalBest", () => {
  const rabat = final({ points: 8, startsAt: "2026-05-31T19:00:00.000Z", place: "Rabat" });
  const doha = final({ points: 1, startsAt: "2026-05-08T19:00:00.000Z", place: "Doha" });

  it("announces a PB when the score beats every earlier final of the discipline", () => {
    const lievin = final({ points: 12, startsAt: "2026-12-22T19:00:00.000Z" });
    expect(newPersonalBest([doha, rabat, lievin], lievin.eventId)).toEqual({
      points: 12,
      gain: 4,
      previous: rabat,
    });
  });

  it("says nothing on the first final of the discipline", () => {
    expect(newPersonalBest([doha], doha.eventId)).toBeNull();
  });

  it("says nothing when the score only equals the PB", () => {
    const equal = final({ points: 8, startsAt: "2026-12-22T19:00:00.000Z" });
    expect(newPersonalBest([doha, rabat, equal], equal.eventId)).toBeNull();
  });

  it("ignores finals of other disciplines and later finals", () => {
    const other = final({ discipline: "100 m", points: 20, startsAt: "2026-04-01T19:00:00.000Z" });
    const later = final({ points: 3, startsAt: "2026-12-30T19:00:00.000Z" });
    expect(newPersonalBest([other, doha, rabat, later], rabat.eventId)).toEqual({
      points: 8,
      gain: 7,
      previous: doha,
    });
  });

  it("says nothing for a final the player has no score on", () => {
    expect(newPersonalBest([doha, rabat], "unknown")).toBeNull();
  });
});

describe("personalBestGroups", () => {
  it("groups the PBs by animal of the band, sprint first, relays and unknown last", () => {
    const bests = personalBests([
      final({ discipline: "5000 m", family: "long", points: 2 }),
      final({ discipline: "4 x 100 m", family: "relay", points: 3 }),
      final({ discipline: "100 m", family: "sprint", points: 6 }),
      final({ discipline: "1500 m", family: "middle", points: 4 }),
      final({ discipline: "Mystère", family: null, points: 1 }),
    ]);
    expect(personalBestGroups(bests).map((g) => [g.key, g.bests.map((b) => b.discipline)])).toEqual(
      [
        ["guepard", ["100 m"]],
        ["lievre", ["1500 m", "5000 m"]],
        ["other", ["4 x 100 m", "Mystère"]],
      ],
    );
  });
});

describe("disciplineDetail", () => {
  const finals = [
    final({ points: 8, startsAt: "2026-05-31T19:00:00.000Z", competitionEndsOn: "2026-05-31" }),
    final({ points: 3, startsAt: "2026-10-12T19:00:00.000Z", competitionEndsOn: "2026-10-12" }),
    final({ points: 5, startsAt: "2026-12-22T19:00:00.000Z", competitionEndsOn: "2026-12-22" }),
    final({ discipline: "100 m", family: "sprint", points: 20 }),
  ];

  it("gives the PB, the SB of the season and the finals, latest first", () => {
    const detail = disciplineDetail(finals, "1500 m", 2027, DEFAULT_CUTOVER)!;
    expect(detail.pb).toBe(8);
    expect(detail.sb).toBe(5);
    expect(detail.played).toBe(3);
    expect(detail.finals.map((f) => f.points)).toEqual([5, 3, 8]);
    expect(detail.family).toBe("middle");
  });

  it("has no SB in a season without a final of the discipline", () => {
    expect(disciplineDetail(finals, "1500 m", 2028, DEFAULT_CUTOVER)!.sb).toBeNull();
  });

  it("has no detail for a discipline never played", () => {
    expect(disciplineDetail(finals, "Perche", 2027, DEFAULT_CUTOVER)).toBeNull();
  });
});
