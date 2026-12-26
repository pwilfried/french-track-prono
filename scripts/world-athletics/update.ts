// #1392: a run over the public athlete pages of World Athletics, loaded by
// scripts/world-athletics/update.mjs. The use case of the app with the real adapters: the site,
// the Wikidata API (the World Athletics id of an athlete's item) and the athletes of the project
// (service_role client).
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  updateFromWorldAthletics,
  type WorldAthleticsUpdateSummary,
} from "@/application/world-athletics-update";
import { createSupabaseWorldAthleticsAthleteStore } from "@/infra/supabase/world-athletics-athlete-store";
import { createWikidataSource } from "@/infra/wikidata/wikidata-source";
import { createWorldAthleticsSource } from "@/infra/world-athletics/world-athletics-source";

/** The lines printed at the end of a run. */
export function summaryLines(summary: WorldAthleticsUpdateSummary): string[] {
  return [
    `Fiches lues : ${summary.read}`,
    `Reliés tout seuls : ${summary.linked}`,
    `Liens à valider par l'admin : ${summary.toReview}`,
    `Sans fiche connue (pas d'identifiant World Athletics) : ${summary.withoutPage}`,
    `Reliés dont la fiche n'a plus d'athlète : ${summary.notFound}`,
    `PB et SB écrits : ${summary.recordsWritten}`,
  ];
}

/** The season of an SB: the calendar year in Paris (src/domain/athlete.ts). */
export function currentSeason(now = new Date()): number {
  return Number(
    new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Europe/Paris" }).format(now),
  );
}

/**
 * The lines of the run, and how many pages were read (#1294: job_runs). `onRead` hears that count
 * as it grows, for a run that stops in error.
 */
export async function updateAthletesFromWorldAthletics(
  client: SupabaseClient,
  onRead?: (read: number) => void,
): Promise<{ lines: string[]; read: number }> {
  const summary = await updateFromWorldAthletics({
    worldAthletics: createWorldAthleticsSource(),
    wikidata: createWikidataSource(),
    athletes: createSupabaseWorldAthleticsAthleteStore(client),
  }).execute({ season: currentSeason(), onRead });
  return { lines: summaryLines(summary), read: summary.read };
}
