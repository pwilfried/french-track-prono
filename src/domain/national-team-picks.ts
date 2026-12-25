import { animalOf, type Animal } from "./band";
import { DISCIPLINE_FAMILIES, type DisciplineFamily } from "./discipline";
import type { NationalTeamRules } from "./national-team";
import { plain } from "./start-list-import";

/** « Ma sélection » (#2098): the athletes a player picks, within the rules of the championship. */

/** A French athlete of the app a player can pick: an athlete, not an event. */
export type PickableAthlete = {
  athleteId: string;
  name: string;
  gender: "F" | "M";
  /** Their events, the main one first; empty when the app knows none. */
  disciplines: { name: string; family: DisciplineFamily | null }[];
};

export type TeamRules = Pick<NationalTeamRules, "teamSize" | "minPerGender">;

export type TeamStanding = {
  picked: number;
  /** Places still free. */
  left: number;
  women: number;
  men: number;
  /** What each gender still lacks to reach its minimum. */
  missingWomen: number;
  missingMen: number;
  /**
   * No more athlete of this gender: the team is complete, or the places left are those the other
   * gender needs.
   */
  closed: Record<PickableAthlete["gender"], boolean>;
};

/** Where a team stands. The database applies the same limits (`set_national_team_pick`). */
export function teamStanding(
  { teamSize, minPerGender }: TeamRules,
  picks: readonly Pick<PickableAthlete, "gender">[],
): TeamStanding {
  const women = picks.filter((p) => p.gender === "F").length;
  const men = picks.length - women;
  const full = picks.length >= teamSize;
  const most = teamSize - minPerGender;
  return {
    picked: picks.length,
    left: Math.max(0, teamSize - picks.length),
    women,
    men,
    missingWomen: Math.max(0, minPerGender - women),
    missingMen: Math.max(0, minPerGender - men),
    closed: { F: full || women >= most, M: full || men >= most },
  };
}

export type PickChange = { athlete: PickableAthlete; picked: boolean };

/** The team after a change; an athlete is picked once, in the order of the picks. */
export function applyPick(
  picks: readonly PickableAthlete[],
  { athlete, picked }: PickChange,
): PickableAthlete[] {
  const already = picks.some((p) => p.athleteId === athlete.athleteId);
  if (picked) return already ? [...picks] : [...picks, athlete];
  return picks.filter((p) => p.athleteId !== athlete.athleteId);
}

export type PickableSearch = {
  /** Part of a name or of an event. */
  query: string;
  animal: Animal | null;
  gender: PickableAthlete["gender"] | null;
};

/** The athletes a search keeps, in the same order. */
export function findPickable(
  athletes: readonly PickableAthlete[],
  { query, animal, gender }: PickableSearch,
): PickableAthlete[] {
  const words = plain(query);
  return athletes.filter(
    (a) =>
      (!gender || a.gender === gender) &&
      (!animal || a.disciplines.some((d) => d.family && animalOf(d.family) === animal)) &&
      [a.name, ...a.disciplines.map((d) => d.name)].some((text) => plain(text).includes(words)),
  );
}

const familyRank = ({ disciplines: [main] }: PickableAthlete) =>
  main?.family ? DISCIPLINE_FAMILIES.indexOf(main.family) : DISCIPLINE_FAMILIES.length;

/** By main event (sprint first, the short distances before the long ones), then by name. */
export function pickableByEvent(athletes: readonly PickableAthlete[]): PickableAthlete[] {
  const event = (a: PickableAthlete) => a.disciplines[0]?.name ?? "";
  return [...athletes].sort(
    (a, b) =>
      familyRank(a) - familyRank(b) ||
      event(a).localeCompare(event(b), "fr", { numeric: true }) ||
      a.name.localeCompare(b.name, "fr"),
  );
}

/** The family name under a singlet: the name without its first word; a single word stays whole. */
export function familyNameOf(name: string): string {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  return rest.join(" ") || first;
}
