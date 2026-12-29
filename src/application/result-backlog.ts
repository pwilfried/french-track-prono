import { nextToEnter, placeToEnter } from "@/domain/admin-backlog";
import type { EventStatus, EventSummary } from "@/domain/event";

/** A locked event still waiting for its official result, with its competition (#1208). */
export type BacklogEvent = EventSummary & {
  competitionSlug: string;
  competitionName: string;
  /** Its competition is not published: only an admin reads it. */
  competitionDraft?: boolean;
};

/** An event whose lock is coming (#1292), with the rounds leading to it. */
export type UpcomingEvent = BacklogEvent & {
  /** The rounds to run before it, `direct` when they lead straight to it; empty for a first round. */
  previousRounds: { slug: string; status: EventStatus; direct: boolean }[];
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

/** Before a sheet is sent: « Épreuve 1 sur 2 à saisir » (#1303), null once it is no longer due. */
export function placeOfResultToEnter(ports: Backlog) {
  return {
    async execute(input: {
      now: Date;
      event: { id: string; slug: string; startsAt: string };
    }): Promise<{ place: number; of: number } | null> {
      return placeToEnter(await ports.backlog.listWithoutResult(input.now), input.event);
    },
  };
}
