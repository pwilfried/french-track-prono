import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { DEFAULT_JOKER_VALUES } from "./joker-values";
import {
  LINE_JOKERS,
  PREDICTION_JOKERS,
  cocoricoAllowed,
  isPredictionJoker,
  jokerExample,
  jokerHand,
  jokerPoints,
  leagueJokerEffects,
  leaguePoints,
  mirrorAllowed,
  pointsWithJoker,
  sabotageOutcomes,
  type LeaguePlay,
} from "./league-jokers";
import { OTHER_ATHLETE } from "./podium-draft";
import { DEFAULT_RULES, scorePrediction, type OfficialLine } from "./scoring";

const standard: OfficialLine[] = [
  { athleteId: "A", rank: 1 },
  { athleteId: "B", rank: 2 },
  { athleteId: "C", rank: 3 },
  { athleteId: "D", rank: 4 },
];
const noCrowd = { predictionCount: 100, winnerPicks: { A: 50 } };
const pick = (first: string, second: string, third: string) => ({ first, second, third });
const jokers = (first: string, second: string, third: string) =>
  jokerPoints(pick(first, second, third), standard, DEFAULT_RULES, noCrowd);

// The odds case of S14 to S18: A 2, B 3, C 1.5 proposed, other 8; X (not proposed) 3rd, C 4th.
const bets = {
  odds: {
    proposed: [
      { athleteId: "A", odds: 2 },
      { athleteId: "B", odds: 3 },
      { athleteId: "C", odds: 1.5 },
    ],
    other: 8,
  },
  tolerance: null,
};
const withOdds: OfficialLine[] = [
  { athleteId: "A", rank: 1 },
  { athleteId: "B", rank: 2 },
  { athleteId: "X", rank: 3 },
  { athleteId: "C", rank: 4 },
];

describe("jokerPoints", () => {
  it("J23 plays on the places taken only when two athletes are ranked (#2382)", () => {
    const two = standard.slice(0, 2);
    const played = (first: string, second: string, third: string) =>
      jokerPoints(
        pick(first, second, third),
        two,
        DEFAULT_RULES,
        noCrowd,
        undefined,
        new Set(["A", "C"]),
      );
    // A and B well placed, C not ranked: 6 points, and no perfect podium for « Tout ou rien ».
    expect(played("A", "B", "C")).toEqual({
      double: 12,
      all_or_nothing: 0,
      safety_net: 6,
      spy: 6,
      outsider: 6,
      cocorico: 9,
    });
    // « Filet »: B put on the empty 3rd place is 2nd, on the podium at the wrong place.
    expect(played("A", "C", "B").safety_net).toBe(6);
    // « Outsider »: nobody outside the proposed athletes took a place.
    const other = pick("A", OTHER_ATHLETE, "B");
    const { outsider, spy } = jokerPoints(other, two, DEFAULT_RULES, noCrowd, bets);
    expect(outsider).toBe(spy);
  });

  it("J1 doubles the points of a perfect podium", () => {
    expect(jokers("A", "B", "C").double).toBe(24);
  });

  it("J2 triples a perfect podium and gives nothing otherwise with all or nothing", () => {
    expect(jokers("A", "B", "C").all_or_nothing).toBe(36);
    expect(jokers("A", "C", "B").all_or_nothing).toBe(0);
  });

  it("J3 counts the misplaced athletes as well placed with the safety net, without the perfect podium bonus", () => {
    // Plain: 3 + 1 + 1 = 5. Safety net: 3 + 3 + 3, no bonus: the podium was not perfect.
    expect(jokers("A", "C", "B").safety_net).toBe(9);
    expect(jokers("B", "C", "A").safety_net).toBe(9);
    // A true perfect podium keeps its bonus.
    expect(jokers("A", "B", "C").safety_net).toBe(12);
  });

  it("J4 gives the odds at the right place to a misplaced athlete with the safety net", () => {
    // C, A, autre: plain 32 (1 + 3, odds 2 × 2 + 8 × 3). Safety net: A 3 + 2 × 3, other 3 + 24.
    const points = jokerPoints(
      pick("C", "A", OTHER_ATHLETE),
      withOdds,
      DEFAULT_RULES,
      noCrowd,
      bets,
    );
    expect(points.safety_net).toBe(36);
  });

  it("J5 doubles the odds points of « autre athlète » with the outsider", () => {
    // C, A, autre: 1 + 3 + 4 + 24 × 2.
    const points = jokerPoints(
      pick("C", "A", OTHER_ATHLETE),
      withOdds,
      DEFAULT_RULES,
      noCrowd,
      bets,
    );
    expect(points.outsider).toBe(56);
    // Without « autre athlète » on the podium, nothing changes.
    expect(jokerPoints(pick("A", "B", "C"), withOdds, DEFAULT_RULES, noCrowd, bets).outsider).toBe(
      21,
    );
  });

  it("J6 leaves the points as they are with the spy", () => {
    expect(jokers("A", "C", "B").spy).toBe(5);
  });

  it("never gives less than 0 nor changes when run again", () => {
    const ids = fc.constantFrom("A", "B", "C", "X", OTHER_ATHLETE);
    fc.assert(
      fc.property(fc.uniqueArray(ids, { minLength: 3, maxLength: 3 }), ([a, b, c]) => {
        const p = pick(a!, b!, c!);
        const once = jokerPoints(p, withOdds, DEFAULT_RULES, noCrowd, bets);
        const plain = scorePrediction(p, withOdds, DEFAULT_RULES, noCrowd, bets).points;
        for (const joker of LINE_JOKERS) expect(once[joker]).toBeGreaterThanOrEqual(0);
        expect(once.safety_net).toBeGreaterThanOrEqual(plain);
        expect(once.outsider).toBeGreaterThanOrEqual(plain);
        expect(jokerPoints(p, withOdds, DEFAULT_RULES, noCrowd, bets)).toEqual(once);
      }),
    );
  });
});

