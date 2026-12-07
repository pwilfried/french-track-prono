import type {
  BacklogEvent,
  ResultBacklogReader,
  UpcomingEvent,
} from "@/application/result-backlog";
import { eventPhase } from "@/domain/countdown";

/**
 * Test double of the ResultBacklogReader port: events added by hand (a round with the event it
 * leads to), results marked by id.
 */
export function createInMemoryResultBacklog(events: BacklogEvent[] = []) {
  const all = [...events];
  const parents = new Map<string, string>();
  const withResult = new Set<string>();
  const statusOf = (e: BacklogEvent) => (withResult.has(e.id) ? "finished" : e.status);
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
              previousRounds: all
                .filter((r) => parents.get(r.id) === e.id)
                .map((r) => ({ slug: r.slug, status: statusOf(r) })),
            }));
        },
      };
    },
  };
}
