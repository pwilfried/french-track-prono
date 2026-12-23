import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type {
  WikidataAthleteRow,
  WikidataAthleteStore,
  WikidataStatus,
} from "@/application/wikidata-update";
import type { EventGender } from "@/domain/event";

import { readAll } from "./read-all";

type AthleteRow = {
  id: string;
  name: string;
  country_code: string;
  gender: EventGender;
  wikidata_status: WikidataStatus;
  wikidata_id: string | null;
};

/**
 * Adapter of the WikidataAthleteStore port: the admin_wikidata_save_* functions of the migration
 * 20261123140000_athletes_wikidata.sql. The client carries the service_role key (the weekly
 * script) or an admin's session (the tests). Any error stops the run: ATHLETES_UNAVAILABLE.
 */
export function createSupabaseWikidataAthleteStore(client: SupabaseClient): WikidataAthleteStore {
  const call = async (fn: string, args: Record<string, unknown>): Promise<boolean> => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
    return data === true;
  };
  return {
    async listAthletes() {
      const { data, error } = await readAll<AthleteRow>((from, to) =>
        client
          .from("admin_athletes")
          .select("id, name, country_code, gender, wikidata_status, wikidata_id")
          .eq("kind", "athlete")
          .order("id")
          .range(from, to),
      );
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return data.map(
        (row): WikidataAthleteRow => ({
          athleteId: row.id,
          name: row.name,
          countryCode: row.country_code,
          gender: row.gender,
          status: row.wikidata_status,
          wikidataId: row.wikidata_id,
        }),
      );
    },
    saveLink(athleteId, wikidataId) {
      return call("admin_wikidata_save_link", { p_athlete: athleteId, p_wikidata_id: wikidataId });
    },
    saveCandidates(athleteId, candidates) {
      return call("admin_wikidata_save_candidates", {
        p_athlete: athleteId,
        p_candidates: candidates.map((c) => ({
          wikidata_id: c.wikidataId,
          label: c.label,
          description: c.description,
          birth_date: c.birthDate,
          country_code: c.countryCode,
        })),
      });
    },
    saveIdentity(athleteId, wikidataId, identity) {
      return call("admin_wikidata_save_identity", {
        p_athlete: athleteId,
        p_wikidata_id: wikidataId,
        p_birth_date: identity.birthDate,
        p_wikipedia_url: identity.wikipediaUrl,
      });
    },
    saveRecord(athleteId, wikidataId, record) {
      return call("admin_wikidata_save_record", {
        p_athlete: athleteId,
        p_wikidata_id: wikidataId,
        p_discipline: record.discipline,
        p_mark: record.mark,
        p_value: record.value,
        p_date: record.date,
        p_meeting: record.meeting,
      });
    },
  };
}
