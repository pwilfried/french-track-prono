import { describe, expect, it } from "vitest";

import { clubItems, type ClubListLine } from "./club-list";

const lines = (n: number, mine?: number): ClubListLine[] =>
  Array.from({ length: n }, (_, i) => ({
    key: `c${i + 1}`,
    mine: i + 1 === mine,
    club: { rank: i + 1, name: `Club ${i + 1}`, players: 3, average: 10, members: [] },
  }));

const shape = (items: ReturnType<typeof clubItems>) =>
  items.map((i) => ("gap" in i ? `${i.gap}:${i.hidden}` : i.club.rank));

describe("clubItems", () => {
  it("keeps the list whole up to 15 clubs", () => {
    expect(clubItems(lines(15, 8))).toHaveLength(15);
  });

  it("cuts to the podium, the player's club with its neighbours and the last", () => {
    expect(shape(clubItems(lines(40, 20)))).toEqual([
      1,
      2,
      3,
      "between:15",
      19,
      20,
      21,
      "below:18",
      40,
    ]);
  });

  it("shows the first ten and the count for a visitor", () => {
    expect(shape(clubItems(lines(40)))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, "below:30"]);
  });

  it("unfolds everything on demand", () => {
    expect(clubItems(lines(40, 20), true)).toHaveLength(40);
  });

  // Break check of v0.54.1 (#1874): the cut never hides the player's club, whatever its rank.
  it("never hides the player's club and counts every club left out", () => {
    for (let n = 1; n <= 60; n++) {
      for (let mine = 0; mine <= n; mine++) {
        const items = clubItems(lines(n, mine === 0 ? undefined : mine));
        const shown = items.filter((i): i is ClubListLine => !("gap" in i));
        const hidden = items.reduce((sum, i) => sum + ("gap" in i ? i.hidden : 0), 0);
        expect(shown.length + hidden).toBe(n);
        if (mine > 0) expect(shown.some((i) => i.mine && i.club.rank === mine)).toBe(true);
      }
    }
  });
});
