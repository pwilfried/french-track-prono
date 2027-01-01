import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { StartListImportRepository } from "@/application/import-start-list";
import type {
  Candidate,
  StartListEntry,
  StartListPick,
  StartListRepository,
} from "@/application/set-start-list";

import { variantsOf } from "./athlete-variants";

/** Rows read per request, under the PostgREST cap. */
const PAGE = 1000;

/** The client must carry the admin's session: row level security decides who can write. */
export function createSupabaseStartListRepository(
  client: SupabaseClient,
): StartListRepository & StartListImportRepository {
  return {
    async candidates(gender, discipline, eventId) {
      const event = await client
        .from("events")
        .select("competition_id")
        .eq("id", eventId)
        .maybeSingle<{ competition_id: string }>();
      if (event.error) throw new UseCaseError("START_LIST_UNAVAILABLE");
      const competitionId = event.data?.competition_id ?? "00000000-0000-0000-0000-000000000000";
      // PostgREST caps a response (1 000 rows by default): read page by page, never one big query.
      const ids = new Set<string>();
      for (let from = 0; ; from += PAGE) {
        const page = await client
          .from("competition_athletes")
          .select("athlete_id")
          .eq("competition_id", competitionId)
          .order("athlete_id")
          .range(from, from + PAGE - 1)
          .returns<{ athlete_id: string }[]>();
        if (page.error) throw new UseCaseError("START_LIST_UNAVAILABLE");
        for (const row of page.data) ids.add(row.athlete_id);
        if (page.data.length < PAGE) break;
      }
      const all: Candidate[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await client
          .from("athletes")
          .select("id, name, country_code, athlete_disciplines(discipline, is_primary), athlete_name_variants(name)")
          .eq("gender", gender)
          .order("id")
          .range(from, from + PAGE - 1)
          .returns<
            {
              id: string;
              name: string;
              country_code: string;
              athlete_disciplines: { discipline: string; is_primary: boolean }[];
              athlete_name_variants: { name: string }[];
            }[]
          >();
        if (error) throw new UseCaseError("START_LIST_UNAVAILABLE");
        for (const row of data) {
          const runs = row.athlete_disciplines.find((d) => d.discipline === discipline);
          all.push({
            athleteId: row.id,
            name: row.name,
            countryCode: row.country_code,
            ...variantsOf(row),
            fit: !runs ? "other" : runs.is_primary ? "primary" : "discipline",
            entered: ids.has(row.id),
          });
        }
        if (data.length < PAGE) break;
      }
      return all;
    },

    async find(eventId) {
      const { data, error } = await client
        .from("entries")
        .select("athlete_id, season_best")
        .eq("event_id", eventId)
        .returns<{ athlete_id: string; season_best: string | null }[]>();
      if (error) throw new UseCaseError("START_LIST_UNAVAILABLE");
      return data.map(
        (row): StartListEntry => ({ athleteId: row.athlete_id, seasonBest: row.season_best }),
      );
    },

    async promote(eventId, top) {
      const { data, error } = await client.rpc("promote_to_next_round", {
        p_event: eventId,
        p_top: top,
      });
      if (!error) return data as number;
      if (error.code === "42501") return "not_admin";
      // FT002: this round leads to no other round.
      if (error.code === "FT002") return "no_next_round";
      throw new UseCaseError("ROUND_UNAVAILABLE");
    },

    async replace(eventId, entries, confirmed) {
      const { error } = await client.rpc("set_start_list", {
        p_event: eventId,
        p_entries: entries.map((e) => ({ athlete_id: e.athleteId, season_best: e.seasonBest })),
        p_confirmed: confirmed,
      });
      if (!error) return "saved";
      // 42501: the session is not an admin's.
      if (error.code === "42501") return "not_admin";
      // 23503: a removed athlete is in the result, or predicted in a locked event.
      if (error.code === "23503") return "athlete_in_use";
      // FT141: a removed athlete is predicted, not confirmed.
      if (error.code === "FT141") return "to_confirm";
      throw new UseCaseError("START_LIST_UNAVAILABLE");
    },

    async picks(eventId) {
      const { data, error } = await client.rpc("admin_start_list_picks", { p_event: eventId });
      if (error?.code === "42501") return [];
      if (error) throw new UseCaseError("START_LIST_UNAVAILABLE");
      return (data as { athlete_id: string; name: string; players: number }[]).map(
        (row): StartListPick => ({
          athleteId: row.athlete_id,
          name: row.name,
          players: row.players,
        }),
      );
    },

    async importList(eventId, lines, athletes, confirmed) {
      const { error } = await client.rpc("admin_import_start_list", {
        p_event: eventId,
        p_entries: lines.map((l) =>
          "newIndex" in l
            ? { new: l.newIndex, season_best: l.seasonBest }
            : {
                athlete_id: l.athleteId,
                season_best: l.seasonBest,
                ...(l.variant && { variant: l.variant }),
              },
        ),
        p_athletes: athletes.map((a) => ({
          index: a.index,
          name: a.name,
          country: a.countryCode,
          slug: a.slug,
        })),
        p_confirmed: confirmed,
      });
      if (!error) return "saved";
      // The same refusals as `replace`.
      if (error.code === "42501") return "not_admin";
      if (error.code === "23503") return "athlete_in_use";
      if (error.code === "FT141") return "to_confirm";
      // 23505: a new athlete is already in the catalogue or twice; 22023: out of bounds (or a spelling to keep).
      if (error.code === "23505") return "duplicate";
      if (error.code === "22023") return "invalid";
      throw new UseCaseError("START_LIST_UNAVAILABLE");
    },
  };
}
