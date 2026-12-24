import { describe, expect, it } from "vitest";

import { MANAGER_FAMILIES, type ManagerRules } from "@/domain/manager-rules";

import { UseCaseError } from "./errors";
import { setManagerRules, type ManagerRuleRepository, type ManagerRuleSet } from "./manager-rules";

const rules: ManagerRules = {
  budget: 100,
  minTeamSize: 12,
  quotas: MANAGER_FAMILIES.map((family) => ({ family, min: 3, minPerSex: 1, maxPerSex: 4 })),
  lineup: { max: 8, perFamily: 2, bench: 4 },
  tablesDivisor: 10,
  rounds: { firstHours: 48, longRounds: 2, nextHours: 24 },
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

/** Four women and four men at 5 credits in each of the four families of the lineup. */
const catalogue = {
  athletes: {
    list: async () =>
      (["100 m", "800 m", "Longueur", "Poids"] as const).flatMap((discipline) =>
        (["F", "M"] as const).flatMap((gender) =>
          Array.from({ length: 4 }, (_, i) => ({
            athleteId: `${discipline}-${gender}-${i}`,
            slug: `${discipline}-${gender}-${i}`,
            name: `${discipline} ${gender} ${i}`,
            gender,
            mainDiscipline: discipline,
            managerPrice: 5,
            disciplines: [discipline],
          })),
        ),
      ) as never,
  },
  disciplines: {
    list: async () =>
      [
        { name: "100 m", family: "sprint" },
        { name: "800 m", family: "middle" },
        { name: "Longueur", family: "horizontal_jumps" },
        { name: "Poids", family: "throws" },
      ] as never,
  },
};

function repository(outcome: "saved" | "not_admin" | "unknown_competition" = "saved") {
  const saved: ManagerRuleSet[] = [];
  const repo: ManagerRuleRepository = {
    get: async () => saved.at(-1) ?? { rules, competitionSlugs: [] },
    getPublic: async () => {
      const { budget, minTeamSize, quotas, lineup, tablesDivisor, bonuses } =
        saved.at(-1)?.rules ?? rules;
      return { budget, minTeamSize, quotas, lineup, tablesDivisor, bonuses };
    },
    save: async (set) => {
      if (outcome === "saved") saved.push(set);
      return outcome;
    },
  };
  return { repo, saved };
}

describe("setManagerRules", () => {
  it("lets the admin set the budget and the eligible competitions, each competition once", async () => {
    const { repo, saved } = repository();

    await setManagerRules({ rules: repo, ...catalogue }).execute({
      rules: { ...rules, budget: 150 },
      competitionSlugs: ["meeting-paris", "meeting-paris"],
    });

    expect(saved).toEqual([
      { rules: { ...rules, budget: 150 }, competitionSlugs: ["meeting-paris"] },
    ]);
  });

  it("refuses rules a team cannot be built with, before writing anything", async () => {
    const { repo, saved } = repository();

    await expect(
      setManagerRules({ rules: repo, ...catalogue }).execute({
        rules: { ...rules, minTeamSize: 5 },
        competitionSlugs: [],
      }),
    ).rejects.toEqual(new UseCaseError("MANAGER_RULES_INVALID"));
    expect(saved).toEqual([]);
  });

  it("refuses a budget that cannot buy the cheapest valid team, before writing anything", async () => {
    const { repo, saved } = repository();

    await expect(
      setManagerRules({ rules: repo, ...catalogue }).execute({
        rules: { ...rules, budget: 59 },
        competitionSlugs: [],
      }),
    ).rejects.toEqual(new UseCaseError("MANAGER_RULES_BUDGET_TOO_LOW"));
    expect(saved).toEqual([]);
  });

  it.each([
    ["not_admin", "NOT_ADMIN"],
    ["unknown_competition", "COMPETITION_NOT_FOUND"],
  ] as const)("turns %s into %s", async (outcome, code) => {
    const { repo } = repository(outcome);

    await expect(
      setManagerRules({ rules: repo, ...catalogue }).execute({ rules, competitionSlugs: ["x"] }),
    ).rejects.toEqual(new UseCaseError(code));
  });
});
