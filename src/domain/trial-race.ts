import { scorePrediction, type ScoringRules } from "./scoring";

/**
 * The trial race of the visitor's home (#2101): a 100 m of five lanes, played on the phone only.
 * The visitor taps the lanes they see 1st, 2nd and 3rd; the finish is drawn at random, then the
 * podium is counted by the real scale (`scorePrediction`), without odds, flair or joker.
 */
export const TRIAL_LANES = 5;

/** The lanes picked, in the order of the podium: `[1st, 2nd, 3rd]`, three at most. */
export type TrialPicks = readonly number[];

/** A lane tapped: picked at the next free place, or taken back if it was picked. */
export function togglePick(picks: TrialPicks, lane: number): number[] {
  if (picks.includes(lane)) return picks.filter((l) => l !== lane);
  return picks.length < 3 ? [...picks, lane] : [...picks];
}

/** The place of each lane (`finish[lane]`, 1 to 5), drawn at random (Fisher-Yates). */
export function shuffledFinish(random: () => number = Math.random): number[] {
  const places = Array.from({ length: TRIAL_LANES }, (_, i) => i + 1);
  for (let i = places.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [places[i], places[j]] = [places[j], places[i]];
  }
  return places;
}

/** What one picked athlete brought: at the right place, on the podium elsewhere, or neither. */
export type TrialLaneOutcome = "exact" | "on_podium" | "off_podium";

export type TrialScore = {
  points: number;
  exact: number;
  onPodium: number;
  perfect: boolean;
  /** The outcome of each picked lane. */
  lanes: Record<number, TrialLaneOutcome>;
};

/** The points of a full podium (three picks) against the finish, by the scale in force. */
export function scoreTrial(
  picks: TrialPicks,
  finish: readonly number[],
  rules: ScoringRules,
): TrialScore {
  const id = (lane: number | undefined) => `lane-${lane ?? -1}`;
  const { points, reasons } = scorePrediction(
    { first: id(picks[0]), second: id(picks[1]), third: id(picks[2]) },
    finish.map((rank, lane) => ({ athleteId: id(lane), rank })),
    // No flair: nobody else played this race.
    { ...rules, flairBonus: 0 },
    { predictionCount: 0, winnerPicks: {} },
  );
  const lanes: Record<number, TrialLaneOutcome> = {};
  picks.forEach((lane) => (lanes[lane] = "off_podium"));
  let exact = 0;
  let onPodium = 0;
  for (const reason of reasons) {
    if (reason.kind !== "exact" && reason.kind !== "on_podium") continue;
    lanes[picks[reason.slot - 1]] = reason.kind;
    if (reason.kind === "exact") exact += 1;
    else onPodium += 1;
  }
  return { points, exact, onPodium, perfect: exact === 3, lanes };
}

/** The word above the points: perfect, half the perfect points or more, one exact hit, below. */
export type TrialVerdict = "perfect" | "great" | "good" | "close";

export function trialVerdict(score: TrialScore, rules: ScoringRules): TrialVerdict {
  if (score.perfect) return "perfect";
  const best = 3 * rules.exactSlot + rules.perfectPodium;
  if (score.points > 0 && score.points * 2 >= best) return "great";
  if (score.points > 0 && score.points >= rules.exactSlot) return "good";
  return "close";
}
