import type { StartListImportRepository } from "@/application/import-start-list";
import type {
  Candidate,
  StartListEntry,
  StartListOutcome,
  StartListRepository,
} from "@/application/set-start-list";
import type { EventGender } from "@/domain/event";
import { isSameAthlete } from "@/domain/same-athlete";

import { isValidNewAthlete, isValidSpelling, keepSpelling, MAX_NEW_ATHLETES } from "./new-athlete";

/** An athlete the fake knows: gender and disciplines (the first is the main one). */
export type StartListAthleteFixture = Omit<Candidate, "fit" | "entered"> & {
  gender: EventGender;
  disciplines?: string[];
};

/**
 * Test double of the StartListRepository port, with the rules of the database: only an admin
 * writes, an athlete marked as in use (in the result, or predicted once locked) cannot be removed,
 * and one players picked leaves only when confirmed (#3049). An import creates its athletes with the checks of admin_create_athletes and saves the start list
 * in one go, or changes nothing. One store shared by every session.
 */
export function createInMemoryStartListStore(fixtures: StartListAthleteFixture[]) {
  const athletes = [...fixtures];
  const stored = new Map<string, StartListEntry[]>();
  const inUse = new Map<string, string[]>();
  const picked = new Map<string, Map<string, number>>();
  const entered = new Map<string, string[]>();
  const rounds = new Map<string, { next: string; ranked: { athleteId: string; rank: number }[] }>();
  /** Who left the start list of an event a round leads to: qualifying again skips them (#3169). */
  const withdrawn = new Map<string, Set<string>>();
  const genders = new Map<string, EventGender>();
  /** The athletes of the start list named on a podium. */
  const picksOf = (eventId: string) => {
    const list = stored.get(eventId) ?? [];
    return [...(picked.get(eventId) ?? [])].filter(([id]) => list.some((e) => e.athleteId === id));
  };
  /** Why these entries would be refused, null when they are not. */
  const refusal = (eventId: string, entries: StartListEntry[], confirmed: string[]) => {
    const leaves = (id: string) => !entries.some((e) => e.athleteId === id);
    if ((inUse.get(eventId) ?? []).some(leaves)) return "athlete_in_use" as const;
    return picksOf(eventId).some(([id]) => leaves(id) && !confirmed.includes(id))
      ? ("to_confirm" as const)
      : null;
  };
  const replace = (
    eventId: string,
    entries: StartListEntry[],
    confirmed: string[],
  ): StartListOutcome => {
    const refused = refusal(eventId, entries, confirmed);
    if (refused) return refused;
    if ([...rounds.values()].some((r) => r.next === eventId)) {
      const gone = withdrawn.get(eventId) ?? new Set<string>();
      for (const e of stored.get(eventId) ?? []) gone.add(e.athleteId);
      for (const e of entries) gone.delete(e.athleteId);
      withdrawn.set(eventId, gone);
    }
    stored.set(
      eventId,
      entries.map((e) => ({ ...e })),
    );
    return "saved";
  };
  return {
    /** The gender of an event: the athletes its import creates take it ("F" when not set). */
    setGender(eventId: string, gender: EventGender) {
      genders.set(eventId, gender);
    },
    /** Every athlete the store knows, the created ones included. */
    athletes() {
      return athletes.map((a) => ({ ...a }));
    },
    /** Declares that a round leads to `next`, with its result. */
    setRound(eventId: string, next: string, ranked: { athleteId: string; rank: number }[]) {
      rounds.set(eventId, { next, ranked });
    },
    /** Enters athletes in the competition of an event: they are flagged as entered in the candidates. */
    enter(eventId: string, athleteIds: string[]) {
      entered.set(eventId, athleteIds);
    },
    /** Declares that `players` players named an athlete on their podium of an open event. */
    pick(eventId: string, athleteId: string, players: number) {
      picked.set(eventId, new Map(picked.get(eventId)).set(athleteId, players));
    },
    /** Marks athletes of an event as ranked, so they cannot leave its start list. */
    markInUse(eventId: string, athleteIds: string[]) {
      inUse.set(eventId, athleteIds);
    },
    session(options: { isAdmin: boolean }): StartListRepository & StartListImportRepository {
      return {
        async candidates(gender, discipline, eventId) {
          const only = entered.get(eventId) ?? [];
          return athletes
            .filter((a) => a.gender === gender)
            .map(({ athleteId, name, countryCode, variants, disciplines = [] }) => ({
              athleteId,
              name,
              countryCode,
              ...(variants && { variants: [...variants] }),
              fit:
                disciplines[0] === discipline
                  ? ("primary" as const)
                  : disciplines.includes(discipline)
                    ? ("discipline" as const)
                    : ("other" as const),
              entered: only.includes(athleteId),
            }));
        },
        async find(eventId) {
          return (stored.get(eventId) ?? []).map((e) => ({ ...e }));
        },
        async promote(eventId, top) {
          if (!options.isAdmin) return "not_admin";
          const round = rounds.get(eventId);
          if (!round) return "no_next_round";
          const list = stored.get(round.next) ?? [];
          const joining = round.ranked
            .filter(
              (r) =>
                r.rank <= top &&
                !list.some((e) => e.athleteId === r.athleteId) &&
                !withdrawn.get(round.next)?.has(r.athleteId),
            )
            .map((r) => ({ athleteId: r.athleteId, seasonBest: null }));
          stored.set(round.next, [...list, ...joining]);
          return joining.length;
        },
        async replace(eventId, entries, confirmed) {
          if (!options.isAdmin) return "not_admin";
          return replace(eventId, entries, confirmed);
        },
        async picks(eventId) {
          if (!options.isAdmin) return [];
          return picksOf(eventId)
            .map(([athleteId, players]) => ({
              athleteId,
              name: athletes.find((a) => a.athleteId === athleteId)?.name ?? "",
              players,
            }))
            .sort((a, b) => b.players - a.players || a.name.localeCompare(b.name));
        },
        async importList(eventId, lines, created, confirmed) {
          if (!options.isAdmin) return "not_admin";
          const indexes = lines.flatMap((l) => ("newIndex" in l ? [l.newIndex] : []));
          if (
            new Set(indexes).size !== created.length ||
            created.length > MAX_NEW_ATHLETES ||
            created.some((a) => !isValidNewAthlete(a))
          ) {
            return "invalid";
          }
          // Everything is staged first: a refusal anywhere keeps nothing.
          const staged: StartListAthleteFixture[] = [];
          const ids = new Map<number, string>();
          const gender = genders.get(eventId) ?? "F";
          for (const a of created) {
            if ([...athletes, ...staged].some((o) => isSameAthlete(o, { ...a, gender }))) {
              return "duplicate";
            }
            const athleteId = `athlete-new-${athletes.length + staged.length + 1}`;
            staged.push({
              athleteId,
              name: a.name,
              countryCode: a.countryCode,
              gender,
            });
            ids.set(a.index, athleteId);
          }
          const entries: StartListEntry[] = [];
          const spellings: { athleteId: string; name: string }[] = [];
          for (const line of lines) {
            const athleteId = "newIndex" in line ? ids.get(line.newIndex) : line.athleteId;
            if (!athleteId) return "invalid";
            entries.push({ athleteId, seasonBest: line.seasonBest });
            if ("variant" in line && line.variant !== undefined) {
              if (!isValidSpelling(line.variant)) return "invalid";
              spellings.push({ athleteId, name: line.variant });
            }
          }
          const refused = refusal(eventId, entries, confirmed);
          if (refused) return refused;
          athletes.push(...staged);
          for (const s of spellings) keepSpelling(athletes, s.athleteId, s.name);
          return replace(eventId, entries, confirmed);
        },
      };
    },
  };
}
