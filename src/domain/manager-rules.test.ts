import { describe, expect, it } from "vitest";

import { DISCIPLINE_FAMILIES } from "./discipline";
import {
  inManagerFamily,
  isPlayableManagerRules,
  MANAGER_FAMILIES,
  managerFamilies,
  managerFamilyOf,
  type ManagerRules,
  MAX_RULE_COUNT,
} from "./manager-rules";

/** The rules decided by the owner on 16 Nov. 2026 (#1017). */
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
    participation: {
      minFactor: 0.4,
      maxFactor: 1.2,
      fullRate: 0.5,
      unknownFactor: 0.8,
    },
    oldMarkPenalty: 0.05,
    unfitFactor: 0.5,
  },
};

const withQuota = (change: Partial<ManagerRules["quotas"][number]>): ManagerRules => ({
  ...rules,
  quotas: rules.quotas.map((q) => (q.family === "throws" ? { ...q, ...change } : q)),
});

const withRounds = (change: Partial<ManagerRules["rounds"]>): ManagerRules => ({
  ...rules,
  rounds: { ...rules.rounds, ...change },
});

describe("managerFamilyOf", () => {
  it.each([
    ["sprint", "sprint"],
    ["hurdles", "sprint"],
    ["middle", "distance"],
    ["long", "distance"],
    ["horizontal_jumps", "jumps"],
    ["vertical_jumps", "jumps"],
    ["combined", "jumps"],
    ["throws", "throws"],
  ] as const)("puts %s in the %s family", (discipline, family) => {
    expect(managerFamilyOf(discipline)).toBe(family);
  });

  it("puts every discipline but relays in exactly one of the four families", () => {
    for (const family of DISCIPLINE_FAMILIES.filter((f) => f !== "relay")) {
      expect(MANAGER_FAMILIES.filter((f) => f === managerFamilyOf(family))).toHaveLength(1);
    }
  });

  it("leaves relays out of the Manager", () => {
    expect(managerFamilyOf("relay")).toBeNull();
  });
});

describe("managerFamilies", () => {
  it("plays with four families when the rules predate #2099", () => {
    expect(managerFamilies({})).toEqual(["sprint", "distance", "jumps", "throws"]);
  });

  it("brings jumps and throws together in three families", () => {
    expect(managerFamilies({ families: 3 })).toEqual(["sprint", "distance", "field"]);
  });
});

describe("managerFamilyOf among three families", () => {
  const three = managerFamilies({ families: 3 });

  it.each([
    ["sprint", "sprint"],
    ["hurdles", "sprint"],
    ["long", "distance"],
    ["horizontal_jumps", "field"],
    ["vertical_jumps", "field"],
    ["combined", "field"],
    ["throws", "field"],
  ] as const)("puts %s in the %s family", (discipline, family) => {
    expect(managerFamilyOf(discipline, three)).toBe(family);
  });

  it("puts a jumper and a thrower in the same family only when field events are together", () => {
    expect(managerFamilyOf("vertical_jumps", three)).toBe(managerFamilyOf("throws", three));
    expect(managerFamilyOf("vertical_jumps")).not.toBe(managerFamilyOf("throws"));
  });

  it("tells whether a discipline belongs to a family, whatever the league", () => {
    expect(inManagerFamily("field", "throws")).toBe(true);
    expect(inManagerFamily("field", "combined")).toBe(true);
    expect(inManagerFamily("field", "sprint")).toBe(false);
    expect(inManagerFamily("jumps", "throws")).toBe(false);
    expect(inManagerFamily("throws", "throws")).toBe(true);
  });
});

/** The default rules of 22 Dec. 2026 (#2099): three families of two places. */
const three: ManagerRules = {
  ...rules,
  budget: 500,
  minTeamSize: 16,
  quotas: managerFamilies({ families: 3 }).map((family) => ({
    family,
    min: 4,
    minPerSex: 1,
    maxPerSex: 5,
  })),
  lineup: { max: 6, perFamily: 2, bench: 4, families: 3 },
};

