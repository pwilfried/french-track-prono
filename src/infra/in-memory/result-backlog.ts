import type { BacklogEvent, ResultBacklogReader } from "@/application/result-backlog";
import { eventPhase } from "@/domain/countdown";

/** Test double of the ResultBacklogReader port: events added by hand, results marked by id. */
export function createInMemoryResultBacklog(events: BacklogEvent[] = []) {
  const all = [...events];
  const withResult = new Set<string>();
  return {
    add: (event: BacklogEvent) => all.push(event),
    enterResult: (eventId: string) => withResult.add(eventId),
    reader(): ResultBacklogReader {
      return {
        async listWithoutResult(now) {
          return all.filter((e) => eventPhase(now, e.lockAt) === "locked" && !withResult.has(e.id));
        },
      };
    },
  };
}
