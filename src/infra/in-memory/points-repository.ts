import type { EventToScore, PointsRepository, ScoreLine } from "@/application/compute-event-points";

/** An event of the fake: a final starting at its lock time unless told otherwise. */
type FakeEvent = EventToScore & { final?: boolean; startsAt?: string };

/**
 * Test double of the PointsRepository port: events to score are given as fixtures; only an admin
 * session writes. One store shared by every session, one session per player.
 */
export function createInMemoryPointsStore(
  events: Record<string, FakeEvent>,
  /** All the events belong to this competition. */
  competitionSlug = "ultimate-championship-2026",
) {
  const scores = new Map<string, ScoreLine[]>();
  return {
    session(options: { isAdmin: boolean }): PointsRepository {
      return {
        async loadEvent(eventId) {
          return events[eventId] ?? null;
        },
        async findEventScores(eventId) {
          return scores.get(eventId) ?? [];
        },
        async progress(slug) {
          if (slug !== competitionSlug) return { withResult: [], scored: [] };
          return {
            withResult: Object.keys(events).filter((id) => events[id]!.results.length > 0),
            scored: [...scores.keys()],
          };
        },
        async competitionEvents(slug) {
          if (slug !== competitionSlug) return [];
          return Object.entries(events).map(([eventId, e]) => ({
            eventId,
            final: e.final ?? true,
            startsAt: e.startsAt ?? e.lockAt,
            withResult: e.results.length > 0,
          }));
        },
        async listMine(userId, slug) {
          if (slug !== competitionSlug) return [];
          return [...scores.entries()].flatMap(([eventId, lines]) =>
            lines.filter((l) => l.userId === userId).map((l) => ({ ...l, eventId })),
          );
        },
        async replaceEventScores(eventId, lines) {
          if (!options.isAdmin) return "not_admin";
          scores.set(
            eventId,
            lines.map((l) => ({ ...l })),
          );
          return "saved";
        },
      };
    },
  };
}
