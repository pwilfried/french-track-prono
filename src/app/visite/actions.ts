"use server";

import { redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { finishWelcomeTour } from "@/application/welcome-tour";
import { safeRedirectPath } from "@/domain/redirect";
import { createSupabaseWelcomeTourRepository } from "@/infra";

import { formText } from "../form-data";
import { getCurrentUser, getSessionClient } from "../session";

/** « Passer » or a way out of the last card (#1340): the tour is seen, then the page asked for. */
export async function leaveWelcomeTourAction(data: FormData): Promise<void> {
  const to = safeRedirectPath(formText(data, "to"));
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(to)}`);
  try {
    await finishWelcomeTour({
      tours: createSupabaseWelcomeTourRepository(await getSessionClient()),
    }).execute({ userId: user.userId, now: new Date() });
  } catch (error) {
    // The player still goes on: at worst, the tour opens once more after the next profile check.
    if (!(error instanceof UseCaseError)) throw error;
  }
  redirect(to);
}