describe("pointsWithJoker", () => {
  it("counts the points of the joker played, the general points without one", () => {
    const line = { points: 5, jokers: jokers("A", "C", "B") };
    expect(pointsWithJoker(line, "safety_net")).toBe(9);
    expect(pointsWithJoker(line, null)).toBe(5);
  });

  it("counts the general points of a line computed before the league jokers", () => {
    expect(pointsWithJoker({ points: 5 }, "double")).toBe(5);
  });
});

describe("jokerHand", () => {
  const all = [...PREDICTION_JOKERS];

  it("lists the jokers left and the ones played, with their event", () => {
    const hand = jokerHand(all, [{ joker: "double", eventId: "e1" }], { id: "e2", open: true });
    expect(hand.remaining).toEqual([
      "all_or_nothing",
      "safety_net",
      "spy",
      "outsider",
      "sabotage",
      "mirror",
      "chrono",
      "cocorico",
    ]);
    expect(hand.used).toEqual([{ joker: "double", eventId: "e1" }]);
    expect(hand.onEvent).toBeNull();
  });

  it("lets the joker of an open event change, never the spy nor after the lock", () => {
    const double = [{ joker: "double" as const, eventId: "e1" }];
    expect(jokerHand(all, double, { id: "e1", open: true }).canChange).toBe(true);
    expect(jokerHand(all, double, { id: "e1", open: false }).canChange).toBe(false);
    const spy = [{ joker: "spy" as const, eventId: "e1" }];
    expect(jokerHand(all, spy, { id: "e1", open: true })).toMatchObject({
      onEvent: "spy",
      canChange: false,
    });
  });

  it("only offers the jokers the league received", () => {
    expect(jokerHand(["double", "spy"], []).remaining).toEqual(["double", "spy"]);
  });

  it("recognises a joker of the prediction leagues", () => {
    expect(isPredictionJoker("outsider")).toBe(true);
    expect(isPredictionJoker("joker")).toBe(false);
  });
});

