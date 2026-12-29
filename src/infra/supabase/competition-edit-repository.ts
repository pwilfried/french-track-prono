import type { SupabaseClient } from "@supabase/supabase-js";

import type { CompetitionEditRepository } from "@/application/edit-competition";
import { UseCaseError } from "@/application/errors";
import { nextRounds } from "@/domain/rounds";

import { LAP_COLUMNS, toLap, type LapRow } from "./lap-row";

type Outcome = "saved" | "not_admin" | "unknown" | "has_predictions" | "has_result";

/**
 * 42501 not admin, FT004 unknown, FT008 already predicted (see the edit_competitions migration),
 * FT061 a lock after now on an event with a result (event_edit_keeps_lock, #1207), FT074 a locked
 * event changed without a reason (event_settings_locked, #1302), FT100 an event of a published Manager
 * express evening before its lock (express_evening_keeps_its_rows, #2410).
 */
function outcomeOf(error: { code?: string } | null): Outcome {
  if (!error) return "saved";
  if (error.code === "42501") return "not_admin";
  if (error.code === "FT004") return "unknown";
  if (error.code === "FT008") return "has_predictions";
  if (error.code === "FT061") return "has_result";
  throw new UseCaseError("COMPETITIONS_UNAVAILABLE");
}

/** Corrections in the back-office; the client carries the admin's session. */
export function createSupabaseCompetitionEditRepository(
  client: SupabaseClient,
): CompetitionEditRepository {
  return {
    async update(slug, f) {
      const { error } = await client.rpc("admin_update_competition", {
        p_slug: slug,
        p_name: f.name,
        p_scope: f.scope,
        p_venue: f.venue,
        p_city: f.city ?? "",
        p_country: f.countryCode ?? "",
        p_starts_on: f.startsOn,
        p_ends_on: f.endsOn,
      });
      const outcome = outcomeOf(error);
      return outcome === "has_predictions" || outcome === "has_result" ? "saved" : outcome;
    },
    async remove(slug) {
      const { error } = await client.rpc("admin_delete_competition", { p_slug: slug });
      return outcomeOf(error);
    },
    async updateEvent(eventSlug, change) {
      const { error } = await client.rpc("admin_update_event", {
        p_slug: eventSlug,
        p_round: change.round,
        p_starts_at: change.startsAt,
        p_lock_at: change.lockAt,
        p_reopen: change.reopen,
        p_reason: change.reason,
      });
      return error?.code === "FT074" ? "locked" : outcomeOf(error);
    },
    async shiftEvents(slug, days) {
      const { error } = await client.rpc("admin_shift_competition_events", {
        p_slug: slug,
        p_days: days,
      });
      const outcome = outcomeOf(error);
      return outcome === "has_predictions" || outcome === "has_result" ? "saved" : outcome;
    },
    async removeEvent(eventSlug) {
      const { error } = await client.rpc("admin_delete_event", { p_slug: eventSlug });
      return error?.code === "FT100" ? "in_express" : outcomeOf(error);
    },
    async nextRounds(eventSlug) {
      const found = await client
        .from("events")
        .select(LAP_COLUMNS)
        .eq("slug", eventSlug)
        .maybeSingle<LapRow>();
      if (found.error) throw new UseCaseError("COMPETITIONS_UNAVAILABLE");
      if (!found.data || found.data.round === "final") return [];
      const event = toLap(found.data);
      const race = await client
        .from("events")
        .select(LAP_COLUMNS)
        .eq("competition_id", event.competitionId)
        .eq("discipline", event.discipline)
        .eq("gender", event.gender)
        .returns<LapRow[]>();
      if (race.error) throw new UseCaseError("COMPETITIONS_UNAVAILABLE");
      return nextRounds(event, race.data.map(toLap))
        .sort((a, b) => a.slug.localeCompare(b.slug))
        .map(({ id, slug, round, startsAt }) => ({
          slug,
          round,
          startsAt,
          chosen: id === event.parentId,
        }));
    },
    async setNextRound(eventSlug, next) {
      const { error } = await client.rpc("admin_set_next_round", {
        p_slug: eventSlug,
        p_next: next,
      });
      if (!error) return "saved";
      if (error.code === "42501") return "not_admin";
      // FT004: no such event; 22023: not one of its next rounds.
      if (error.code === "FT004" || error.code === "22023") return "unknown";
      throw new UseCaseError("COMPETITIONS_UNAVAILABLE");
    },
  };
}
