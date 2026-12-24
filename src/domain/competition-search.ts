import type { CompetitionScope } from "./competition";
import { competitionSeason, type SeasonCutover } from "./season";

type Searchable = {
  slug: string;
  name: string;
  city: string | null;
  scope: CompetitionScope;
  startsOn: string;
  endsOn: string;
};

/** Lower case, without accents nor extra spaces: « Élite » matches « elite ». */
export const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/** The competitions whose name or city holds the words typed, of one kind or of both (#659). */
export function searchCompetitions<T extends Searchable>(
  competitions: T[],
  query: string,
  scope: CompetitionScope | "all",
): T[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return competitions.filter((c) => {
    if (scope !== "all" && c.scope !== scope) return false;
    const text = plain(`${c.name} ${c.city ?? ""}`);
    return words.every((word) => text.includes(word));
  });
}

export type CompetitionGroup<T> =
  | { kind: "mine"; month: null; competitions: T[] }
  /** `hidden`: the finished competitions of the season left out by the limit (« Voir plus »). */
  | { kind: "past"; month: null; competitions: T[]; hidden: number }
  | { kind: "month"; month: string; competitions: T[] };

const byStart = (a: Searchable, b: Searchable) =>
  a.startsOn.localeCompare(b.startsOn) || a.slug.localeCompare(b.slug);

/** The finished competitions shown at first in the sheet, then « Voir plus » (#2046). */
export const FINISHED_PAGE_SIZE = 10;

/** The seasons that hold a finished competition, the newest first (#2046). */
export function finishedSeasons(
  competitions: Searchable[],
  today: string,
  cutover: SeasonCutover,
): number[] {
  const seasons = new Set(
    competitions.filter((c) => c.endsOn < today).map((c) => competitionSeason(c, cutover)),
  );
  return [...seasons].sort((a, b) => b - a);
}

/**
 * The season whose finished competitions the sheet lists (#2046): the preferred one
 * (`displayedSeason`) when it holds some, else the newest that does; null with none.
 */
export function seasonShown(offered: number[], preferred: number | null): number | null {
  return preferred !== null && offered.includes(preferred) ? preferred : (offered[0] ?? null);
}

/** What a search finds: every season, the latest competition first, each with its season (#2046). */
export function searchResults<T extends Searchable>(
  competitions: T[],
  query: string,
  scope: CompetitionScope | "all",
  cutover: SeasonCutover,
): { competition: T; season: number }[] {
  return searchCompetitions(competitions, query, scope)
    .sort((a, b) => byStart(b, a))
    .map((competition) => ({ competition, season: competitionSeason(competition, cutover) }));
}

/**
 * The groups of the « Choisir une compétition » sheet (#659): the coming competitions of my leagues,
 * then the other coming ones by month (YYYY-MM), then the finished ones, the latest first. With
 * `finished` (#2046), only those of one season, the first `limit` of them.
 */
export function competitionGroups<T extends Searchable>(
  competitions: T[],
  myLeagueSlugs: string[],
  today: string,
  finished?: { season: number | null; cutover: SeasonCutover; limit: number },
): CompetitionGroup<T>[] {
  const mineSet = new Set(myLeagueSlugs);
  const coming = competitions.filter((c) => c.endsOn >= today).sort(byStart);
  const past = competitions
    .filter(
      (c) =>
        c.endsOn < today &&
        (!finished || competitionSeason(c, finished.cutover) === finished.season),
    )
    .sort((a, b) => byStart(b, a));
  const groups: CompetitionGroup<T>[] = [];
  const mine = coming.filter((c) => mineSet.has(c.slug));
  if (mine.length > 0) groups.push({ kind: "mine", month: null, competitions: mine });
  for (const c of coming.filter((c) => !mineSet.has(c.slug))) {
    const month = c.startsOn.slice(0, 7);
    const last = groups[groups.length - 1];
    if (last?.kind === "month" && last.month === month) last.competitions.push(c);
    else groups.push({ kind: "month", month, competitions: [c] });
  }
  if (past.length > 0) {
    const limit = finished?.limit ?? past.length;
    groups.push({
      kind: "past",
      month: null,
      competitions: past.slice(0, limit),
      hidden: Math.max(0, past.length - limit),
    });
  }
  return groups;
}

/**
 * The competitions of the rankings scope sheet (#661) matching the search: those in progress, then
 * the finished ones, the latest first. The coming ones have no ranking yet and are left out.
 */
export function rankingScopeGroups<T extends Searchable>(
  competitions: T[],
  query: string,
  today: string,
): { live: T[]; past: T[] } {
  const found = searchCompetitions(competitions, query, "all");
  return {
    live: found.filter((c) => c.startsOn <= today && c.endsOn >= today).sort(byStart),
    past: found.filter((c) => c.endsOn < today).sort((a, b) => byStart(b, a)),
  };
}
