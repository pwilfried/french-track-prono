import { byEvening, nextToEnter, type Evening } from "@/domain/admin-backlog";
import type { EventStatus, EventSummary } from "@/domain/event";

/** A locked event still waiting for its official result, with its competition (#1208). */
export type BacklogEvent = EventSummary & { competitionSlug: string; competitionName: string };

/** An event whose lock is coming (#1292), with the rounds leading to it. */
export type UpcomingEvent = BacklogEvent & {
  /** Heats, quarters, semi-finals leading to it; empty for a first round. */
  previousRounds: { slug: string; status: EventStatus }[];
};

/**
 * Port: the back-office's reads across every competition, in one read each: the results left to
 * enter (#1208) and the locks coming (#1292). Real adapter = Supabase (an event with a result is
 * « finished »), fake = in memory.
 */
export interface ResultBacklogReader {
  /** Every event of every competition locked at `now` and still without an official result. */
  listWithoutResult(now: Date): Promise<BacklogEvent[]>;
  /** Every event of every competition whose lock falls after `from`, until `to` included. */
  listLockingBetween(from: Date, to: Date): Promise<UpcomingEvent[]>;
}

type Backlog = { backlog: Pick<ResultBacklogReader, "listWithoutResult"> };

/** The results left to enter, by evening, the oldest first. */
export function listResultBacklog(ports: Backlog) {
  return {
    async execute(input: { now: Date }): Promise<Evening<BacklogEvent>[]> {
      return byEvening(await ports.backlog.listWithoutResult(input.now));
    },
  };
}

/** After a results sheet is saved: the next event to enter, null when all is entered. */
export function nextResultToEnter(ports: Backlog) {
  return {
    async execute(input: {
      now: Date;
      saved: { id: string; slug: string; startsAt: string; competitionSlug?: string };
    }): Promise<BacklogEvent | null> {
      return nextToEnter(await ports.backlog.listWithoutResult(input.now), input.saved);
    },
  };
}
