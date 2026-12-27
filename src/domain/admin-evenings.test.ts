import { describe, expect, it } from "vitest";

import { eventSteps, eveningTab, eveningWhen } from "./admin-evenings";
import { parisToUtc } from "./competition";

const NOW = new Date(parisToUtc("2026-08-10T18:00"));

describe("eveningWhen", () => {
  it("names yesterday, tonight and tomorrow against now", () => {
    expect(eveningWhen("2026-08-09", NOW)).toBe("yesterday");
    expect(eveningWhen("2026-08-10", NOW)).toBe("tonight");
    expect(eveningWhen("2026-08-11", NOW)).toBe("tomorrow");
    expect(eveningWhen("2026-08-08", NOW)).toBe("other");
    expect(eveningWhen("2026-08-12", NOW)).toBe("other");
  });

  it("keeps the night until 6 am in the evening before", () => {
    const night = new Date(parisToUtc("2026-08-11T02:00"));
    expect(eveningWhen("2026-08-10", night)).toBe("tonight");
    expect(eveningWhen("2026-08-09", night)).toBe("yesterday");
  });
});

describe("eventSteps", () => {
  const ready = {
    locked: false,
    final: true,
    result: false,
    startList: true,
    odds: true,
    frenchTrack: true,
    roundsLeft: false,
  };

  it("asks for nothing on a cancelled event, before or after its lock (#2302)", () => {
    const bare = { ...ready, startList: false, odds: false, frenchTrack: false, cancelled: true };
    const nothing = { startList: "none", odds: "none", frenchTrack: "none", result: "none" };
    expect(eventSteps(bare)).toEqual(nothing);
    expect(eventSteps({ ...bare, locked: true })).toEqual(nothing);
  });

  it("marks a prepared open final done but its result not yet", () => {
    expect(eventSteps(ready)).toEqual({
      startList: "done",
      odds: "done",
      frenchTrack: "done",
      result: "later",
    });
  });

  it("marks a locked event without a result as missing its result", () => {
    expect(eventSteps({ ...ready, locked: true }).result).toBe("missing");
    expect(eventSteps({ ...ready, locked: true, result: true }).result).toBe("done");
  });

  it("marks the odds and the challenge of an open final with a start list as missing", () => {
    const steps = eventSteps({ ...ready, odds: false, frenchTrack: false });
    expect(steps.odds).toBe("missing");
    expect(steps.frenchTrack).toBe("missing");
  });

  it("waits for the start list before the odds and the challenge", () => {
    const steps = eventSteps({ ...ready, startList: false, odds: false, frenchTrack: false });
    expect(steps).toMatchObject({ startList: "missing", odds: "later", frenchTrack: "later" });
  });

  it("waits for the rounds leading to an event before its start list", () => {
    expect(eventSteps({ ...ready, startList: false, roundsLeft: true }).startList).toBe("later");
  });

  it("gives no odds nor challenge to a heat", () => {
    const steps = eventSteps({ ...ready, final: false, odds: false, frenchTrack: false });
    expect(steps).toMatchObject({ odds: "none", frenchTrack: "none" });
  });

  it("no longer asks for odds nor a challenge after the lock", () => {
    const steps = eventSteps({ ...ready, locked: true, odds: false, frenchTrack: false });
    expect(steps).toMatchObject({ odds: "none", frenchTrack: "none" });
  });
});

describe("eveningTab", () => {
  it("puts an evening with something to do in « À traiter »", () => {
    expect(eveningTab({ toEnter: 1, toPrepare: 0, resultsLeft: 1 })).toBe("todo");
    expect(eveningTab({ toEnter: 0, toPrepare: 1, resultsLeft: 3 })).toBe("todo");
  });

  it("puts an evening still to run in « À venir »", () => {
    expect(eveningTab({ toEnter: 0, toPrepare: 0, resultsLeft: 2 })).toBe("upcoming");
  });

  it("puts an evening with every result in « Terminées »", () => {
    expect(eveningTab({ toEnter: 0, toPrepare: 0, resultsLeft: 0 })).toBe("done");
  });
});
