import {
  inManagerFamily,
  isPlayableManagerRules,
  managerFamilies,
  type ManagerFamily,
  type ManagerRules,
  type ManagerSex,
} from "./manager-rules";
import type { DisciplineFamily } from "./discipline";

/** An athlete of the catalogue as the consistency check reads them: family, sex and price. */
export type PricedAthlete = { family: DisciplineFamily; sex: ManagerSex; price: number };

/** Why a set of rules cannot be played; the screen turns each code into a sentence. */
export type RulesInconsistency =
  | { code: "unplayable" }
  | { code: "catalogue_too_small" }
  | { code: "budget_too_low"; cheapest: number; budget: number };

export type RulesCheck = { ok: true; cheapest: number } | ({ ok: false } & RulesInconsistency);

/**
 * What the cheapest valid team costs in the catalogue: the cheapest athletes each family needs
 * of each sex, then the cheapest of those left to fill the families' totals and the minimum
 * team, never more than `maxPerSex` of a sex in a family. Null when the catalogue has too few.
 */
export function cheapestValidTeam(rules: ManagerRules, catalogue: PricedAthlete[]): number | null {
  const families = managerFamilies(rules.lineup);
  let cost = 0;
  let size = 0;
  const leftovers: number[] = [];
  for (const family of families) {
    const quota = rules.quotas.find((q) => q.family === family);
    if (!quota) return null;
    const prices = (sex: ManagerSex) =>
      catalogue
        .filter((a) => a.sex === sex && inManagerFamily(family, a.family))
        .map((a) => a.price)
        .sort((a, b) => a - b)
        .slice(0, quota.maxPerSex);
    const bySex = [prices("F"), prices("M")];
    if (bySex.some((p) => p.length < quota.minPerSex)) return null;
    const extra: number[] = [];
    for (const p of bySex) {
      for (const [i, price] of p.entries()) {
        if (i < quota.minPerSex) {
          cost += price;
          size += 1;
        } else extra.push(price);
      }
    }
    extra.sort((a, b) => a - b);
    const total = Math.max(quota.min, quota.minPerSex * 2);
    const needed = total - quota.minPerSex * 2;
    if (extra.length < needed) return null;
    for (const price of extra.slice(0, needed)) {
      cost += price;
      size += 1;
    }
    leftovers.push(...extra.slice(needed));
  }
  const missing = Math.max(0, rules.minTeamSize - size);
  if (leftovers.length < missing) return null;
  leftovers.sort((a, b) => a - b);
  return cost + leftovers.slice(0, missing).reduce((sum, p) => sum + p, 0);
}

/** The consistency check of the rules (#1313): playable, and the budget buys a valid team. */
export function checkManagerRules(rules: ManagerRules, catalogue: PricedAthlete[]): RulesCheck {
  if (!isPlayableManagerRules(rules)) return { ok: false, code: "unplayable" };
  const cheapest = cheapestValidTeam(rules, catalogue);
  if (cheapest === null) return { ok: false, code: "catalogue_too_small" };
  if (cheapest > rules.budget) {
    return { ok: false, code: "budget_too_low", cheapest, budget: rules.budget };
  }
  return { ok: true, cheapest };
}

/** The size of the league the catalogue should be able to fill (#1313). */
export const COVERED_LEAGUE_SIZE = 10;

export type FamilyCoverage = { family: ManagerFamily; athletes: number; teams: number };

/**
 * For each family, the priced athletes of the catalogue and how many teams they can fill: the
 * athletes divided by the minimum per team, and by the minimum per sex. A league of
 * `COVERED_LEAGUE_SIZE` needs at least that many teams in every family; this only warns.
 */
export function catalogueCoverage(
  rules: ManagerRules,
  catalogue: PricedAthlete[],
): FamilyCoverage[] {
  return managerFamilies(rules.lineup).flatMap((family) => {
    const quota = rules.quotas.find((q) => q.family === family);
    if (!quota) return [];
    const count = (sex: ManagerSex) =>
      catalogue.filter((a) => a.sex === sex && inManagerFamily(family, a.family)).length;
    const [women, men] = [count("F"), count("M")];
    const perTeam = Math.max(quota.min, quota.minPerSex * 2, 1);
    const bySex =
      quota.minPerSex > 0 ? [women, men].map((n) => Math.floor(n / quota.minPerSex)) : [];
    const teams = Math.min(Math.floor((women + men) / perTeam), ...bySex);
    return [{ family, athletes: women + men, teams }];
  });
}

export type RuleChange = { key: string; before: number | null; after: number | null };

/** Every number of the rules under a dotted key, the quotas by family (#1313). */
function flatRules(rules: ManagerRules): Map<string, number> {
  const flat = new Map<string, number>();
  const add = (key: string, value: number | undefined) => {
    if (value !== undefined) flat.set(key, value);
  };
  add("budget", rules.budget);
  add("minTeamSize", rules.minTeamSize);
  for (const q of rules.quotas) {
    add(`quota.${q.family}.min`, q.min);
    add(`quota.${q.family}.minPerSex`, q.minPerSex);
    add(`quota.${q.family}.maxPerSex`, q.maxPerSex);
  }
  add("lineup.families", rules.lineup.families ?? 4);
  add("lineup.perFamily", rules.lineup.perFamily);
  add("lineup.bench", rules.lineup.bench);
  add("tablesDivisor", rules.tablesDivisor);
  add("rounds.firstHours", rules.rounds.firstHours);
  add("rounds.longRounds", rules.rounds.longRounds);
  add("rounds.nextHours", rules.rounds.nextHours);
  for (const [bonus, value] of Object.entries(rules.bonuses)) add(`bonus.${bonus}`, value);
  const { curve, participation } = rules.pricing;
  add("pricing.curve.a", curve.a);
  add("pricing.curve.b", curve.b);
  add("pricing.curve.cap", curve.cap);
  for (const [name, value] of Object.entries(participation)) {
    add(`pricing.participation.${name}`, value);
  }
  add("pricing.oldMarkPenalty", rules.pricing.oldMarkPenalty);
  add("pricing.unfitFactor", rules.pricing.unfitFactor);
  return flat;
}

/** The values the admin changed, before and after: the table shown before saving (#1313). */
export function changedRules(before: ManagerRules, after: ManagerRules): RuleChange[] {
  const [was, now] = [flatRules(before), flatRules(after)];
  return [...new Set([...was.keys(), ...now.keys()])].flatMap((key) => {
    const [b, a] = [was.get(key) ?? null, now.get(key) ?? null];
    return Object.is(b, a) ? [] : [{ key, before: b, after: a }];
  });
}
