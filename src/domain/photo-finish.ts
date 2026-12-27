import type { JokerValues } from "./joker-values";
import type { LeaguePlay, PredictionJoker } from "./league-jokers";
import { jokerPoints, pointsWithJoker } from "./league-jokers";
import { OTHER_ATHLETE } from "./podium-draft";
import {
  flairContext,
  scorePrediction,
  type EventBets,
  type OfficialLine,
  type ScoringPrediction,
  type ScoringRules,
} from "./scoring";

/**
 * « Il me faut quoi pour gagner ? » (#1839): after the lock of the last final of an evening, a
 * player is compared with the one just ahead of them in the league (the first with the second), on
 * the points of the evening. Everything here is computed, never written down: the points left to
 * win come from the scale and the jokers, over every result that can still happen.
 */

/** One of the two players compared. */
export type DuelSide = {
  userId: string;
  pseudo: string;
  /** Points of the evening in the league before the last final, jokers included. */
  before: number;
  /** Their podium on the last final; null: none counted in the league, so no points from it. */
  prediction: ScoringPrediction | null;
  /** The joker they played on it in the league. */
  joker: PredictionJoker | null;
};

export type ViewerCondition = "wins" | "perfect";
export type TargetCondition = "misses" | "notWins";

export type Verdict =
  /** The gap only: the sentence would not be true for every result it describes. */
  | { kind: "gap" }
  /** « C'est joué »: whatever the result, the viewer ends ahead or behind. */
  | { kind: "decided"; viewerAhead: boolean }
  /** Same points from the last final whatever the result (same podium): the gap will not move. */
  | { kind: "frozen" }
  /** The sentence: if the viewer's condition (and the other's) holds, the viewer leads/passes. */
  | {
      kind: "scenario";
      viewer: ViewerCondition | null;
      /** The athlete the viewer needs on the top step (and, for `perfect`, their whole podium). */
      viewerFirst: string;
      target: { condition: TargetCondition; athlete: string } | null;
    };

export type Duel = {
  viewer: { userId: string; pseudo: string; points: number };
  target: { userId: string; pseudo: string; points: number };
  viewerLeads: boolean;
  /** Points between the two before the last final. */
  gap: number;
  /**
   * The most the player behind can still win back on the last final, for the scale of the bars;
   * null when the points of a joker or of a mark cannot be bounded.
   */
  reachable: number | null;
  verdict: Verdict;
};

export type DuelInput = {
  viewer: DuelSide;
  target: DuelSide;
  /** True when the viewer is the first of the ranking: they are compared with the second. */
  viewerLeads: boolean;
  /** The jokers played in the league on the last final. */
  plays: readonly LeaguePlay[];
  /** Every revealed podium of the last final (its flair is counted on all the players). */
  predictions: readonly ScoringPrediction[];
  rules: ScoringRules;
  /** The joker values of the final's competition (#1311); absent: the first ones. */
  jokerValues?: JokerValues;
  bets: EventBets;
  /** The athletes of France on the start list: « Cocorico ». */
  french: ReadonlySet<string>;
};

/**
 * The shapes of a podium: the ranks of the lines of a result, a tie sharing its rank. Ties of up to
 * three athletes; a fourth tied athlete would only be a podium of more than three.
 */
const RANK_SHAPES: readonly (readonly number[])[] = [
  [1, 2, 3],
  [1, 2, 3, 3],
  [1, 2, 3, 3, 3],
  [1, 2, 2],
  [1, 2, 2, 2],
  [1, 1, 3],
  [1, 1, 3, 3],
  [1, 1, 3, 3, 3],
  [1, 1, 1],
];

const MAX_LINES = 5;

/** The athletes of a podium. */
const athletesOf = (p: ScoringPrediction) => [p.first, p.second, p.third];

/**
 * Every result that can still happen, as far as the two podiums can tell: the athletes picked by
 * either player in every place, and the others as stand-ins (an athlete nobody picked is only one
 * who takes a place; with odds, a proposed one or not counts apart, « autre athlète » depends).
 */
function possibleResults(picked: string[], withOdds: boolean): OfficialLine[][] {
  const results: OfficialLine[][] = [];
  const fill = (ranks: readonly number[], lines: OfficialLine[], others: number, props: number) => {
    const at = lines.length;
    if (at === ranks.length) {
      results.push(lines);
      return;
    }
    const rank = ranks[at]!;
    for (const id of picked) {
      if (!lines.some((l) => l.athleteId === id)) {
        fill(ranks, [...lines, { athleteId: id, rank }], others, props);
      }
    }
    fill(ranks, [...lines, { athleteId: `~other${others}`, rank }], others + 1, props);
    if (withOdds) {
      fill(ranks, [...lines, { athleteId: `~proposed${props}`, rank }], others, props + 1);
    }
  };
  for (const ranks of RANK_SHAPES) fill(ranks, [], 0, 0);
  return results;
}

const rankIn = (result: OfficialLine[], athleteId: string): number | undefined =>
  result.find((l) => l.athleteId === athleteId)?.rank;

const wins = (result: OfficialLine[], athleteId: string) => rankIn(result, athleteId) === 1;
const misses = (result: OfficialLine[], athleteId: string) => {
  const rank = rankIn(result, athleteId);
  return rank === undefined || rank > 3;
};

/** A joker whose points depend on what the points of the two players alone cannot tell. */
const UNBOUNDED_JOKERS: readonly PredictionJoker[] = ["mirror", "chrono"];

