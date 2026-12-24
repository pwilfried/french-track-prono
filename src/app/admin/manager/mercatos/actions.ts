"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { rerunManagerRound } from "@/application/manager-mercatos-admin";
import { createSupabaseManagerMercatoAdminRepository } from "@/infra";

import { adminOnly } from "../../guard";

const PAGE = "/admin/manager/mercatos";

/**
 * « Relancer la clôture du tour » (#1314): the database function the scheduled job runs, for this
 * league only. A failure is rolled back in the league; the page shows a clear message and the
 * database code to pass on, never the raw text of the error.
 */
export async function rerunRoundAction(data: FormData) {
  const leagueId = String(data.get("league") ?? "");
  const { client } = await adminOnly();
  let target: string;
  try {
    const closed = await rerunManagerRound({
      mercatos: createSupabaseManagerMercatoAdminRepository(client),
    }).execute({ leagueId });
    target = `${PAGE}?relance=${closed}`;
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    const code = error.code === "MERCATO_RERUN_FAILED" ? String(error.cause ?? "") : "";
    target = `${PAGE}?erreur=${error.code}${code ? `&code=${encodeURIComponent(code.slice(0, 12))}` : ""}`;
  }
  revalidatePath(PAGE);
  redirect(target);
}
