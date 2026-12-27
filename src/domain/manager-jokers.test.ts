import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  expressTransferCheck,
  isManagerJoker,
  lineupWithJoker,
  MANAGER_JOKERS,
  managerJokerExample,
  managerDuelJokers,
  managerJokerHand,
  NEW_MANAGER_JOKERS,
  scoutReport,
  type ManagerJokerPlay,
  type TransferAthlete,
} from "./manager-jokers";
import { DEFAULT_JOKER_VALUES } from "./joker-values";
import type { AthleteScore, ManagerCompetitionScore, ScoringLineup } from "./manager-score";

/** One line of a score: `total` split as table points + 10 of bonus when it allows it. */
const line = (athleteId: string, total: number, over: Partial<AthleteScore> = {}): AthleteScore => {
  const bonusPoints = total >= 10 ? 10 : 0;
  return {
    athleteId,
    discipline: "100 m",
    mark: "11.00",
    status: "ok",
    points: total - bonusPoints,
    bonuses: [],
    bonusPoints,
    total,
    ...over,
  };
};

const score = (...athletes: AthleteScore[]): ManagerCompetitionScore => {
  const hungarian = athletes.reduce((s, a) => s + a.points, 0);
  const bonus = athletes.reduce((s, a) => s + a.bonusPoints, 0);
  return { linedUp: true, total: hungarian + bonus, hungarian, bonus, athletes };
};

const noLineup: ManagerCompetitionScore = {
  linedUp: false,
  total: 0,
  hungarian: 0,
  bonus: 0,
  athletes: [],
};

const play = (kind: ManagerJokerPlay["kind"], over: Partial<ManagerJokerPlay> = {}) =>
  ({ kind, athleteId: null, ...over }) as ManagerJokerPlay;

/** Team of 500: A 120, B 200, C 180. Opponent of 400: X 95, Y 305. */
const mine = () => score(line("A", 120), line("B", 200), line("C", 180));
const theirs = () => score(line("X", 95), line("Y", 305));

describe("the catalogue of the Manager jokers", () => {
  it("lists the jokers of the decisions of 22 and 29 Nov. 2026, in the order they are shown", () => {
    expect(MANAGER_JOKERS).toEqual([
      "captain",
      "false_start",
      "extended_bench",
      "coaching",
      "home_advantage",
      "personal_best",
      "scout",
      "express_transfer",
    ]);
    expect(NEW_MANAGER_JOKERS).toEqual(["personal_best", "scout", "express_transfer"]);
    expect(isManagerJoker("scout")).toBe(true);
    expect(isManagerJoker("captain")).toBe(true);
    expect(isManagerJoker("double")).toBe(false);
  });
});