describe("isPlayableManagerRules", () => {
  it("accepts the rules of 22 Dec. 2026: three families of two places, a bench of four", () => {
    expect(isPlayableManagerRules(three)).toBe(true);
  });

  it.each([1, 2, 3])("accepts three and four families of %i places", (perFamily) => {
    const lineup = { ...three.lineup, perFamily, max: perFamily * 3 };
    expect(isPlayableManagerRules({ ...three, lineup })).toBe(true);
    const four = { ...rules.lineup, perFamily, max: perFamily * 4, bench: 0, families: 4 as const };
    expect(isPlayableManagerRules({ ...rules, lineup: four })).toBe(true);
  });

  it.each<[string, ManagerRules]>([
    ["three families with the quotas of four", { ...rules, lineup: three.lineup }],
    [
      "four families with the quotas of three",
      { ...three, lineup: { ...rules.lineup, families: 4 } },
    ],
    [
      "three families of six starters counted as eight",
      { ...three, lineup: { ...three.lineup, max: 8 } },
    ],
    [
      "four places per family",
      { ...three, minTeamSize: 16, lineup: { max: 12, perFamily: 4, bench: 0, families: 3 } },
    ],
    [
      "a family count other than three or four",
      { ...three, lineup: { ...three.lineup, families: 2 as unknown as 3 } },
    ],
  ])("refuses %s", (_, changed) => {
    expect(isPlayableManagerRules(changed)).toBe(false);
  });

  it("accepts the rules of 16 Nov. 2026: four families of two places, a bench of four", () => {
    expect(isPlayableManagerRules(rules)).toBe(true);
  });

  it.each<[string, ManagerRules]>([
    ["no budget", { ...rules, budget: 0 }],
    ["a budget with cents", { ...rules, budget: 10.5 }],
    ["a minimum team the quotas cannot fill", { ...rules, minTeamSize: 33 }],
    ["a minimum team smaller than the family minimums", { ...rules, minTeamSize: 11 }],
    ["a family without a quota", { ...rules, quotas: rules.quotas.slice(1) }],
    ["the same family twice", { ...rules, quotas: [...rules.quotas, rules.quotas[0]!] }],
    ["a minimum per sex above the maximum", withQuota({ minPerSex: 5 })],
    ["a family minimum both sexes cannot reach", withQuota({ min: 9 })],
    ["a family whose minimum does not cover its places", withQuota({ min: 1, minPerSex: 0 })],
    [
      "starters and bench above the minimum team",
      { ...rules, lineup: { ...rules.lineup, bench: 5 } },
    ],
    [
      "a lineup that is not two places per family",
      { ...rules, lineup: { ...rules.lineup, max: 7 } },
    ],
    ["no place per family", { ...rules, lineup: { max: 0, perFamily: 0, bench: 4 } }],
    ["a negative bench", { ...rules, lineup: { ...rules.lineup, bench: -1 } }],
    ["no table divisor", { ...rules, tablesDivisor: 0 }],
    ["a table divisor with decimals", { ...rules, tablesDivisor: 2.5 }],
    ["a bidding round of no hours", withRounds({ firstHours: 0 })],
    ["a first round of 240 hours, a typo (#2509)", withRounds({ firstHours: 240 })],
    ["next rounds of 36 hours, not a choice", withRounds({ nextHours: 36 })],
    ["two first rounds: only the first one has its own duration", withRounds({ longRounds: 2 })],
    ["a negative bonus", { ...rules, bonuses: { ...rules.bonuses, world_record: -1 } }],
    [
      "a price curve without a cap",
      { ...rules, pricing: { ...rules.pricing, curve: { a: 2, b: 111.6, cap: 0 } } },
    ],
  ])("refuses %s", (_, changed) => {
    expect(isPlayableManagerRules(changed)).toBe(false);
  });

  it.each([10000000000, Infinity, MAX_RULE_COUNT + 1])(
    "refuses a quota of %s athletes of each sex, too many for the game",
    (maxPerSex) => {
      expect(isPlayableManagerRules(withQuota({ maxPerSex }))).toBe(false);
    },
  );

  it("accepts a minimum team up to the bound of the game, not above", () => {
    const wide = rules.quotas.map((q) => ({ ...q, maxPerSex: MAX_RULE_COUNT }));
    const at = { ...rules, quotas: wide, minTeamSize: MAX_RULE_COUNT };
    expect(isPlayableManagerRules(at)).toBe(true);
    expect(isPlayableManagerRules({ ...at, minTeamSize: MAX_RULE_COUNT + 1 })).toBe(false);
  });

  it("never accepts a lineup larger than the minimum team", () => {
    for (let minTeamSize = 1; minTeamSize <= 16; minTeamSize++) {
      for (let perFamily = 1; perFamily <= 4; perFamily++) {
        const changed = {
          ...rules,
          minTeamSize,
          lineup: { max: perFamily * 4, perFamily, bench: 0 },
          quotas: rules.quotas.map((q) => ({ ...q, min: perFamily, minPerSex: 0 })),
        };
        if (isPlayableManagerRules(changed)) {
          expect(changed.lineup.max).toBeLessThanOrEqual(minTeamSize);
        }
      }
    }
  });
});
