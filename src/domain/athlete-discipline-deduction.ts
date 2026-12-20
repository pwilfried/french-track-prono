/** The most athletes one "take the deduced disciplines" action may touch (#1318). */
export const MAX_DEDUCED_ATHLETES = 200;

/** How many races of an event an athlete has in the race history. */
export type RaceEvidence = { athleteId: string; event: string; races: number };

/** A discipline to add to an athlete without any. */
export type DisciplineProposal = { athleteId: string; discipline: string; isPrimary: boolean };

/**
 * The disciplines of athletes without one, deduced from the events of their race history: an
 * event counts only when it is a discipline name to the letter, the case aside (no fuzzy or
 * partial match). A name that two disciplines share once the case is dropped is not proposed.
 * The most raced discipline is the main one (the first by name on a tie). At most
 * MAX_DEDUCED_ATHLETES athletes, by id.
 */
export function deduceDisciplines(
  evidence: RaceEvidence[],
  disciplineNames: string[],
): DisciplineProposal[] {
  const byLowerName = new Map<string, string | null>();
  for (const name of disciplineNames) {
    const key = name.toLowerCase();
    byLowerName.set(key, byLowerName.has(key) ? null : name);
  }
  const races = new Map<string, Map<string, number>>();
  for (const { athleteId, event, races: count } of evidence) {
    const discipline = byLowerName.get(event.toLowerCase());
    if (!discipline) continue;
    const own = races.get(athleteId) ?? new Map<string, number>();
    own.set(discipline, (own.get(discipline) ?? 0) + count);
    races.set(athleteId, own);
  }
  return [...races.keys()]
    .sort()
    .slice(0, MAX_DEDUCED_ATHLETES)
    .flatMap((athleteId) =>
      [...races.get(athleteId)!]
        .sort(([x, nx], [y, ny]) => ny - nx || x.localeCompare(y))
        .map(([discipline], i) => ({ athleteId, discipline, isPrimary: i === 0 })),
    );
}
