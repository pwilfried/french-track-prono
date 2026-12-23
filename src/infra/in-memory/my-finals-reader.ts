import type { MyFinalsReader } from "@/application/personal-bests";
import type { PbFinal } from "@/domain/personal-best";

/** A final of the fake with everyone's points on it, one line per player and source. */
export type InMemoryFinalsWorld = {
  finals: (Omit<PbFinal, "points"> & { round?: "final" | "series" | "semi" | "quarter" })[];
  lines: { userId: string; eventId: string; points: number }[];
};

/**
 * Test double of the MyFinalsReader port. As the Supabase function reads the session,
 * `session(me)` answers `me`'s finals only: a final's lines added up, heats left out.
 */
export function createInMemoryMyFinalsReader(world: InMemoryFinalsWorld) {
  return {
    session(me: string): MyFinalsReader {
      return {
        async read() {
          return world.finals
            .filter((f) => (f.round ?? "final") === "final")
            .flatMap((f) => {
              const mine = world.lines.filter((l) => l.userId === me && l.eventId === f.eventId);
              if (mine.length === 0) return [];
              const { eventId, discipline, family, startsAt, competitionEndsOn, place } = f;
              const points = mine.reduce((sum, l) => sum + l.points, 0);
              return [{ eventId, discipline, family, startsAt, competitionEndsOn, place, points }];
            })
            .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
        },
      };
    },
  };
}
