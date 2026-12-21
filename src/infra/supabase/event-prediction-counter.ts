import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { EventPredictionCounter } from "@/application/event-prediction-count";

/** The client must carry the admin's session: the SQL function checks who calls it. */
export function createSupabaseEventPredictionCounter(
  client: SupabaseClient,
): EventPredictionCounter {
  return {
    async count(eventId) {
      const { data, error } = await client.rpc("admin_event_prediction_count", {
        p_event: eventId,
      });
      if (error) {
        throw new UseCaseError(error.code === "42501" ? "NOT_ADMIN" : "RESULTS_UNAVAILABLE", {
          cause: error.code,
        });
      }
      return Number(data);
    },
  };
}
