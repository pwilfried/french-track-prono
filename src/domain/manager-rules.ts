import type { DisciplineFamily } from "./discipline";
import { isValidManagerPricing, type ManagerPricing } from "./manager-price";
import { isRoundHours } from "./manager-round";

/** French Track Manager teams are made of women and men (v0.12, #418). */
export type ManagerSex = "F" | "M";
export const MANAGER_SEXES: ManagerSex[] = ["F", "M"];

/**
 * The families of French Track Manager, the same for the team and the stadium (#1017, #2099):
 * sprint (100 to 400 m, hurdles), distance (800 m to the marathon, steeplechase), then either
 * the field events together (`field`, three families, the default since #2099) or jumps (all
 * four, combined events included) and throws apart (four families). A Manager team recruits
 * athletes, not relay teams.
 */
export type ManagerFamily = "sprint" | "distance" | "field" | "jumps" | "throws";

/** How many families a league plays with: field events together (3) or apart (4). */
export type ManagerFamilyCount = 3 | 4;
export const MANAGER_FAMILY_COUNTS: ManagerFamilyCount[] = [3, 4];

/** Every family a league may play with, in the order the stadium shows them. */
export const ALL_MANAGER_FAMILIES: ManagerFamily[] = [
  "sprint",
  "distance",
  "field",
  "jumps",
  "throws",
];

/** The four families, in the order the team page and the stadium show them. */
export const MANAGER_FAMILIES: Exclude<ManagerFamily, "field">[] = [
  "sprint",
  "distance",
  "jumps",
  "throws",
];

const FAMILIES: Record<ManagerFamilyCount, ManagerFamily[]> = {
  3: ["sprint", "distance", "field"],
  4: MANAGER_FAMILIES,
};

/**
 * The families of a lineup, in the order the team page and the stadium show them. Rules saved
 * before #2099 have no `families`: they are played with four.
 */
export function managerFamilies(lineup: { families?: ManagerFamilyCount }): ManagerFamily[] {
  return FAMILIES[lineup.families ?? 4];
}

const FAMILY_OF: Record<DisciplineFamily, ManagerFamily | null> = {
  sprint: "sprint",
  hurdles: "sprint",
  middle: "distance",
  long: "distance",
  horizontal_jumps: "jumps",
  vertical_jumps: "jumps",
  combined: "jumps",
  throws: "throws",
  relay: null,
};

/**
 * The Manager family of a discipline family among `families` (four by default); none for
 * relays. Same mapping in SQL (private.manager_family).
 */
export function managerFamilyOf(
  family: DisciplineFamily,
  families: ManagerFamily[] = MANAGER_FAMILIES,
): ManagerFamily | null {
  const four = FAMILY_OF[family];
  if (four === null || families.includes(four)) return four;
  return families.includes("field") ? "field" : null;
}

/** Whether a discipline family belongs to a Manager family, whatever the families of the league. */
export function inManagerFamily(target: ManagerFamily, family: DisciplineFamily): boolean {
  const four = FAMILY_OF[family];
  return four === target || (target === "field" && (four === "jumps" || four === "throws"));
}

/** The sporting bonuses, all cumulative. */
export const MANAGER_BONUSES = [
  "first",
  "second",
  "third",
  "personal_best",
  "season_best",
  "national_record",
  "area_record",
  "world_record",
] as const;
export type ManagerBonus = (typeof MANAGER_BONUSES)[number];

/**
 * How many athletes of a family a team holds: at least `min` in all, and of each sex at least
 * `minPerSex`, at most `maxPerSex`.
 */
export type TeamQuota = {
  family: ManagerFamily;
  min: number;
  minPerSex: number;
  maxPerSex: number;
};

/**
 * The general rules of French Track Manager, set by the admin of French Track Prono. A league
 * copies them when it is created and keeps that copy (docs/decisions/french-track-manager.md).
 */
