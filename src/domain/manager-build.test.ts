import { describe, expect, it } from "vitest";

import type { DisciplineFamily } from "./discipline";
import { firstLineupSteps, isCompliantTeam, teamBuild, type BuildRules } from "./manager-build";
import { MANAGER_FAMILIES, type ManagerSex } from "./manager-rules";

/** The rules of 16 Nov. 2026 (#1017): 12 athletes, per family 1 woman, 1 man and 3 in all. */
const rules: BuildRules = {
  minTeamSize: 12,
  quotas: MANAGER_FAMILIES.map((family) => ({ family, min: 3, minPerSex: 1, maxPerSex: 4 })),
};
const athlete = (family: DisciplineFamily, sex: ManagerSex) => ({ family, sex });

describe("teamBuild", () => {
  it("starts with an empty team missing every athlete and spreading the credits over them", () => {
    const build = teamBuild(rules, [], 120);
    expect(build).toMatchObject({ count: 0, target: 12, missing: 12, perMissing: 10 });
    expect(build.complete).toBe(false);
    expect(build.families.map((f) => [f.family, f.have, f.need, f.done])).toEqual(
      MANAGER_FAMILIES.map((family) => [family, 0, 3, false]),
    );
  });

  it("counts relays out and groups hurdles with sprint, middle and long with distance", () => {
    const build = teamBuild(
      rules,
      [
        athlete("hurdles", "F"),
        athlete("middle", "M"),
        athlete("long", "F"),
        athlete("relay", "M"),
      ],
      100,
    );
    expect(build.families.find((f) => f.family === "sprint")?.have).toBe(1);
    expect(build.families.find((f) => f.family === "distance")?.have).toBe(2);
    expect(build.count).toBe(3);
  });

  it("names the families still to complete, with how many athletes and the sexes missing", () => {
    const team = [
      ...["F", "M", "F"].map((sex) => athlete("sprint", sex as ManagerSex)),
      ...["F", "F", "F"].map((sex) => athlete("middle", sex as ManagerSex)),
    ];
    const distance = teamBuild(rules, team, 58).families.find((f) => f.family === "distance")!;
    expect(distance).toMatchObject({ have: 3, need: 3, done: false, missingSexes: ["M"] });
    const jumps = teamBuild(rules, team, 58).families.find((f) => f.family === "jumps")!;
    expect(jumps).toMatchObject({ have: 0, missing: 3, missingSexes: ["F", "M"] });
  });

  it("counts each sex of a family against its minimum, apart from the total (#1168)", () => {
    const team = ["F", "F", "F"].map((sex) => athlete("sprint", sex as ManagerSex));
    const sprint = teamBuild(rules, team, 58).families.find((f) => f.family === "sprint")!;
    expect(sprint.sexes).toEqual([
      { sex: "F", have: 3, min: 1, missing: 0 },
      { sex: "M", have: 0, min: 1, missing: 1 },
    ]);
    expect(sprint).toMatchObject({ have: 3, need: 3, missing: 1, done: false });
  });

  it("gives the credits left per missing athlete, rounded down", () => {
    const team = Array.from({ length: 7 }, () => athlete("sprint", "F"));
    expect(teamBuild(rules, team, 58)).toMatchObject({ missing: 5, perMissing: 11 });
  });

  it("is complete when every family is covered and the team reaches its size", () => {
    const team = MANAGER_FAMILIES.flatMap((family) => [
      athlete(family === "distance" ? "middle" : family === "jumps" ? "combined" : family, "F"),
      athlete(family === "distance" ? "middle" : family === "jumps" ? "combined" : family, "M"),
      athlete(family === "distance" ? "long" : family === "jumps" ? "vertical_jumps" : family, "F"),
    ]);
    const build = teamBuild(rules, team, 12);
    expect(build).toMatchObject({ count: 12, missing: 0, perMissing: null, complete: true });
    expect(build.families.every((f) => f.done)).toBe(true);
  });

  it("is not complete when a family is short even with enough athletes", () => {
    const team = Array.from({ length: 12 }, () => athlete("sprint", "F"));
    const build = teamBuild(rules, team, 5);
    expect(build.missing).toBe(0);
    expect(build.complete).toBe(false);
  });

  it("gives nothing per athlete when no credit is left", () => {
    expect(teamBuild(rules, [], 0).perMissing).toBe(0);
  });
});

