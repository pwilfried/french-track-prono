import { describe, expect, it } from "vitest";

import { missingPlaces, placesToEnter } from "./result-places";

const ok = (place: number | null) => ({ status: "ok" as const, place });
const dnf = { status: "dnf" as const, place: null };

describe("placesToEnter", () => {
  it("asks for nothing more than the podium when no game counts the next places", () => {
    expect(placesToEnter([])).toBeNull();
  });

  it("asks for the six places a Manager express evening scores", () => {
    expect(placesToEnter(["manager_express"])).toEqual({ games: ["manager_express"], places: 6 });
  });

  it("asks for the places of the most demanding game", () => {
    expect(placesToEnter(["manager", "manager_express", "national_team"])).toEqual({
      games: ["national_team"],
      places: 8,
    });
  });

  it("names every game that asks for as many places", () => {
    expect(placesToEnter(["manager", "manager_express"])).toEqual({
      games: ["manager", "manager_express"],
      places: 6,
    });
  });
});

describe("missingPlaces", () => {
  it("lists the places after the podium nobody was given", () => {
    expect(missingPlaces([ok(1), ok(2), ok(3)], 9, 6)).toEqual([4, 5, 6]);
  });

  it("lists a place skipped in the middle, not those entered after it", () => {
    expect(missingPlaces([1, 2, 3, 5, 6].map(ok), 9, 6)).toEqual([4]);
  });

  it("does not miss the place a tie skips", () => {
    expect(missingPlaces([1, 2, 3, 4, 4, 6].map(ok), 9, 6)).toEqual([]);
  });

  it("does not ask for more places than athletes who may still be ranked", () => {
    expect(missingPlaces([ok(1), ok(2), ok(3), dnf, dnf], 6, 6)).toEqual([4]);
  });

  it("still misses the place of an athlete entered with a mark only", () => {
    expect(missingPlaces([ok(1), ok(2), ok(3), ok(null)], 4, 6)).toEqual([4]);
  });
});
