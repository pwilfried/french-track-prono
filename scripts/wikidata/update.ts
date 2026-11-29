// #1193: the weekly update, loaded by scripts/wikidata/update.mjs. The use case of the app with
// the real adapters: the Wikidata API and the athletes of the project (service_role client).
import type { SupabaseClient } from "@supabase/supabase-js";

import { updateFromWikidata, type WikidataUpdateSummary } from "@/application/wikidata-update";
import { createSupabaseWikidataAthleteStore } from "@/infra/supabase/wikidata-athlete-store";
import { createWikidataSource } from "@/infra/wikidata/wikidata-source";

/** The lines printed at the end of a run. */
export function summaryLines(summary: WikidataUpdateSummary): string[] {
  return [
    `Reliés tout seuls : ${summary.linked}`,
    `Relus (déjà reliés) : ${summary.refreshed}`,
    `À valider par l'admin : ${summary.toReview}`,
    `Absents de Wikidata (pas cherchés) : ${summary.absent}`,
    `PB mis à jour : ${summary.recordsUpdated}`,
  ];
}

export async function updateAthletesFromWikidata(client: SupabaseClient): Promise<string[]> {
  const summary = await updateFromWikidata({
    wikidata: createWikidataSource(),
    athletes: createSupabaseWikidataAthleteStore(client),
  }).execute();
  return summaryLines(summary);
}
