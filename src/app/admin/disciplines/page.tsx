import { listDisciplineSheets, type DisciplineSheetData } from "@/application/discipline-sheets";
import { listDisciplines } from "@/application/disciplines";
import { UseCaseError } from "@/application/errors";
import { DisciplineBoard } from "@/components/admin/discipline-board";
import { ErrorNotice } from "@/components/error-notice";
import type { Discipline } from "@/domain/discipline";
import {
  createSupabaseDisciplineRepository,
  createSupabaseDisciplineSheetRepository,
} from "@/infra";

import { messages } from "../../messages.fr";
import { loadScaleTargets } from "../bareme/targets";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { saveRulesAction, undoRulesAction } from "./actions";
import { CreateDisciplineForm } from "./create-discipline-form";
import { SheetForm } from "./sheet-form";

export default async function DisciplinesPage({
  searchParams,
}: {
  /** `nom`: the name to fill in (a discipline unknown to a start list PDF, #2057). */
  searchParams: Promise<{ nom?: string }>;
}) {
  const { client } = await adminOnly();
  const name = ((await searchParams).nom ?? "").slice(0, 40);
  let disciplines: Discipline[] | "error";
  let sheets = new Map<string, DisciplineSheetData>();
  try {
    const [list, all] = await Promise.all([
      listDisciplines({ disciplines: createSupabaseDisciplineRepository(client) }).execute(),
      listDisciplineSheets({ sheets: createSupabaseDisciplineSheetRepository(client) }).execute(),
    ]);
    disciplines = list;
    sheets = new Map(all.map((sheet) => [sheet.name, sheet]));
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    disciplines = "error";
  }
  const targets = disciplines === "error" ? null : await loadScaleTargets(client);

  return (
    <AdminShell title={messages.disciplines.title} section="disciplines">
      <p className="text-sm text-muted-foreground">{messages.disciplines.subtitle}</p>
      <CreateDisciplineForm name={name} />
      {disciplines === "error" ? (
        <ErrorNotice
          retryHref="/admin/disciplines"
          message={messages.errors.DISCIPLINES_UNAVAILABLE}
        />
      ) : (
        <DisciplineBoard
          disciplines={disciplines.map((d) => {
            const sheet = sheets.get(d.name);
            return { ...d, sheet: sheet && <SheetForm sheet={sheet} /> };
          })}
          next={targets?.next?.name ?? null}
          save={saveRulesAction}
          undo={undoRulesAction}
        />
      )}
    </AdminShell>
  );
}
