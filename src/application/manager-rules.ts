import { isPlayableManagerRules, type ManagerRules } from "@/domain/manager-rules";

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

export function getManagerRules(ports: { rules: ManagerRuleRepository }) {
  return { execute: () => ports.rules.get() };
}

/** The rules in force, for the public « Comment jouer » page: no league, no player (#2105). */
export function getPublicManagerRules(ports: { rules: ManagerRuleRepository }) {
  return { execute: () => ports.rules.getPublic() };
}

/** The admin of French Track Prono replaces the rules; leagues already created keep theirs. */
export function setManagerRules(ports: { rules: ManagerRuleRepository }) {
  return {
    async execute(input: ManagerRuleSet): Promise<void> {
      if (!isPlayableManagerRules(input.rules)) throw new UseCaseError("MANAGER_RULES_INVALID");
      const outcome = await ports.rules.save({
        rules: input.rules,
        competitionSlugs: [...new Set(input.competitionSlugs)],
      });
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown_competition") throw new UseCaseError("COMPETITION_NOT_FOUND");
    },
  };
}
