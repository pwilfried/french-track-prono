import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  type ExpressPricedAthlete,
  type ExpressPricingEvent,
  suggestExpressPrices,
} from "./express-price-suggestion";
import { EXPRESS_BOUNDS, expressTeamCounts } from "./manager-express";

const NONE = { sb: null, pb: null };
const athlete = (
  athleteId: string,
  marks: Partial<ExpressPricedAthlete> = {},
): ExpressPricedAthlete => ({ athleteId, odds: null, outdoor: NONE, indoor: NONE, ...marks });
const sb = (id: string, mark: string) => athlete(id, { outdoor: { sb: mark, pb: null } });

const sprint: ExpressPricingEvent = {
  unit: "time",
  lowerIsBetter: true,
  venue: "outdoor",
  otherOdds: null,
};
const jump: ExpressPricingEvent = { ...sprint, unit: "distance", lowerIsBetter: false };
const settings = { budget: 30, eventCount: 3 };

const prices = (event: ExpressPricingEvent, athletes: ExpressPricedAthlete[]) =>
  suggestExpressPrices(event, athletes, settings).prices;

describe("suggestExpressPrices", () => {
  it("follows the odds of the event, whatever the marks say", () => {
    const got = prices({ ...sprint, otherOdds: 10 }, [
      athlete("outsider", { odds: 6, outdoor: { sb: "10.00", pb: null } }),
      athlete("favourite", { odds: 1.3, outdoor: { sb: "11.00", pb: null } }),
      athlete("second", { odds: 2.5 }),
    ]);
    expect(got).toEqual({ favourite: 15, second: 10, outsider: 5 });
  });

  it("gives an athlete left out of the odds the odds of « another athlete »", () => {
    const got = prices({ ...sprint, otherOdds: 10 }, [
      athlete("favourite", { odds: 1.3 }),
      athlete("unlisted"),
    ]);
    expect(got).toEqual({ favourite: 15, unlisted: 5 });
  });

  it("follows the season bests, a slower time costing less", () => {
    const got = prices(sprint, [sb("c", "11.40"), sb("a", "10.90"), sb("b", "11.10")]);
    expect(got).toEqual({ a: 15, b: 10, c: 5 });
  });

  it("reads a longer jump as a better one", () => {
    expect(prices(jump, [sb("short", "6.10"), sb("long", "6.80")])).toEqual({
      long: 15,
      short: 5,
    });
  });

  it("falls back on the personal best, degraded, without a season best", () => {
    const got = prices(sprint, [
      sb("season", "11.00"),
      // 10.90 × 1.05 = 11.45: behind the season best of 11.00.
      athlete("old", { outdoor: { sb: null, pb: "10.90" } }),
    ]);
    expect(got).toEqual({ season: 15, old: 5 });
  });

  it("falls back on an indoor mark only without an outdoor one", () => {
    const got = prices(jump, [
      athlete("indoor only", { indoor: { sb: null, pb: "5.60" } }),
      athlete("both", { outdoor: { sb: "6.50", pb: null }, indoor: { sb: "4.00", pb: null } }),
    ]);
    expect(got).toEqual({ both: 15, "indoor only": 5 });
  });

  it("reads the indoor marks first for an indoor competition", () => {
    const got = prices({ ...jump, venue: "indoor" }, [
      athlete("a", { outdoor: { sb: "7.00", pb: null }, indoor: { sb: "6.00", pb: null } }),
      athlete("b", { indoor: { sb: "6.40", pb: null } }),
    ]);
    expect(got).toEqual({ b: 15, a: 5 });
  });

  it("leaves an athlete without a readable mark unpriced, and says so", () => {
    const got = suggestExpressPrices(
      sprint,
      [sb("a", "10.90"), athlete("none"), sb("unreadable", "vite")],
      settings,
    );
    expect(Object.keys(got.prices)).toEqual(["a"]);
    expect(got.withoutMark).toEqual(["none", "unreadable"]);
  });

  it("gives equal athletes the same price, the last ones still at the bottom", () => {
    const got = prices({ ...sprint, otherOdds: 10 }, [
      athlete("favourite", { odds: 1.3 }),
      athlete("x", { odds: 8 }),
      athlete("y", { odds: 8 }),
    ]);
    expect(got).toEqual({ favourite: 15, x: 5, y: 5 });
  });

  it("puts athletes nobody can tell apart at the average price", () => {
    expect(prices(sprint, [sb("a", "11.00"), sb("b", "11.00")])).toEqual({ a: 10, b: 10 });
  });

  it("always leaves a real choice, the team of favourites costing more than the credits", () => {
    const { budget, events, athletesPerEvent, price } = EXPRESS_BOUNDS;
    fc.assert(
      fc.property(
        fc.integer(budget),
        fc.integer(events).chain((eventCount) =>
          fc.array(
            fc.uniqueArray(fc.integer({ min: 1000, max: 2000 }), {
              minLength: athletesPerEvent.min,
              maxLength: athletesPerEvent.max,
            }),
            { minLength: eventCount, maxLength: eventCount },
          ),
        ),
        (credits, field) => {
          const catalogue = field.map((event) => {
            const got = suggestExpressPrices(
              sprint,
              event.map((hundredths, i) => sb(String(i), (hundredths / 100).toFixed(2))),
              { budget: credits, eventCount: field.length },
            ).prices;
            // Fastest first.
            return event
              .map((hundredths, i) => ({ hundredths, price: got[String(i)]! }))
              .sort((a, b) => a.hundredths - b.hundredths)
              .map((a) => a.price);
          });
          for (const event of catalogue) {
            expect(event.every((p) => Number.isInteger(p))).toBe(true);
            expect(Math.min(...event)).toBeGreaterThanOrEqual(price.min);
            expect(Math.max(...event)).toBeLessThanOrEqual(price.max);
            expect(event).toEqual([...event].sort((a, b) => b - a));
            expect(event[0]).toBeGreaterThan(event.at(-1)!);
          }
          const favourites = catalogue.reduce((total, event) => total + event[0]!, 0);
          expect(favourites).toBeGreaterThan(credits);
          const { within, over } = expressTeamCounts(catalogue, credits);
          expect(within).toBeGreaterThanOrEqual(2);
          expect(over).toBeGreaterThanOrEqual(1);
        },
      ),
    );
  });
});