// Three members of a league and two events: e1 locks first, e2 next.
const line = (userId: string, eventId: string, points: number) => ({
  userId,
  pseudo: userId,
  eventId,
  eventStartsAt: eventId === "e1" ? "2026-11-29T18:00:00Z" : "2026-11-30T18:00:00Z",
  eventLockAt: eventId === "e1" ? "2026-11-29T18:00:00Z" : "2026-11-30T18:00:00Z",
  points,
  reasons: [],
});
const pointsOf = (lines: { userId: string; eventId: string; points: number }[], eventId: string) =>
  Object.fromEntries(lines.filter((l) => l.eventId === eventId).map((l) => [l.userId, l.points]));
const sabotage = (
  userId: string,
  target: string,
  playedAt: string,
  eventId = "e2",
): LeaguePlay => ({
  userId,
  eventId,
  joker: "sabotage",
  target,
  playedAt,
});

describe("leaguePoints", () => {
  const lines = [
    line("Ana", "e1", 30),
    line("Bob", "e1", 20),
    line("Cleo", "e1", 0),
    line("Ana", "e2", 21),
    line("Bob", "e2", 42),
    line("Cleo", "e2", 7),
  ];

  it("halves the points of the member sabotaged on the event, rounded up", () => {
    const out = leaguePoints(lines, [sabotage("Ana", "Bob", "2026-11-30T10:00:00Z")]);
    expect(pointsOf(out, "e2")).toEqual({ Ana: 21, Bob: 21, Cleo: 7 });
    const odd = leaguePoints(lines, [sabotage("Bob", "Cleo", "2026-11-30T10:00:00Z")]);
    expect(pointsOf(odd, "e2").Cleo).toBe(4);
  });

  it("hits a member once per event: the first sabotage counts, the next one misses", () => {
    const plays = [
      sabotage("Cleo", "Bob", "2026-11-30T11:00:00Z"),
      sabotage("Ana", "Bob", "2026-11-30T10:00:00Z"),
    ];
    expect(pointsOf(leaguePoints(lines, plays), "e2").Bob).toBe(21);
    expect(sabotageOutcomes(plays).map((s) => [s.userId, s.hit])).toEqual([
      ["Ana", true],
      ["Cleo", false],
    ]);
  });

  it("misses a member who left the league before the lock, and never hits oneself", () => {
    const members = [
      { userId: "Ana" },
      { userId: "Bob", leftAt: "2026-11-30T12:00:00Z" },
      { userId: "Cleo" },
    ];
    const plays = [sabotage("Ana", "Bob", "2026-11-30T10:00:00Z")];
    expect(pointsOf(leaguePoints(lines, plays, members), "e2").Bob).toBe(42);
    expect(sabotageOutcomes([sabotage("Ana", "Ana", "2026-11-30T10:00:00Z")])[0]!.hit).toBe(false);
  });

  it("gives the mirror the points of the leader at the lock, plus 5, without its own podium", () => {
    // Ana leads after e1 (30 points): Cleo takes her 21 points of e2, + 5.
    const out = leaguePoints(lines, [{ userId: "Cleo", eventId: "e2", joker: "mirror" }]);
    expect(pointsOf(out, "e2")).toEqual({ Ana: 21, Bob: 42, Cleo: 26 });
  });

  it("halves the leader first, then the mirror takes the half", () => {
    const plays: LeaguePlay[] = [
      sabotage("Bob", "Ana", "2026-11-30T10:00:00Z"),
      { userId: "Cleo", eventId: "e2", joker: "mirror" },
    ];
    expect(pointsOf(leaguePoints(lines, plays), "e2")).toEqual({ Ana: 11, Bob: 42, Cleo: 16 });
  });

  it("copies the points of the leader after their own joker", () => {
    const withJokers = lines.map((l) =>
      l.userId === "Ana" && l.eventId === "e2"
        ? { ...l, jokers: { double: 42, all_or_nothing: 0, safety_net: 21, spy: 21, outsider: 21 } }
        : l,
    );
    const plays: LeaguePlay[] = [
      { userId: "Ana", eventId: "e2", joker: "double" },
      { userId: "Cleo", eventId: "e2", joker: "mirror" },
    ];
    expect(pointsOf(leaguePoints(withJokers, plays), "e2")).toMatchObject({ Ana: 42, Cleo: 47 });
  });

  it("gives the same points whatever the order of the lines", () => {
    const plays: LeaguePlay[] = [
      sabotage("Bob", "Ana", "2026-11-30T10:00:00Z"),
      { userId: "Cleo", eventId: "e2", joker: "mirror" },
    ];
    expect(pointsOf(leaguePoints([...lines].reverse(), plays), "e2")).toEqual(
      pointsOf(leaguePoints(lines, plays), "e2"),
    );
  });
});

