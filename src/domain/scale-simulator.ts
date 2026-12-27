import {
  flairContext,
  scorePrediction,
  type EventBets,
  type OfficialLine,
  type ScoringPrediction,
  type ScoringRules,
} from "./scoring";

/** The examples of the simulator (#1310): between them, every rule of the scale changes one. */
export const SCALE_EXAMPLES = ["perfect", "swapped", "twoOff", "nearMark"] as const;
export type ScaleExample = (typeof SCALE_EXAMPLES)[number];

type Case = {
  pick: ScoringPrediction;
  odds: [string, number][];
  /** The marks of the podium, in order; none: the example is not about marks. */
  marks?: [number, number, number];
  /** Picked the same winner as everyone (no coup de flair), or alone among 20 players. */
  alone?: boolean;
};

/** Seconds: a predicted mark this close is right, twice this close is near. */
const TOLERANCE = 0.05;

const CASES: Record<ScaleExample, Case> = {
  perfect: {
    pick: { first: "a", second: "b", third: "c" },
    odds: [
      ["a", 2],
      ["b", 3],
      ["c", 5],
    ],
    alone: true,
  },
  swapped: {
    pick: { first: "a", second: "c", third: "b" },
    odds: [
      ["a", 2],
      ["b", 3],
      ["c", 5],
    ],
  },
  twoOff: {
    pick: {
      first: "c",
      second: "x",
      third: "y",
      marks: { first: 10.12, second: null, third: null },
    },
    odds: [["c", 3]],
    marks: [10.0, 10.05, 10.1],
  },
  nearMark: {
    pick: {
      first: "a",
      second: "x",
      third: "y",
      marks: { first: 10.08, second: null, third: null },
    },
    odds: [["a", 2]],
    marks: [10.0, 10.05, 10.1],
  },
};

/** The points of an example with a scale, by the calculation of the game itself. */
export function simulateScale(example: ScaleExample, rules: ScoringRules): number {
  const { pick, odds, marks, alone } = CASES[example];
  const official: OfficialLine[] = ["a", "b", "c"].map((athleteId, i) => ({
    athleteId,
    rank: i + 1,
    markValue: marks?.[i] ?? null,
  }));
  const bets: EventBets = {
    odds: { proposed: odds.map(([athleteId, value]) => ({ athleteId, odds: value })), other: 10 },
    tolerance: TOLERANCE,
  };
  const others: ScoringPrediction = alone ? { first: "x", second: "y", third: "z" } : pick;
  const field = flairContext([pick, ...Array.from({ length: 19 }, () => others)]);
  return scorePrediction(pick, official, rules, field, bets).points;
}