export type ManagerRules = {
  /** Virtual credits, the same for every participant. */
  budget: number;
  /**
   * The fewest athletes a team holds; there is no maximum, the budget decides (#607). The
   * complement at the close of the mercato fills a team up to it.
   */
  minTeamSize: number;
  /** One quota per family. */
  quotas: TeamQuota[];
  /**
   * Before each competition: `max` starters, `perFamily` places (1 to 3) for each of the
   * `families` (no free place), and `bench` ordered substitutes; the rest of the team is in
   * reserve. `max` is computed, never typed (#2099).
   */
  lineup: { max: number; perFamily: number; bench: number; families?: ManagerFamilyCount };
  /** The World Athletics points of an athlete are divided by it, rounded down (#1017). */
  tablesDivisor: number;
  /**
   * The first `longRounds` bidding rounds last `firstHours`, the next ones `nextHours`. Always 1
   * long round since #2509; a league created before keeps its own.
   */
  rounds: { firstHours: number; longRounds: number; nextHours: number };
  bonuses: Record<ManagerBonus, number>;
  /** How the back-office suggests the price of an athlete (#1028). */
  pricing: ManagerPricing;
};

const isCount = (n: number) => Number.isInteger(n) && n >= 0;
const isPositiveCount = (n: number) => Number.isInteger(n) && n > 0;

/**
 * The most athletes any count of the rules may hold (quotas, minimum team, bench): far above a
 * real team, and every count fits the `int` the database plays them with (#2236). Same bound in
 * SQL (private.manager_playable_rules).
 */
export const MAX_RULE_COUNT = 500;
const isAthleteCount = (n: number) => isCount(n) && n <= MAX_RULE_COUNT;
const isPositiveAthleteCount = (n: number) => isPositiveCount(n) && n <= MAX_RULE_COUNT;

/** The fewest athletes of a family a team needs: its minimum, or a minimum of each sex. */
const familyMinimum = (q: TeamQuota) => Math.max(q.min, q.minPerSex * 2);

const isQuota = (q: TeamQuota) =>
  isAthleteCount(q.min) &&
  isAthleteCount(q.minPerSex) &&
  isPositiveAthleteCount(q.maxPerSex) &&
  q.minPerSex <= q.maxPerSex &&
  q.min <= q.maxPerSex * 2;

/** The most places a family has on the stadium (#2099). */
export const MAX_PLACES_PER_FAMILY = 3;

/**
 * Rules a season can be played with: one quota per family of the lineup, a team can be completed up to its
 * minimum within them,
 * the minimum team covers the starters and the bench, every family's minimum covers its places,
 * the first round and the next ones last a duration of the list (#2509), every bonus makes sense,
 * a pricing the back-office can suggest prices with.
 * The database checks the lineup, quotas, minimum team and rounds the same way
 * (private.manager_playable_rules, #2225, #2509).
 */
export function isPlayableManagerRules(rules: ManagerRules): boolean {
  const { quotas, lineup, rounds } = rules;
  const families = MANAGER_FAMILY_COUNTS.includes(lineup.families ?? 4)
    ? managerFamilies(lineup)
    : [];
  const minTeam = quotas.reduce((sum, q) => sum + familyMinimum(q), 0);
  const maxTeam = quotas.reduce((sum, q) => sum + q.maxPerSex * 2, 0);
  return (
    isPositiveCount(rules.budget) &&
    isPositiveAthleteCount(rules.minTeamSize) &&
    families.length > 0 &&
    quotas.length === families.length &&
    families.every((f) => quotas.some((q) => q.family === f)) &&
    quotas.every(isQuota) &&
    minTeam <= rules.minTeamSize &&
    rules.minTeamSize <= maxTeam &&
    isPositiveCount(lineup.perFamily) &&
    lineup.perFamily <= MAX_PLACES_PER_FAMILY &&
    lineup.max === lineup.perFamily * families.length &&
    isAthleteCount(lineup.bench) &&
    lineup.max + lineup.bench <= rules.minTeamSize &&
    quotas.every((q) => familyMinimum(q) >= lineup.perFamily) &&
    isPositiveCount(rules.tablesDivisor) &&
    isRoundHours(rounds.firstHours) &&
    rounds.longRounds === 1 &&
    isRoundHours(rounds.nextHours) &&
    MANAGER_BONUSES.every((b) => Number.isFinite(rules.bonuses[b]) && rules.bonuses[b] >= 0) &&
    isValidManagerPricing(rules.pricing)
  );
}