describe("leagueJokerEffects (#1262)", () => {
  const lines = [
    line("Ana", "e1", 30),
    line("Bob", "e1", 20),
    line("Cleo", "e1", 0),
    line("Ana", "e2", 21),
    line("Bob", "e2", 42),
    line("Cleo", "e2", 7),
  ];

  it("tells each sabotage that hit with the points before and after, and each one that missed", () => {
    const plays = [
      sabotage("Ana", "Bob", "2026-11-30T10:00:00Z"),
      sabotage("Cleo", "Bob", "2026-11-30T11:00:00Z"),
    ];
    expect(leagueJokerEffects(lines, plays).effects).toEqual([
      { kind: "sabotage", userId: "Ana", target: "Bob", eventId: "e2", before: 42, after: 21 },
      { kind: "sabotage_missed", userId: "Cleo", target: "Bob", eventId: "e2" },
    ]);
  });

  it("tells the mirror with the leader copied, their points and the player's", () => {
    const plays: LeaguePlay[] = [
      sabotage("Bob", "Ana", "2026-11-30T10:00:00Z"),
      { userId: "Cleo", eventId: "e2", joker: "mirror" },
    ];
    expect(leagueJokerEffects(lines, plays).effects).toContainEqual({
      kind: "mirror",
      userId: "Cleo",
      leader: "Ana",
      eventId: "e2",
      leaderPoints: 11,
      points: 16,
    });
  });

  it("gives the points of leaguePoints", () => {
    const plays: LeaguePlay[] = [
      sabotage("Ana", "Bob", "2026-11-30T10:00:00Z"),
      { userId: "Cleo", eventId: "e2", joker: "mirror" },
    ];
    expect(leagueJokerEffects(lines, plays).lines).toEqual(leaguePoints(lines, plays));
  });
});

describe("mirrorAllowed", () => {
  const rows = [
    { userId: "Ana", points: 50 },
    { userId: "Bob", points: 40 },
    { userId: "Cleo", points: 30 },
    { userId: "Dan", points: 30 },
    { userId: "Eve", points: 10 },
  ];

  it("refuses the mirror to a member of the top 3, ties included", () => {
    expect(mirrorAllowed(rows, "Ana")).toBe(false);
    expect(mirrorAllowed(rows, "Dan")).toBe(false);
    expect(mirrorAllowed(rows, "Eve")).toBe(true);
  });
});

describe("jokerHand with a missed sabotage", () => {
  it("gives a missed sabotage back to the hand", () => {
    const hand = jokerHand(
      [...PREDICTION_JOKERS],
      [{ joker: "sabotage", eventId: "e1", target: "Bob", failed: true }],
      { id: "e2", open: true },
    );
    expect(hand.remaining).toContain("sabotage");
    expect(hand.used).toEqual([]);
  });
});

