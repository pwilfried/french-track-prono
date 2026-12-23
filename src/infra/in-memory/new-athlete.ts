/**
 * The checks of admin_create_athletes, for the fakes that create athletes in a batch
 * (20261223060000_admin_import_start_list.sql).
 */

/** Most athletes one batch creates. */
export const MAX_NEW_ATHLETES = 100;

/** The name compared for duplicates: no accents, lower case, Latin letters and digits only. */
export const nameKey = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Whether a new athlete passes the bounds of the database (duplicates apart). */
export function isValidNewAthlete(a: { name: string; countryCode: string; slug: string }) {
  return (
    a.name.length >= 2 &&
    a.name.length <= 120 &&
    nameKey(a.name) !== "" &&
    !/[<>\u0000-\u001f\u007f]/.test(a.name) &&
    /^[A-Z]{3}$/.test(a.countryCode) &&
    /^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.slug) &&
    a.slug.length <= 120
  );
}
