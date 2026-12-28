import { listAdminEvenings, type AdminEvenings } from "@/application/admin-evenings";
import { UseCaseError } from "@/application/errors";
import {
  createSupabaseFrenchTrackRepository,
  createSupabaseReadinessReader,
  createSupabaseResultBacklog,
} from "@/infra";

import { loadSeasonCutover } from "../competition";
import type { adminOnly } from "./guard";

/** The evenings of the back-office, or « error » when they cannot be read. */
export async function loadAdminEvenings(
  client: Awaited<ReturnType<typeof adminOnly>>["client"],
  now: Date,
): Promise<AdminEvenings | "error"> {
  try {
    return await listAdminEvenings({
      backlog: createSupabaseResultBacklog(client),
      readiness: createSupabaseReadinessReader(client),
      frenchTrack: createSupabaseFrenchTrackRepository(client),
    }).execute({ now, cutover: await loadSeasonCutover() });
  } catch (error) {
    if (error instanceof UseCaseError) return "error";
    throw error;
  }
}
