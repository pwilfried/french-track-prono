"use server";

import { revalidatePath } from "next/cache";

import { setDisciplineRecord, setDisciplineTexts } from "@/application/discipline-sheets";
import {
  createDiscipline,
  deleteDiscipline,
  setDisciplineRules,
  type DisciplineRulesChange,
} from "@/application/disciplines";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import type { UndoOutcome } from "@/application/list-admin-actions";
import { undoAdminAction } from "@/application/undo-admin-action";
import {
  createSupabaseAdminLogRepository,
  createSupabaseDisciplineRepository,
  createSupabaseDisciplineSheetRepository,
} from "@/infra";

import { formText } from "../../form-data";
import { publicDataChanged } from "../../public-data";
import { adminOnly } from "../guard";

/** The pages that show the rules of a discipline. */
function rulesChanged() {
  publicDataChanged("discipline");
  revalidatePath("/admin/disciplines");
}

/**
 * Sets the tolerance and the « Chrono » margin of a discipline, or of its family (#1320), and its
 * plausible marks (#2379).
 */
export async function saveRulesAction(
  change: DisciplineRulesChange,
): Promise<{ undoId: string } | { error: ErrorCode }> {
  const { client } = await adminOnly();
  try {
    const saved = await setDisciplineRules({
      disciplines: createSupabaseDisciplineRepository(client),
    }).execute(change);
    rulesChanged();
    return saved;
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
}

/** « Annuler » after a save: every value goes back, or none when one changed since. */
export async function undoRulesAction(
  id: string,
): Promise<{ outcome: UndoOutcome } | { error: ErrorCode }> {
  const { client } = await adminOnly();
  try {
    const outcome = await undoAdminAction({
      log: createSupabaseAdminLogRepository(client),
    }).execute({ id });
    rulesChanged();
    return { outcome };
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
}

/** Deletes a discipline never used (#2379). */
export async function deleteDisciplineAction(name: string): Promise<{ error?: ErrorCode }> {
  const { client } = await adminOnly();
  try {
    await deleteDiscipline({ disciplines: createSupabaseDisciplineRepository(client) }).execute({
      name,
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  rulesChanged();
  return {};
}

export type CreateDisciplineState = { error?: ErrorCode; created?: string };

/** « Nouvelle discipline » (#292). */
export async function createDisciplineAction(
  _: CreateDisciplineState,
  data: FormData,
): Promise<CreateDisciplineState> {
  const { client } = await adminOnly();
  const name = formText(data, "name");
  try {
    await createDiscipline({ disciplines: createSupabaseDisciplineRepository(client) }).execute({
      name,
      family: formText(data, "family"),
      unit: formText(data, "unit"),
      lowerIsBetter: formText(data, "direction") === "lower",
      tolerance: Number(formText(data, "tolerance").replace(",", ".")),
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  rulesChanged();
  return { created: name.replace(/\s+/g, " ").trim() };
}

export type SheetState = { error?: ErrorCode; saved?: boolean };

/** The texts of the sheet of a discipline: what it is, a prediction tip (#1352). */
export async function saveSheetTextsAction(_: SheetState, data: FormData): Promise<SheetState> {
  const { client } = await adminOnly();
  try {
    await setDisciplineTexts({ sheets: createSupabaseDisciplineSheetRepository(client) }).execute({
      name: formText(data, "name"),
      description: formText(data, "description"),
      tip: formText(data, "tip"),
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  revalidatePath("/admin/disciplines");
  return { saved: true };
}

/** One record of a discipline (world or France, for one sex); an empty mark removes it (#1352). */
export async function saveRecordAction(_: SheetState, data: FormData): Promise<SheetState> {
  const { client } = await adminOnly();
  try {
    await setDisciplineRecord({ sheets: createSupabaseDisciplineSheetRepository(client) }).execute({
      name: formText(data, "name"),
      gender: formText(data, "gender"),
      scope: formText(data, "scope"),
      mark: formText(data, "mark"),
      holder: formText(data, "holder"),
      year: formText(data, "year"),
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  revalidatePath("/admin/disciplines");
  return { saved: true };
}
