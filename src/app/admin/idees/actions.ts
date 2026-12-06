"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { reviewSuggestion } from "@/application/suggestions";
import { createSupabaseSuggestionRepository } from "@/infra";

import { formText } from "../../form-data";
import { adminOnly } from "../guard";

/**
 * Saves the status and the reply of a suggestion (#1349), then comes back to the same filters with
 * `?enregistre=1` or `?erreur=CODE`. The database keeps the change in the admin log.
 */
export async function reviewSuggestionAction(data: FormData): Promise<void> {
  const { client } = await adminOnly();
  const id = formText(data, "id");
  const back = new URLSearchParams();
  for (const name of ["type", "statut"]) {
    const value = formText(data, name);
    if (value) back.set(name, value);
  }
  try {
    const outcome = await reviewSuggestion({
      suggestions: createSupabaseSuggestionRepository(client),
    }).execute({ id, status: formText(data, "status"), reply: formText(data, "reply") });
    if (outcome === "not_admin") back.set("erreur", "NOT_ADMIN");
    else back.set("enregistre", "1");
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    back.set("erreur", error.code);
  }
  revalidatePath("/admin", "layout");
  revalidatePath("/profil/suggestions");
  redirect(`/admin/idees?${back}#notice`);
}
