import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { scoreEvent, type EventToScore, type ScoreLine } from "@/application/compute-event-points";
import { leagueScoreLines, type RankingLine } from "@/application/rankings";
import { DEFAULT_JOKER_VALUES } from "@/domain/joker-values";
import { PREDICTION_JOKERS, type PredictionJoker } from "@/domain/league-jokers";
import { DEFAULT_OUTFIT } from "@/domain/outfit";
import { OTHER_ATHLETE } from "@/domain/podium-draft";
import {
  DEFAULT_RULES,
  type EventBets,
  type OfficialLine,
  type ScoringPrediction,
} from "@/domain/scoring";

import {
  createInMemoryLeagueJokerStore,
  type LeagueJokerWorld,
} from "./in-memory/league-joker-repository";

/**
 * Issue #2364 (v0.78 attack tests): a cheater plays any sequence of allowed actions. Podiums,
 * cards, departures and returns, results corrected with a tie or a disqualification: no sequence
 * gives more than the planned maximum, and computing everything again changes nothing.
 */
const PLAYERS = ["p0", "p1", "p2", "p3", "p4"] as const;
const EVENTS = ["e0", "e1", "e2", "e3"] as const;
const LEAGUE = "league";
const START = Date.UTC(2027, 0, 1);
const MINUTE = 60_000;
/** The finals lock one after the other, 20 minutes apart. */
const lockOf = (eventId: string) =>
  new Date(START + (EVENTS.indexOf(eventId as never) + 1) * 20 * MINUTE).toISOString();

const ODDS = { a: 2, b: 3, c: 1.5, other: 8 };
const BETS: EventBets = {
  odds: {
    proposed: (["a", "b", "c"] as const).map((athleteId) => ({ athleteId, odds: ODDS[athleteId] })),
    other: ODDS.other,
  },
  tolerance: 0.05,
};
const MARK = 10.8;

/**
 * The planned maximum of a podium here: three right places, both bonuses, the three best odds and two
 * marks (« autre athlète », who has the best odds, takes none).
 */
const BEST_ODDS = Object.values(ODDS)
  .sort((x, y) => y - x)
  .slice(0, 3)
  .reduce((sum, odds) => sum + Math.round(odds * DEFAULT_RULES.oddsExact), 0);
const GENERAL_MAX =
  3 * DEFAULT_RULES.exactSlot +
  2 * DEFAULT_RULES.markExact +
  DEFAULT_RULES.perfectPodium +
  DEFAULT_RULES.flairBonus +
  BEST_ODDS;
const V = DEFAULT_JOKER_VALUES;
const BEST_LINE = GENERAL_MAX * V.all_or_nothing;
/** The planned maximum of one podium in a league, by the card on it. */
const LEAGUE_MAX: Record<PredictionJoker | "none", number> = {
  none: GENERAL_MAX,
  double: GENERAL_MAX * V.double,
  all_or_nothing: BEST_LINE,
  safety_net: GENERAL_MAX,
  spy: GENERAL_MAX,
  outsider: GENERAL_MAX + Math.round(ODDS.other * DEFAULT_RULES.oddsExact) * (V.outsider - 1),
  sabotage: GENERAL_MAX,
  // The leader's points, with the best card on them.
  mirror: BEST_LINE + V.mirror,
  chrono: GENERAL_MAX + V.chrono,
  cocorico: GENERAL_MAX * V.cocorico,
};
/** A player's whole league: each card once, the best ones on the finals there are. */
const TOTAL_MAX =
  EVENTS.length * GENERAL_MAX +
  PREDICTION_JOKERS.map((j) => LEAGUE_MAX[j] - GENERAL_MAX)
    .sort((x, y) => y - x)
    .slice(0, EVENTS.length)
    .reduce((sum, gain) => sum + gain, 0);

