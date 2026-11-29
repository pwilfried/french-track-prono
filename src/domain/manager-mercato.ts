import {
  MANAGER_SEXES,
  type ManagerFamily,
  type ManagerRules,
  type ManagerSex,
} from "./manager-rules";

/**
 * The close of the mercato (#424), in open-ended rounds (#1166, decision of the owner of 23 Nov.
 * 2026): each participant closes their own mercato, once their team is compliant (« J'ai fini mon
 * mercato »), or it closes by itself once they cannot recruit any more; the mercato ends once every
 * participant has closed theirs, or at its deadline, the start of the season. The database does the
 * same in private.settle_manager_mercato() and close_my_manager_mercato().
 */

/**
 * A participant as the close sees them: the credits left, whether their team is compliant
 * (isCompliantTeam) and whether they closed their own mercato.
 */
export type Recruiter = { userId: string; left: number; compliant: boolean; done: boolean };

/** What recruiting takes in a league: the price of the cheapest free athlete. */
export type RecruitRules = { cheapestFree: number | null };

/**
 * A participant can recruit while their credits pay a free athlete; a team has no maximum size
 * (#607).
 */
export const canRecruit = (p: Pick<Recruiter, "left">, rules: RecruitRules) =>
  rules.cheapestFree !== null && p.left >= rules.cheapestFree;

/** Why a participant may not close their own mercato (« J'ai fini mon mercato »), or null. */
export function closeMineProblem(
  p: Pick<Recruiter, "compliant" | "done">,
): "mercato_done" | "team_not_compliant" | null {
  if (p.done) return "mercato_done";
  return p.compliant ? null : "team_not_compliant";
}

/**
 * The participants whose mercato closes by itself, read once the bids of a round are resolved:
 * those still in it who cannot recruit any more. A team that is not compliant is completed at once
 * (`complete`, completeTeams), without waiting for the end of the mercato.
 */
export function autoClosures(
  league: RecruitRules & { players: Recruiter[] },
): { userId: string; complete: boolean }[] {
  return league.players
    .filter((p) => !p.done && !canRecruit(p, league))
    .map((p) => ({ userId: p.userId, complete: !p.compliant }));
}

/**
 * Why the mercato ends now, or null while it goes on: every participant closed theirs, or its
 * deadline (ISO, the start of the season, mercatoDeadline) is reached.
 */
export function mercatoEnd(league: {
  players: Pick<Recruiter, "done">[];
  deadline: string | null;
  now: string;
}): "all_done" | "deadline" | null {
  if (league.players.every((p) => p.done)) return "all_done";
  if (league.deadline !== null && Date.parse(league.deadline) <= Date.parse(league.now)) {
    return "deadline";
  }
  return null;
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
