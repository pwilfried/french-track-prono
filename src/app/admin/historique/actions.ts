"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { undoAdminAction } from "@/application/undo-admin-action";
import { createSupabaseAdminLogRepository } from "@/infra";

import { formText } from "../../form-data";
import { publicDataChanged } from "../../public-data";
import { adminOnly } from "../guard";

/**
 * Undoes a line of the log (#1299), then comes back to the same filters with `?annule=OUTCOME`:
 * the notice at the top says how it went, above the undo line when there is one.
 */
export async function undoAdminActionAction(data: FormData): Promise<void> {
  const { client } = await adminOnly();
  const back = new URLSearchParams();
  for (const name of ["type", "admin", "depuis"]) {
    const value = formText(data, name);
    if (value) back.set(name, value);
  }
  try {
    const outcome = await undoAdminAction({
      log: createSupabaseAdminLogRepository(client),
    }).execute({ id: formText(data, "id") });
    back.set("annule", outcome);
    // The line may be a change of the scale or of a discipline, which « Comment jouer » shows, or
    // a suspension for good, which takes the player out of the rankings (#1324).
    if (outcome === "undone") {
      publicDataChanged("scale");
      publicDataChanged("discipline");
      publicDataChanged("player");
    }
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    back.set("erreur", error.code);
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/historique?${back}#notice`);
}
