import { listDisciplineSheets, type DisciplineSheetData } from "@/application/discipline-sheets";
import { listDisciplines, reviewDisciplines } from "@/application/disciplines";
import { UseCaseError } from "@/application/errors";
import { DisciplineBoard, type DisciplineItem } from "@/components/admin/discipline-board";
import { ErrorNotice } from "@/components/error-notice";
import {
  createSupabaseDisciplineRepository,
  createSupabaseDisciplineSheetRepository,
} from "@/infra";

import { messages } from "../../messages.fr";
import { loadScaleTargets } from "../bareme/targets";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { deleteDisciplineAction, saveRulesAction, undoRulesAction } from "./actions";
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
  let disciplines: DisciplineItem[] | "error";
  const repository = createSupabaseDisciplineRepository(client);
  try {
    const [list, reviews, all] = await Promise.all([
      listDisciplines({ disciplines: repository }).execute(),
      reviewDisciplines({ disciplines: repository }).execute(),
      listDisciplineSheets({ sheets: createSupabaseDisciplineSheetRepository(client) }).execute(),
    ]);
    const sheets = new Map<string, DisciplineSheetData>(all.map((sheet) => [sheet.name, sheet]));
    disciplines = list.map((d) => {
      const sheet = sheets.get(d.name);
      return { ...d, review: reviews.get(d.name), sheet: sheet && <SheetForm sheet={sheet} /> };
    });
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
          disciplines={disciplines}
          next={targets?.next?.name ?? null}
          save={saveRulesAction}
          undo={undoRulesAction}
          remove={deleteDisciplineAction}
        />
      )}
    </AdminShell>
  );
}
