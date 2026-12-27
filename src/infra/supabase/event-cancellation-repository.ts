import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  CancellationEffects,
  EventCancellationRepository,
  RestEffects,
} from "@/application/cancel-event";
import { UseCaseError } from "@/application/errors";

/**
 * FT004 unknown, FT061 the event has a result, FT139 already cancelled, 22023 not a final or a
 * reason refused (see the cancel_event migration, #2302).
 */
const REFUSED = {
  "42501": "not_admin",
  FT004: "unknown",
  FT061: "has_result",
  FT139: "already",
  "22023": "invalid",
} as const;

/** The client carries the admin's session: the database checks the second factor. */
export function createSupabaseEventCancellationRepository(
  client: SupabaseClient,
): EventCancellationRepository {
  const refusedBy = (error: { code?: string }) => {
    const outcome = REFUSED[error.code as keyof typeof REFUSED];
    if (!outcome) throw new UseCaseError("EVENTS_UNAVAILABLE");
    return outcome;
  };
  return {
    async effects(eventId) {
      const { data, error } = await client
        .rpc("admin_event_cancellation", { p_event: eventId })
        .maybeSingle<CancellationEffects>();
      if (error?.code === "42501") return "not_admin";
      if (error) throw new UseCaseError("EVENTS_UNAVAILABLE");
      return data ?? "unknown";
    },
    async cancel(eventSlug, { reason, note }) {
      const { error } = await client.rpc("admin_cancel_event", {
        p_slug: eventSlug,
        p_reason: reason,
        p_note: note,
      });
      return error ? refusedBy(error) : "cancelled";
    },
    async restore(eventSlug) {
      const { error } = await client.rpc("admin_restore_event", { p_slug: eventSlug });
      if (!error) return "restored";
      const outcome = refusedBy(error);
      if (outcome === "not_admin" || outcome === "unknown") return outcome;
      throw new UseCaseError("EVENTS_UNAVAILABLE");
    },
    async restEffects(competitionSlug) {
      const { data, error } = await client
        .rpc("admin_competition_cancellation", { p_slug: competitionSlug })
        .maybeSingle<RestEffects>();
      if (error?.code === "42501") return "not_admin";
      if (error) throw new UseCaseError("EVENTS_UNAVAILABLE");
      return data ?? "unknown";
    },
    async cancelRest(competitionSlug, { reason, note }) {
      const { data, error } = await client.rpc("admin_cancel_competition_rest", {
        p_slug: competitionSlug,
        p_reason: reason,
        p_note: note,
      });
      if (!error) return data as number;
      const outcome = refusedBy(error);
      if (outcome === "has_result" || outcome === "already") {
        throw new UseCaseError("EVENTS_UNAVAILABLE");
      }
      return outcome;
    },
  };
}
