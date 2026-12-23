import { describe, expect, it } from "vitest";

import { athleteForm, type ScoredMatchday } from "./manager-athlete-form";
import type { PerformanceStatus } from "./performance";

const day = (...athletes: [string, PerformanceStatus | null, number][]): ScoredMatchday => ({
  athletes: athletes.map(([athleteId, status, total]) => ({ athleteId, status, total })),
});

describe("athleteForm", () => {
  it("has no average and an empty form before any matchday is scored", () => {
    expect(athleteForm([], "a")).toEqual({ average: null, form: [null, null, null, null, null] });
  });

  it("has no average when the athlete ran no matchday", () => {
    expect(athleteForm([day(["b", "ok", 90])], "a")).toEqual({
      average: null,
      form: [null, null, null, null, null],
    });
  });

  it("averages the points of the matchdays they ran, rounded", () => {
    const days = [day(["a", "ok", 100]), day(["a", "ok", 51])];
    expect(athleteForm(days, "a").average).toBe(76);
  });

  it("ignores a DNS, a missing mark and a matchday without them", () => {
    const days = [
      day(["a", "ok", 120]),
      day(["a", "dns", 0]),
      day(["a", null, 0]),
      day(["b", "ok", 10]),
    ];
    expect(athleteForm(days, "a")).toEqual({ average: 120, form: [null, 120, null, null, null] });
  });

  it("counts a DNF or a DQ as a run worth 0", () => {
    const days = [day(["a", "ok", 100]), day(["a", "dnf", 0])];
    expect(athleteForm(days, "a").average).toBe(50);
  });

  it("pads the form with empty cells at the start when fewer than 5 matchdays are scored", () => {
    const days = [day(["a", "ok", 80]), day(["a", "ok", 60])];
    expect(athleteForm(days, "a").form).toEqual([null, null, null, 80, 60]);
  });

  it("leaves a gap where the athlete did not run", () => {
    const days = [day(["a", "ok", 80]), day(["b", "ok", 5]), day(["a", "ok", 60])];
    expect(athleteForm(days, "a").form).toEqual([null, null, 80, null, 60]);
  });

  it("keeps the last 5 matchdays only, but averages the whole season", () => {
    const days = [10, 20, 30, 40, 50, 60, 70].map((p) => day(["a", "ok", p]));
    expect(athleteForm(days, "a")).toEqual({ average: 40, form: [30, 40, 50, 60, 70] });
  });
});
