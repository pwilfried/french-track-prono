import type { DisciplineFamily } from "./discipline";
import { inManagerFamily } from "./manager-rules";

/**
 * Manager express (#2039): an evening of a competition, played without a league or a mercato.
 * The credits and the number of events are the evening's own settings, chosen in the
 * back-office (30 credits and 3 events when it is created, in the database); these are their
 * bounds, the same as the checks of the database (express_evenings, express_prices).
 */
export const EXPRESS_BOUNDS = {
  budget: { min: 5, max: 100 },
  events: { min: 3, max: 5 },
  athletesPerEvent: { min: 5, max: 6 },
  price: { min: 1, max: 100 },
} as const;

/** Whether an athlete has a price: whole credits within the bounds. */
export function isExpressPrice(price: number): boolean {
  const { min, max } = EXPRESS_BOUNDS.price;
  return Number.isInteger(price) && price >= min && price <= max;
}

/** How many kept athletes have no price yet: nothing is counted or published until none does. */
export function expressMissingPrices(catalogue: number[][]): number {
  return catalogue.flat().filter((price) => !isExpressPrice(price)).length;
}

/** An event of the evening: its discipline family, its start and the price of each kept athlete. */
type ExpressDraftEvent = { family: DisciplineFamily; startsAt: string; prices: number[] };

export type ExpressDraft = { budget: number; eventCount: number; events: ExpressDraftEvent[] };

/** Why an evening cannot be published yet, in the order they are checked (same as the database). */
export type ExpressProblem = "events" | "families" | "athletes" | "late" | "choice";

/**
 * How many teams (one athlete per event) fit the credits, and how many do not. Counted by the
 * totals, never by listing every team. Same count in SQL (private.express_team_counts).
 */
export function expressTeamCounts(
  catalogue: number[][],
  budget: number,
): { within: number; over: number } {
  if (catalogue.length === 0) return { within: 0, over: 0 };
  let totals = new Map<number, number>([[0, 1]]);
  for (const event of catalogue) {
    const next = new Map<number, number>();
    for (const [total, count] of totals)
      for (const price of event) next.set(total + price, (next.get(total + price) ?? 0) + count);
    totals = next;
  }
  let within = 0;
  let over = 0;
  for (const [total, count] of totals) {
    if (total <= budget) within += count;
    else over += count;
  }
  return { within, over };
}

/** The lock of the evening, the same for every team: the start of its first event. */
export function expressLock(events: { startsAt: string }[]): string | null {
  if (events.length === 0) return null;
  return events.reduce(
    (first, e) => (Date.parse(e.startsAt) < Date.parse(first) ? e.startsAt : first),
    events[0].startsAt,
  );
}

/** With 3 events, one of each: a sprint, a distance race, a field event. */
const THREE_FAMILIES = ["sprint", "distance", "field"] as const;

/** The first reason the evening cannot be published, or null when it can. */
export function expressProblem(draft: ExpressDraft, now: Date): ExpressProblem | null {
  if (draft.events.length !== draft.eventCount) return "events";
  if (
    draft.eventCount === 3 &&
    !THREE_FAMILIES.every((target) => draft.events.some((e) => inManagerFamily(target, e.family)))
  )
    return "families";
  const { min, max } = EXPRESS_BOUNDS.athletesPerEvent;
  if (draft.events.some((e) => e.prices.length < min || e.prices.length > max)) return "athletes";
  const lock = expressLock(draft.events);
  if (lock === null || Date.parse(lock) <= now.getTime()) return "late";
  const { within, over } = expressTeamCounts(
    draft.events.map((e) => e.prices),
    draft.budget,
  );
  if (within < 2 || over < 1) return "choice";
  return null;
}
