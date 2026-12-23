import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  DisciplineSheetData,
  DisciplineSheetRepository,
} from "@/application/discipline-sheets";
import { UseCaseError } from "@/application/errors";
import type { MarkUnit } from "@/domain/discipline";
import type { DisciplineRecord, RecordScope } from "@/domain/discipline-sheet";
import type { EventGender } from "@/domain/event";

type RecordRow = {
  gender: EventGender;
  scope: RecordScope;
  mark: number | string;
  holder: string;
  year: number;
  updated_on: string;
};

type Row = {
  name: string;
  unit: MarkUnit;
  lower_is_better: boolean;
  description: string | null;
  tip: string | null;
  discipline_records: RecordRow[];
};

const COLUMNS =
  "name, unit, lower_is_better, description, tip, discipline_records(gender, scope, mark, holder, year, updated_on)";

const toSheet = (row: Row): DisciplineSheetData => ({
  name: row.name,
  unit: row.unit,
  lowerIsBetter: row.lower_is_better,
  description: row.description,
  tip: row.tip,
  records: row.discipline_records.map(
    (r): DisciplineRecord => ({
      gender: r.gender,
      scope: r.scope,
      // numeric columns come back as text.
      mark: Number(r.mark),
      holder: r.holder,
      year: r.year,
      updatedOn: r.updated_on,
    }),
  ),
});

/** The sheets are public; writing one needs the admin's own session (#1352). */
export function createSupabaseDisciplineSheetRepository(
  client: SupabaseClient,
): DisciplineSheetRepository {
  const written = (error: { code?: string } | null) => {
    if (!error) return "saved" as const;
    if (error.code === "42501") return "not_admin" as const;
    // FT003: no discipline with this name.
    if (error.code === "FT003") return "unknown" as const;
    if (error.code === "22023") throw new UseCaseError("RECORD_INVALID");
    throw new UseCaseError("DISCIPLINES_UNAVAILABLE");
  };

  return {
    async list() {
      const { data, error } = await client.from("disciplines").select(COLUMNS).returns<Row[]>();
      if (error) throw new UseCaseError("DISCIPLINES_UNAVAILABLE");
      return data.map(toSheet);
    },

    async get(name) {
      const { data, error } = await client
        .from("disciplines")
        .select(COLUMNS)
        .eq("name", name)
        .maybeSingle<Row>();
      if (error) throw new UseCaseError("DISCIPLINES_UNAVAILABLE");
      return data ? toSheet(data) : null;
    },

    async setTexts(name, texts) {
      const { error } = await client.rpc("admin_set_discipline_sheet", {
        p_discipline: name,
        p_description: texts.description,
        p_tip: texts.tip,
      });
      if (error?.code === "22023") throw new UseCaseError("DISCIPLINE_TEXT_TOO_LONG");
      return written(error);
    },

    async setRecord(name, record) {
      const { error } = await client.rpc("admin_set_discipline_record", {
        p_discipline: name,
        p_gender: record.gender,
        p_scope: record.scope,
        p_mark: record.mark,
        p_holder: record.mark === null ? null : record.holder,
        p_year: record.mark === null ? null : record.year,
      });
      return written(error);
    },
  };
}
