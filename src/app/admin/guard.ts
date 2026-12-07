import { notFound, redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { requireAdmin } from "@/application/require-admin";
import { adminAccess } from "@/domain/admin-second-factor";
import { createSupabaseProfileRepository, readSecondFactor } from "@/infra";

import { getCurrentUser, getSessionClient } from "../session";

/** The page that sets up the authenticator app, or asks for its code (#1296). */
export const SECOND_FACTOR_PAGE = "/admin/securite";
/** Where the admin lands once the second factor is passed. */
export const BACK_OFFICE_HOME = "/admin/tableau-de-bord";

/** The pages a fresh code can bring the admin back to (`?retour=`), else the home. */
const RETURNS = { equipe: "/admin/equipe", "equipe-ajout": "/admin/equipe?ajout=1" } as const;

export function backOfficeReturn(key: string | undefined): string {
  return key && Object.hasOwn(RETURNS, key)
    ? RETURNS[key as keyof typeof RETURNS]
    : BACK_OFFICE_HOME;
}

/** The second factor page asking a fresh code, then back to the page named `retour`. */
export const freshCodePage = (retour: keyof typeof RETURNS) =>
  `${SECOND_FACTOR_PAGE}?frais=1&retour=${retour}`;

/**
 * An admin, whatever their second factor: the back-office is invisible to anyone else (a visitor
 * or a player gets the not-found page, so the address reveals nothing).
 */
export async function adminSignedIn() {
  const user = await getCurrentUser();
  if (!user) notFound();
  const client = await getSessionClient();
  try {
    await requireAdmin({ profiles: createSupabaseProfileRepository(client) }).execute({
      userId: user.userId,
    });
  } catch (error) {
    if (error instanceof UseCaseError) notFound();
    throw error;
  }
  return { userId: user.userId, client };
}

/**
 * Every back-office page and action: an admin who passed the second factor (session `aal2`),
 * else the page that sets it up or asks for its code. `freshCode` (adding or removing an admin)
 * also asks for a code typed a moment ago. Returns the admin's id and session client.
 */
export async function adminOnly({ freshCode = false }: { freshCode?: boolean } = {}) {
  const admin = await adminSignedIn();
  const access = await secondFactorAccess(admin.client, freshCode);
  if (access !== "open") redirect(freshCode ? `${SECOND_FACTOR_PAGE}?frais=1` : SECOND_FACTOR_PAGE);
  return admin;
}

/** Where the admin of this session stands with the second factor (see adminOnly). */
export async function secondFactorAccess(
  client: Awaited<ReturnType<typeof getSessionClient>>,
  freshCode: boolean,
) {
  const state = await readSecondFactor(client);
  return adminAccess(state, freshCode ? { now: Date.now() / 1000 } : undefined);
}
