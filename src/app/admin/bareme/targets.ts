import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import { scaleTargets } from "@/application/scale-calendar";
import { createSupabaseCompetitionAdminRepository, createSupabaseEventReader } from "@/infra";

/** The competitions a change is about; null when they cannot be read. */
export async function loadScaleTargets(client: SupabaseClient) {
  try {
    return await scaleTargets({
      competitions: createSupabaseCompetitionAdminRepository(client),
      events: createSupabaseEventReader(client),
    }).execute({ now: new Date() });
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}
