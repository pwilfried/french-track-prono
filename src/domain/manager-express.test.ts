import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  type ExpressDraft,
  expressLock,
  expressMissingPrices,
  expressProblem,
  expressTeamCounts,
} from "./manager-express";

const prices = [15, 12, 10, 7, 4];

/** The evening of the mock-up (boards/2039): 30 credits, a sprint, a distance race, a jump. */
const draft: ExpressDraft = {
  budget: 30,
  eventCount: 3,
  events: [
    { family: "sprint", startsAt: "2026-08-13T18:15:00Z", prices },
    { family: "middle", startsAt: "2026-08-13T18:30:00Z", prices },
    { family: "horizontal_jumps", startsAt: "2026-08-13T18:45:00Z", prices },
  ],
};
const now = new Date("2026-08-13T10:00:00Z");

describe("expressTeamCounts", () => {
  it("counts the teams that fit the credits and those that do not", () => {
    expect(expressTeamCounts([[10, 20], [5]], 20)).toEqual({ within: 1, over: 1 });
  });

  it("counts every team of the mock-up evening", () => {
    const { within, over } = expressTeamCounts([prices, prices, prices], 30);
    expect(within + over).toBe(125);
    expect(within).toBeGreaterThan(1);
    expect(over).toBeGreaterThan(0);
  });

  it("has no team without events, nor when an event has no athlete", () => {
    expect(expressTeamCounts([], 30)).toEqual({ within: 0, over: 0 });
    expect(expressTeamCounts([[10], []], 30)).toEqual({ within: 0, over: 0 });
  });

  it("always counts as many teams as the product of the athletes per event", () => {
    fc.assert(
      fc.property(
        fc.array(fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 1, maxLength: 6 }), {
          minLength: 1,
          maxLength: 5,
        }),
        fc.integer({ min: 5, max: 100 }),
        (catalogue, budget) => {
          const { within, over } = expressTeamCounts(catalogue, budget);
          expect(within + over).toBe(catalogue.reduce((n, event) => n * event.length, 1));
        },
      ),
    );
  });
});

describe("expressMissingPrices", () => {
  it("counts no missing price when every athlete has whole credits within the bounds", () => {
    expect(expressMissingPrices([[1, 100], [7]])).toBe(0);
  });

  it("counts every price that is empty, out of the bounds or not whole", () => {
    // An empty box reads as 0 in the form.
    expect(expressMissingPrices([[0, 12, 101], [2.5, Number.NaN], [-3]])).toBe(5);
  });
});

describe("expressLock", () => {
  it("locks the evening at the start of its first event", () => {
    expect(expressLock([...draft.events].reverse())).toBe("2026-08-13T18:15:00Z");
  });

  it("has no lock without events", () => {
    expect(expressLock([])).toBeNull();
  });
});

describe("expressProblem", () => {
  it("lets a complete evening with real choices be published", () => {
    expect(expressProblem(draft, now)).toBeNull();
  });

  it("refuses an evening short of events", () => {
    expect(expressProblem({ ...draft, events: draft.events.slice(0, 2) }, now)).toBe("events");
  });

  it("with 3 events, wants a sprint, a distance race and a field event", () => {
    const twoSprints = { ...draft, events: [draft.events[0], draft.events[0], draft.events[2]] };
    expect(expressProblem(twoSprints, now)).toBe("families");
  });

  it("with more events, lets the admin pick freely", () => {
    const four = { ...draft, eventCount: 4, events: [...draft.events, draft.events[0]] };
    expect(expressProblem(four, now)).toBeNull();
  });

  it("refuses an event with fewer than 5 or more than 6 priced athletes", () => {
    const short = { ...draft.events[1], prices: [10, 8, 6, 4] };
    expect(
      expressProblem({ ...draft, events: [draft.events[0], short, draft.events[2]] }, now),
    ).toBe("athletes");
    const long = { ...draft.events[1], prices: [10, 8, 6, 4, 3, 2, 1] };
    expect(
      expressProblem({ ...draft, events: [draft.events[0], long, draft.events[2]] }, now),
    ).toBe("athletes");
  });

  it("refuses an evening whose first event has started", () => {
    expect(expressProblem(draft, new Date("2026-08-13T18:15:00Z"))).toBe("late");
  });

  it("refuses prices where every team fits the credits", () => {
    const cheap = {
      ...draft,
      events: draft.events.map((e) => ({ ...e, prices: [1, 1, 1, 1, 1] })),
    };
    expect(expressProblem(cheap, now)).toBe("choice");
  });

  it("refuses prices where at most one team fits the credits", () => {
    const dear = { ...draft, budget: 12 };
    expect(expressProblem(dear, now)).toBe("choice");
  });
});