describe("managerDuelJokers", () => {
  it("M22 doubles the points of the captain: tables and bonus", () => {
    const duel = managerDuelJokers(
      { score: mine(), play: play("captain", { athleteId: "A" }) },
      { score: theirs(), play: null },
    );
    expect(duel.home.total).toBe(620);
    expect(duel.home.jokers).toBe(120);
    expect(duel.home.effects).toEqual([{ kind: "captain", by: "me", athleteId: "A", points: 120 }]);
    expect(duel.away.total).toBe(400);
    expect(duel.away.effects).toEqual([]);
  });

  it("M23 gives nothing to the substitute of a captain who was replaced", () => {
    const replaced = score(
      line("S", 150, { substitution: { starterId: "A", reason: "forfeit" } }),
      line("B", 200),
    );
    const duel = managerDuelJokers(
      { score: replaced, play: play("captain", { athleteId: "A" }) },
      { score: theirs(), play: null },
    );
    expect(duel.home.total).toBe(350);
    expect(duel.home.effects).toEqual([{ kind: "captain", by: "me", athleteId: "A", points: 0 }]);
  });

  it("M24 halves the points of the opponent's athlete hit by a false start, rounded down", () => {
    const duel = managerDuelJokers(
      { score: mine(), play: play("false_start", { athleteId: "X" }) },
      { score: theirs(), play: null },
    );
    // 95 → 47: the opponent loses 48.
    expect(duel.away.total).toBe(352);
    expect(duel.away.jokers).toBe(-48);
    expect(duel.away.effects).toEqual([
      { kind: "false_start", by: "opponent", athleteId: "X", points: -48 },
    ]);
    expect(duel.home.total).toBe(500);
    expect(duel.home.effects).toEqual([
      { kind: "false_start", by: "me", athleteId: "X", points: -48 },
    ]);
  });

  it("M24 loses the false start when the athlete does not score for the opponent", () => {
    const duel = managerDuelJokers(
      { score: mine(), play: play("false_start", { athleteId: "Z" }) },
      { score: theirs(), play: null },
    );
    expect(duel.away.total).toBe(400);
    expect(duel.home.effects).toEqual([
      { kind: "false_start", by: "me", athleteId: "Z", points: 0 },
    ]);
  });

  it("M25 hits an athlete who came in as a substitute for the opponent", () => {
    const opponent = score(
      line("X", 61, { substitution: { starterId: "W", reason: "bench" } }),
      line("Y", 305),
    );
    const duel = managerDuelJokers(
      { score: mine(), play: play("false_start", { athleteId: "X" }) },
      { score: opponent, play: null },
    );
    expect(duel.away.total).toBe(366 - 31);
  });

  it("M26 halves the doubled points of the opponent's captain", () => {
    const opponent = score(line("X", 60), line("Y", 305));
    const duel = managerDuelJokers(
      { score: mine(), play: play("false_start", { athleteId: "X" }) },
      { score: opponent, play: play("captain", { athleteId: "X" }) },
    );
    // 365 + 60 (captain) = 425, then X's 120 → 60.
    expect(duel.away.total).toBe(365);
    expect(duel.away.effects).toEqual([
      { kind: "captain", by: "me", athleteId: "X", points: 60 },
      { kind: "false_start", by: "opponent", athleteId: "X", points: -60 },
    ]);
  });

  it("M29 adds 5 % of the day's total at home, rounded down, and nothing away", () => {
    const reference = score(line("A", 907));
    const home = managerDuelJokers(
      { score: reference, play: play("home_advantage") },
      { score: theirs(), play: null },
    );
    expect(home.home.total).toBe(952);
    const away = managerDuelJokers(
      { score: theirs(), play: null },
      { score: reference, play: play("home_advantage") },
    );
    expect(away.away.total).toBe(907);
    expect(away.away.effects).toEqual([
      { kind: "home_advantage", by: "me", athleteId: null, points: 0 },
    ]);
  });

  it("M30 counts the home advantage on the total after the captain and the false start", () => {
    const duel = managerDuelJokers(
      { score: mine(), play: play("home_advantage") },
      { score: theirs(), play: play("false_start", { athleteId: "B" }) },
    );
    // 500 − 100 (B 200 → 100) = 400, + 5 % = 20.
    expect(duel.home.total).toBe(420);
    expect(duel.home.jokers).toBe(-80);
  });

  /** « Record perso » on A, whose personal best of 11.02 s was frozen with the card. */
  const personalBest = (over: Partial<ManagerJokerPlay> = {}) =>
    play("personal_best", {
      athleteId: "A",
      discipline: "100 m",
      record: { value: 11.02, unit: "time" },
      ...over,
    });

  it("M31 doubles the points of a starter who beats their personal best", () => {
    const duel = managerDuelJokers(
      { score: mine(), play: personalBest() },
      { score: theirs(), play: null },
    );
    // A runs 11.00 (the line's mark): better than 11.02.
    expect(duel.home.total).toBe(620);
    expect(duel.home.jokers).toBe(120);
    expect(duel.home.effects).toEqual([
      { kind: "personal_best", by: "me", athleteId: "A", points: 120 },
    ]);
  });

  it("M32 gives nothing when the starter only equals their personal best", () => {
    const duel = managerDuelJokers(
      { score: mine(), play: personalBest({ record: { value: 11, unit: "time" } }) },
      { score: theirs(), play: null },
    );
    expect(duel.home.total).toBe(500);
    expect(duel.home.effects).toEqual([
      { kind: "personal_best", by: "me", athleteId: "A", points: 0 },
    ]);
  });

  it("M33 gives nothing without a known record, in another discipline, or to a substitute", () => {
    const replaced = score(
      line("A", 150, { substitution: { starterId: "W", reason: "forfeit" } }),
      line("B", 200),
    );
    for (const [side, card] of [
      [mine(), personalBest({ record: null })],
      [mine(), personalBest({ discipline: "200 m" })],
      [score(line("A", 120, { status: "dnf", mark: null })), personalBest()],
      [replaced, personalBest()],
    ] as const) {
      const duel = managerDuelJokers({ score: side, play: card }, { score: theirs(), play: null });
      expect(duel.home.jokers).toBe(0);
    }
  });

  it("M33 reads a field record the other way: farther is better", () => {
    const jump = score(line("A", 120, { discipline: "Longueur", mark: "8.12" }));
    const card = (value: number) =>
      personalBest({ discipline: "Longueur", record: { value, unit: "distance" } });
    const beaten = managerDuelJokers(
      { score: jump, play: card(8.05) },
      { score: theirs(), play: null },
    );
    expect(beaten.home.jokers).toBe(120);
    const missed = managerDuelJokers(
      { score: jump, play: card(8.2) },
      { score: theirs(), play: null },
    );
    expect(missed.home.jokers).toBe(0);
  });

  it("M34 halves the doubled points of an opponent who broke their record", () => {
    const opponent = score(line("X", 60), line("Y", 305));
    const duel = managerDuelJokers(
      { score: mine(), play: play("false_start", { athleteId: "X" }) },
      { score: opponent, play: personalBest({ athleteId: "X" }) },
    );
    // 365 + 60 (record broken) = 425, then X's 120 → 60.
    expect(duel.away.total).toBe(365);
  });

  it("reports the athlete brought by the extended bench or the coaching without counting it twice", () => {
    const duel = managerDuelJokers(
      { score: mine(), play: play("extended_bench", { athleteId: "C" }) },
      { score: theirs(), play: play("coaching", { athleteId: "Y", replacedId: "W" }) },
    );
    expect(duel.home.total).toBe(500);
    expect(duel.home.effects).toEqual([
      { kind: "extended_bench", by: "me", athleteId: "C", points: 180 },
    ]);
    expect(duel.away.total).toBe(400);
    expect(duel.away.effects).toEqual([
      { kind: "coaching", by: "me", athleteId: "Y", points: 305 },
    ]);
  });

  it("does nothing for a side without a lineup", () => {
    const duel = managerDuelJokers(
      { score: noLineup, play: play("home_advantage") },
      { score: theirs(), play: play("false_start", { athleteId: "X" }) },
    );
    expect(duel.home.total).toBe(0);
    expect(duel.home.jokers).toBe(0);
  });

  /** The first values, with some set by the admin (#2377). */
  const values = (over: Partial<typeof DEFAULT_JOKER_VALUES>) => ({
    ...DEFAULT_JOKER_VALUES,
    ...over,
  });

  it("M37 multiplies the captain's points by the value set, rounded down", () => {
    const team = score(line("A", 121), line("B", 200));
    const duel = (captain: number) =>
      managerDuelJokers(
        { score: team, play: play("captain", { athleteId: "A" }) },
        { score: theirs(), play: null },
        values({ captain }),
      ).home;
    // 121 × 1.5 = 181.5 → 181; 121 × 3 = 363.
    expect(duel(1.5).total).toBe(381);
    expect(duel(1.5).effects[0]!.points).toBe(60);
    expect(duel(3).total).toBe(563);
  });

  it("M38 multiplies a broken record by its own value, not the captain's", () => {
    const duel = managerDuelJokers(
      { score: mine(), play: personalBest() },
      { score: theirs(), play: null },
      values({ captain: 3, personal_best: 2.5 }),
    );
    expect(duel.home.jokers).toBe(180);
  });

  it("M39 takes the percentage set off the athlete of a false start, what is left rounded down", () => {
    const left = (false_start: number) =>
      managerDuelJokers(
        { score: mine(), play: play("false_start", { athleteId: "X" }) },
        { score: theirs(), play: null },
        values({ false_start }),
      ).away.jokers;
    // 95 − 25 % = 71.25 → 71; 95 − 75 % = 23.75 → 23.
    expect(left(25)).toBe(-24);
    expect(left(75)).toBe(-72);
  });

  it("M40 adds the percentage set at home, rounded down", () => {
    const home = (home_advantage: number) =>
      managerDuelJokers(
        { score: score(line("A", 907)), play: play("home_advantage") },
        { score: theirs(), play: null },
        values({ home_advantage }),
      ).home.jokers;
    // 907 × 15 % = 136.05; 907 × 1 % = 9.07.
    expect(home(15)).toBe(136);
    expect(home(1)).toBe(9);
  });

  it("shows the admin what a value makes of a simple case", () => {
    expect(managerJokerExample("captain", 2.5)).toBe(300);
    expect(managerJokerExample("personal_best", 1.5)).toBe(180);
    expect(managerJokerExample("false_start", 25)).toBe(90);
    expect(managerJokerExample("home_advantage", 10)).toBe(550);
  });

  it("never makes a total negative nor depends on which side is home for the false start", () => {
    const lines = fc.array(fc.integer({ min: 0, max: 400 }), { minLength: 1, maxLength: 9 });
    fc.assert(
      fc.property(lines, lines, fc.nat(9), (a, b, target) => {
        const home = score(...a.map((t, i) => line(`h${i}`, t)));
        const away = score(...b.map((t, i) => line(`a${i}`, t)));
        const hit = play("false_start", { athleteId: `a${target}` });
        const one = managerDuelJokers({ score: home, play: hit }, { score: away, play: null });
        const two = managerDuelJokers({ score: away, play: null }, { score: home, play: hit });
        expect(one.away.total).toBeGreaterThanOrEqual(0);
        expect(one.away.total).toBe(two.home.total);
      }),
    );
  });
});

