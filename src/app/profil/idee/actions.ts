"use server";

import { revalidatePath } from "next/cache";

import { UseCaseError } from "@/application/errors";
import { sendSuggestion } from "@/application/suggestions";
import type { SuggestionFormState } from "@/components/suggestions/suggestion-form";
import { createSupabaseSuggestionRepository } from "@/infra";

import { formText } from "../../form-data";
import { getCurrentUser, getSessionClient } from "../../session";

/** Sends the player's suggestion (#1349); what they typed comes back with an error. */
export async function sendSuggestionAction(
  _: SuggestionFormState,
  data: FormData,
): Promise<SuggestionFormState> {
  const values = {
    kind: formText(data, "kind"),
    text: formText(data, "text"),
    page: formText(data, "page"),
  };
  const user = await getCurrentUser();
  if (!user) return { error: "AUTH_UNAVAILABLE", values };
  try {
    await sendSuggestion({
      suggestions: createSupabaseSuggestionRepository(await getSessionClient()),
    }).execute({ userId: user.userId, ...values });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code, values };
    throw error;
  }
  revalidatePath("/profil/suggestions");
  return { sent: true, values };
}
