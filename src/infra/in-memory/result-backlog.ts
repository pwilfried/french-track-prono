import type {
  BacklogEvent,
  ResultBacklogReader,
  UpcomingEvent,
} from "@/application/result-backlog";
import { eventPhase } from "@/domain/countdown";
import { roundsBefore, type Lap } from "@/domain/rounds";

/**
 * Test double of the ResultBacklogReader port: events added by hand (a round with the event it
 * leads to), results marked by id.
 */
export function createInMemoryResultBacklog(events: BacklogEvent[] = []) {
  const all = [...events];
  const parents = new Map<string, string>();
  const withResult = new Set<string>();
  const statusOf = (e: BacklogEvent) => (withResult.has(e.id) ? "finished" : e.status);
  const lapOf = (e: BacklogEvent): BacklogEvent & Lap => ({
    ...e,
    competitionId: e.competitionSlug,
    parentId: parents.get(e.id) ?? null,
  });
  return {
    add: (event: BacklogEvent, parentId?: string) => {
      all.push(event);
      if (parentId) parents.set(event.id, parentId);
    },
    enterResult: (eventId: string) => withResult.add(eventId),
    reader(): ResultBacklogReader {
      return {
        async listWithoutResult(now) {
          return all.filter((e) => eventPhase(now, e.lockAt) === "locked" && !withResult.has(e.id));
        },
        async listLockingBetween(from, to) {
          return all
            .filter(
              (e) => Date.parse(e.lockAt) > from.getTime() && Date.parse(e.lockAt) <= to.getTime(),
            )
            .map((e): UpcomingEvent => ({
              ...e,
              status: statusOf(e),
              previousRounds: roundsBefore(lapOf(e), all.map(lapOf)).map((r) => ({
                slug: r.slug,
                status: statusOf(r),
                direct: r.direct,
              })),
            }));
        },
      };
    },
  };
}
