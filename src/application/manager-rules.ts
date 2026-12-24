import type { Discipline } from "@/domain/discipline";
import {
  catalogueCoverage,
  checkManagerRules,
  type PricedAthlete,
} from "@/domain/manager-consistency";
import { isPlayableManagerRules, type ManagerRules } from "@/domain/manager-rules";

import type { AthleteAdminRepository } from "./edit-athlete";
import type { DisciplineRepository } from "./disciplines";

import { UseCaseError } from "./errors";

/** The rules of French Track Manager and the competitions its seasons are played on. */
export type ManagerRuleSet = { rules: ManagerRules; competitionSlugs: string[] };

/**
 * What a visitor may read of the rules (#2105): the general rules a league starts from, without
 * the pricing, the bidding rounds or the competitions.
 */
export type PublicManagerRules = Pick<
  ManagerRules,
  "budget" | "minTeamSize" | "quotas" | "lineup" | "tablesDivisor" | "bonuses"
>;

/** Port: the Manager rules. Real adapter = Supabase (writes need an admin session), fake = in memory. */
export interface ManagerRuleRepository {
  get(): Promise<ManagerRuleSet>;
  /** The general rules, readable without a session (#2105). */
  getPublic(): Promise<PublicManagerRules>;
  save(set: ManagerRuleSet): Promise<"saved" | "not_admin" | "unknown_competition">;
}

/** The athletes with a Manager price, by family and sex: what the consistency check buys with. */
export async function pricedCatalogue(ports: {
  athletes: Pick<AthleteAdminRepository, "list">;
  disciplines: Pick<DisciplineRepository, "list">;
}): Promise<PricedAthlete[]> {
  const [items, disciplines] = await Promise.all([ports.athletes.list(), ports.disciplines.list()]);
  const family = new Map<string, Discipline["family"]>(disciplines.map((d) => [d.name, d.family]));
  return items.flatMap((a) => {
    const f = a.mainDiscipline ? family.get(a.mainDiscipline) : undefined;
    const sex = a.gender === "F" || a.gender === "M" ? a.gender : null;
    return f && sex && a.managerPrice !== null ? [{ family: f, sex, price: a.managerPrice }] : [];
  });
}

/** Whether rules are coherent with the catalogue (#1313), without saving anything. */
export function checkRules(ports: {
  athletes: Pick<AthleteAdminRepository, "list">;
  disciplines: Pick<DisciplineRepository, "list">;
}) {
  return {
    async execute(rules: ManagerRules) {
      return checkManagerRules(rules, await pricedCatalogue(ports));
    },
  };
}

/** Per family, how many teams the catalogue can fill: the alert of a league of 10 (#1313). */
export function coverRules(ports: {
  athletes: Pick<AthleteAdminRepository, "list">;
  disciplines: Pick<DisciplineRepository, "list">;
}) {
  return {
    async execute(rules: ManagerRules) {
      return catalogueCoverage(rules, await pricedCatalogue(ports));
    },
  };
}

export function getManagerRules(ports: { rules: ManagerRuleRepository }) {
  return { execute: () => ports.rules.get() };
}

/** The rules in force, for the public « Comment jouer » page: no league, no player (#2105). */
export function getPublicManagerRules(ports: { rules: ManagerRuleRepository }) {
  return { execute: () => ports.rules.getPublic() };
}

/** The admin of French Track Prono replaces the rules; leagues already created keep theirs. */
export function setManagerRules(ports: {
  rules: ManagerRuleRepository;
  athletes: Pick<AthleteAdminRepository, "list">;
  disciplines: Pick<DisciplineRepository, "list">;
}) {
  return {
    async execute(input: ManagerRuleSet): Promise<void> {
      if (!isPlayableManagerRules(input.rules)) throw new UseCaseError("MANAGER_RULES_INVALID");
      const check = await checkRules(ports).execute(input.rules);
      if (!check.ok && check.code === "budget_too_low") {
        throw new UseCaseError("MANAGER_RULES_BUDGET_TOO_LOW");
      }
      if (!check.ok && check.code === "catalogue_too_small") {
        throw new UseCaseError("MANAGER_RULES_CATALOGUE_TOO_SMALL");
      }
      const outcome = await ports.rules.save({
        rules: input.rules,
        competitionSlugs: [...new Set(input.competitionSlugs)],
      });
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown_competition") throw new UseCaseError("COMPETITION_NOT_FOUND");
    },
  };
}