describe("Chrono (#1248)", () => {
  // A 100 m won in 9.85: the margin is 0.10 s.
  const sprint = (userId: string, points: number, winnerMark?: number | null) => ({
    ...line(userId, "e1", points),
    chronoMargin: 0.1,
    ...(winnerMark !== undefined ? { winnerMark } : {}),
  });
  const chrono = (userId: string, mark: number): LeaguePlay => ({
    userId,
    eventId: "e1",
    joker: "chrono",
    mark,
  });

  it("J13 gives 15 points when the winner's mark is within the margin, the edge included", () => {
    const lines = [sprint("Ana", 6, 9.85), sprint("Bob", 3, 9.85)];
    const out = leaguePoints(lines, [chrono("Ana", 9.8), chrono("Bob", 9.95)]);
    expect(pointsOf(out, "e1")).toEqual({ Ana: 21, Bob: 18 });
  });

  it("J14 gives nothing and takes nothing just outside the margin", () => {
    const out = leaguePoints([sprint("Ana", 6, 9.85)], [chrono("Ana", 9.96)]);
    expect(pointsOf(out, "e1")).toEqual({ Ana: 6 });
  });

  it("J15 gives nothing without the winner's mark", () => {
    const out = leaguePoints([sprint("Ana", 6, null), sprint("Bob", 3)], [chrono("Ana", 9.85)]);
    expect(pointsOf(out, "e1")).toEqual({ Ana: 6, Bob: 3 });
  });

  it("J22 counts the margin of the event's own competition", () => {
    const wide = { ...sprint("Ana", 6, 9.85), chronoMargin: 0.2 };
    const before = { ...sprint("Ana", 6, 9.85), eventId: "e0" };
    const out = leaguePoints(
      [wide, before],
      [chrono("Ana", 10.05), { ...chrono("Ana", 10.05), eventId: "e0" }],
    );
    expect(out.map((l) => l.points)).toEqual([21, 6]);
  });

  it("is halved with the rest of the points by a sabotage", () => {
    const out = leaguePoints(
      [sprint("Ana", 6, 9.85), sprint("Bob", 3, 9.85)],
      [chrono("Ana", 9.85), sabotage("Bob", "Ana", "2026-11-29T10:00:00Z", "e1")],
    );
    expect(pointsOf(out, "e1")).toEqual({ Ana: 11, Bob: 3 });
  });

  it("goes back to the hand when it is given back", () => {
    const hand = jokerHand(
      [...PREDICTION_JOKERS],
      [{ joker: "chrono", eventId: "e1", mark: 9.85, failed: true }],
      { id: "e2", open: true },
    );
    expect(hand.remaining).toContain("chrono");
  });

  it("tells the mark put down on the event", () => {
    const hand = jokerHand(
      [...PREDICTION_JOKERS],
      [{ joker: "chrono", eventId: "e1", mark: 9.85 }],
      {
        id: "e1",
        open: true,
      },
    );
    expect(hand).toMatchObject({ onEvent: "chrono", onEventMark: 9.85 });
  });
});

describe("Cocorico (#1248)", () => {
  const cocorico = (first: string, second: string, third: string, french: string[]) =>
    jokerPoints(
      pick(first, second, third),
      standard,
      DEFAULT_RULES,
      noCrowd,
      undefined,
      new Set(french),
    ).cocorico;

  it("J17 doubles the right-place points of each French athlete well placed: 0, 1 and 2 of them", () => {
    // A, C, B: A right (3), C and B on the podium (1 + 1) = 5.
    expect(cocorico("A", "C", "B", [])).toBe(5);
    expect(cocorico("A", "C", "B", ["B", "C"])).toBe(5);
    expect(cocorico("A", "C", "B", ["A"])).toBe(8);
    // A, B, D: A and B right (3 + 3) = 6.
    expect(cocorico("A", "B", "D", ["A", "B"])).toBe(12);
  });

  it("doubles the odds at the right place too, never the ones a place off", () => {
    const p = pick("A", "X", "B");
    const plain = scorePrediction(p, withOdds, DEFAULT_RULES, noCrowd, bets).points;
    const french = jokerPoints(p, withOdds, DEFAULT_RULES, noCrowd, bets, new Set(["A", "X"]));
    // A right: 3 + odds 2 × 3 = 9 more; X is not proposed, B is on the podium a place off.
    expect(french.cocorico).toBe(plain + 9);
  });

  it("J18 is greyed at a national competition and without a French athlete entered", () => {
    expect(cocoricoAllowed({ national: false, countries: ["USA", "FRA"] })).toBe(true);
    expect(cocoricoAllowed({ national: true, countries: ["FRA"] })).toBe(false);
    expect(cocoricoAllowed({ national: false, countries: ["USA", "JAM"] })).toBe(false);
  });
});