describe("lineupWithJoker", () => {
  const lineup = (): ScoringLineup => ({
    starters: [
      { athleteId: "A", family: "sprint", discipline: "100 m", substituteId: "S", threshold: 10.5 },
      {
        athleteId: "B",
        family: "jumps",
        discipline: "Long Jump",
        substituteId: null,
        threshold: null,
      },
    ],
    bench: [{ athleteId: "S", family: "sprint", discipline: "100 m" }],
  });

  it("M27 adds a 9th starter of any family with the extended bench", () => {
    const out = lineupWithJoker(
      lineup(),
      play("extended_bench", { athleteId: "N", family: "throws", discipline: "Shot Put" }),
    );
    expect(out.starters.at(-1)).toEqual({
      athleteId: "N",
      family: "throws",
      discipline: "Shot Put",
      substituteId: null,
      threshold: null,
    });
    expect(out.starters).toHaveLength(3);
  });

  it("takes the 9th starter off the bench when they were on it", () => {
    const out = lineupWithJoker(
      lineup(),
      play("extended_bench", { athleteId: "S", family: "sprint", discipline: "100 m" }),
    );
    expect(out.starters.map((s) => s.athleteId)).toEqual(["A", "B", "S"]);
    expect(out.bench).toEqual([]);
  });

  it("M28 puts the coached athlete in the place of the starter, in their discipline", () => {
    const out = lineupWithJoker(
      lineup(),
      play("coaching", { athleteId: "N", replacedId: "A", family: "sprint", discipline: "200 m" }),
    );
    expect(out.starters[0]).toEqual({
      athleteId: "N",
      family: "sprint",
      discipline: "200 m",
      substituteId: "S",
      threshold: null,
    });
    expect(out.starters.map((s) => s.athleteId)).toEqual(["N", "B"]);
  });

  it("leaves the lineup alone for the other jokers, an unfinished play or an athlete already lined up", () => {
    const base = lineup();
    expect(lineupWithJoker(base, play("captain", { athleteId: "A" }))).toEqual(base);
    expect(lineupWithJoker(base, play("coaching"))).toEqual(base);
    expect(
      lineupWithJoker(
        base,
        play("extended_bench", { athleteId: "B", family: "jumps", discipline: "Long Jump" }),
      ),
    ).toEqual(base);
    expect(lineupWithJoker(base, null)).toEqual(base);
  });
});

