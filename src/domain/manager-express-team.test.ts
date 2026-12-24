import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  type ExpressOffer,
  type ExpressPick,
  expressMissing,
  expressSpent,
  expressTeamProblem,
} from "./manager-express-team";

const athletes = (event: string, withdrawn: number[] = []) =>
  [15, 12, 10, 7, 4].map((price, i) => ({
    athleteId: `${event}-${i + 1}`,
    price,
    withdrawn: withdrawn.includes(i + 1),
  }));

/** The evening of the mock-up (boards/2039): 30 credits, three events, the third 100 m runner out. */
const offer: ExpressOffer = {
  budget: 30,
  lockAt: "2026-08-13T18:15:00Z",
  events: [
    { eventId: "100m", athletes: athletes("100m", [3]) },
    { eventId: "1500m", athletes: athletes("1500m") },
    { eventId: "longueur", athletes: athletes("longueur") },
  ],
};
const before = new Date("2026-08-13T16:00:00Z");
const pick = (eventId: string, n: number): ExpressPick => ({
  eventId,
  athleteId: `${eventId}-${n}`,
});

describe("expressTeamProblem", () => {
  it("accepts one athlete per event within the credits", () => {
    const team = [pick("100m", 2), pick("1500m", 3), pick("longueur", 4)];
    expect(expressSpent(offer, team)).toBe(29);
    expect(expressTeamProblem(offer, team, before)).toBeNull();
  });

  it("refuses a team over the credits of the evening", () => {
    const team = [pick("100m", 1), pick("1500m", 1), pick("longueur", 3)];
    expect(expressSpent(offer, team)).toBe(40);
    expect(expressTeamProblem(offer, team, before)).toBe("budget");
  });

  it("reads the credits and the events from the evening: 5 events and 50 credits refuse 51", () => {
    const five: ExpressOffer = {
      budget: 50,
      lockAt: offer.lockAt,
      events: ["a", "b", "c", "d", "e"].map((eventId) => ({
        eventId,
        athletes: athletes(eventId),
      })),
    };
    const at51 = [pick("a", 1), pick("b", 1), pick("c", 3), pick("d", 4), pick("e", 5)];
    const at50 = [pick("a", 1), pick("b", 1), pick("c", 2), pick("d", 5), pick("e", 5)];
    expect(expressTeamProblem(five, at51, before)).toBe("budget");
    expect(expressTeamProblem(five, at50, before)).toBeNull();
    expect(expressMissing(five, at50.slice(0, 3))).toBe(2);
  });

  it("refuses two athletes of one event, a missing event or an event outside the evening", () => {
    expect(
      expressTeamProblem(offer, [pick("100m", 4), pick("100m", 5), pick("longueur", 5)], before),
    ).toBe("events");
    expect(expressTeamProblem(offer, [pick("100m", 4), pick("1500m", 5)], before)).toBe("events");
    expect(
      expressTeamProblem(offer, [pick("100m", 4), pick("200m", 5), pick("longueur", 5)], before),
    ).toBe("events");
  });

  it("refuses an athlete the admin did not price", () => {
    expect(
      expressTeamProblem(offer, [pick("100m", 6), pick("1500m", 5), pick("longueur", 5)], before),
    ).toBe("athlete");
  });

  it("refuses an athlete who withdrew before the lock", () => {
    expect(
      expressTeamProblem(offer, [pick("100m", 3), pick("1500m", 5), pick("longueur", 5)], before),
    ).toBe("withdrawn");
  });

  it("refuses any change once the evening is locked", () => {
    const team = [pick("100m", 2), pick("1500m", 3), pick("longueur", 4)];
    expect(expressTeamProblem(offer, team, new Date(offer.lockAt))).toBe("locked");
  });

  it("counts the athletes still to choose, one per event", () => {
    expect(expressMissing(offer, [])).toBe(3);
    expect(expressMissing(offer, [pick("100m", 2), pick("1500m", 2)])).toBe(1);
  });

  it("never accepts a team over the credits, whatever the picks", () => {
    fc.assert(
      fc.property(fc.tuple(fc.nat(4), fc.nat(4), fc.nat(4)), ([a, b, c]) => {
        const team = [pick("100m", a + 1), pick("1500m", b + 1), pick("longueur", c + 1)];
        const problem = expressTeamProblem(offer, team, before);
        if (problem === null) expect(expressSpent(offer, team)).toBeLessThanOrEqual(offer.budget);
      }),
    );
  });
});
