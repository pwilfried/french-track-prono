import { describe, expect, it } from "vitest";

import { emptyPodiumRanks, isValidOfficialPodium, sheetPodiumState } from "./official-result";
import type { Performance } from "./performance";

const podium = (...ranks: number[]) => ranks.map((rank, i) => ({ athleteId: `a${i}`, rank }));

describe("isValidOfficialPodium", () => {
  it.each([
    [[1, 2, 3]],
    [[1, 1, 3]],
    [[1, 2, 2]],
    [[1, 1, 1]],
    [[1, 2, 3, 3]],
    [[1]],
    [[1, 2]],
    [[1, 1]],
  ])("accepts ranks %j", (ranks) => {
    expect(isValidOfficialPodium(podium(...ranks))).toBe(true);
  });

  it.each([
    [[]],
    [[2]],
    [[1, 3]],
    [[2, 3]],
    [[2, 2]],
    [[1, 2, 2, 3]],
    [[2, 3, 4]],
    [[1, 3, 3]],
    [[1, 2, 4]],
    [[0, 1, 2]],
    [[1, 2, 2.5]],
  ])("refuses ranks %j", (ranks) => {
    expect(isValidOfficialPodium(podium(...ranks))).toBe(false);
  });

  it("refuses the same athlete twice", () => {
    expect(
      isValidOfficialPodium([
        { athleteId: "a", rank: 1 },
        { athleteId: "a", rank: 2 },
        { athleteId: "b", rank: 3 },
      ]),
    ).toBe(false);
  });
});

describe("emptyPodiumRanks", () => {
  it("finds no empty place on a full podium, ties included", () => {
    expect(emptyPodiumRanks(podium(1, 2, 3))).toEqual([]);
    expect(emptyPodiumRanks(podium(1, 1, 3))).toEqual([]);
    expect(emptyPodiumRanks(podium(1, 2, 2))).toEqual([]);
    expect(emptyPodiumRanks(podium(1, 1, 1))).toEqual([]);
  });

  it("names the places nobody took, a place skipped by a tie left out", () => {
    expect(emptyPodiumRanks(podium(1, 2))).toEqual([3]);
    expect(emptyPodiumRanks(podium(1))).toEqual([2, 3]);
    expect(emptyPodiumRanks(podium(1, 1))).toEqual([3]);
  });
});

describe("sheetPodiumState", () => {
  const ok = (place: number | null): Omit<Performance, "athleteId"> => ({
    status: "ok",
    place,
    mark: "10.00",
    records: [],
  });
  const dnf = { status: "dnf", place: null, mark: null, records: [] } as const;
  const state = (...lines: Omit<Performance, "athleteId">[]) =>
    sheetPodiumState(lines.map((l, i) => ({ ...l, athleteId: `a${i}`, records: [...l.records] })));

  it("tells a full podium from one with one or two ranked athletes", () => {
    expect(state(ok(1), ok(2), ok(3), ok(4))).toBe("complete");
    expect(state(ok(1), ok(2), { ...dnf, records: [] })).toBe("incomplete");
    expect(state(ok(1))).toBe("incomplete");
    expect(state(ok(1), ok(1))).toBe("incomplete");
  });

  it("tells a sheet where nobody is ranked", () => {
    expect(state()).toBe("nobody");
    expect(state({ ...dnf, records: [] })).toBe("nobody");
  });

  it("refuses a gap, on the podium or right after it", () => {
    expect(state(ok(1), ok(3))).toBe("invalid");
    expect(state(ok(1), ok(2), ok(4))).toBe("invalid");
  });

  it("refuses an incomplete podium while a finisher has no place: it was forgotten", () => {
    expect(state(ok(1), ok(2), ok(null))).toBe("invalid");
    expect(state(ok(null))).toBe("invalid");
  });
});
