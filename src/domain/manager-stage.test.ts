import { describe, expect, it } from "vitest";

import type { StandingRow } from "./manager-championship";
import {
  AFTER_MATCHDAY_HOURS,
  bestBuy,
  biggestWin,
  isRout,
  miniStandings,
  rankMove,
  seasonStage,
  standingGap,
  type StageMatchday,
} from "./manager-stage";

const NOW = "2026-11-13T12:00:00.000Z";
const HOUR = 3600 * 1000;
const inHours = (n: number) => new Date(Date.parse(NOW) + n * HOUR).toISOString();

const day = (round: number, lockInHours: number | null, more: Partial<StageMatchday> = {}) =>
  ({
    round,
    lockAt: lockInHours === null ? null : inHours(lockInHours),
    bonus: false,
    scored: false,
    ...more,
  }) satisfies StageMatchday;

describe("the stage of a Manager season", () => {
  it("is the mercato while it waits for its players or is open", () => {
    expect(seasonStage({ mercato: "waiting", matchdays: [], now: NOW })).toBe("mercato");
    expect(seasonStage({ mercato: "open", matchdays: [], now: NOW })).toBe("mercato");
  });

  it("is before matchday 1 once the mercato is closed and matchday 1 is not locked", () => {
    const matchdays = [day(1, 72), day(2, 240)];
    expect(seasonStage({ mercato: "closed", matchdays, now: NOW })).toBe("before_first");
  });

  it("is live from the lock of a matchday until its points are computed", () => {
    const matchdays = [day(1, -2), day(2, 240)];
    expect(seasonStage({ mercato: "closed", matchdays, now: NOW })).toBe("live");
  });

  it("is after the matchday once its points are computed, while the next lock is far", () => {
    const matchdays = [day(1, -72, { scored: true }), day(2, AFTER_MATCHDAY_HOURS + 1)];
    expect(seasonStage({ mercato: "closed", matchdays, now: NOW })).toBe("after_matchday");
  });

  it("is before the next matchday once its lock comes close", () => {
    const matchdays = [day(1, -72, { scored: true }), day(2, AFTER_MATCHDAY_HOURS - 1)];
    expect(seasonStage({ mercato: "closed", matchdays, now: NOW })).toBe("before_matchday");
  });

  it("is a bonus matchday when the next one has no head-to-head", () => {
    const matchdays = [day(1, -72, { scored: true }), day(2, 24, { bonus: true })];
    expect(seasonStage({ mercato: "closed", matchdays, now: NOW })).toBe("bonus");
  });

  it("tells the head-to-head first after a matchday, even with a bonus one next", () => {
    const matchdays = [day(1, -72, { scored: true }), day(2, 240, { bonus: true })];
    expect(seasonStage({ mercato: "closed", matchdays, now: NOW })).toBe("after_matchday");
  });

  it("is not after a matchday when the last one computed was a bonus one", () => {
    const matchdays = [
      day(1, -240, { scored: true }),
      day(2, -72, { scored: true, bonus: true }),
      day(3, 240),
    ];
    expect(seasonStage({ mercato: "closed", matchdays, now: NOW })).toBe("before_matchday");
  });

  it("skips a matchday without a competition", () => {
    const matchdays = [day(1, -72, { scored: true }), day(2, null), day(3, 24)];
    expect(seasonStage({ mercato: "closed", matchdays, now: NOW })).toBe("before_matchday");
  });

  it("is over once every matchday with a competition is computed", () => {
    const matchdays = [day(1, -240, { scored: true }), day(2, -72, { scored: true }), day(3, null)];
    expect(seasonStage({ mercato: "closed", matchdays, now: NOW })).toBe("over");
  });
});

describe("a rout", () => {
  it("is a win by half as much again, the same rule as the notification", () => {
    expect(isRout(60, 40)).toBe(true);
    expect(isRout(40, 60)).toBe(true);
    expect(isRout(59, 40)).toBe(false);
    expect(isRout(40, 40)).toBe(false);
    expect(isRout(2, 0)).toBe(true);
    expect(isRout(1, 0)).toBe(false);
  });
});

const row = (userId: string, rank: number, more: Partial<StandingRow> = {}): StandingRow => ({
  userId,
  rank,
  played: 2,
  wins: 0,
  draws: 0,
  losses: 0,
  scored: 0,
  conceded: 0,
  difference: 0,
  points: 0,
  ...more,
});

