import type { CompetitionVenue } from "./competition";
import { parseMark, type Discipline } from "./discipline";
import { EXPRESS_BOUNDS } from "./manager-express";
import { degradeMark } from "./manager-price";

/** The favourite of an event costs the average price × this, its outsider × the other. */
const FAVOURITE_FACTOR = 1.5;
const OUTSIDER_FACTOR = 0.5;
/** A personal best used without a season best is degraded like an old PB in the Manager (#1028). */
const OLD_PB_PENALTY = 0.05;

type Marks = { sb: string | null; pb: string | null };

/** What tells the strength of an athlete in one event: their odds there, else their marks. */
export type ExpressStrength = { odds: number | null; outdoor: Marks; indoor: Marks };
export type ExpressPricedAthlete = ExpressStrength & { athleteId: string };

/** The event as priced; `otherOdds`: those of « another athlete », null when it has no odds. */
export type ExpressPricingEvent = Pick<Discipline, "unit" | "lowerIsBetter"> & {
  venue: CompetitionVenue;
  otherOdds: number | null;
};

export type ExpressPriceSuggestion = {
  prices: Record<string, number>;
  /** The athletes without odds nor a readable mark: the admin prices them alone. */
  withoutMark: string[];
};

/** The score of an athlete, the lowest being the strongest; null when nothing tells it. */
function scoreOf(athlete: ExpressStrength, event: ExpressPricingEvent): number | null {
  if (event.otherOdds !== null) return athlete.odds ?? event.otherOdds;
  const surfaces =
    event.venue === "indoor"
      ? [athlete.indoor, athlete.outdoor]
      : [athlete.outdoor, athlete.indoor];
  for (const { sb, pb } of surfaces) {
    const season = sb === null ? null : parseMark(sb, event.unit);
    const best = pb === null ? null : parseMark(pb, event.unit);
    const value = season ?? (best === null ? null : degradeMark(best, event, OLD_PB_PENALTY));
    if (value !== null) return event.lowerIsBetter ? value : -value;
  }
  return null;
}

/**
 * The prices the back-office suggests for the kept athletes of a Manager express event (#2513);
 * the admin keeps the last word.
 *
 * 1. Strength: the odds of the event when it has some; else the season best, else the personal
 *    best degraded by OLD_PB_PENALTY, on the surface of the competition, else on the other one.
 * 2. Scale: the average price is credits ÷ number of events. The strongest cost 1.5 times that,
 *    the weakest half of it, and the others are spread evenly between, equal athletes sharing a
 *    price. So the team of favourites never fits the credits, the team of outsiders always does.
 * 3. Whole credits within EXPRESS_BOUNDS: the favourite is rounded up, the outsider down.
 *
 * Athletes nobody can tell apart (or one alone) cost the average price.
 */
export function suggestExpressPrices(
  event: ExpressPricingEvent,
  athletes: ExpressPricedAthlete[],
  { budget, eventCount }: { budget: number; eventCount: number },
): ExpressPriceSuggestion {
  const scored = athletes.map((a) => ({ athleteId: a.athleteId, score: scoreOf(a, event) }));
  const rated = scored.flatMap((s) => (s.score === null ? [] : [{ ...s, score: s.score }]));
  const tiers = [...new Set(rated.map((r) => r.score))].sort((a, b) => a - b);
  const average = budget / eventCount;
  const priceOf = (tier: number) => {
    if (tiers.length === 1) return Math.round(average);
    const factor =
      FAVOURITE_FACTOR - ((FAVOURITE_FACTOR - OUTSIDER_FACTOR) * tier) / (tiers.length - 1);
    const round = tier === 0 ? Math.ceil : tier === tiers.length - 1 ? Math.floor : Math.round;
    return round(average * factor);
  };
  const { min, max } = EXPRESS_BOUNDS.price;
  return {
    prices: Object.fromEntries(
      rated.map((r) => [
        r.athleteId,
        Math.min(max, Math.max(min, priceOf(tiers.indexOf(r.score)))),
      ]),
    ),
    withoutMark: scored.filter((s) => s.score === null).map((s) => s.athleteId),
  };
}
