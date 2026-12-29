import type { PerformanceRepository, PlaceScoring } from "@/application/enter-performances";
import type { Performance } from "@/domain/performance";
import type { KnownRecord } from "@/domain/record-gap";

/** What the fake needs to know about the events: their day and start lists (athlete ids). */
export type PerformanceEventFixture = { id: string; day: string; athleteIds: string[] };

const NO_GAME: PlaceScoring = { individualFinal: true, express: false, nationalTeam: false };

/**
 * Test double of the PerformanceRepository port, with the rules of the database: everybody reads
 * the performances, only an admin writes them (athletes of the start list only) and reads who is
 * lined up. One store shared by every session.
 */
export function createInMemoryPerformanceStore(events: PerformanceEventFixture[]) {
  const stored = new Map<string, Performance[]>();
  const linedUp = new Map<string, string[]>();
  const finished = new Map<string, number>();
  const known: KnownRecord[] = [];
  const scoring = new Map<string, PlaceScoring>();
  const copy = (line: Performance): Performance => ({ ...line, records: [...line.records] });
  return {
    /** Lines athletes of an event up in a Manager league (only those of its start list count). */
    lineUp(eventId: string, athleteIds: string[]) {
      linedUp.set(eventId, athleteIds);
    },
    /** Ends Manager seasons played on the event's competition. */
    endSeasons(eventId: string, count: number) {
      finished.set(eventId, count);
    },
    /** Says which published games play an event, or that it is a heat; none on a final otherwise. */
    score(eventId: string, change: Partial<PlaceScoring>) {
      scoring.set(eventId, { ...(scoring.get(eventId) ?? NO_GAME), ...change });
    },
    /** Gives an athlete a PB or an SB, from elsewhere than the sheets. */
    know(record: KnownRecord) {
      known.push(record);
    },
    session(options: { isAdmin: boolean }): PerformanceRepository {
      return {
        async find(eventId) {
          return (stored.get(eventId) ?? []).map(copy);
        },
        async linedUp(eventId) {
          if (!options.isAdmin) return "not_admin";
          const event = events.find((e) => e.id === eventId);
          return (linedUp.get(eventId) ?? []).filter((id) => event?.athleteIds.includes(id));
        },
        async finishedSeasons(eventId) {
          return options.isAdmin ? (finished.get(eventId) ?? 0) : "not_admin";
        },
        async placeScoring(eventId) {
          return { ...(scoring.get(eventId) ?? NO_GAME) };
        },
        async knownRecords(eventId) {
          const event = events.find((e) => e.id === eventId);
          if (!event) throw new Error(`unknown event ${eventId}`);
          return {
            day: event.day,
            records: known.filter((r) => event.athleteIds.includes(r.athleteId)),
          };
        },
        async replace(eventId, lines) {
          if (!options.isAdmin) return "not_admin";
          const event = events.find((e) => e.id === eventId);
          if (!event) throw new Error(`unknown event ${eventId}`);
          if (!lines.every((l) => event.athleteIds.includes(l.athleteId))) {
            return "athlete_not_in_event";
          }
          stored.set(eventId, lines.map(copy));
          return "saved";
        },
      };
    },
  };
}
