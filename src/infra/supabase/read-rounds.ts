import type { SupabaseClient } from "@supabase/supabase-js";

import { LAP_COLUMNS, toLap, type LapRow, type RaceEvent } from "./lap-row";
import { readAll } from "./read-all";

/**
 * Every round but the finals of these competitions: a final waits for those of its race, however
 * far back (`roundsBefore`). Null when they cannot be read.
 */
export async function readRounds(
  client: SupabaseClient,
  competitionIds: string[],
): Promise<RaceEvent[] | null> {
  const competitions = [...new Set(competitionIds)];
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
    if (chunk.error) return null;
    rounds.push(...chunk.data.map(toLap));
  }
  return rounds;
}
