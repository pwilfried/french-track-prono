import { catalogueKey } from "@/domain/same-athlete";

/**
 * The checks of admin_create_athletes, for the fakes that create athletes in a batch
 * (duplicates: `isSameAthlete`).
 */

/** Most athletes one batch creates (a program PDF: `MAX_PROGRAM_ATHLETES`). */
export const MAX_NEW_ATHLETES = 100;

const FORBIDDEN = /[<>\u0000-\u001f\u007f]/;

/** Whether a new athlete passes the bounds of the database (duplicates apart). */
export function isValidNewAthlete(a: { name: string; countryCode: string; slug: string }) {
  return (
    a.name.length >= 2 &&
    a.name.length <= 120 &&
    catalogueKey(a.name) !== "" &&
    !FORBIDDEN.test(a.name) &&
    /^[A-Z]{3}$/.test(a.countryCode) &&
    /^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.slug) &&
    a.slug.length <= 120
  );
}

/** Whether a spelling passes the bounds of private.keep_name_variant. */
export const isValidSpelling = (name: string) =>
  name.trim().length >= 2 && name.length <= 120 && !FORBIDDEN.test(name);

/** Keeps another spelling of a known athlete, as private.keep_name_variant; true when it is new. */
export function keepSpelling(
  athletes: { athleteId: string; variants?: string[] }[],
  athleteId: string,
  name: string,
): boolean {
  const athlete = athletes.find((a) => a.athleteId === athleteId);
  if (!athlete || athlete.variants?.includes(name)) return false;
  athlete.variants = [...(athlete.variants ?? []), name];
  return true;
}