describe("managerJokerHand", () => {
  it("lists the jokers left and played, and the one of the matchday", () => {
    const hand = managerJokerHand(
      ["captain", "false_start", "home_advantage"],
      [
        { kind: "captain", competitionId: "c1" },
        { kind: "false_start", competitionId: "c2" },
      ],
      "c2",
    );
    expect(hand).toEqual({
      remaining: ["home_advantage"],
      used: [
        { kind: "captain", competitionId: "c1" },
        { kind: "false_start", competitionId: "c2" },
      ],
      onMatchday: "false_start",
    });
  });
});

describe("Scout (#1249)", () => {
  it("changes no points and tells no effect", () => {
    const home = { score: score(line("a", 60)), play: { kind: "scout", athleteId: null } as const };
    const away = { score: score(line("b", 40)), play: null };
    const { home: h } = managerDuelJokers(home, away);
    expect(h).toEqual({ total: 60, jokers: 0, effects: [] });
  });

  it("counts the opponent's starters by family and tells whether a captain is put down", () => {
    const report = scoutReport(
      [
        { athleteId: "a", name: "A", family: "sprint" },
        { athleteId: "b", name: "B", family: "sprint" },
        { athleteId: "c", name: "C", family: "throws" },
        { athleteId: "d", name: "D", family: null },
      ],
      true,
    );
    expect(report.byFamily).toEqual({ sprint: 2, distance: 0, field: 0, jumps: 0, throws: 1 });
    expect(report.captain).toBe(true);
    expect(report.starters.map((s) => s.name)).toEqual(["A", "B", "C", "D"]);
  });
});

