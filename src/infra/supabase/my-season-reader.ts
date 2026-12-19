import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { MySeasonData, MySeasonReader } from "@/application/my-season-data";

const iso = (date: string) => new Date(date).toISOString();

/**
 * The season of the profile in one call, whatever the number of competitions (#1853). The client
 * must carry the player's session: `my_season` reads the caller's own data (auth.uid()), so the
 * id given is the session's and is not sent.
 */
export function createSupabaseMySeasonReader(client: SupabaseClient): MySeasonReader {
  return {
    async read(_userId, competitionSlugs) {
      const { data, error } = await client.rpc("my_season", { p_competitions: competitionSlugs });
      if (error || !data) throw new UseCaseError("RANKING_UNAVAILABLE");
      const season = data as MySeasonData;
      // Postgres writes its timestamps with an offset: the app compares them as ISO 8601 UTC.
      return {
        ...season,
        lines: season.lines.map((l) => ({ ...l, eventStartsAt: iso(l.eventStartsAt) })),
        computedEvents: season.computedEvents.map((e) => ({ ...e, startsAt: iso(e.startsAt) })),
        finals: season.finals.map((f) => ({ ...f, startsAt: iso(f.startsAt) })),
      };
    },
  };
}
