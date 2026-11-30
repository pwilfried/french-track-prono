import { byEvening, nextToEnter, type Evening } from "@/domain/admin-backlog";
import type { EventSummary } from "@/domain/event";

/** A locked event still waiting for its official result, with its competition (#1208). */
export type BacklogEvent = EventSummary & { competitionSlug: string; competitionName: string };

/**
 * Port: the results left to enter, across every competition, in one read (#1208). Real adapter =
 * Supabase (an event with a result is « finished »), fake = in memory.
 */
export interface ResultBacklogReader {
  /** Every event of every competition locked at `now` and still without an official result. */
  listWithoutResult(now: Date): Promise<BacklogEvent[]>;
}

/** The results left to enter, by evening, the oldest first. */
export function listResultBacklog(ports: { backlog: ResultBacklogReader }) {
  return {
    async execute(input: { now: Date }): Promise<Evening<BacklogEvent>[]> {
      return byEvening(await ports.backlog.listWithoutResult(input.now));
    },
  };
}

/** After a results sheet is saved: the next event to enter, null when all is entered. */
export function nextResultToEnter(ports: { backlog: ResultBacklogReader }) {
  return {
    async execute(input: {
      now: Date;
      saved: { id: string; slug: string; startsAt: string; competitionSlug?: string };
    }): Promise<BacklogEvent | null> {
      return nextToEnter(await ports.backlog.listWithoutResult(input.now), input.saved);
    },
  };
}