describe("the joker values of the competition (#1311)", () => {
  const values = { ...DEFAULT_JOKER_VALUES };

  it("J19 rounds the points of a factor with a half to the nearest point", () => {
    // Podium of 5 points: ×2.5 = 12.5. Perfect podium of 12: ×3.5 = 42.
    const half = { ...values, double: 2.5, all_or_nothing: 3.5 };
    const of = (p: ReturnType<typeof pick>) =>
      jokerPoints(p, standard, DEFAULT_RULES, noCrowd, undefined, undefined, half);
    expect(of(pick("A", "C", "B")).double).toBe(13);
    expect(of(pick("A", "B", "C"))).toMatchObject({ double: 30, all_or_nothing: 42 });
  });

  it("J20 multiplies the odds of the outsider and the right places of the French by their value", () => {
    // J5: 1 + 3 + 4 + 24 × 1.5 = 44. A, C, B with A French: 5 + 3 × (1.5 - 1) = 6.5.
    const small = { ...values, outsider: 1.5, cocorico: 1.5 };
    expect(
      jokerPoints(
        pick("C", "A", OTHER_ATHLETE),
        withOdds,
        DEFAULT_RULES,
        noCrowd,
        bets,
        undefined,
        small,
      ).outsider,
    ).toBe(44);
    expect(
      jokerPoints(
        pick("A", "C", "B"),
        standard,
        DEFAULT_RULES,
        noCrowd,
        undefined,
        new Set(["A"]),
        small,
      ).cocorico,
    ).toBe(7);
  });

  it("shows what a value makes of a simple case", () => {
    const example = (joker: Parameters<typeof jokerExample>[0], value: number) =>
      jokerExample(joker, value, DEFAULT_RULES);
    expect(example("double", 2.5)).toBe(30);
    expect(example("all_or_nothing", 3)).toBe(36);
    expect(example("cocorico", 3)).toBe(18);
    // 3 + (8 × 3) × 1.5.
    expect(example("outsider", 1.5)).toBe(39);
    expect(example("sabotage", 75)).toBe(3);
    expect(example("mirror", 8)).toBe(20);
    expect(example("chrono", 30)).toBe(42);
  });

  it("J21 counts the chrono, the sabotage and the mirror with the values of each event's competition", () => {
    const later = { ...values, chrono: 20, sabotage: 25, mirror: 8 };
    const night = (eventId: string, jokerValues?: typeof values) =>
      ["Ana", "Bob", "Cleo", "Dan"].map((userId) => ({
        ...line(userId, eventId, userId === "Ana" ? 21 : 7),
        chronoMargin: 0.1,
        winnerMark: 9.85,
        ...(jokerValues ? { jokerValues } : {}),
      }));
    const plays = (eventId: string): LeaguePlay[] => [
      sabotage("Bob", "Ana", "2026-11-20T10:00:00Z", eventId),
      { userId: "Cleo", eventId, joker: "mirror" },
      { userId: "Dan", eventId, joker: "chrono", mark: 9.85 },
    ];
    const out = leaguePoints(
      [...night("e1"), ...night("e2", later)],
      [...plays("e1"), ...plays("e2")],
    );
    // Nobody leads before e1: the first by pseudo but the player, Ana at 11, + 5.
    expect(pointsOf(out, "e1")).toEqual({ Ana: 11, Bob: 7, Cleo: 16, Dan: 22 });
    // 21 - 25 % = 15.75, rounded up; Dan leads after e1 (22): 27 + 8.
    expect(pointsOf(out, "e2")).toEqual({ Ana: 16, Bob: 7, Cleo: 35, Dan: 27 });
  });
});
