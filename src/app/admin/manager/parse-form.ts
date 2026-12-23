import type { ManagerRuleSet } from "@/application/manager-rules";
import {
  MANAGER_BONUSES,
  managerFamilies,
  type ManagerFamilyCount,
  type ManagerRules,
} from "@/domain/manager-rules";

import { formText } from "../../form-data";

/** A number as typed (a decimal comma is fine); an empty field is not a number. */
const num = (data: FormData, name: string) => {
  const text = formText(data, name).trim().replace(",", ".");
  return text === "" ? NaN : Number(text);
};

/** The rules form of the back-office, field by field; the use case checks the values. */
export function parseManagerRulesForm(data: FormData): ManagerRuleSet {
  // Anything but 3 or 4 goes through as typed: the use case refuses it.
  const familyCount = num(data, "lineup.families") as ManagerFamilyCount;
  const families = managerFamilies({ families: familyCount === 3 ? 3 : 4 });
  const perFamily = num(data, "lineup.perFamily");
  const rules: ManagerRules = {
    budget: num(data, "budget"),
    minTeamSize: num(data, "minTeamSize"),
    quotas: families.map((family) => ({
      family,
      min: num(data, `quota.${family}.min`),
      minPerSex: num(data, `quota.${family}.minPerSex`),
      maxPerSex: num(data, `quota.${family}.maxPerSex`),
    })),
    // No free place (#1017): the starters are the places of the families, computed (#2099).
    lineup: {
      max: perFamily * families.length,
      perFamily,
      bench: num(data, "lineup.bench"),
      families: familyCount,
    },
    tablesDivisor: num(data, "tablesDivisor"),
    rounds: {
      firstHours: num(data, "rounds.firstHours"),
      longRounds: num(data, "rounds.longRounds"),
      nextHours: num(data, "rounds.nextHours"),
    },
    bonuses: Object.fromEntries(
      MANAGER_BONUSES.map((b) => [b, num(data, `bonus.${b}`)]),
    ) as ManagerRules["bonuses"],
    pricing: {
      curve: {
        a: num(data, "pricing.curve.a"),
        b: num(data, "pricing.curve.b"),
        cap: num(data, "pricing.curve.cap"),
      },
      participation: {
        minFactor: num(data, "pricing.participation.minFactor"),
        maxFactor: num(data, "pricing.participation.maxFactor"),
        fullRate: num(data, "pricing.participation.fullRate"),
        unknownFactor: num(data, "pricing.participation.unknownFactor"),
        lastSeasonWeight: num(data, "pricing.participation.lastSeasonWeight"),
      },
      oldMarkPenalty: num(data, "pricing.oldMarkPenalty"),
      unfitFactor: num(data, "pricing.unfitFactor"),
    },
  };
  return {
    rules,
    competitionSlugs: data.getAll("competition").filter((v): v is string => typeof v === "string"),
  };
}