// One player does most of it: the same hand has to be played again and again.
const player = fc.oneof(
  { weight: 3, arbitrary: fc.constant(PLAYERS[0]) },
  { weight: 2, arbitrary: fc.constantFrom(...PLAYERS) },
);
const event = fc.constantFrom(...EVENTS);
// The winning podium comes often: the maximum has to be within reach.
const podium = fc.oneof(
  fc.constant(["a", "b", "c"]),
  fc.constant([OTHER_ATHLETE, "b", "a"]),
  fc.shuffledSubarray(["a", "b", "c", OTHER_ATHLETE], { minLength: 3, maxLength: 3 }),
);
const mark = fc.constantFrom(MARK, MARK + 0.08, 12);
/** Official results: plain, a tie, a disqualification, an athlete not proposed. The winner always
 * has a mark: a result corrected on that point is followed apart (see the attack map). */
const result = fc.constantFrom<[string, number][]>(
  [
    ["a", 1],
    ["b", 2],
    ["c", 3],
  ],
  [
    ["x", 1],
    ["b", 2],
    ["a", 3],
  ],
  [
    ["b", 1],
    ["c", 2],
    ["x", 3],
  ],
  [
    ["a", 1],
    ["b", 1],
    ["c", 3],
  ],
  [
    ["a", 1],
    ["b", 2],
    ["c", 3],
    ["x", 3],
  ],
);
const action = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({ do: fc.constant("predict" as const), player, event, podium, mark }),
  },
  {
    weight: 5,
    arbitrary: fc.record({
      do: fc.constant("play" as const),
      player,
      event,
      joker: fc.oneof(
        fc.constantFrom("double" as const, "all_or_nothing" as const, "mirror" as const),
        fc.constantFrom(...PREDICTION_JOKERS),
      ),
      target: player,
      mark,
    }),
  },
  { weight: 1, arbitrary: fc.record({ do: fc.constant("remove" as const), player, event }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant("leave" as const), player }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant("comeBack" as const), player }) },
  {
    weight: 2,
    arbitrary: fc.record({
      do: fc.constant("wait" as const),
      minutes: fc.integer({ min: 1, max: 15 }),
    }),
  },
  { weight: 3, arbitrary: fc.record({ do: fc.constant("result" as const), event, result }) },
);
type Action = typeof action extends fc.Arbitrary<infer T> ? T : never;

/** Thirty players out of the league: enough predictions for a « coup de flair ». */
const CROWD: EventToScore["predictions"] = Array.from({ length: 30 }, (_, i) => ({
  userId: `crowd${i}`,
  first: "c",
  second: "b",
  third: "a",
}));