describe("firstLineupSteps", () => {
  const base = {
    startersFilled: 0,
    startersFillable: 8,
    benchFilled: 0,
    benchSize: 4,
    tactical: false,
    validated: false,
  };

  it("starts on the starters", () => {
    expect(firstLineupSteps(base).current).toBe("starters");
  });

  it("moves on to the bench once the starters are in, then skips the optional tactical step", () => {
    const starters = { ...base, startersFilled: 8 };
    expect(firstLineupSteps(starters)).toMatchObject({ current: "bench" });
    const bench = { ...starters, benchFilled: 4 };
    const steps = firstLineupSteps(bench);
    expect(steps.done.tactical).toBe(false);
    expect(steps.current).toBe("validate");
  });

  it("is over once the lineup is validated", () => {
    const steps = firstLineupSteps({ ...base, startersFilled: 8, benchFilled: 4, validated: true });
    expect(steps.current).toBeNull();
  });
});

describe("teamBuild with bids", () => {
  const bid = (family: DisciplineFamily, sex: ManagerSex) => ({ family, sex, pending: true });

  it("counts won athletes and bids running together, by family", () => {
    const build = teamBuild(
      rules,
      [athlete("sprint", "F"), athlete("hurdles", "M"), bid("sprint", "F"), bid("middle", "M")],
      80,
    );
    const sprint = build.families.find((f) => f.family === "sprint")!;
    expect(sprint).toMatchObject({ have: 3, won: 2, bidding: 1, done: true });
    expect(build.families.find((f) => f.family === "distance")).toMatchObject({
      have: 1,
      won: 0,
      bidding: 1,
    });
    expect(build).toMatchObject({ count: 4, bidding: 2, missing: 8 });
  });

  it("starts with no bid at all", () => {
    expect(teamBuild(rules, [], 100).bidding).toBe(0);
  });

  it("flags a sex above its maximum in a family, bids included", () => {
    const build = teamBuild(
      rules,
      [
        athlete("throws", "F"),
        athlete("throws", "F"),
        athlete("throws", "F"),
        athlete("throws", "F"),
        bid("throws", "F"),
      ],
      10,
    );
    const throws = build.families.find((f) => f.family === "throws")!;
    expect(throws.fullSexes).toEqual(["F"]);
    expect(throws.done).toBe(false);
  });

  it("flags a budget exceeded by the athletes and the bids", () => {
    expect(teamBuild(rules, [], 0, { spent: 101, budget: 100 }).overBudget).toBe(true);
    expect(teamBuild(rules, [], 0, { spent: 100, budget: 100 }).overBudget).toBe(false);
  });
});

describe("isCompliantTeam", () => {
  const compliant = MANAGER_FAMILIES.flatMap((family) => {
    const discipline: DisciplineFamily =
      family === "distance" ? "middle" : family === "jumps" ? "horizontal_jumps" : family;
    return [athlete(discipline, "F"), athlete(discipline, "M"), athlete(discipline, "F")];
  });

  it("accepts a team at its minimum size that meets every quota", () => {
    expect(isCompliantTeam(rules, compliant)).toBe(true);
  });

  it("refuses a team that misses a quota or the minimum size", () => {
    expect(isCompliantTeam(rules, compliant.slice(1))).toBe(false);
    expect(isCompliantTeam({ ...rules, minTeamSize: 13 }, compliant)).toBe(false);
  });

  it("counts the athletes won only, not the bids still running", () => {
    const [first, ...rest] = compliant;
    expect(isCompliantTeam(rules, [{ ...first!, pending: true }, ...rest])).toBe(false);
  });
});
