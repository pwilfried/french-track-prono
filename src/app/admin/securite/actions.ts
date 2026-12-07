"use server";

import { headers } from "next/headers";

import type { ErrorCode } from "@/application/errors";
import { deviceFingerprint } from "@/domain/admin-device";
import { readSecondFactorCode } from "@/domain/admin-second-factor";
import {
  readSecondFactor,
  startSecondFactorEnrolment,
  verifySecondFactor,
  type SecondFactorEnrolment,
} from "@/infra";

import { adminSignedIn } from "../guard";

export type EnrolmentState = { enrolment?: SecondFactorEnrolment; error?: ErrorCode };
export type VerifyState = { done?: boolean; error?: ErrorCode };

/**
 * « Afficher mon QR code » (#1296): a new authenticator app for an admin who has none. An admin
 * who already has one cannot add another from here (the auth server asks `aal2` for that too).
 */
export async function startEnrolmentAction(): Promise<EnrolmentState> {
  const { client } = await adminSignedIn();
  if ((await readSecondFactor(client)).enrolled) return { error: "SECOND_FACTOR_UNAVAILABLE" };
  const enrolment = await startSecondFactorEnrolment(client);
  return enrolment ? { enrolment } : { error: "SECOND_FACTOR_UNAVAILABLE" };
}

/**
 * « Valider »: the code of the app. Right, the session becomes `aal2` (its cookies written here)
 * and the form opens the back-office with a full page load, so the next page reads them.
 */
export async function verifySecondFactorAction(
  _previous: VerifyState,
  formData: FormData,
): Promise<VerifyState> {
  const { client } = await adminSignedIn();
  const code = readSecondFactorCode(String(formData.get("code") ?? ""));
  if (!code) return { error: "SECOND_FACTOR_CODE_INVALID" };
  const factorId = String(formData.get("factorId") ?? "").slice(0, 64) || undefined;
  if (!(await verifySecondFactor(client, code, factorId))) {
    return { error: "SECOND_FACTOR_CODE_INVALID" };
  }
  // Notes the device and writes the sign-in line; a failure must not lock the admin out.
  try {
    const requestHeaders = await headers();
    const fingerprint = await deviceFingerprint({
      userAgent: requestHeaders.get("user-agent") ?? "",
      platform: requestHeaders.get("sec-ch-ua-platform") ?? "",
    });
    await client.rpc("admin_record_sign_in", { p_fingerprint: fingerprint });
  } catch {
    // The sign-in itself succeeded.
  }
  return { done: true };
}
