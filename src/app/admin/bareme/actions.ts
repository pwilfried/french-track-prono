"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import { correctScoringRules, saveScale } from "@/application/scoring-rules";
import { undoAdminAction } from "@/application/undo-admin-action";
import { createSupabaseAdminLogRepository, createSupabaseScoringRuleRepository } from "@/infra";

import { formText } from "../../form-data";
import { publicDataChanged } from "../../public-data";
import { sheetPorts } from "../[slug]/sheet-ports";
import { adminOnly } from "../guard";
import { draftValues } from "./draft";

export type ScaleSaveState = { error?: ErrorCode };

/** The pages that show the scale or its announcement. */
function refresh() {
  publicDataChanged("scale");
  for (const path of ["/admin/bareme", "/", "/communaute"]) revalidatePath(path);
}

/**
 * Saves the reviewed changes (#1310): for the next competition (`when` = "next"), or as the
 * correction of the competition under way named by `when`. Then back to the scale, which says it.
 */
export async function saveScaleAction(_: ScaleSaveState, data: FormData): Promise<ScaleSaveState> {
  const { client } = await adminOnly();
  const repository = createSupabaseScoringRuleRepository(client);
  const rules = draftValues({ get: (key) => formText(data, key) });
  const announcement = { title: formText(data, "title"), subtitle: formText(data, "subtitle") };
  const when = formText(data, "when");
  const done = new URLSearchParams();
  try {
    if (when === "next") {
      const { undoId } = await saveScale({ rules: repository }).execute({
        rules,
        announcement: formText(data, "notify") ? announcement : null,
      });
      done.set("enregistre", undoId);
    } else {
      const { finals } = await correctScoringRules({
        ...sheetPorts(client),
        rules: repository,
      }).execute({
        competitionSlug: when,
        rules,
        reason: formText(data, "reason"),
        announcement,
        notify: true,
      });
      publicDataChanged("result");
      done.set("corrige", when);
      if (finals === null) done.set("recalcul", "non");
    }
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  refresh();
  redirect(`/admin/bareme?${done}`);
}

/** « Annuler » after a save: every value goes back and the announcement goes away. */
export async function undoScaleAction(data: FormData): Promise<void> {
  const { client } = await adminOnly();
  let outcome: string;
  try {
    outcome = await undoAdminAction({ log: createSupabaseAdminLogRepository(client) }).execute({
      id: formText(data, "id"),
    });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    redirect(`/admin/bareme?erreur=${error.code}`);
  }
  refresh();
  redirect(`/admin/bareme?annule=${outcome}`);
}
