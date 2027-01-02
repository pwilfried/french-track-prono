import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type {
  ProgramImportRepository,
  ProgramImportSummary,
} from "@/application/import-program-pdf";
import { TIME_ZONE, type CompetitionVenue } from "@/domain/competition";
import type { EventGender } from "@/domain/event";
import type { CatalogueMarks, ExistingFinal } from "@/domain/program-plan";

import { readAll } from "./read-all";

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

type MarkRow = {
  athlete_id: string;
  discipline: string;
  kind: "pr" | "sb";
  mark: string;
  record_date: string | null;
};

/** Athletes asked at once: the address stays short. */
const ATHLETES_AT_ONCE = 50;

const thisYear = () =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, year: "numeric" }).format(new Date());

/** The program import through the admin's session: one transaction, checked again in SQL. */
export function createSupabaseProgramImportRepository(
  client: SupabaseClient,
): ProgramImportRepository {
  return {
    async finals(competition) {
      // One row per entrant: a championship has more than the 1,000 rows of one answer (#3339).
      const { data, error } = await readAll<FinalRow>((from, to) =>
        client
          .rpc("admin_program_finals", { p_competition: competition })
          .order("starts_at")
          .order("slug")
          .order("name")
          .order("athlete_id")
          .range(from, to),
      );
      if (error?.code === "42501") return "not_admin";
      if (error) throw new UseCaseError("COMPETITIONS_UNAVAILABLE");
      const finals = new Map<string, ExistingFinal>();
      for (const row of data) {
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

    async marks(competition, athleteIds, disciplines) {
      const place = await client
        .from("competitions")
        .select("venue")
        .eq("slug", competition)
        .maybeSingle<{ venue: CompetitionVenue }>();
      if (place.error || !place.data) throw new UseCaseError("COMPETITIONS_UNAVAILABLE");
      const surface = place.data.venue;
      const groups = Array.from({ length: Math.ceil(athleteIds.length / ATHLETES_AT_ONCE) }, (_, i) =>
        athleteIds.slice(i * ATHLETES_AT_ONCE, (i + 1) * ATHLETES_AT_ONCE),
      );
      const answers = await Promise.all(
        groups.map((ids) =>
          readAll((from, to) =>
            client
              .from("athlete_records")
              .select("athlete_id, discipline, kind, mark, record_date")
              .in("athlete_id", ids)
              .in("discipline", disciplines)
              .in("kind", ["pr", "sb"])
              .eq("surface", surface)
              .order("athlete_id")
              .order("discipline")
              .order("kind")
              .range(from, to)
              .returns<MarkRow[]>(),
          ),
        ),
      );
      const files = new Map<string, CatalogueMarks>();
      for (const { data, error } of answers) {
        if (error) throw new UseCaseError("COMPETITIONS_UNAVAILABLE");
        for (const row of data) {
          // An SB of a past year is no longer one, as on the athlete page.
          if (row.kind === "sb" && row.record_date && row.record_date.slice(0, 4) < thisYear()) {
            continue;
          }
          const key = `${row.athlete_id}|${row.discipline}`;
          const { athlete_id: athleteId, discipline } = row;
          const file = files.get(key) ?? { athleteId, discipline, pr: null, sb: null };
          file[row.kind] = row.mark;
          files.set(key, file);
        }
      }
      return [...files.values()];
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
          entries: e.entries.map((x) => ({
            ...("new" in x ? { new: x.new } : { athlete_id: x.athleteId, ...(x.variant && { variant: x.variant }) }),
            ...(x.marks && { marks: x.marks }),
          })),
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
