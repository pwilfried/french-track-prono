"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { createProfile } from "@/application/create-profile";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import { safeRedirectPath } from "@/domain/redirect";
import { createSupabaseConsentRepository, createSupabaseProfileRepository } from "@/infra";

import { formText } from "../form-data";
import { getCurrentUser, getSessionClient } from "../session";

/**
 * The express profile (#539): pseudo, bib, age and the terms (#1341) only; the rest waits for
 * « Modifier mon profil ».
 */
export type WelcomeState = {
  pseudo: string;
  bibNumber: string;
  bibColor: string;
  pattern: string;
  patternColor: string;
  ageConfirmed: boolean;
  termsAccepted: boolean;
  error?: ErrorCode;
};

export async function createProfileAction(_: WelcomeState, data: FormData): Promise<WelcomeState> {
  const state: WelcomeState = {
    pseudo: formText(data, "pseudo"),
    bibNumber: formText(data, "bibNumber"),
    bibColor: formText(data, "bibColor"),
    pattern: formText(data, "pattern"),
    patternColor: formText(data, "patternColor"),
    ageConfirmed: data.get("age") === "on",
    // Checked here, not only in the form: no profile without the box ticked.
    termsAccepted: data.get("terms") === "on",
  };

  const user = await getCurrentUser();
  if (!user) redirect("/connexion?next=/bienvenue");

  const client = await getSessionClient();
  const next = safeRedirectPath(formText(data, "next"));
  try {
    await createProfile({
      profiles: createSupabaseProfileRepository(client),
      consents: createSupabaseConsentRepository(client),
    }).execute({
      userId: user.userId,
      ...state,
    });
  } catch (error) {
    // Only known error codes are expected here; anything else is a bug and stays visible.
    if (!(error instanceof UseCaseError)) throw error;
    if (error.code !== "PROFILE_EXISTS") return { ...state, error: error.code };
    // Someone who already has a profile has nothing to fill in, nor a tour to see: carry on.
    refresh();
    redirect(next);
  }
  // The header now shows the pseudo: the pages kept by the browser are dropped (#824).
  refresh();
  // The welcome tour first (#1340); it leads on to the event the player came from, else the home.
  redirect(`/visite?${new URLSearchParams({ next })}`);
}
