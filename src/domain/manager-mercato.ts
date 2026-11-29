import {
  MANAGER_SEXES,
  type ManagerFamily,
  type ManagerRules,
  type ManagerSex,
  type MercatoCloseMode,
} from "./manager-rules";

/**
 * The close of the mercato (v0.13, #424), in the ways the rules of the league allow: no
 * participant can recruit any more (once the bids under way are resolved), the last one who can
 * decides to end it, or the scheduled time has come. The close is collective: it reads the
 * situation of every participant. The database does the same in private.close_manager_rounds()
 * and close_manager_mercato().
 */

/** A participant as the close sees them: the credits left and how many athletes they won. */
export type Recruiter = { userId: string; left: number; athletes: number };

/** What recruiting takes in a league: the price of the cheapest free athlete. */
export type RecruitRules = { cheapestFree: number | null };

/**
 * A participant can recruit while their credits pay a free athlete; a team has no maximum size
 * (#607).
 */
export const canRecruit = (p: Recruiter, rules: RecruitRules) =>
  rules.cheapestFree !== null && p.left >= rules.cheapestFree;

type League = RecruitRules & { modes: MercatoCloseMode[]; players: Recruiter[] };

/** Why the mercato closes by itself now, or null while it stays open. */
export function mercatoCloseReason(
  league: League & { closesAt: string | null; now: string },
): Exclude<MercatoCloseMode, "last_bidder"> | null {
  if (
    league.modes.includes("scheduled") &&
    league.closesAt !== null &&
    Date.parse(league.closesAt) <= Date.parse(league.now)
  ) {
    return "scheduled";
  }
  if (
    league.modes.includes("budgets_spent") &&
    !league.players.some((p) => canRecruit(p, league))
  ) {
    return "budgets_spent";
  }
  return null;
}

/** True when `userId` is the only participant who can still recruit, and the rules let them close. */
export function mayCloseMercato(userId: string, league: League): boolean {
  const recruiters = league.players.filter((p) => canRecruit(p, league));
  return (
    league.modes.includes("last_bidder") &&
    recruiters.length === 1 &&
    recruiters[0]!.userId === userId
  );
}

/** A free athlete of the catalogue, as the complement sees them. */
export type FreeAthlete = { id: string; sex: ManagerSex; family: ManagerFamily; price: number };

/** A team at the close of the mercato: its credits left and its athletes. */
export type ComplementTeam = {
  left: number;
  athletes: { sex: ManagerSex; family: ManagerFamily }[];
};

type ComplementRules = Pick<ManagerRules, "minTeamSize" | "quotas">;

/** The athlete given to a team, and what they cost it: 0 when even the cheapest is too dear. */
export type ComplementPick = { athlete: FreeAthlete; amount: number };

const drawn = <T extends { id: string }>(athletes: T[], draw: number): T =>
  [...athletes].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[
    Math.floor(draw * athletes.length)
  ]!;

/**
 * The next athlete the complement gives a team at the close of the mercato (#425, #1165), drawn
 * with `draw` (in [0, 1)) among the free athletes that fit its quotas (under `maxPerSex`). The
 * most urgent gap first: an athlete of a sex under `minPerSex` in a family, then of a family under
 * `min`, then only the minimum size (`minTeamSize`). For the quotas, the draw keeps enough credits
 * for the athletes still missing, at the price of the cheapest free athlete that fits; when it
 * cannot, it takes the cheapest of those who fill the gap, for 0 credits if even they cost more
 * than the credits left: the budget never stops a team from being compliant. For the size, only
 * athletes the credits pay. Null when the team takes nobody. Same rule as
 * private.manager_complement_pick().
 */
export function complementPick(
  rules: ComplementRules,
  team: ComplementTeam,
  free: FreeAthlete[],
  draw: number,
): ComplementPick | null {
  const n = (family: ManagerFamily, sex?: ManagerSex) =>
    team.athletes.filter((a) => a.family === family && (!sex || a.sex === sex)).length;
  const quotaOf = (a: FreeAthlete) => rules.quotas.find((q) => q.family === a.family);
  const fits = free.filter((a) => {
    const q = quotaOf(a);
    return q !== undefined && n(a.family, a.sex) < q.maxPerSex;
  });
  if (fits.length === 0) return null;

  const missing = rules.quotas.reduce((sum, q) => {
    const perSex = MANAGER_SEXES.reduce(
      (s, sex) => s + Math.max(0, q.minPerSex - n(q.family, sex)),
      0,
    );
    return sum + Math.max(0, q.min - n(q.family), perSex);
  }, 0);
  const cheapest = Math.min(...fits.map((a) => a.price));
  const gaps = [
    fits.filter((a) => n(a.family, a.sex) < quotaOf(a)!.minPerSex),
    fits.filter((a) => n(a.family) < quotaOf(a)!.min),
  ];
  const gap = gaps.find((pool) => pool.length > 0);
  if (gap) {
    const comfortable = gap.filter((a) => a.price <= team.left - (missing - 1) * cheapest);
    if (comfortable.length > 0) {
      const athlete = drawn(comfortable, draw);
      return { athlete, amount: athlete.price };
    }
    const lowest = Math.min(...gap.map((a) => a.price));
    const athlete = drawn(
      gap.filter((a) => a.price === lowest),
      draw,
    );
    return { athlete, amount: athlete.price <= team.left ? athlete.price : 0 };
  }
  if (team.athletes.length >= rules.minTeamSize) return null;
  const affordable = fits.filter((a) => a.price <= team.left);
  if (affordable.length === 0) return null;
  const athlete = drawn(affordable, draw);
  return { athlete, amount: athlete.price };
}

/** An athlete the complement gave. */
export type ComplementAward = { userId: string; athleteId: string; amount: number };

/**
 * The complement of a league (#425): the teams take one athlete each in turn, by user id, one
 * `random()` per team and turn, until none takes any more. Same as
 * private.complete_manager_teams().
 */
export function completeTeams(
  rules: ComplementRules,
  teams: (ComplementTeam & { userId: string })[],
  free: FreeAthlete[],
  random: () => number,
): ComplementAward[] {
  const state = [...teams]
    .sort((a, b) => (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0))
    .map((t) => ({ ...t, athletes: [...t.athletes] }));
  let left = [...free];
  const awards: ComplementAward[] = [];
  for (let given = true; given;) {
    given = false;
    for (const team of state) {
      const pick = complementPick(rules, team, left, random());
      if (!pick) continue;
      awards.push({ userId: team.userId, athleteId: pick.athlete.id, amount: pick.amount });
      team.left -= pick.amount;
      team.athletes.push(pick.athlete);
      left = left.filter((a) => a.id !== pick.athlete.id);
      given = true;
    }
  }
  return awards;
}
