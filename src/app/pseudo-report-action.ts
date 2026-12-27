"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import type { ErrorCode } from "@/application/errors";
import { reportPseudo } from "@/application/pseudo-reports";
import { createSupabasePseudoReportRepository } from "@/infra";

import { getCurrentUser, getSessionClient } from "./session";
import { refusalCode } from "./suspension";

/** « Signaler ce pseudo » (#2388), from the card of a player in a ranking. */
export async function reportPseudoAction(
  pseudo: string,
  reason: string,
): Promise<{ error?: ErrorCode }> {
  if (!(await getCurrentUser())) redirect("/connexion?next=/classement");
  const reports = createSupabasePseudoReportRepository(await getSessionClient());
  try {
    await reportPseudo({ reports }).execute({ pseudo: String(pseudo), reason: String(reason) });
  } catch (error) {
    return { error: refusalCode(error) };
  }
  // The rankings the browser keeps (#824) would offer the report again.
  refresh();
  return {};
}
