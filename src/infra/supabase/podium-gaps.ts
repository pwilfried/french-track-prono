import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { GapReason, PodiumGap } from "@/domain/podium-gap";

type Row = { event_id: string; athlete_id: string; name: string; reason: GapReason };

/** The holes in the podiums of the session's player (#3050): the database knows no other. */
export async function readPodiumGaps(client: SupabaseClient): Promise<PodiumGap[]> {
  const { data, error } = await client.rpc("my_podium_gaps").overrideTypes<Row[]>();
  if (error) throw new UseCaseError("PREDICTION_UNAVAILABLE");
  return (data as Row[]).map((row) => ({
    eventId: row.event_id,
    athleteId: row.athlete_id,
    name: row.name,
    reason: row.reason,
  }));
}
