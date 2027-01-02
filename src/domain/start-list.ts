import { parseMark, type MarkUnit } from "./discipline";

/**
 * The most athletes a start list holds, entered by hand, pasted or read in a program PDF (#3354):
 * the limit of admin_import_program for a final (a marathon).
 */
export const MAX_START_LIST = 200;

/** Lower case, without accents: "Josée" and "JOSEE" compare equal. */
function normalized(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * The athletes whose name matches the query, ignoring case and accents. A name with a word that
 * starts with the query comes first, then names that only contain it; each group keeps the order
 * of the list. Without a query, the whole list.
 */
export function searchAthletes<T extends { name: string }>(athletes: T[], query: string): T[] {
  const q = normalized(query.trim());
  if (!q) return athletes;
  const startsWord = (name: string) => name.split(/[\s'-]+/).some((word) => word.startsWith(q));
  const names = athletes.map((athlete) => ({ athlete, name: normalized(athlete.name) }));
  return [
    ...names.filter((n) => startsWord(n.name)),
    ...names.filter((n) => !startsWord(n.name) && n.name.includes(q)),
  ].map((n) => n.athlete);
}

/** Filters of the back-office athlete list; an empty filter keeps everyone. */
export type AthleteFilter = { discipline?: string; gender?: "F" | "M" | "X"; country?: string };

/** The athletes that match every filter given (discipline, sex, country). */
export function filterAthletes<
  T extends { gender: string; countryCode: string; disciplines: string[] },
>(athletes: T[], filter: AthleteFilter): T[] {
  const country = filter.country?.trim().toUpperCase();
  return athletes.filter(
    (a) =>
      (!filter.discipline || a.disciplines.includes(filter.discipline)) &&
      (!filter.gender || a.gender === filter.gender) &&
      (!country || a.countryCode.trim().toUpperCase() === country),
  );
}

/** One to MAX_START_LIST athletes, all different. */
export function isValidStartList(entries: { athleteId: string }[]): boolean {
  const ids = entries.map((e) => e.athleteId);
  return (
    ids.length >= 1 &&
    ids.length <= MAX_START_LIST &&
    ids.every((id) => id.trim() !== "") &&
    new Set(ids).size === ids.length
  );
}

/** How an athlete relates to the discipline of an event. */
export type DisciplineFit = "primary" | "discipline" | "other";

const FIT_ORDER: DisciplineFit[] = ["primary", "discipline", "other"];

/**
 * The athletes whose main discipline it is first, then those who also run it, then everybody
 * else; by name within each group.
 */
export function sortByDiscipline<T extends { name: string; fit: DisciplineFit }>(
  athletes: T[],
): T[] {
  return [...athletes].sort(
    (a, b) => FIT_ORDER.indexOf(a.fit) - FIT_ORDER.indexOf(b.fit) || a.name.localeCompare(b.name),
  );
}

/**
 * A start list as it is shown (#939): best season mark first (lowest time, longest distance,
 * most points), athletes without a readable mark last, in their listed order. Unknown unit: the
 * listed order. Returns a new list.
 */
export function sortStartList<T extends { seasonBest: string | null }>(
  entries: readonly T[],
  unit: MarkUnit | undefined,
): T[] {
  if (!unit) return [...entries];
  const sign = unit === "time" ? 1 : -1;
  const value = (e: T) => (e.seasonBest === null ? null : parseMark(e.seasonBest, unit));
  return entries
    .map((entry, index) => ({ entry, index, mark: value(entry) }))
    .sort((a, b) => {
      if (a.mark === null || b.mark === null) {
        if (a.mark !== b.mark) return a.mark === null ? 1 : -1;
        return a.index - b.index;
      }
      return sign * (a.mark - b.mark) || a.index - b.index;
    })
    .map(({ entry }) => entry);
}

/**
 * What the start list form offers (#1812). Without a query: the entered athletes who run the
 * discipline (#326), or every runner of the discipline when none of the entered ones does. With a
 * query: any athlete of the sex whose name matches, entered or not, with or without the
 * discipline; runners who are entered come first, then runners, then the entered, then the rest.
 */
export function startListSuggestions<
  T extends { name: string; fit: DisciplineFit; entered: boolean },
>(candidates: T[], query: string): T[] {
  if (query.trim() === "") {
    const runners = candidates.filter((c) => c.fit !== "other");
    const enteredRunners = runners.filter((c) => c.entered);
    return enteredRunners.length > 0 ? enteredRunners : runners;
  }
  const tier = (c: T) => (c.fit !== "other" ? 0 : 2) + (c.entered ? 0 : 1);
  const found = searchAthletes(candidates, query);
  return found
    .map((c, index) => ({ c, index }))
    .sort((a, b) => tier(a.c) - tier(b.c) || a.index - b.index)
    .map(({ c }) => c);
}
