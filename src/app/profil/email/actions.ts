"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { confirmEmailChange, requestEmailChange } from "@/application/change-email";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import { createSupabaseEmailChangeService } from "@/infra";

import { formText } from "../../form-data";
import { getCurrentUser, getSessionClient } from "../../session";

/**
 * "old": the code sent to the current address is due; "new": the one sent to the new address.
 * `email` is the new address.
 */
export type EmailChangeState = {
  step: "ask" | "old" | "new";
  email: string;
  currentEmail: string;
  error?: ErrorCode;
};

/**
 * First the new address (a code goes to each address), then the code of the current address,
 * then the one of the new address: the address changes only then (#341, #1278).
 */
export async function changeEmailAction(
  state: EmailChangeState,
  data: FormData,
): Promise<EmailChangeState> {
  const user = await getCurrentUser();
  if (!user) redirect("/connexion?next=/profil/email");
  const emails = createSupabaseEmailChangeService(await getSessionClient());
  try {
    if (state.step === "ask") {
      const email = await requestEmailChange({ emails }).execute({
        newEmail: formText(data, "email"),
        currentEmail: user.email,
      });
      return { step: "old", email, currentEmail: user.email };
    }
    const outcome = await confirmEmailChange({ emails }).execute({
      sentTo: state.step === "old" ? user.email : state.email,
      code: formText(data, "code"),
    });
    // "waiting": the other address's code is still due.
    if (outcome === "waiting")
      return {
        step: state.step === "old" ? "new" : "old",
        email: state.email,
        currentEmail: user.email,
      };
  } catch (error) {
    // Only known error codes are expected here; anything else is a bug and stays visible.
    if (error instanceof UseCaseError) return { ...state, error: error.code };
    throw error;
  }
  refresh();
  redirect("/profil?email=1");
}
