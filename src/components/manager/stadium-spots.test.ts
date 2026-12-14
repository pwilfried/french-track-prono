import { describe, expect, it } from "vitest";

import { lineupPlaces, type LineupPlace } from "@/domain/manager-lineup";

import { CARD_WIDTH, STADIUM_RATIO, STADIUM_SPOTS, stadiumSpots } from "./stadium-spots";

/** The narrowest stadium (a 320 px screen less its margins) and the height of a card. */
const NARROWEST = 288;
const CARD_HEIGHT = 104;
/** The stadium on a 375 px and a 390 px screen, less their margins. */
const where = (spot: { x: number; y: number } | null) => {
  if (!spot) return "outside";
  if (spot.y < 20) return "sprint-row";
  if (spot.y < 45) return "jumps-row";
  if (spot.y < 70) return "throws-row";
  return "distance-row";
};

describe("stadium spots", () => {
  it("puts sprint on top, jumps then throws on the grass, distance at the bottom", () => {
    const places = lineupPlaces({ perFamily: 2 });
    const rows = stadiumSpots(places).map(where);
    expect(places.map((p, i) => `${p}:${rows[i]}`)).toEqual([
      "sprint:sprint-row",
      "sprint:sprint-row",
      "distance:distance-row",
      "distance:distance-row",
      "jumps:jumps-row",
      "jumps:jumps-row",
      "throws:throws-row",
      "throws:throws-row",
    ]);
  });

  it("never gives two places the same spot, even when a family overflows its zone", () => {
    const places: LineupPlace[] = Array.from({ length: STADIUM_SPOTS }, () => "sprint");
    const spots = stadiumSpots(places);
    expect(spots.every((s) => s !== null)).toBe(true);
    expect(new Set(spots.map((s) => `${s!.x},${s!.y}`)).size).toBe(STADIUM_SPOTS);
  });

  it("leaves the places beyond the stadium outside it", () => {
    const places: LineupPlace[] = Array.from({ length: STADIUM_SPOTS + 2 }, () => "jumps");
    expect(stadiumSpots(places).filter((s) => s === null)).toHaveLength(2);
  });

  it("keeps cards apart on a 320 px screen, inside the stadium's width", () => {
    const height = (CARD_HEIGHT / (NARROWEST * STADIUM_RATIO)) * 100;
    const spots = stadiumSpots(lineupPlaces({ perFamily: 2 })).filter((s) => s !== null);
    for (const a of spots) {
      expect(a.x - CARD_WIDTH / 2).toBeGreaterThanOrEqual(0);
      expect(a.x + CARD_WIDTH / 2).toBeLessThanOrEqual(100);
      for (const b of spots)
        if (a !== b)
          expect(Math.abs(a.x - b.x) >= CARD_WIDTH || Math.abs(a.y - b.y) >= height).toBe(true);
    }
  });
});
