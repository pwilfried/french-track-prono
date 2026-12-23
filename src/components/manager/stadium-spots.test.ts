import { describe, expect, it } from "vitest";

import { lineupPlaces, type LineupPlace } from "@/domain/manager-lineup";

import { stadiumBlocks, stadiumColumns } from "./stadium-spots";

const CONFIGS = [3, 4].flatMap((families) =>
  [1, 2, 3].map((perFamily) => ({ families: families as 3 | 4, perFamily })),
);

describe("stadium blocks", () => {
  it("puts sprint on the track at the top, field events on the grass, distance at the bottom", () => {
    const blocks = stadiumBlocks(lineupPlaces({ perFamily: 2, families: 3 }));
    expect(blocks.map((b) => `${b.family}:${b.zone}:${b.places.join(",")}`)).toEqual([
      "sprint:top:0,1",
      "field:grass:4,5",
      "distance:bottom:2,3",
    ]);
  });

  it("gives jumps then throws their own block on the grass with four families", () => {
    const blocks = stadiumBlocks(lineupPlaces({ perFamily: 1, families: 4 }));
    expect(blocks.map((b) => `${b.family}:${b.zone}`)).toEqual([
      "sprint:top",
      "jumps:grass",
      "throws:grass",
      "distance:bottom",
    ]);
  });

  it.each(CONFIGS)("seats every place exactly once, %o", ({ families, perFamily }) => {
    const places = lineupPlaces({ perFamily, families });
    const seated = stadiumBlocks(places).flatMap((b) => b.places);
    expect([...seated].sort((a, b) => a - b)).toEqual(places.map((_, i) => i));
    expect(stadiumColumns(places)).toBe(perFamily);
  });

  it("keeps a family's places in their order within its block", () => {
    const places: LineupPlace[] = ["distance", "sprint", "distance", "sprint"];
    expect(stadiumBlocks(places).map((b) => b.places)).toEqual([
      [1, 3],
      [0, 2],
    ]);
  });

  it("never puts more than three cards in a row", () => {
    const places: LineupPlace[] = Array.from({ length: 5 }, () => "sprint");
    expect(stadiumColumns(places)).toBe(3);
    expect(stadiumColumns([])).toBe(1);
  });
});
