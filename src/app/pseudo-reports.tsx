import type { ReactNode } from "react";

import { listMyPseudoReports } from "@/application/pseudo-reports";
import { PseudoReportProvider } from "@/components/leaderboard/pseudo-report";
import { createSupabasePseudoReportRepository } from "@/infra";

import { reportPseudoAction } from "./pseudo-report-action";
import { readOr } from "./read-or";
import { getCurrentUser, getSessionClient } from "./session";

/** The pseudos the signed-in player reported; null for a visitor, who reports nothing. */
async function loadReported(): Promise<string[] | null> {
  if (!(await getCurrentUser())) return null;
  const reports = createSupabasePseudoReportRepository(await getSessionClient());
  return readOr("my pseudo reports", listMyPseudoReports({ reports }).execute(), []);
}

/**
 * A page with a ranking: the players' cards under it offer « Signaler ce pseudo » (#2388) to a
 * signed-in player. What they reported is read while the page is.
 */
export function withPseudoReports<Props>(Page: (props: Props) => Promise<ReactNode>) {
  return async function PageWithPseudoReports(props: Props) {
    const [reported, page] = await Promise.all([loadReported(), Page(props)]);
    if (!reported) return page;
    return (
      <PseudoReportProvider reported={reported} send={reportPseudoAction}>
        {page}
      </PseudoReportProvider>
    );
  };
}
