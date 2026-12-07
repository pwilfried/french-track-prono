import type { SupabaseClient } from "@supabase/supabase-js";

import type { Readiness, ReadinessReader } from "@/application/competition-readiness";
import { UseCaseError } from "@/application/errors";

import { readAll } from "./read-all";

const fail = (): never => {
  throw new UseCaseError("EVENTS_UNAVAILABLE");
};

/** Event ids per `in` read: keeps the URL short. */
const CHUNK = 100;

/** Start lists and odds are public: any client reads them. */
export function createSupabaseReadinessReader(client: SupabaseClient): ReadinessReader {
  // The events of `ids` with at least one row in `table`, every row read (an answer stops at
  // `max_rows`).
  const withRows = async (table: "entries" | "event_odds", ids: string[]) => {
    const found = new Set<string>();
    for (let i = 0; i < ids.length; i += CHUNK) {
      const { data, error } = await readAll<{ event_id: string }>((from, to) =>
        client
          .from(table)
          .select("event_id")
          .in("event_id", ids.slice(i, i + CHUNK))
          .order("event_id")
          .order("athlete_id", { nullsFirst: true })
          .range(from, to)
          .returns<{ event_id: string }[]>(),
      );
      if (error) fail();
      for (const row of data!) found.add(row.event_id);
    }
    return [...found];
  };

  const readinessOf = async (eventIds: string[]): Promise<Readiness> => {
    const ids = [...new Set(eventIds)];
    if (ids.length === 0) return { withStartList: [], withOdds: [] };
    const [withStartList, withOdds] = await Promise.all([
      withRows("entries", ids),
      withRows("event_odds", ids),
    ]);
    return { withStartList, withOdds };
  };

  return {
    async readiness(competitionSlug) {
      const events = await client
        .from("events")
        .select("id, competitions!inner(slug)")
        .eq("competitions.slug", competitionSlug)
        .returns<{ id: string }[]>();
      if (events.error) fail();
      return readinessOf(events.data!.map((e) => e.id));
    },
    readinessOf,
  };
}
