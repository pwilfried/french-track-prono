import { TIME_ZONE } from "@/domain/competition";

const fullDay = new Intl.DateTimeFormat("fr-FR", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});
const shortDay = new Intl.DateTimeFormat("fr-FR", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
});

/** « 31 mai 2026 »: the day of a final, Paris time. */
export const pbDay = (instant: string) => fullDay.format(new Date(instant));
/** « 31 mai »: the day of a final in a list of one season or a sentence. */
export const pbShortDay = (instant: string) => shortDay.format(new Date(instant));
/**
 * The page of one discipline, its name in the query: an object, so the link encodes it once
 * (`more`: the finals to list).
 */
export const pbHref = (discipline: string, more?: number) => ({
  pathname: "/profil/pb/discipline",
  query: more ? { nom: discipline, plus: String(more) } : { nom: discipline },
});
/** The same page as a string, for a redirect after sign-in. */
export const pbPath = (discipline: string) =>
  `/profil/pb/discipline?${new URLSearchParams({ nom: discipline })}`;
