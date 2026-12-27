import { describe, expect, it } from "vitest";

import {
  catalogueCoverage,
  changedRules,
  checkManagerRules,
  cheapestValidTeam,
  type PricedAthlete,
} from "./manager-consistency";
import { MANAGER_FAMILIES, type ManagerRules } from "./manager-rules";

const rules: ManagerRules = {
  budget: 100,
  minTeamSize: 12,
  quotas: MANAGER_FAMILIES.map((family) => ({ family, min: 3, minPerSex: 1, maxPerSex: 4 })),
  lineup: { max: 8, perFamily: 2, bench: 4 },
  tablesDivisor: 10,
  rounds: { firstHours: 48, longRounds: 1, nextHours: 24 },
  bonuses: {
    first: 10,
    second: 6,
    third: 3,
    personal_best: 5,
    season_best: 3,
    national_record: 10,
    area_record: 15,
    world_record: 25,
  },
  pricing: {
    curve: { a: 2, b: 111.6, cap: 45 },
    participation: { minFactor: 0.4, maxFactor: 1.2, fullRate: 0.5, unknownFactor: 0.8 },
    oldMarkPenalty: 0.05,
    unfitFactor: 0.5,
  },
};

/** Four athletes of each sex in each of the four families, all at the same price. */
const catalogue = (price: number): PricedAthlete[] =>
  (["sprint", "middle", "horizontal_jumps", "throws"] as const).flatMap((family) =>
    (["F", "M"] as const).flatMap((sex) =>
      Array.from({ length: 4 }, () => ({ family, sex, price })),
    ),
  );

describe("cheapestValidTeam", () => {
  it("adds the cheapest athletes the quotas and the minimum team need", () => {
    // 4 families x (1 woman + 1 man) = 8 athletes, 4 more to reach 12, all at 5 credits.
    expect(cheapestValidTeam(rules, catalogue(5))).toBe(60);
  });

  it("is null when the catalogue lacks an athlete of a sex in a family", () => {
    const noWomen = catalogue(5).filter((a) => !(a.family === "throws" && a.sex === "F"));
    expect(cheapestValidTeam(rules, noWomen)).toBeNull();
  });
});

describe("checkManagerRules", () => {
  it("accepts rules whose budget buys the cheapest valid team", () => {
    expect(checkManagerRules(rules, catalogue(5))).toEqual({ ok: true, cheapest: 60 });
  });

  it("refuses a budget under the cheapest valid team", () => {
    expect(checkManagerRules({ ...rules, budget: 59 }, catalogue(5))).toEqual({
      ok: false,
      code: "budget_too_low",
      cheapest: 60,
      budget: 59,
    });
  });

  it("refuses a lineup larger than the team", () => {
    const bigLineup = { ...rules, lineup: { ...rules.lineup, bench: 9 } };
    expect(checkManagerRules(bigLineup, catalogue(5))).toEqual({ ok: false, code: "unplayable" });
  });

  it("refuses when the catalogue cannot fill a team", () => {
    expect(checkManagerRules(rules, [])).toEqual({ ok: false, code: "catalogue_too_small" });
  });
});

describe("catalogueCoverage", () => {
  it("counts per family how many teams the priced athletes can fill, by sex and in total", () => {
    // 4 athletes of each sex per family: 4 by sex, but 8 athletes for 3 places make 2 teams.
    const coverage = catalogueCoverage(rules, catalogue(10));
    expect(coverage).toHaveLength(4);
    for (const line of coverage) expect(line).toMatchObject({ athletes: 8, teams: 2 });
  });

  it("is limited by the scarcer sex", () => {
    const women = catalogue(10).filter((a) => !(a.family === "sprint" && a.sex === "F"));
    const sprint = catalogueCoverage(rules, women).find((l) => l.family === "sprint");
    expect(sprint?.teams).toBe(0);
  });
});

describe("changedRules", () => {
  it("lists only the values that differ, with their key, before and after", () => {
    const after: ManagerRules = {
      ...rules,
      budget: 120,
      bonuses: { ...rules.bonuses, first: 12 },
      quotas: rules.quotas.map((q, i) => (i === 0 ? { ...q, maxPerSex: 5 } : q)),
    };
    expect(changedRules(rules, after)).toEqual([
      { key: "budget", before: 100, after: 120 },
      { key: `quota.${rules.quotas[0]!.family}.maxPerSex`, before: 4, after: 5 },
      { key: "bonus.first", before: 10, after: 12 },
    ]);
  });

  it("is empty when nothing changes", () => {
    expect(changedRules(rules, structuredClone(rules))).toEqual([]);
  });

  it("tells a new round duration, never the number of first rounds, always 1 (#2509)", () => {
    const after = { ...rules, rounds: { firstHours: 24, longRounds: 2, nextHours: 24 } };
    expect(changedRules(rules, after)).toEqual([
      { key: "rounds.firstHours", before: 48, after: 24 },
    ]);
  });

  it("reads a lineup without a family count as four families", () => {
    const after = { ...rules, lineup: { ...rules.lineup, families: 3 as const } };
    expect(changedRules(rules, after)).toEqual([{ key: "lineup.families", before: 4, after: 3 }]);
  });
});