describe("managerJokerHand with « Transfert express » (#1249)", () => {
  it("counts the transfer as played, never as the card of a matchday", () => {
    const hand = managerJokerHand(
      ["captain", "express_transfer"],
      [{ kind: "express_transfer", competitionId: null }],
      undefined,
    );
    expect(hand).toEqual({
      remaining: ["captain"],
      used: [{ kind: "express_transfer", competitionId: null }],
      onMatchday: null,
    });
  });
});

describe("expressTransferCheck (#1249)", () => {
  // Two families of two athletes each, one of each sex; the budget is 100.
  const rules = {
    budget: 100,
    minTeamSize: 4,
    quotas: [
      { family: "sprint", min: 2, minPerSex: 1, maxPerSex: 2 },
      { family: "throws", min: 2, minPerSex: 1, maxPerSex: 2 },
    ],
  } as const;
  const athlete = (
    athleteId: string,
    sex: "F" | "M",
    family: TransferAthlete["family"],
    price: number,
  ): TransferAthlete => ({ athleteId, sex, family, price });
  const team = [
    athlete("s1", "F", "sprint", 30),
    athlete("s2", "M", "hurdles", 20),
    athlete("t1", "F", "throws", 20),
    athlete("t2", "M", "throws", 20),
  ];
  const check = (outId: string, incoming: TransferAthlete) =>
    expressTransferCheck({ ...rules, quotas: [...rules.quotas] }, team, outId, incoming);

  it("gives back the price paid and charges the price of the athlete signed", () => {
    expect(check("s1", athlete("s3", "F", "sprint", 40))).toEqual({
      budgetAfter: 100,
      problem: null,
    });
    expect(check("s1", athlete("s3", "F", "sprint", 10))).toEqual({
      budgetAfter: 70,
      problem: null,
    });
  });

  it("refuses a transfer over the budget", () => {
    expect(check("s1", athlete("s3", "F", "sprint", 41))).toEqual({
      budgetAfter: 101,
      problem: "over_budget",
    });
  });

  it("refuses a transfer that breaks the composition of a family", () => {
    // A thrower for a sprinter: sprint falls under its minimum.
    expect(check("s1", athlete("t3", "F", "throws", 10)).problem).toBe("team_not_compliant");
    // A man for the only woman of the sprint.
    expect(check("s1", athlete("s3", "M", "sprint", 10)).problem).toBe("team_not_compliant");
  });

  it("lets a team already short of its quotas swap within the same family and sex only", () => {
    const short = team.slice(0, 3); // one thrower: throws under its minimum
    const swap = (outId: string, incoming: TransferAthlete) =>
      expressTransferCheck({ ...rules, quotas: [...rules.quotas] }, short, outId, incoming);
    expect(swap("s1", athlete("s3", "F", "sprint", 10)).problem).toBeNull();
    expect(swap("s1", athlete("s3", "M", "sprint", 10)).problem).toBe("team_not_compliant");
    expect(swap("s1", athlete("t3", "F", "throws", 10)).problem).toBe("team_not_compliant");
  });

  it("refuses to let go an athlete outside the team, or to sign one already in it", () => {
    expect(check("x", athlete("s3", "F", "sprint", 10)).problem).toBe("bad_target");
    expect(check("s1", athlete("s2", "M", "sprint", 10)).problem).toBe("bad_target");
  });
});
