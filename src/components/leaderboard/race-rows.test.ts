import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { raceItems } from "./race-rows";

const players = (n: number, me?: number) =>
  Array.from({ length: n }, (_, i) => ({ userId: `u${i}`, me: i === me }));

describe("raceItems", () => {
  it("keeps every lane of a small league", () => {
    expect(raceItems(players(15, 4))).toHaveLength(15);
  });

  it("cuts a league of 40 to the podium, me with my neighbours and the last", () => {
    const items = raceItems(players(40, 13));
    expect(items.map((i) => ("gap" in i ? `${i.gap}:${i.hidden}` : i.userId))).toEqual([
      "u0",
      "u1",
      "u2",
      "between:9",
      "u12",
      "u13",
      "u14",
      "below:24",
      "u39",
    ]);
  });

  it("does not count a gap between lanes that follow each other", () => {
    const items = raceItems(players(40, 3));
    expect(items.some((i) => "gap" in i && i.hidden === 0)).toBe(false);
    expect(items.slice(0, 5).every((i) => !("gap" in i))).toBe(true);
  });

  it("shows the podium and the last when I am not in the league", () => {
    const items = raceItems(players(40));
    expect(items).toHaveLength(5);
  });

  it("shows everyone on demand", () => {
    expect(raceItems(players(40, 13), true)).toHaveLength(40);
  });

  // Break check of v0.54.1 (#1874): the cut of the league ranking (#1872) and of the clubs
  // (#1876) never hides the player's own line, and the gaps count every line left out.
  it("never hides my own lane and counts every lane it leaves out", () => {
    fc.assert(
      fc.property(
        fc
          .integer({ min: 1, max: 300 })
          .chain((n) =>
            fc.tuple(
              fc.constant(n),
              fc.option(fc.integer({ min: 0, max: n - 1 }), { nil: undefined }),
            ),
          ),
        ([n, me]) => {
          const items = raceItems(players(n, me));
          const shown = items.filter((i): i is { userId: string; me: boolean } => !("gap" in i));
          const hidden = items.reduce((sum, i) => sum + ("gap" in i ? i.hidden : 0), 0);
          expect(shown.length + hidden).toBe(n);
          if (me !== undefined) expect(shown.some((i) => i.me)).toBe(true);
          expect(items.at(-1)).not.toHaveProperty("gap");
          // Never two gap lines in a row.
          expect(items.some((i, k) => "gap" in i && "gap" in (items[k + 1] ?? {}))).toBe(false);
        },
      ),
    );
  });
});
