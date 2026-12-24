import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type {
  ProgramImportRepository,
  ProgramImportSummary,
} from "@/application/import-program-pdf";
import type { EventGender } from "@/domain/event";
import type { ExistingFinal } from "@/domain/program-plan";

type FinalRow = {
  slug: string;
  discipline: string;
  gender: EventGender;
  starts_at: string;
  locked: boolean;
  athlete_id: string | null;
  name: string | null;
  country_code: string | null;
  podiums: number;
};

/** The program import through the admin's session: one transaction, checked again in SQL. */
export function createSupabaseProgramImportRepository(
  client: SupabaseClient,
): ProgramImportRepository {
  return {
    async finals(competition) {
      const { data, error } = await client.rpc("admin_program_finals", {
        p_competition: competition,
      });
      if (error?.code === "42501") return "not_admin";
      if (error) throw new UseCaseError("COMPETITIONS_UNAVAILABLE");
      const finals = new Map<string, ExistingFinal>();
      for (const row of (data ?? []) as FinalRow[]) {
        const final = finals.get(row.slug) ?? {
          slug: row.slug,
          discipline: row.discipline,
          gender: row.gender,
          startsAt: new Date(row.starts_at).toISOString(),
          locked: row.locked,
          entrants: [],
        };
        finals.set(row.slug, final);
        if (row.athlete_id) {
          final.entrants.push({
            athleteId: row.athlete_id,
            name: row.name ?? "",
            countryCode: row.country_code ?? "",
            podiums: row.podiums,
          });
        }
      }
      return [...finals.values()];
    },

    async import(competition, plan) {
      const { data, error } = await client.rpc("admin_import_program", {
        p_competition: competition,
        p_events: plan.events.map((e) => ({
          slug: e.slug,
          new_slug: e.newSlug,
          discipline: e.discipline,
          gender: e.gender,
          starts_at: e.startsAt,
          lock_at: e.lockAt,
          move: e.move,
          remove: e.remove,
          entries: e.entries.map((x) => ("new" in x ? { new: x.new } : { athlete_id: x.athleteId })),
        })),
        p_athletes: plan.athletes.map((a) => ({
          index: a.index,
          name: a.name,
          country: a.countryCode,
          slug: a.slug,
          gender: a.gender,
          team: a.team,
        })),
      });
      if (!error) return data as ProgramImportSummary;
      if (error.code === "42501") return "not_admin";
      if (error.code === "FT004") return "unknown";
      if (error.code === "23505") return "duplicate";
      if (error.code === "23503") return "in_podium";
      if (error.code === "22023" || error.code?.startsWith("22")) return "invalid";
      throw new UseCaseError("COMPETITIONS_UNAVAILABLE");
    },

    async undo(competition) {
      const { error } = await client.rpc("admin_undo_program_import", {
        p_competition: competition,
      });
      if (!error) return "undone";
      if (error.code === "42501") return "not_admin";
      if (error.code === "P0002") return "unknown";
      if (error.code === "FT070") return "changed";
      throw new UseCaseError("COMPETITIONS_UNAVAILABLE");
    },
  };
}
