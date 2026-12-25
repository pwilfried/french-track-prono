import { describe, expect, it } from "vitest";

import {
  hitsOthers,
  jokerToWatch,
  movesPoints,
  rarelyPlayed,
  winnerShare,
  type JokerStats,
} from "./joker-stats";

const stats = (over: Partial<JokerStats> = {}): JokerStats => ({
  joker: "double",
  leagues: 40,
  told: 0,
  others: 40,
  played: 30,
  playedLeagues: 20,
  measured: 30,
  points: 5,
  winners: 15,
  ...over,
});

describe("the figures of a joker (#1312)", () => {
  it("gives the share of the measured cards that paid, rounded to the percent", () => {
    expect(winnerShare(stats({ measured: 3, winners: 2 }))).toBe(67);
    expect(winnerShare(stats({ measured: 5, winners: 0 }))).toBe(0);
  });

  it("gives no share while nothing is measured", () => {
    expect(winnerShare(stats({ measured: 0, winners: 0, points: null }))).toBeNull();
  });

  it("knows the jokers without effect on the points, and the ones that hit somebody else", () => {
    expect(["spy", "scout", "express_transfer"].map(movesPoints)).toEqual([false, false, false]);
    expect(movesPoints("double")).toBe(true);
    expect(["sabotage", "false_start"].map(hitsOthers)).toEqual([true, true]);
    expect(hitsOthers("mirror")).toBe(false);
  });
});

describe("a joker rarely played", () => {
  const popular = stats({ playedLeagues: 20 });

  it("is played in less than 10 % of the leagues that have it, when another one is played", () => {
    const spy = stats({ joker: "spy", playedLeagues: 2 });
    expect(rarelyPlayed(spy, [popular, spy])).toBe(true);
    expect(rarelyPlayed(popular, [popular, spy])).toBe(false);
  });

  it("is not told at the start of the season, when no joker is played yet", () => {
    const quiet = stats({ playedLeagues: 0 });
    const spy = stats({ joker: "spy", playedLeagues: 0 });
    expect(rarelyPlayed(spy, [quiet, spy])).toBe(false);
  });

  it("is not told of a joker few leagues chose: that is their choice", () => {
    const rare = stats({ joker: "spy", leagues: 9, playedLeagues: 0 });
    expect(rarelyPlayed(rare, [popular, rare])).toBe(false);
  });
});

describe("the joker to watch before turning another one on", () => {
  const card = (joker: string, activatedAt: string | null, over: Partial<JokerStats> = {}) => ({
    joker,
    active: true,
    activatedAt,
    stats: stats({ joker, ...over }),
  });

  it("is the last one turned on, while it has no figures", () => {
    const cards = [
      card("double", null),
      card("chrono", "2026-12-20T10:00:00Z", { measured: 0 }),
      card("cocorico", "2026-12-24T10:00:00Z", { measured: 0 }),
    ];
    expect(jokerToWatch(cards)).toBe("cocorico");
  });

  it("is none once the last one has figures, or when all are on since the start", () => {
    expect(jokerToWatch([card("cocorico", "2026-12-24T10:00:00Z", { measured: 4 })])).toBeNull();
    expect(jokerToWatch([card("double", null, { measured: 0 })])).toBeNull();
  });

  it("counts the times played for a joker without effect on the points", () => {
    const spy = { measured: 0, points: null };
    expect(jokerToWatch([card("spy", "2026-12-24T10:00:00Z", { ...spy, played: 3 })])).toBeNull();
    expect(jokerToWatch([card("spy", "2026-12-24T10:00:00Z", { ...spy, played: 0 })])).toBe("spy");
  });

  it("forgets a joker turned off since", () => {
    const off = { ...card("cocorico", "2026-12-24T10:00:00Z", { measured: 0 }), active: false };
    expect(jokerToWatch([off])).toBeNull();
  });
});
