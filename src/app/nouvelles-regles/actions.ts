"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { acceptLegalTexts } from "@/application/consents";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import { safeRedirectPath } from "@/domain/redirect";
import { createSupabaseConsentRepository } from "@/infra";

import { formText } from "../form-data";
import { getCurrentUser, getSessionClient } from "../session";

export type AcceptRulesState = { error?: ErrorCode };

/** « J'accepte et je joue » (#1341): the versions in force are recorded, then back to the game. */
export async function acceptRulesAction(
  _: AcceptRulesState,
  data: FormData,
): Promise<AcceptRulesState> {
  const next = safeRedirectPath(formText(data, "next"));
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent("/nouvelles-regles")}`);

  try {
    await acceptLegalTexts({
      consents: createSupabaseConsentRepository(await getSessionClient()),
    }).execute({ userId: user.userId, accepted: data.get("accept") === "on" });
  } catch (error) {
    // Only known error codes are expected here; anything else is a bug and stays visible.
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  refresh();
  redirect(next);
}