const hasMarks = (p: ScoringPrediction | null) =>
  !!p?.marks && Object.values(p.marks).some((m) => m !== null && m !== undefined);

/** The duel of a player and the one just ahead, before the result of the last final. */
export function duelOf(input: DuelInput): Duel {
  const { viewer, target, rules, plays } = input;
  const gap0 = Math.abs(viewer.before - target.before);
  const leader = input.viewerLeads ? viewer : target;
  const chaser = input.viewerLeads ? target : viewer;

  const sabotaged = (side: DuelSide) =>
    plays.some((p) => p.joker === "sabotage" && p.target === side.userId);
  const bounded = (side: DuelSide) =>
    !(side.joker && UNBOUNDED_JOKERS.includes(side.joker)) &&
    !sabotaged(side) &&
    !(input.bets.tolerance !== null && hasMarks(side.prediction));
  const sure = bounded(viewer) && bounded(target);

  const base = (verdict: Verdict, reachable: number | null): Duel => ({
    viewer: { userId: viewer.userId, pseudo: viewer.pseudo, points: viewer.before },
    target: { userId: target.userId, pseudo: target.pseudo, points: target.before },
    viewerLeads: input.viewerLeads,
    gap: gap0,
    reachable,
    verdict,
  });
  if (!sure) return base({ kind: "gap" }, null);

  const picked = [
    ...new Set([viewer.prediction, target.prediction].flatMap((p) => (p ? athletesOf(p) : []))),
  ].filter((id) => id !== OTHER_ATHLETE);
  const odds = input.bets.odds;
  const results = possibleResults(picked, !!odds);
  // The stand-ins that stand for proposed athletes nobody picked take part in the odds.
  const standIns = odds
    ? Array.from({ length: MAX_LINES }, (_, i) => ({ athleteId: `~proposed${i}`, odds: 0 }))
    : [];
  const bets: EventBets = odds
    ? { ...input.bets, odds: { ...odds, proposed: [...odds.proposed, ...standIns] } }
    : input.bets;
  const context = flairContext([...input.predictions]);

  const pointsOf = (side: DuelSide, result: OfficialLine[]) => {
    if (!side.prediction) return 0;
    const plain = scorePrediction(side.prediction, result, rules, context, bets);
    const jokers = jokerPoints(
      side.prediction,
      result,
      rules,
      context,
      bets,
      input.french,
      input.jokerValues,
    );
    return pointsWithJoker({ points: plain.points, jokers }, side.joker);
  };
  // Total gap (leader − chaser) at the end of the evening, for each result.
  const totals = results.map((r) => gap0 + pointsOf(leader, r) - pointsOf(chaser, r));
  const lowest = Math.min(...totals);
  const highest = Math.max(...totals);
  const reachable = Math.max(0, gap0 - lowest);

  if (lowest === highest) return base({ kind: "frozen" }, reachable);
  if (lowest > 0) return base({ kind: "decided", viewerAhead: input.viewerLeads }, reachable);
  if (highest < 0) return base({ kind: "decided", viewerAhead: !input.viewerLeads }, reachable);

  // The sentence: the simplest conditions after which the viewer ends ahead (the one who leads
  // stays ahead, the one behind passes), true for every result they describe.
  const succeeds = (total: number) => (input.viewerLeads ? total > 0 : total < 0);
  const viewerFirst = viewer.prediction?.first;
  const targetFirst = target.prediction?.first;
  const viewerPodium = viewer.prediction;
  type Candidate = {
    viewer: ViewerCondition | null;
    target: TargetCondition | null;
  };
  const candidates: Candidate[] = [
    { viewer: "wins", target: null },
    { viewer: null, target: "misses" },
    { viewer: null, target: "notWins" },
    { viewer: "wins", target: "notWins" },
    { viewer: "wins", target: "misses" },
    { viewer: "perfect", target: null },
    { viewer: "perfect", target: "notWins" },
    { viewer: "perfect", target: "misses" },
  ];
  const namable = (id: string | undefined): id is string => !!id && id !== OTHER_ATHLETE;
  for (const c of candidates) {
    if (c.viewer && !namable(viewerFirst)) continue;
    if (c.target && !namable(targetFirst)) continue;
    // « Perfect » needs no « autre athlète » in the podium: it has no name.
    if (
      c.viewer === "perfect" &&
      viewerPodium &&
      athletesOf(viewerPodium).includes(OTHER_ATHLETE)
    ) {
      continue;
    }
    if (!c.viewer && !c.target) continue;
    let matching = 0;
    let holds = true;
    for (let i = 0; i < results.length && holds; i++) {
      const r = results[i]!;
      if (c.viewer === "wins" && !wins(r, viewerFirst!)) continue;
      if (c.viewer === "perfect" && !isPerfect(r, viewerPodium)) continue;
      if (c.target === "misses" && !misses(r, targetFirst!)) continue;
      if (c.target === "notWins" && wins(r, targetFirst!)) continue;
      matching += 1;
      if (!succeeds(totals[i]!)) holds = false;
    }
    if (holds && matching > 0) {
      return base(
        {
          kind: "scenario",
          viewer: c.viewer,
          viewerFirst: viewerFirst ?? "",
          target: c.target ? { condition: c.target, athlete: targetFirst! } : null,
        },
        reachable,
      );
    }
  }
  return base({ kind: "gap" }, reachable);
}

const isPerfect = (result: OfficialLine[], podium: ScoringPrediction | null) =>
  !!podium &&
  rankIn(result, podium.first) === 1 &&
  rankIn(result, podium.second) === 2 &&
  rankIn(result, podium.third) === 3;
