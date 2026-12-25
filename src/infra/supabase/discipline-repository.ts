import type { SupabaseClient } from "@supabase/supabase-js";

import type { DisciplineRepository } from "@/application/disciplines";
import { UseCaseError } from "@/application/errors";
import type { Discipline, DisciplineFamily, MarkUnit } from "@/domain/discipline";

type Row = {
  name: string;
  family: DisciplineFamily;
  unit: MarkUnit;
  lower_is_better: boolean;
  tolerance: number | string;
  chrono_margin: number | string;
};

/** Disciplines are public; changing one needs the admin's own session. */
export function createSupabaseDisciplineRepository(client: SupabaseClient): DisciplineRepository {
  return {
    async list() {
      const { data, error } = await client
        .from("disciplines")
        .select("name, family, unit, lower_is_better, tolerance, chrono_margin")
        .returns<Row[]>();
      if (error) throw new UseCaseError("DISCIPLINES_UNAVAILABLE");
      return data.map(
        (row): Discipline => ({
          name: row.name,
          family: row.family,
          unit: row.unit,
          lowerIsBetter: row.lower_is_better,
          // numeric columns come back as text.
          tolerance: Number(row.tolerance),
          chronoMargin: Number(row.chrono_margin),
        }),
      );
    },

    async saveRules({ name, tolerance, chronoMargin, wholeFamily }) {
      const { data, error } = await client.rpc("admin_set_discipline_rules", {
        p_discipline: name,
        p_tolerance: tolerance,
        p_chrono_margin: chronoMargin,
        p_family: wholeFamily,
      });
      if (!error) return { undoId: data as string };
      if (error.code === "42501") return "not_admin";
      // FT003: no discipline with this name.
      if (error.code === "FT003") return "unknown";
      if (error.code === "22023") throw new UseCaseError("TOLERANCE_INVALID");
      throw new UseCaseError("DISCIPLINES_UNAVAILABLE");
    },

    async create(discipline) {
      const { error } = await client.rpc("create_discipline", {
        p_name: discipline.name,
        p_family: discipline.family,
        p_unit: discipline.unit,
        p_lower_is_better: discipline.lowerIsBetter,
        p_tolerance: discipline.tolerance,
      });
      if (!error) return "created";
      if (error.code === "42501") return "not_admin";
      if (error.code === "23505") return "exists";
      if (error.code === "22023" || error.code === "23514") {
        throw new UseCaseError("DISCIPLINE_NAME_INVALID");
      }
      throw new UseCaseError("DISCIPLINES_UNAVAILABLE");
    },
  };
}
