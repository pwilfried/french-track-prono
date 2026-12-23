import type { StartListImportRepository } from "@/application/import-start-list";
import type {
  Candidate,
  StartListEntry,
  StartListOutcome,
  StartListRepository,
} from "@/application/set-start-list";
import type { EventGender } from "@/domain/event";

import { isValidNewAthlete, MAX_NEW_ATHLETES, nameKey } from "./new-athlete";

/** An athlete the fake knows: gender and disciplines (the first is the main one). */
export type StartListAthleteFixture = Omit<Candidate, "fit" | "entered"> & {
  gender: EventGender;
  disciplines?: string[];
};

/**
 * Test double of the StartListRepository port, with the rules of the database: only an admin
 * writes, and an athlete marked as in use (predicted, or in the result) cannot be removed. An
 * import creates its athletes with the checks of admin_create_athletes and saves the start list
 * in one go, or changes nothing. One store shared by every session.
 */
export function createInMemoryStartListStore(fixtures: StartListAthleteFixture[]) {
  const athletes = [...fixtures];
  const stored = new Map<string, StartListEntry[]>();
  const inUse = new Map<string, string[]>();
  const entered = new Map<string, string[]>();
  const rounds = new Map<string, { next: string; ranked: { athleteId: string; rank: number }[] }>();
  const genders = new Map<string, EventGender>();
  /** Whether these entries would remove an athlete in use from the start list. */
  const dropsInUse = (eventId: string, entries: StartListEntry[]) => {
    const kept = entries.map((e) => e.athleteId);
    return (inUse.get(eventId) ?? []).some((id) => !kept.includes(id));
  };
  const replace = (eventId: string, entries: StartListEntry[]): StartListOutcome => {
    if (dropsInUse(eventId, entries)) return "athlete_in_use";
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
    /** Marks athletes of an event as predicted or ranked, so they cannot leave its start list. */
    markInUse(eventId: string, athleteIds: string[]) {
      inUse.set(eventId, athleteIds);
    },
    session(options: { isAdmin: boolean }): StartListRepository & StartListImportRepository {
      return {
        async candidates(gender, discipline, eventId) {
          const only = entered.get(eventId) ?? [];
          return athletes
            .filter((a) => a.gender === gender)
            .map(({ athleteId, name, countryCode, disciplines = [] }) => ({
              athleteId,
              name,
              countryCode,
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
            .filter((r) => r.rank <= top && !list.some((e) => e.athleteId === r.athleteId))
            .map((r) => ({ athleteId: r.athleteId, seasonBest: null }));
          stored.set(round.next, [...list, ...joining]);
          return joining.length;
        },
        async replace(eventId, entries) {
          if (!options.isAdmin) return "not_admin";
          return replace(eventId, entries);
        },
        async importList(eventId, lines, created) {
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
          for (const a of created) {
            if ([...athletes, ...staged].some((o) => nameKey(o.name) === nameKey(a.name))) {
              return "duplicate";
            }
            const athleteId = `athlete-new-${athletes.length + staged.length + 1}`;
            staged.push({
              athleteId,
              name: a.name,
              countryCode: a.countryCode,
              gender: genders.get(eventId) ?? "F",
            });
            ids.set(a.index, athleteId);
          }
          const entries: StartListEntry[] = [];
          for (const line of lines) {
            const athleteId = "newIndex" in line ? ids.get(line.newIndex) : line.athleteId;
            if (!athleteId) return "invalid";
            entries.push({ athleteId, seasonBest: line.seasonBest });
          }
          if (dropsInUse(eventId, entries)) return "athlete_in_use";
          athletes.push(...staged);
          return replace(eventId, entries);
        },
      };
    },
  };
}
