import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { BacklogEvent, ResultBacklogReader } from "@/application/result-backlog";
import { compareRounds, roundsBefore } from "@/domain/rounds";

import { CANCELLATION_COLUMNS, toCancellation, type CancellationRow } from "./cancellation-row";
import { LAP_COLUMNS, toLap, type LapRow, type RaceEvent } from "./lap-row";
import { readAll } from "./read-all";

type Row = CancellationRow & LapRow & {
  lock_at: string;
  is_featured: boolean;
  competitions: { slug: string; name: string; is_draft: boolean };
};

const COLUMNS =
  `${LAP_COLUMNS}, lock_at, is_featured, ${CANCELLATION_COLUMNS}, competitions!inner(slug, name, is_draft)` as const;

const toEvent = (row: Row): BacklogEvent => ({
  id: row.id,
  slug: row.slug,
  discipline: row.discipline,
  gender: row.gender,
  startsAt: new Date(row.starts_at).toISOString(),
  lockAt: new Date(row.lock_at).toISOString(),
  isFeatured: row.is_featured,
  status: row.status,
  round: row.round,
  cancellation: toCancellation(row),
  competitionSlug: row.competitions.slug,
  competitionName: row.competitions.name,
  competitionDraft: row.competitions.is_draft,
});

/**
 * Events are public: any client reads them. An event with an official result is « finished »
 * (trigger `results_sync_event_status`), a cancelled one too (#2302), so one read over every competition is enough.
 */
export function createSupabaseResultBacklog(client: SupabaseClient): ResultBacklogReader {
  return {
    async listWithoutResult(now) {
      const { data, error } = await readAll<Row>((from, to) =>
        client
          .from("events")
          .select(COLUMNS)
          .lte("lock_at", now.toISOString())
          .neq("status", "finished")
          .order("id")
          .range(from, to)
          .returns<Row[]>(),
      );
      if (error) throw new UseCaseError("EVENTS_UNAVAILABLE");
      return data.map(toEvent);
    },
    async listLockingBetween(from, to) {
      const events = await readAll<Row>((first, last) =>
        client
          .from("events")
          .select(COLUMNS)
          .gt("lock_at", from.toISOString())
          .lte("lock_at", to.toISOString())
          .order("lock_at")
          .order("id")
          .range(first, last)
          .returns<Row[]>(),
      );
      if (events.error) throw new UseCaseError("EVENTS_UNAVAILABLE");
      // Rows inserted while the pages are read can shift one onto the next page: keep each event once.
      const seen = new Set<string>();
      events.data = events.data.filter((e) => !seen.has(e.id) && seen.add(e.id));
      if (events.data.length === 0) return [];
      // Every round of these competitions: a final waits for those of its race, however far back.
      const competitions = [...new Set(events.data.map((e) => e.competition_id))];
      const rounds: RaceEvent[] = [];
      // Ids in chunks, short URLs.
      for (let i = 0; i < competitions.length; i += 100) {
        const chunk = await readAll<LapRow>((first, last) =>
          client
            .from("events")
            .select(LAP_COLUMNS)
            .in("competition_id", competitions.slice(i, i + 100))
            .neq("round", "final")
            .order("id")
            .range(first, last)
            .returns<LapRow[]>(),
        );
        if (chunk.error) throw new UseCaseError("EVENTS_UNAVAILABLE");
        rounds.push(...chunk.data.map(toLap));
      }
      rounds.sort((a, b) => compareRounds(a.round, b.round) || a.slug.localeCompare(b.slug));
      return events.data.map((row) => ({
        ...toEvent(row),
        previousRounds: roundsBefore(toLap(row), rounds).map((r) => ({
          slug: r.slug,
          status: r.status,
          direct: r.direct,
        })),
      }));
    },
  };
}
