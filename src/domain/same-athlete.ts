import type { EventGender } from "./event";

/** An athlete or a relay team, as the database compares it before creating one. */
export type ComparedAthlete = {
  name: string;
  countryCode?: string;
  /** "X" (a mixed event) or nothing: the sex is not known. */
  gender?: EventGender;
  birthDate?: string | null;
  team?: boolean;
};

/** The letters `unaccent` writes in Latin ones and that Unicode does not take apart. */
const LETTERS: Record<string, string> = {
  æ: "ae",
  œ: "oe",
  ß: "ss",
  þ: "th",
  ð: "d",
  đ: "d",
  ø: "o",
  ł: "l",
  ħ: "h",
  ı: "i",
  ŋ: "n",
  ŧ: "t",
};

/** The name as the database compares it: no accents, lower case, letters and digits in their order. */
export const catalogueKey = (name: string) =>
  name
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, (c) => LETTERS[c] ?? "");

/** The sex `a` when it is the opposite of `b`; an unknown or mixed sex is the opposite of none. */
export const oppositeSex = (a: EventGender | undefined, b: EventGender | null | undefined) =>
  (a === "F" && b === "M") || (a === "M" && b === "F") ? a : null;

/**
 * The sex to say next to an athlete offered for a name, null when it teaches nothing: it is not the
 * one of the event (`sex`), or the event does not say and a namesake of the other sex is offered too.
 */
export function sexToTell(
  athlete: Pick<ComparedAthlete, "gender" | "team">,
  sex: EventGender | null | undefined,
  offered: Pick<ComparedAthlete, "gender" | "team">[],
): "F" | "M" | null {
  if (athlete.team) return null;
  if (sex === "F" || sex === "M") return oppositeSex(athlete.gender, sex);
  return (
    offered.map((o) => (o.team ? null : oppositeSex(athlete.gender, o.gender))).find(Boolean) ??
    null
  );
}

/**
 * The rule of admin_create_athletes, checked against it by program-import-repository.contract.ts.
 * Two teams are compared by sex, then country or name (the teams of a country share its name).
 * Two athletes have the same name, unless one is a man and the other a woman (#2945) or their birth
 * dates differ. An athlete and a team are compared by name.
 */
export function isSameAthlete(a: ComparedAthlete, b: ComparedAthlete): boolean {
  const sameName = catalogueKey(a.name) === catalogueKey(b.name);
  if (a.team && b.team) {
    return a.gender === b.gender && (sameName || a.countryCode === b.countryCode);
  }
  if (!a.team && !b.team && oppositeSex(a.gender, b.gender)) return false;
  return sameName && (!a.birthDate || !b.birthDate || a.birthDate === b.birthDate);
}