describe("the mini standings", () => {
  const rows = ["a", "b", "c", "d", "e", "f"].map((id, i) => row(id, i + 1, { points: 12 - i }));

  it("shows the top 3 and the player when they are in it", () => {
    expect(miniStandings(rows, "b").map((r) => r.userId)).toEqual(["a", "b", "c"]);
  });

  it("adds the player and the one just ahead of them out of the top 3", () => {
    expect(miniStandings(rows, "f").map((r) => r.userId)).toEqual(["a", "b", "c", "e", "f"]);
    expect(miniStandings(rows, "d").map((r) => r.userId)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("the gap in the standings", () => {
  it("tells the lead of the first over the second", () => {
    const rows = [row("me", 1, { points: 6 }), row("gaz", 2, { points: 4 })];
    expect(standingGap(rows, "me")).toEqual({ kind: "lead", other: "gaz", points: 2 });
  });

  it("tells the points behind the one just ahead", () => {
    const rows = [row("a", 1, { points: 9 }), row("gaz", 2, { points: 6 }), row("me", 3)];
    expect(standingGap(rows, "me")).toEqual({ kind: "behind", other: "gaz", points: 6 });
  });

  it("tells what breaks a tie on points", () => {
    const tied = (more: Partial<StandingRow>) => [
      row("me", 1, { points: 4, wins: 1, difference: 20, scored: 900, ...more }),
      row("gaz", 2, { points: 4, wins: 1, difference: 20, scored: 800 }),
    ];
    expect(standingGap(tied({ wins: 2 }), "me")).toEqual({
      kind: "tie",
      other: "gaz",
      by: "wins",
    });
    expect(standingGap(tied({ difference: 30 }), "me")).toEqual({
      kind: "tie",
      other: "gaz",
      by: "difference",
    });
    expect(standingGap(tied({}), "me")).toEqual({ kind: "tie", other: "gaz", by: "scored" });
    expect(standingGap(tied({ scored: 800 }), "me")).toEqual({
      kind: "tie",
      other: "gaz",
      by: null,
    });
  });

  it("has nothing to tell alone in the league", () => {
    expect(standingGap([row("me", 1)], "me")).toBeNull();
  });
});

describe("the move in the standings", () => {
  it("is the places won, negative when lost", () => {
    expect(rankMove(4, 2)).toBe(2);
    expect(rankMove(1, 3)).toBe(-2);
    expect(rankMove(2, 2)).toBe(0);
  });
});

describe("the biggest win of the season", () => {
  const duel = (round: number, myScore: number, theirScore: number) => ({
    round,
    myScore,
    theirScore,
  });

  it("is the win by the widest margin, the first one on a tie", () => {
    expect(
      biggestWin([duel(1, 500, 400), duel(2, 300, 900), duel(3, 800, 500), duel(4, 700, 400)]),
    ).toEqual(duel(3, 800, 500));
  });

  it("is none without a win", () => {
    expect(biggestWin([duel(1, 400, 400), duel(2, 300, 900)])).toBeNull();
  });
});

describe("the best buy of the mercato", () => {
  it("is the athlete who brought the most points for each credit paid", () => {
    expect(
      bestBuy([
        { athleteId: "star", paid: 40, points: 800 },
        { athleteId: "bargain", paid: 5, points: 300 },
        { athleteId: "flop", paid: 10, points: 0 },
      ]),
    ).toEqual({ athleteId: "bargain", paid: 5, points: 300 });
  });

  it("prefers the one with more points on the same value, and a free athlete who scored", () => {
    expect(
      bestBuy([
        { athleteId: "a", paid: 5, points: 100 },
        { athleteId: "b", paid: 10, points: 200 },
      ]),
    ).toMatchObject({ athleteId: "b" });
    expect(
      bestBuy([
        { athleteId: "a", paid: 5, points: 100 },
        { athleteId: "free", paid: 0, points: 10 },
      ]),
    ).toMatchObject({ athleteId: "free" });
  });

  it("is none when no athlete scored", () => {
    expect(bestBuy([{ athleteId: "a", paid: 5, points: 0 }])).toBeNull();
    expect(bestBuy([])).toBeNull();
  });
});
