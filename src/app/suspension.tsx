import { cache, type ReactNode } from "react";
import { refresh } from "next/cache";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import { listMySanctions } from "@/application/sanctions";
import { SuspensionProvider, type Suspension } from "@/components/sanctions/suspension";
import { sanctionNotice, type SanctionNotice } from "@/domain/sanction";
import { createSupabaseSanctionRepository } from "@/infra";

import { readOr } from "./read-or";
import { getCurrentUser, getSessionClient } from "./session";

/**
 * What the signed-in player is told of their sanctions (#2387), read once per page. Unreadable:
 * nothing, and the database still refuses what a suspended player may not do.
 */
export const loadSanctionNotice = cache(async (): Promise<SanctionNotice | null> => {
  if (!(await getCurrentUser())) return null;
  const sanctions = createSupabaseSanctionRepository(await getSessionClient());
  return sanctionNotice(await readOr("my sanctions", listMySanctions({ sanctions }).execute(), []));
});

/** The running suspension of the signed-in player, or null. */
export async function loadSuspension(): Promise<Suspension | null> {
  const notice = await loadSanctionNotice();
  return notice?.kind === "suspended" ? { endsAt: notice.sanction.endsAt } : null;
}

/**
 * A page where one plays: `SuspensionBanner` and `PlayFieldset` under it know whether the player is
 * suspended. The suspension is read while the page is.
 */
export function withSuspension<Props>(Page: (props: Props) => Promise<ReactNode>) {
  return async function PageWithSuspension(props: Props) {
    const [suspension, page] = await Promise.all([loadSuspension(), Page(props)]);
    return <SuspensionProvider suspension={suspension}>{page}</SuspensionProvider>;
  };
}

/**
 * The code of a refused action; anything else than a known refusal is a bug and stays visible. A
 * player suspended since the page was opened gets the page again: it shows the banner and why.
 */
export function refusalCode(error: unknown): ErrorCode {
  if (!(error instanceof UseCaseError)) throw error;
  if (error.code === "ACCOUNT_SUSPENDED") refresh();
  return error.code;
}
