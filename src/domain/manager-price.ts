import { parseMark, type Discipline } from "./discipline";
import type { EventGender } from "./event";
import { worldAthleticsPoints } from "./world-athletics-points";

/** How fit an athlete is for the season (#1028): fit by default. */
export type AthleteCondition = "fit" | "doubtful" | "out";
export const ATHLETE_CONDITIONS: AthleteCondition[] = ["fit", "doubtful", "out"];

/**
 * How the back-office suggests a Manager price (part of the Manager rules, #1028, #1265):
 * the curve of the level times the factor of the participation.
 */
export type ManagerPricing = {
  /** price = a × e^((points − 1000) / b), never above `cap`. */
  curve: { a: number; b: number; cap: number };
  /**
   * The factor of the participation (races ÷ classed competitions where the event was on the
   * programme): from `minFactor` near 0 % up to `maxFactor` at `fullRate` and above;
   * `unknownFactor` when no race is known. The rate reads the three past seasons, weighted
   * `PAST_SEASON_WEIGHTS`; the current season never counts (#1951).
   */
  participation: {
    minFactor: number;
    maxFactor: number;
    fullRate: number;
    unknownFactor: number;
  };
  /** Share taken off a personal best older than 12 months (0.05: a time × 1.05, a length × 0.95). */
  oldMarkPenalty: number;
  /** Price factor of a doubtful athlete or one out for the season. */
  unfitFactor: number;
};

/** What the suggestion reads from the athlete page. */
export type PriceInput = {
  sex: EventGender;
  /** The main discipline; null when the athlete has none. */
  discipline: Discipline | null;
  /** The PB and SB of the main discipline. */
  records: { kind: "pr" | "sb"; mark: string; date: string | null }[];
  condition: AthleteCondition;
  participation: Participation;
  /** YYYY-MM-DD. */
  today: string;
};

/** The classed competitions of a season where the athlete's event was on the programme, and how many they ran. */
export type SeasonParticipation = { season: number; races: number; scheduled: number };

export type Participation = {
  /** The seasons known, in any order. */
  seasons: SeasonParticipation[];
  currentSeason: number;
  /** Classed competitions of the game already over in the current season (shown, never priced). */
  gamesPlayed: number;
};

/**
 * The Athletes view reads the current season once the game has played this many classed
 * competitions in it (its filters and sorts); the price never reads it (#1951).
 */
export const GAMES_BEFORE_CURRENT_SEASON = 3;

/** The weights of the seasons the price reads, the last one first (decision of Prince, 19 Dec. 2026). */
export const PAST_SEASON_WEIGHTS = [3, 2, 1] as const;

export type ParticipationDetail = {
  /** 0 to 1; null when no race is known (a new athlete). */
  rate: number | null;
  factor: number;
  /** The seasons the rate is read from, latest first. */
  seasons: number[];
};

export type PriceSuggestion = {
  price: number;
  /** The mark as typed on the page. */
  mark: string;
  /** World Athletics points of the mark, after the 5 % of an old PB. */
  points: number;
  /** A mark of the last 12 months, or an older personal best degraded. */
  basis: "recent" | "old_pb";
  /** The price of the level alone, before the participation and the condition. */
  levelPrice: number;
  participation: ParticipationDetail;
};

/** The price of a level: a × e^((points − 1000) / b), capped; not rounded. */
export const curvePrice = (points: number, curve: ManagerPricing["curve"]) =>
  Math.min(curve.cap, curve.a * Math.exp((points - 1000) / curve.b));

const rateOf = (s: SeasonParticipation) => Math.min(1, Math.max(0, s.races) / s.scheduled);

/**
 * The factor of an athlete's participation (#1265, #1951): the three seasons before the current
 * one, weighted 3, 2 and 1, the latest the most. A season is known when its event was on the
 * programme; an unknown one is left out and the weights left are shared. The current season never
 * counts. No race known is a new athlete.
 */
