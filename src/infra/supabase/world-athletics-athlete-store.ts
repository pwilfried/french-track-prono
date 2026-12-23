import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type {
  WorldAthleticsAthleteRow,
  WorldAthleticsAthleteStore,
  WorldAthleticsStatus,
} from "@/application/world-athletics-update";

import { readAll } from "./read-all";

type AthleteRow = {
  id: string;
  name: string;
  country_code: string;
  world_athletics_status: WorldAthleticsStatus;
  world_athletics_id: string | null;
  wikidata_id: string | null;
  athlete_disciplines: { discipline: string }[];
};

/**
 * Adapter of the WorldAthleticsAthleteStore port: the admin_wa_save_* functions of the migration
 * 20261220170000_athletes_world_athletics.sql. The client carries the service_role key (the
 * script; the functions refuse anyone else). Any error stops the run: ATHLETES_UNAVAILABLE.
 */
export function createSupabaseWorldAthleticsAthleteStore(
  client: SupabaseClient,
): WorldAthleticsAthleteStore {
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
          .select(
            "id, name, country_code, world_athletics_status, world_athletics_id, wikidata_id, athlete_disciplines(discipline)",
          )
          .eq("kind", "athlete")
          .order("id")
          .range(from, to),
      );
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return data.map(
        (row): WorldAthleticsAthleteRow => ({
          athleteId: row.id,
          name: row.name,
          countryCode: row.country_code.trim(),
          disciplines: row.athlete_disciplines.map((d) => d.discipline),
          status: row.world_athletics_status,
          worldAthleticsId: row.world_athletics_id,
          wikidataId: row.wikidata_id,
        }),
      );
    },
    saveLink(athleteId, worldAthleticsId) {
      return call("admin_wa_save_link", {
        p_athlete: athleteId,
        p_world_athletics_id: worldAthleticsId,
      });
    },
    saveCandidates(athleteId, candidates) {
      return call("admin_wa_save_candidates", {
        p_athlete: athleteId,
        p_candidates: candidates.map((c) => ({
          world_athletics_id: c.worldAthleticsId,
          name: c.name,
          country_code: c.countryCode,
        })),
      });
    },
    saveRecord(athleteId, worldAthleticsId, record) {
      return call("admin_wa_save_record", {
        p_athlete: athleteId,
        p_world_athletics_id: worldAthleticsId,
        p_discipline: record.discipline,
        p_kind: record.kind,
        p_surface: record.surface,
        p_mark: record.mark,
        p_value: record.value,
        p_date: record.date,
        p_meeting: record.meeting,
      });
    },
  };
}
