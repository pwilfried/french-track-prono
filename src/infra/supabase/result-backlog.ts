import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { ResultBacklogReader } from "@/application/result-backlog";
import type { EventGender, EventStatus } from "@/domain/event";
import type { Round } from "@/domain/rounds";

import { readAll } from "./read-all";

type Row = {
  id: string;
  slug: string;
  discipline: string;
  gender: EventGender;
  starts_at: string;
  lock_at: string;
  is_featured: boolean;
  status: EventStatus;
  round: Round;
  competitions: { slug: string; name: string };
};

/**
 * Events are public: any client reads them. An event with an official result is « finished »
 * (trigger `results_sync_event_status`), so one read over every competition is enough.
 */
export function createSupabaseResultBacklog(client: SupabaseClient): ResultBacklogReader {
  return {
    async listWithoutResult(now) {
      const { data, error } = await readAll<Row>((from, to) =>
        client
          .from("events")
          .select(
            "id, slug, discipline, gender, starts_at, lock_at, is_featured, status, round, competitions!inner(slug, name)",
          )
          .lte("lock_at", now.toISOString())
          .neq("status", "finished")
          .order("id")
          .range(from, to)
          .returns<Row[]>(),
      );
      if (error) throw new UseCaseError("EVENTS_UNAVAILABLE");
      return data.map((row) => ({
        id: row.id,
        slug: row.slug,
        discipline: row.discipline,
        gender: row.gender,
        startsAt: new Date(row.starts_at).toISOString(),
        lockAt: new Date(row.lock_at).toISOString(),
        isFeatured: row.is_featured,
        status: row.status,
        round: row.round,
        competitionSlug: row.competitions.slug,
        competitionName: row.competitions.name,
      }));
    },
  };
}