/** Plays the actions, each one only when the game allows it, then reads the league. */
async function play(actions: Action[]) {
  let now = START;
  const clock = () => new Date(now);
  const open = (eventId: string) => now < Date.parse(lockOf(eventId));
  const league = {
    id: LEAGUE,
    members: [...PLAYERS] as string[],
    jokers: [...PREDICTION_JOKERS] as string[],
    events: [...EVENTS] as string[],
    points: {} as Record<string, number>,
  };
  const world: LeagueJokerWorld = {
    leagues: [league],
    events: EVENTS.map((id) => ({ id, lockAt: lockOf(id), winnerMarked: true })),
    scored: [],
    podiums: {},
    counted: [],
    now: clock,
  };
  const store = createInMemoryLeagueJokerStore(world);
  const podiums = new Map<string, ScoringPrediction & { userId: string }>();
  const results = new Map<string, OfficialLine[]>();
  const stored = new Map<string, ScoreLine[]>();
  const left = new Map<string, string>();
  const absences = new Map<string, { leftAt: string; backAt: string }[]>();

  const score = (eventId: string) =>
    scoreEvent(
      {
        lockAt: lockOf(eventId),
        results: results.get(eventId)!,
        predictions: [
          ...CROWD,
          ...[...podiums].filter(([key]) => key.endsWith(`:${eventId}`)).map(([, p]) => p),
        ],
        rules: DEFAULT_RULES,
        bets: BETS,
        frenchAthletes: ["a", "b", "c"],
      },
      null,
    ).lines;

  const read = async (scores: Map<string, ScoreLine[]>) => {
    const lines: RankingLine[] = [...scores].flatMap(([eventId, scored]) =>
      scored.map((l) => ({
        ...l,
        pseudo: l.userId,
        outfit: DEFAULT_OUTFIT,
        eventId,
        eventStartsAt: lockOf(eventId),
        eventLockAt: lockOf(eventId),
        chronoMargin: 0.05,
      })),
    );
    // Every card of the league, as each player reads their own.
    const plays = (
      await Promise.all(
        PLAYERS.map(async (userId) => {
          const away = !league.members.includes(userId);
          if (away) league.members.push(userId);
          const mine = await store.session({ userId }).plays(LEAGUE);
          if (away) league.members.pop();
          return mine.filter((p) => p.userId === userId);
        }),
      )
    ).flat();
    const found = await leagueScoreLines(
      {
        ranking: { competitionLines: async () => lines },
        leagues: {
          members: async () =>
            PLAYERS.map((userId) => ({
              userId,
              pseudo: userId,
              outfit: DEFAULT_OUTFIT,
              joinedAt: new Date(START).toISOString(),
              leftAt: left.get(userId),
              absences: absences.get(userId),
              countedEvents: world.counted
                .filter((c) => c.split(":")[1] === userId)
                .map((c) => c.split(":")[2]!),
            })),
        },
        jokers: { plays: async () => plays },
      },
      { leagueId: LEAGUE, competitionSlugs: ["c"] },
    );
    const league_ = found.lines.filter((l) => l.eventId !== "");
    const totals = Object.fromEntries(
      PLAYERS.map((id) => [
        id,
        league_.filter((l) => l.userId === id).reduce((sum, l) => sum + l.points, 0),
      ]),
    );
    return { general: lines, lines: league_, plays, totals };
  };

  for (const a of actions) {
    if (a.do === "wait") now += a.minutes * MINUTE;
    if (a.do === "predict" && open(a.event)) {
      const [first, second, third] = a.podium as [string, string, string];
      const prediction = {
        userId: a.player,
        first,
        second,
        third,
        marks: {
          first: first === OTHER_ATHLETE ? null : a.mark,
          second: second === OTHER_ATHLETE ? null : a.mark,
          third: third === OTHER_ATHLETE ? null : a.mark,
        },
      };
      podiums.set(`${a.player}:${a.event}`, prediction);
      world.podiums![a.event] = [
        ...(world.podiums![a.event] ?? []).filter((p) => p.userId !== a.player),
        { userId: a.player, podium: { first, second, third } },
      ];
      const key = `${LEAGUE}:${a.player}:${a.event}`;
      if (league.members.includes(a.player) && !world.counted.includes(key))
        world.counted.push(key);
    }
    if (a.do === "play") {
      // Refused or not, as the game decides: a refusal changes nothing.
      await store
        .session({ userId: a.player })
        .play(
          LEAGUE,
          a.event,
          a.joker,
          a.joker === "sabotage" ? a.target : null,
          a.joker === "chrono" ? a.mark : null,
        );
    }
    if (a.do === "remove") await store.session({ userId: a.player }).remove(LEAGUE, a.event);
    if (a.do === "leave" && !left.has(a.player)) {
      left.set(a.player, clock().toISOString());
      league.members = league.members.filter((m) => m !== a.player);
    }
    if (a.do === "comeBack" && left.has(a.player)) {
      absences.set(a.player, [
        ...(absences.get(a.player) ?? []),
        { leftAt: left.get(a.player)!, backAt: clock().toISOString() },
      ]);
      left.delete(a.player);
      league.members.push(a.player);
    }
    if (a.do === "result" && !open(a.event)) {
      results.set(
        a.event,
        a.result.map(([athleteId, rank]) => ({ athleteId, rank, markValue: MARK })),
      );
      stored.set(a.event, score(a.event));
      if (!world.scored!.includes(a.event)) world.scored!.push(a.event);
      league.points = (await read(stored)).totals;
    }
  }
  const again = new Map([...stored.keys()].reverse().map((id) => [id, score(id)]));
  return { once: await read(stored), again: await read(again) };
}

