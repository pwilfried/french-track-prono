import type { SupabaseClient } from "@supabase/supabase-js";

import type { SecondFactorState } from "@/domain/admin-second-factor";

/** Shown by the authenticator app above the codes. */
const ISSUER = "French Track Prono";

/**
 * Where the session stands with the second factor (#1296). The level and the time of the last
 * code come from the verified access token (getClaims: the cookie alone is not trusted); the
 * factors from the auth server.
 */
export async function readSecondFactor(client: SupabaseClient): Promise<SecondFactorState> {
  const { data: claims } = await client.auth.getClaims();
  const totp = (claims?.claims.amr ?? []).flatMap((entry) =>
    typeof entry === "object" && entry.method === "totp" ? [entry.timestamp] : [],
  );
  const verifiedAt = totp.length > 0 ? Math.max(...totp) : null;
  // In aal2 the app is set up: no need to ask the auth server (every back-office page asks).
  if (claims?.claims.aal === "aal2") return { level: "aal2", enrolled: true, verifiedAt };
  const { data: factors } = await client.auth.mfa.listFactors();
  return { level: "aal1", enrolled: (factors?.totp.length ?? 0) > 0, verifiedAt };
}

/** A new authenticator app to scan: QR code (SVG data URL) and the key to type by hand. */
export type SecondFactorEnrolment = { factorId: string; qrCode: string; secret: string };

/**
 * Starts setting up an authenticator app. The apps set up earlier but never confirmed are
 * dropped first: only the QR code on screen works. Null if the auth server refuses.
 */
export async function startSecondFactorEnrolment(
  client: SupabaseClient,
): Promise<SecondFactorEnrolment | null> {
  const { data: factors, error: listError } = await client.auth.mfa.listFactors();
  if (listError) return null;
  for (const factor of factors.all) {
    if (factor.factor_type === "totp" && factor.status === "unverified") {
      await client.auth.mfa.unenroll({ factorId: factor.id });
    }
  }
  const { data, error } = await client.auth.mfa.enroll({
    factorType: "totp",
    issuer: ISSUER,
    // Unique among the user's factors, even with an old one the server kept.
    friendlyName: `${ISSUER} ${Date.now().toString(36)}`,
  });
  if (error || !data) return null;
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

/**
 * Checks a code of the authenticator app: the session becomes `aal2` (cookies written by the
 * client). Without `factorId`, the app already set up. False for a wrong or expired code.
 */
export async function verifySecondFactor(
  client: SupabaseClient,
  code: string,
  factorId?: string,
): Promise<boolean> {
  let id = factorId;
  if (!id) {
    const { data } = await client.auth.mfa.listFactors();
    id = data?.totp[0]?.id;
  }
  if (!id) return false;
  const { error } = await client.auth.mfa.challengeAndVerify({ factorId: id, code });
  return !error;
}
