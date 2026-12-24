import { listDisciplineSheets, type DisciplineSheetData } from "@/application/discipline-sheets";
import { listDisciplines } from "@/application/disciplines";
import { UseCaseError } from "@/application/errors";
import { ErrorNotice } from "@/components/error-notice";
import type { Discipline } from "@/domain/discipline";
import {
  createSupabaseDisciplineRepository,
  createSupabaseDisciplineSheetRepository,
} from "@/infra";

import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { CreateDisciplineForm } from "./create-discipline-form";
import { SheetForm } from "./sheet-form";
import { ToleranceForm } from "./tolerance-form";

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
  const families = disciplines === "error" ? [] : [...new Set(disciplines.map((d) => d.family))];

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
        families.map((family) => (
          <section
            key={family}
            aria-labelledby={`family-${family}`}
            className="flex flex-col gap-2"
          >
            <h2 id={`family-${family}`} className="text-sm font-boldr text-muted-foreground">
              {messages.disciplines.family[family]}
            </h2>
            <ul className="flex flex-col gap-2">
              {disciplines
                .filter((d) => d.family === family)
                .map((d) => (
                  <li key={d.name} className="rounded-card border border-border bg-card p-3">
                    <p className="font-bold">{d.name}</p>
                    <p className="mb-2 text-xs text-muted-foreground">
                      {d.lowerIsBetter
                        ? messages.disciplines.direction.lower
                        : messages.disciplines.direction.higher}
                    </p>
                    <ToleranceForm name={d.name} unit={d.unit} tolerance={d.tolerance} />
                    {sheets.has(d.name) && <SheetForm sheet={sheets.get(d.name)!} />}
                  </li>
                ))}
            </ul>
          </section>
        ))
      )}
    </AdminShell>
  );
}