/** An evening: everybody has a podium on every final, then anything, then every final has its result. */
const evening = fc
  .tuple(
    fc.array(fc.tuple(podium, mark), { minLength: 20, maxLength: 20 }),
    fc.array(action, { maxLength: 80 }),
    fc.array(result, { minLength: 4, maxLength: 4 }),
  )
  .map(([first, actions, last]): Action[] => [
    ...first.map(([podium, mark], i) => ({
      do: "predict" as const,
      player: PLAYERS[i % 5]!,
      event: EVENTS[Math.floor(i / 5)]!,
      podium,
      mark,
    })),
    ...actions,
    { do: "wait", minutes: 100 },
    ...EVENTS.map((e, i) => ({ do: "result" as const, event: e, result: last[i]! })),
  ]);

describe("a cheater playing any sequence of allowed actions (#2364)", () => {
  it("never gets more than the planned maximum, on a final or in the whole league", async () => {
    await fc.assert(
      fc.asyncProperty(evening, async (actions) => {
        const { once } = await play(actions);
        for (const l of once.general) {
          expect(l.points).toBeGreaterThanOrEqual(0);
          expect(l.points).toBeLessThanOrEqual(GENERAL_MAX);
        }
        for (const l of once.lines) {
          const card = once.plays.find((p) => p.userId === l.userId && p.eventId === l.eventId);
          expect(l.points).toBeGreaterThanOrEqual(0);
          expect(l.points).toBeLessThanOrEqual(LEAGUE_MAX[card?.joker ?? "none"]);
        }
        for (const total of Object.values(once.totals)) {
          expect(total).toBeLessThanOrEqual(TOTAL_MAX);
        }
      }),
      { numRuns: 300 },
    );
  });

  it("never has the same card count twice, nor two cards on one final", async () => {
    await fc.assert(
      fc.asyncProperty(evening, async (actions) => {
        const { plays } = (await play(actions)).once;
        // A missed sabotage is back in the hand: it may go down again.
        const kept = plays.filter((p) => !p.failed && p.joker !== "sabotage");
        const cards = kept.map((p) => `${p.userId}:${p.joker}`);
        const places = plays.map((p) => `${p.userId}:${p.eventId}`);
        expect(new Set(cards).size).toBe(cards.length);
        expect(new Set(places).size).toBe(places.length);
      }),
      { numRuns: 300 },
    );
  });

  it("keeps every total when the points are computed again, in another order", async () => {
    await fc.assert(
      fc.asyncProperty(evening, async (actions) => {
        const { once, again } = await play(actions);
        expect(again.totals).toEqual(once.totals);
      }),
      { numRuns: 200 },
    );
  });

  it("gives what is left of a correction only, never the points of the first result too", async () => {
    // Given Ana's perfect podium, doubled; when the winner is disqualified afterwards
    const podium = ["a", "b", "c"];
    const before: Action[] = [
      { do: "predict", player: "p0", event: "e0", podium, mark: 12 },
      { do: "play", player: "p0", event: "e0", joker: "double", target: "p1", mark: 12 },
      { do: "wait", minutes: 30 },
      {
        do: "result",
        event: "e0",
        result: [
          ["a", 1],
          ["b", 2],
          ["c", 3],
        ],
      },
    ];
    const corrected: Action[] = [
      ...before,
      {
        do: "result",
        event: "e0",
        result: [
          ["b", 1],
          ["c", 2],
          ["x", 3],
        ],
      },
    ];
    // 3 × 3 + 3, flair 2 (1 of 31 picked the winner), odds 6 + 9 + 5; doubled.
    expect((await play(before)).once.totals.p0).toBe(68);
    // Two athletes one place off: 2 × 1, odds 6 + 3; doubled.
    expect((await play(corrected)).once.totals.p0).toBe(22);
  });
});
