import type { DisciplineFamily } from "./discipline";
import {
  MANAGER_SEXES,
  inManagerFamily,
  managerFamilyOf,
  type ManagerFamily,
  type ManagerRules,
  type ManagerSex,
} from "./manager-rules";

/** What « Mon équipe en construction » needs of the rules (#1037). */
export type BuildRules = Pick<ManagerRules, "minTeamSize" | "quotas">;

/** One athlete of the team under construction. */
export type BuildMember = {
  sex: ManagerSex;
  family: DisciplineFamily;
  /** A bid still running (#1088), not an athlete won; it counts in the team under construction. */
  pending?: boolean;
};

/** Where one sex of a family stands against its minimum (#1168). */
export type SexBuild = { sex: ManagerSex; have: number; min: number; missing: number };

/** Where a family stands: what the team holds, what it needs, the sexes still missing. */
export type FamilyBuild = {
  family: ManagerFamily;
  /** Athletes won plus bids running. */
  have: number;
  won: number;
  /** Bids running on athletes of the family. */
  bidding: number;
  /** The fewest athletes the family needs: its minimum, or a minimum of each sex. */
  need: number;
  /** How many athletes are still to recruit in it. */
  missing: number;
  /** Each sex against its minimum in the family, women first (#1168). */
  sexes: SexBuild[];
  /** The sexes under their minimum in the family. */
  missingSexes: ManagerSex[];
  /** The sexes above their maximum in the family, bids included. */
  fullSexes: ManagerSex[];
  done: boolean;
};

export type TeamBuild = {
  /** Athletes of the team that count, bids included (relays do not belong to a family). */
  count: number;
  /** Of `count`, the bids still running. */
  bidding: number;
  /** Whether the team and the bids together are within `rules.budget` (#1088). */
  overBudget: boolean;
  /** The athletes to aim for: the minimum team. */
  target: number;
  /** How many are still to recruit to reach `target`. */
  missing: number;
  /** The credits left shared between the missing athletes, rounded down; null when none is missing. */
  perMissing: number | null;
  families: FamilyBuild[];
  /** Every family covered and the target reached. */
  complete: boolean;
};

/**
 * The team a player is building at the mercato (#1037): per family what is held and what is
 * missing, how many athletes to aim for, and what the credits left allow for each missing one.
 */
export function teamBuild(
  rules: BuildRules,
  team: BuildMember[],
  left: number,
  committed?: { spent: number; budget: number },
): TeamBuild {
  const members = team.filter((a) => managerFamilyOf(a.family) !== null);
  const families = rules.quotas.map((q): FamilyBuild => {
    const own = members.filter((a) => inManagerFamily(q.family, a.family));
    const need = Math.max(q.min, q.minPerSex * 2);
    const sexes = MANAGER_SEXES.map((sex): SexBuild => {
      const have = own.filter((a) => a.sex === sex).length;
      return { sex, have, min: q.minPerSex, missing: Math.max(q.minPerSex - have, 0) };
    });
    const missingSexes = sexes.filter((s) => s.missing > 0).map((s) => s.sex);
    const missing = Math.max(
      need - own.length,
      sexes.reduce((sum, s) => sum + s.missing, 0),
    );
    const fullSexes = MANAGER_SEXES.filter(
      (sex) => own.filter((a) => a.sex === sex).length > q.maxPerSex,
    );
    return {
      family: q.family,
      have: own.length,
      won: own.filter((a) => !a.pending).length,
      bidding: own.filter((a) => a.pending).length,
      need,
      missing,
      sexes,
      missingSexes,
      fullSexes,
      done: missing === 0 && fullSexes.length === 0,
    };
  });
  const missing = Math.max(rules.minTeamSize - members.length, 0);
  return {
    count: members.length,
    bidding: members.filter((a) => a.pending).length,
    overBudget: committed !== undefined && committed.spent > committed.budget,
    target: rules.minTeamSize,
    missing,
    perMissing: missing === 0 ? null : Math.floor(Math.max(left, 0) / missing),
    families,
    complete: missing === 0 && families.every((f) => f.done),
  };
}

/**
 * Whether a team is compliant (#1166): at its minimum size and within every quota, with the
 * athletes won only, not the bids still running. Only a compliant team closes its own mercato
 * (« J'ai fini mon mercato »). Same rule as private.manager_team_compliant().
 */
export const isCompliantTeam = (rules: BuildRules, team: BuildMember[]) =>
  teamBuild(
    rules,
    team.filter((a) => !a.pending),
    0,
  ).complete;

/** The steps of « Ton premier alignement » (#1037). */
export const FIRST_LINEUP_STEPS = ["starters", "bench", "tactical", "validate"] as const;
export type FirstLineupStep = (typeof FIRST_LINEUP_STEPS)[number];

export type FirstLineupInput = {
  startersFilled: number;
  /** The places the team can fill. */
  startersFillable: number;
  benchFilled: number;
  benchSize: number;
  tactical: boolean;
  validated: boolean;
};

/** Which steps are ticked, and the one the player is on (null once everything is done). */
export function firstLineupSteps(input: FirstLineupInput): {
  done: Record<FirstLineupStep, boolean>;
  current: FirstLineupStep | null;
} {
  const done: Record<FirstLineupStep, boolean> = {
    starters: input.startersFilled >= input.startersFillable && input.startersFillable > 0,
    bench: input.benchFilled >= input.benchSize,
    tactical: input.tactical,
    validate: input.validated,
  };
  // The tactical substitution is optional: it never holds the player back.
  const current = FIRST_LINEUP_STEPS.find((s) => !done[s] && s !== "tactical") ?? null;
  return { done, current };
}