export function participationFactor(
  participation: Participation,
  settings: ManagerPricing["participation"],
): ParticipationDetail {
  const used = PAST_SEASON_WEIGHTS.flatMap((weight, i) => {
    const season = participation.currentSeason - 1 - i;
    const known = participation.seasons.find((s) => s.season === season && s.scheduled > 0);
    return known ? [{ ...known, weight }] : [];
  });
  if (used.reduce((sum, s) => sum + Math.max(0, s.races), 0) === 0) {
    return { rate: null, factor: settings.unknownFactor, seasons: [] };
  }
  const weights = used.reduce((sum, s) => sum + s.weight, 0);
  const rate = used.reduce((sum, s) => sum + s.weight * rateOf(s), 0) / weights;
  const reach = Math.min(rate, settings.fullRate) / settings.fullRate;
  const factor = settings.minFactor + (settings.maxFactor - settings.minFactor) * reach;
  return { rate, factor, seasons: used.map((s) => s.season) };
}

/** A mark made worse by `penalty` (0.05: a time × 1.05, a length × 0.95), for an old PB. */
export const degradeMark = (
  value: number,
  discipline: Pick<Discipline, "lowerIsBetter">,
  penalty: number,
) => value * (discipline.lowerIsBetter ? 1 + penalty : 1 - penalty);

/** The same day, a year earlier: a mark dated after it is less than 12 months old. */
const yearBefore = (day: string) => `${Number(day.slice(0, 4)) - 1}${day.slice(4)}`;

/**
 * The price the back-office suggests for an athlete (#1028, #1265): the best mark of the last
 * 12 months in the main discipline, else the PB degraded, turned into World Athletics points, then
 * into a price by the curve; × the factor of the participation, halved for a doubtful athlete,
 * rounded, never under 1. Null without a mark or a scoring table: the admin prices the athlete alone.
 */
export function suggestManagerPrice(
  athlete: PriceInput,
  pricing: ManagerPricing,
): PriceSuggestion | null {
  const { discipline, sex } = athlete;
  if (!discipline || (sex !== "F" && sex !== "M")) return null;
  const points = (value: number) => worldAthleticsPoints(discipline.name, sex, value);
  const parsed = athlete.records.flatMap((r) => {
    const value = parseMark(r.mark, discipline.unit);
    return value === null ? [] : [{ ...r, value }];
  });

  const since = yearBefore(athlete.today);
  let best: Pick<PriceSuggestion, "mark" | "points" | "basis"> | null = null;
  for (const record of parsed) {
    if (!record.date || record.date <= since) continue;
    const scored = points(record.value);
    if (scored === null) return null;
    if (!best || scored > best.points)
      best = { mark: record.mark, points: scored, basis: "recent" };
  }
  if (!best) {
    const pb = parsed.find((r) => r.kind === "pr");
    if (!pb) return null;
    const scored = points(degradeMark(pb.value, discipline, pricing.oldMarkPenalty));
    if (scored === null) return null;
    best = { mark: pb.mark, points: scored, basis: "old_pb" };
  }

  const levelPrice = curvePrice(best.points, pricing.curve);
  const participation = participationFactor(athlete.participation, pricing.participation);
  let price = levelPrice * participation.factor;
  if (athlete.condition !== "fit") price *= pricing.unfitFactor;
  return { ...best, levelPrice, participation, price: Math.max(1, Math.round(price)) };
}

const isFactor = (n: number) => Number.isFinite(n) && n > 0 && n <= 1;
const isPositive = (n: number) => Number.isFinite(n) && n > 0;

/** A pricing the admin can save: a growing capped curve and sane factors. */
export function isValidManagerPricing(pricing: ManagerPricing): boolean {
  const { curve, participation: p } = pricing;
  return (
    isPositive(curve.a) &&
    isPositive(curve.b) &&
    Number.isInteger(curve.cap) &&
    curve.cap > 0 &&
    isPositive(p.minFactor) &&
    Number.isFinite(p.maxFactor) &&
    p.maxFactor >= p.minFactor &&
    p.maxFactor <= 5 &&
    isPositive(p.unknownFactor) &&
    p.unknownFactor <= 5 &&
    isFactor(p.fullRate) &&
    Number.isFinite(pricing.oldMarkPenalty) &&
    pricing.oldMarkPenalty >= 0 &&
    pricing.oldMarkPenalty < 1 &&
    isFactor(pricing.unfitFactor)
  );
}
