import { isDay, monthBefore, parisToUtc } from "./competition";

/**
 * « Ma sélection » (#2342, #2098): before a major championship, each player picks their own French
 * team. Every rule is set by the admin, championship by championship, and frozen by the
 * publication. The bounds below are those of the database (`national_team_games`).
 */

export const NATIONAL_TEAM_SIZE_MAX = 50;
export const NATIONAL_TEAM_POINTS_MAX = 1000;
export const NATIONAL_TEAM_PLAYERS_MAX = 100000;
/** The places of a final that give points, 1st to 8th. */
export const NATIONAL_TEAM_PLACES = 8;

export type NationalTeamRules = {
  /** Opens to the players at midnight, Paris time, of this day (YYYY-MM-DD). */
  opensOn: string;
  /** From this instant (ISO), no pick changes any more. */
  lockAt: string;
  /** Athletes to pick. */
  teamSize: number;
  /** At least this many women, and as many men. */
  minPerGender: number;
  /** For each picked athlete who is really selected. */
  selectionPoints: number;
  /** Added when the pick was rare. */
  rareBonus: number;
  /** Rare: picked by less than this share of the players, in percent. */
  rareBelowPercent: number;
  /** No rare bonus with fewer players than this. */
  rareMinPlayers: number;
  /** Points of the 1st to the 8th of an individual final. */
  finalPoints: number[];
};

/** The rules proposed before the first save (boards/2098, overview 7). */
export const NATIONAL_TEAM_DEFAULTS = {
  teamSize: 15,
  minPerGender: 5,
  selectionPoints: 1,
  rareBonus: 2,
  rareBelowPercent: 10,
  rareMinPlayers: 50,
  finalPoints: [8, 7, 6, 5, 4, 3, 2, 1],
} satisfies Omit<NationalTeamRules, "opensOn" | "lockAt">;

/**
 * The proposed rules, opening two months before the championship. The lock is left to the admin: it
 * comes before the official announcement, a date the app does not know.
 */
export const defaultNationalTeam = (startsOn: string): NationalTeamRules => ({
  ...NATIONAL_TEAM_DEFAULTS,
  opensOn: monthBefore(monthBefore(startsOn)),
  lockAt: "",
});

export type NationalTeamError =
  | "NATIONAL_TEAM_DATES_INVALID"
  | "NATIONAL_TEAM_SIZE_INVALID"
  | "NATIONAL_TEAM_GENDER_IMPOSSIBLE"
  | "NATIONAL_TEAM_POINTS_INVALID"
  | "NATIONAL_TEAM_RARE_INVALID"
  | "NATIONAL_TEAM_TOO_FEW_FRENCH"
  | "NATIONAL_TEAM_GENDER_SHORT";

const wholeBetween = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

/** The first rule that does not hold, whatever the athletes of the app; null when all do. */
export function checkNationalTeam(rules: NationalTeamRules): NationalTeamError | null {
  if (
    !isDay(rules.opensOn) ||
    !(Date.parse(rules.lockAt) > Date.parse(parisToUtc(`${rules.opensOn}T00:00`)))
  ) {
    return "NATIONAL_TEAM_DATES_INVALID";
  }
  if (!wholeBetween(rules.teamSize, 1, NATIONAL_TEAM_SIZE_MAX)) return "NATIONAL_TEAM_SIZE_INVALID";
  if (!wholeBetween(rules.minPerGender, 0, Math.floor(rules.teamSize / 2))) {
    return "NATIONAL_TEAM_GENDER_IMPOSSIBLE";
  }
  const points = [rules.selectionPoints, rules.rareBonus, ...rules.finalPoints];
  if (
    rules.finalPoints.length !== NATIONAL_TEAM_PLACES ||
    points.some((p) => !wholeBetween(p, 0, NATIONAL_TEAM_POINTS_MAX))
  ) {
    return "NATIONAL_TEAM_POINTS_INVALID";
  }
  if (
    !wholeBetween(rules.rareBelowPercent, 1, 100) ||
    !wholeBetween(rules.rareMinPlayers, 1, NATIONAL_TEAM_PLAYERS_MAX)
  ) {
    return "NATIONAL_TEAM_RARE_INVALID";
  }
  return null;
}

/** The French athletes of the app a player can pick, relay teams left out. */
export type FrenchAthletes = { women: number; men: number };

/** Why the French athletes of the app cannot fill a team yet; null when they can. */
export function frenchShortage(
  rules: Pick<NationalTeamRules, "teamSize" | "minPerGender">,
  french: FrenchAthletes,
): NationalTeamError | null {
  if (french.women + french.men < rules.teamSize) return "NATIONAL_TEAM_TOO_FEW_FRENCH";
  if (Math.min(french.women, french.men) < rules.minPerGender) return "NATIONAL_TEAM_GENDER_SHORT";
  return null;
}
